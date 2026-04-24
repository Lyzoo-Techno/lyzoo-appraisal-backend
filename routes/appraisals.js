const express = require('express');
const pool    = require('../config/db');
const { authenticate, authorize } = require('../middleware/auth');
const { ratingFromPoints, sumScores } = require('../utils/scoring');

const router = express.Router();
router.use(authenticate);

/* ------------------------------------------------------------------
 * Helper: log approval action
 * ------------------------------------------------------------------*/
async function logAction(appraisalId, action, byUserId, comments = null) {
  await pool.query(
    `INSERT INTO approval_logs (appraisal_id, action, by_user_id, comments)
     VALUES (?, ?, ?, ?)`,
    [appraisalId, action, byUserId, comments]
  );
}

async function notify(userId, title, message, link = null) {
  await pool.query(
    'INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)',
    [userId, title, message, link]
  );
}

/* ------------------------------------------------------------------
 * GET /api/appraisals — scoped list based on role
 * ------------------------------------------------------------------*/
router.get('/', async (req, res) => {
  const { role, id, department } = req.user;
  const cycleId = req.query.cycle_id;

  let sql = `
    SELECT a.*, u.name AS user_name, u.email, u.department, u.sub_team,
           u.team_leader_id, c.name AS cycle_name
    FROM appraisals a
    JOIN users u            ON u.id = a.user_id
    JOIN appraisal_cycles c ON c.id = a.cycle_id
    WHERE 1=1`;
  const params = [];

  if (cycleId) { sql += ' AND a.cycle_id = ?'; params.push(cycleId); }

  if (role === 'staff')        { sql += ' AND a.user_id = ?';        params.push(id); }
  else if (role === 'team_leader') { sql += ' AND u.team_leader_id = ?'; params.push(id); }
  else if (role === 'dept_head')   { sql += ' AND u.department = ?';    params.push(department); }
  // HR sees all

  sql += ' ORDER BY a.updated_at DESC';
  const [rows] = await pool.query(sql, params);
  res.json(rows);
});

/* ------------------------------------------------------------------
 * GET /api/appraisals/:id — full detail with related data
 * ------------------------------------------------------------------*/
router.get('/:id', async (req, res) => {
  const [ap] = await pool.query(
    `SELECT a.*, u.name AS user_name, u.email, u.department, u.sub_team,
            u.team_leader_id, tl.name AS team_leader_name, c.name AS cycle_name
     FROM appraisals a
     JOIN users u            ON u.id = a.user_id
     LEFT JOIN users tl      ON tl.id = u.team_leader_id
     JOIN appraisal_cycles c ON c.id = a.cycle_id
     WHERE a.id = ?`, [req.params.id]);
  if (!ap[0]) return res.status(404).json({ error: 'Appraisal not found' });

  const appraisal = ap[0];

  // Enforce visibility
  const { role, id, department } = req.user;
  if (role === 'staff' && appraisal.user_id !== id)
    return res.status(403).json({ error: 'Forbidden' });
  if (role === 'team_leader' && appraisal.team_leader_id !== id)
    return res.status(403).json({ error: 'Forbidden' });
  if (role === 'dept_head' && appraisal.department !== department)
    return res.status(403).json({ error: 'Forbidden' });

  // Related data
  const [tasks]  = await pool.query(
    'SELECT * FROM tasks WHERE user_id=? AND cycle_id=?',
    [appraisal.user_id, appraisal.cycle_id]);
  const [peers]  = await pool.query(
    `SELECT id, submitted, collaboration_score, reliability_score,
            communication_score, helpfulness_score, comment
     FROM peer_reviews WHERE appraisal_id=?`, [appraisal.id]);
  const [logs]   = await pool.query(
    `SELECT l.*, u.name AS by_name FROM approval_logs l
     JOIN users u ON u.id = l.by_user_id
     WHERE appraisal_id=? ORDER BY created_at ASC`, [appraisal.id]);
  const [ev]     = await pool.query(
    'SELECT * FROM evidence WHERE appraisal_id=? ORDER BY created_at DESC',
    [appraisal.id]);

  res.json({ ...appraisal, tasks, peer_reviews: peers, logs, evidence: ev });
});

/* ------------------------------------------------------------------
 * POST /api/appraisals — create draft for a user in active cycle
 * Any authed user can create their own draft.
 * ------------------------------------------------------------------*/
router.post('/', async (req, res) => {
  try {
    const { user_id, cycle_id } = req.body;
    const targetUserId = user_id || req.user.id;

    if (req.user.role === 'staff' && targetUserId !== req.user.id)
      return res.status(403).json({ error: 'Staff may only create their own appraisal' });

    const [r] = await pool.query(
      'INSERT INTO appraisals (user_id, cycle_id, status) VALUES (?, ?, ?)',
      [targetUserId, cycle_id, 'draft']
    );
    res.status(201).json({ id: r.insertId });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY')
      return res.status(409).json({ error: 'Appraisal already exists for this cycle' });
    console.error(e); res.status(500).json({ error: 'Failed to create appraisal' });
  }
});

/* ------------------------------------------------------------------
 * PUT /api/appraisals/:id/self — staff submits self-assessment
 * Body: { self_scores: {...}, self_comments, submit: true }
 * ------------------------------------------------------------------*/
router.put('/:id/self', async (req, res) => {
  const { self_scores, self_comments, submit } = req.body;
  const [rows] = await pool.query('SELECT * FROM appraisals WHERE id=?', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Not found' });
  const ap = rows[0];
  if (ap.user_id !== req.user.id)
    return res.status(403).json({ error: 'Forbidden' });
  if (!['draft', 'returned'].includes(ap.status))
    return res.status(400).json({ error: `Cannot edit self-assessment in status ${ap.status}` });

  const newStatus = submit ? 'peer_review' : ap.status;
  await pool.query(
    `UPDATE appraisals
     SET self_scores=?, self_comments=?, self_submitted_at=?, status=?
     WHERE id=?`,
    [JSON.stringify(self_scores || {}), self_comments || null,
     submit ? new Date() : ap.self_submitted_at, newStatus, ap.id]
  );

  if (submit) {
    await logAction(ap.id, 'self_submitted', req.user.id, 'Self-assessment submitted');
    // Notify team leader
    const [u] = await pool.query('SELECT team_leader_id FROM users WHERE id=?', [ap.user_id]);
    if (u[0]?.team_leader_id)
      await notify(u[0].team_leader_id, 'Appraisal awaiting review',
        `${req.user.name} has submitted their self-assessment.`);
  }
  res.json({ success: true, status: newStatus });
});

/* ------------------------------------------------------------------
 * PUT /api/appraisals/:id/manager — team leader submits manager scores
 * ------------------------------------------------------------------*/
router.put('/:id/manager', authorize('team_leader', 'dept_head', 'hr'), async (req, res) => {
  const { manager_scores, manager_comments, action } = req.body; // action: approve | return
  const [rows] = await pool.query(
    `SELECT a.*, u.team_leader_id, u.department
     FROM appraisals a JOIN users u ON u.id = a.user_id WHERE a.id=?`, [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Not found' });
  const ap = rows[0];

  if (req.user.role === 'team_leader' && ap.team_leader_id !== req.user.id)
    return res.status(403).json({ error: 'Not your team member' });

  let newStatus;
  if (action === 'return') {
    newStatus = 'returned';
    // 2-day revise window
    const deadline = new Date(); deadline.setDate(deadline.getDate() + 2);
    await pool.query(
      `UPDATE appraisals SET status=?, manager_comments=?, revise_deadline=? WHERE id=?`,
      [newStatus, manager_comments || null, deadline.toISOString().slice(0, 10), ap.id]
    );
    await logAction(ap.id, 'returned_to_staff', req.user.id, manager_comments);
    await notify(ap.user_id, 'Appraisal returned for revision',
      'Your manager returned your appraisal. You have 2 days to revise.');
  } else {
    newStatus = 'dept_head_review';
    await pool.query(
      `UPDATE appraisals
       SET manager_scores=?, manager_comments=?, manager_submitted_at=NOW(), status=?
       WHERE id=?`,
      [JSON.stringify(manager_scores || {}), manager_comments || null, newStatus, ap.id]
    );
    await logAction(ap.id, 'manager_approved', req.user.id, manager_comments);
    // Notify department head
    const [dh] = await pool.query(
      "SELECT id FROM users WHERE role='dept_head' AND department=? LIMIT 1", [ap.department]);
    if (dh[0]) await notify(dh[0].id, 'Appraisal awaiting your approval',
      'A team leader has forwarded an appraisal for your review.');
  }
  res.json({ success: true, status: newStatus });
});

/* ------------------------------------------------------------------
 * PUT /api/appraisals/:id/dept-head — approve or override
 * Body: { action: 'approve'|'override'|'return', override_scores?, comments }
 * ------------------------------------------------------------------*/
router.put('/:id/dept-head', authorize('dept_head', 'hr'), async (req, res) => {
  const { action, override_scores, comments } = req.body;
  const [rows] = await pool.query(
    `SELECT a.*, u.department FROM appraisals a JOIN users u ON u.id=a.user_id WHERE a.id=?`,
    [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Not found' });
  const ap = rows[0];

  if (req.user.role === 'dept_head' && ap.department !== req.user.department)
    return res.status(403).json({ error: 'Cross-department access denied' });

  if (action === 'return') {
    await pool.query(
      `UPDATE appraisals SET status='team_leader_review', dept_head_comments=? WHERE id=?`,
      [comments, ap.id]);
    await logAction(ap.id, 'returned_to_manager', req.user.id, comments);
    return res.json({ success: true, status: 'team_leader_review' });
  }

  if (action === 'override') {
    if (!comments || comments.trim().length < 10)
      return res.status(400).json({ error: 'Override requires justification (min 10 chars)' });
    await pool.query(
      `UPDATE appraisals
       SET dept_head_override=?, dept_head_comments=?, status='completed',
           dept_head_approved_at=NOW()
       WHERE id=?`,
      [JSON.stringify(override_scores || {}), comments, ap.id]);
    await logAction(ap.id, 'dept_head_override', req.user.id, comments);
  } else {
    // approve as-is
    await pool.query(
      `UPDATE appraisals
       SET status='completed', dept_head_comments=?, dept_head_approved_at=NOW()
       WHERE id=?`,
      [comments || null, ap.id]);
    await logAction(ap.id, 'dept_head_approved', req.user.id, comments);
  }

  // Auto-calculate final total & rating from manager scores (or override)
  const [fresh] = await pool.query('SELECT * FROM appraisals WHERE id=?', [ap.id]);
  const scores = fresh[0].dept_head_override || fresh[0].manager_scores;
  const total = sumScores(typeof scores === 'string' ? JSON.parse(scores) : scores);
  const band = ratingFromPoints(total);
  await pool.query(
    'UPDATE appraisals SET final_total=?, final_rating=? WHERE id=?',
    [total, band.label, ap.id]);

  await notify(ap.user_id, 'Appraisal approved',
    `Your appraisal has been finalized: ${band.label} (${total}/100)`);

  res.json({ success: true, status: 'completed', final_total: total, final_rating: band.label });
});

/* ------------------------------------------------------------------
 * PUT /api/appraisals/:id/hr — HR records action
 * ------------------------------------------------------------------*/
router.put('/:id/hr', authorize('hr'), async (req, res) => {
  const { hr_action, hr_comments } = req.body;
  await pool.query(
    'UPDATE appraisals SET hr_action=?, hr_comments=? WHERE id=?',
    [hr_action, hr_comments, req.params.id]);
  await logAction(req.params.id, 'hr_finalized', req.user.id, hr_comments);
  res.json({ success: true });
});

module.exports = router;
