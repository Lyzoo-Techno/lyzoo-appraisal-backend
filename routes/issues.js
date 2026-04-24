const express = require('express');
const pool    = require('../config/db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

/* ---------------------------------------------------------
 * GET /api/issues/workload — per-staff workload summary
 * Role-scoped: TL sees their team, DH sees their dept, HR sees all
 * Returns: [{ user_id, name, email, department, sub_team,
 *             total_open, in_progress, to_do, overdue, due_soon,
 *             completed_this_cycle, capacity_level }]
 * --------------------------------------------------------- */
router.get('/workload', authorize('team_leader', 'dept_head', 'hr'), async (req, res) => {
  const { role, id, department } = req.user;

  // Who are the staff we're counting?
  let userSql = `SELECT id, name, email, department, sub_team
                 FROM users WHERE role = 'staff' AND is_active = 1`;
  const userParams = [];

  if (role === 'team_leader') { userSql += ' AND team_leader_id = ?'; userParams.push(id); }
  else if (role === 'dept_head') { userSql += ' AND department = ?'; userParams.push(department); }

  userSql += ' ORDER BY name';
  const [staff] = await pool.query(userSql, userParams);

  if (staff.length === 0) return res.json([]);

  // Fetch all relevant issues in one query
  const staffIds = staff.map(s => s.id);
  const placeholders = staffIds.map(() => '?').join(',');
  const [issues] = await pool.query(
    `SELECT assignee_id, status, due_date, completed_date
     FROM project_issues
     WHERE assignee_id IN (${placeholders})`,
    staffIds);

  // Get the active cycle to scope "completed this cycle"
  const [[activeCycle]] = await pool.query(
    "SELECT id FROM appraisal_cycles WHERE status='active' LIMIT 1");

  // Compute per-user metrics
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const weekFromNow = new Date(today);
  weekFromNow.setDate(weekFromNow.getDate() + 7);

  const workload = staff.map(s => {
    const userIssues = issues.filter(i => i.assignee_id === s.id);

    let to_do = 0, in_progress = 0, in_review = 0, blocked = 0;
    let overdue = 0, due_soon = 0, completed_this_cycle = 0;

    for (const i of userIssues) {
      if (i.status === 'to_do') to_do++;
      else if (i.status === 'in_progress') in_progress++;
      else if (i.status === 'in_review') in_review++;
      else if (i.status === 'blocked') blocked++;
      else if (i.status === 'done') completed_this_cycle++;

      if (i.status !== 'done' && i.due_date) {
        const due = new Date(i.due_date);
        if (due < today) overdue++;
        else if (due <= weekFromNow) due_soon++;
      }
    }

    const total_open = to_do + in_progress + in_review + blocked;

    // Capacity rating
    let capacity_level;
    if (overdue >= 3 || total_open >= 12) capacity_level = 'overloaded';
    else if (overdue >= 1 || total_open >= 8) capacity_level = 'heavy';
    else if (total_open >= 4) capacity_level = 'moderate';
    else capacity_level = 'light';

    return {
      user_id: s.id, name: s.name, email: s.email,
      department: s.department, sub_team: s.sub_team,
      total_open, to_do, in_progress, in_review, blocked,
      overdue, due_soon, completed_this_cycle,
      capacity_level,
    };
  });

  res.json({ cycle_id: activeCycle?.id || null, workload });
});

/* ---------------------------------------------------------
 * GET /api/issues/my-work — issues assigned to the current user
 * query: ?status=to_do,in_progress  ?cycle_id=1
 * --------------------------------------------------------- */
router.get('/my-work', async (req, res) => {
  const params = [req.user.id];
  let sql = `
    SELECT pi.*, p.name AS project_name, p.project_key, p.client_name
    FROM project_issues pi
    JOIN projects p ON p.id = pi.project_id
    WHERE pi.assignee_id = ?`;

  if (req.query.status) {
    const statuses = req.query.status.split(',').map(s => s.trim());
    sql += ` AND pi.status IN (${statuses.map(() => '?').join(',')})`;
    params.push(...statuses);
  }
  if (req.query.cycle_id) { sql += ' AND pi.cycle_id = ?'; params.push(req.query.cycle_id); }

  sql += ` ORDER BY
             FIELD(pi.status,'in_progress','in_review','to_do','blocked','done'),
             FIELD(pi.priority,'critical','high','medium','low'),
             pi.due_date`;

  const [rows] = await pool.query(sql, params);
  res.json(rows);
});

/* ---------------------------------------------------------
 * GET /api/issues/stats/:user_id — on-time metrics for appraisal
 * Returns completed counts by on-time bucket.
 * --------------------------------------------------------- */
router.get('/stats/:user_id', async (req, res) => {
  const { cycle_id } = req.query;
  const params = [req.params.user_id];
  let sql = `
    SELECT status, priority, role, due_date, completed_date
    FROM project_issues
    WHERE assignee_id = ?`;
  if (cycle_id) { sql += ' AND cycle_id = ?'; params.push(cycle_id); }

  const [rows] = await pool.query(sql, params);

  let completed = 0, inProgress = 0, late = 0, onTimePoints = [];
  let beforeDeadline = 0, onTime = 0, lightlyLate = 0, moderatelyLate = 0, veryLate = 0;

  for (const r of rows) {
    if (r.status === 'done' && r.completed_date) {
      completed++;
      const daysDiff = Math.round((new Date(r.completed_date) - new Date(r.due_date)) / 86400000);
      let pts;
      if (daysDiff <= -1) { pts = 15; beforeDeadline++; }
      else if (daysDiff === 0) { pts = 12; onTime++; }
      else if (daysDiff <= 2) { pts = 8;  lightlyLate++;   late++; }
      else if (daysDiff <= 5) { pts = 4;  moderatelyLate++; late++; }
      else                    { pts = 1;  veryLate++;       late++; }
      onTimePoints.push(pts);
    } else if (r.status === 'done') {
      completed++;
    } else {
      inProgress++;
    }
  }

  const avgOnTime = onTimePoints.length
    ? Math.round(onTimePoints.reduce((a, b) => a + b, 0) / onTimePoints.length)
    : 0;

  res.json({
    total: rows.length,
    completed, in_progress: inProgress, late,
    on_time_breakdown: { beforeDeadline, onTime, lightlyLate, moderatelyLate, veryLate },
    average_on_time_points: avgOnTime,   // out of 15 — feeds directly into appraisal
    completion_rate: rows.length ? Math.round((completed / rows.length) * 100) : 0,
  });
});

/* ---------------------------------------------------------
 * GET /api/issues/:id — one issue
 * --------------------------------------------------------- */
router.get('/:id', async (req, res) => {
  const [[issue]] = await pool.query(
    `SELECT pi.*, p.name AS project_name, p.project_key,
            a.name AS assignee_name, r.name AS reporter_name
     FROM project_issues pi
     JOIN projects p      ON p.id = pi.project_id
     LEFT JOIN users a    ON a.id = pi.assignee_id
     LEFT JOIN users r    ON r.id = pi.reporter_id
     WHERE pi.id = ?`, [req.params.id]);
  if (!issue) return res.status(404).json({ error: 'Issue not found' });
  res.json(issue);
});

/* ---------------------------------------------------------
 * POST /api/issues — create (team_leader+ only, per spec)
 * body: { project_id, title, description?, issue_type?, role?,
 *         priority?, assignee_id?, due_date, cycle_id? }
 * --------------------------------------------------------- */
router.post('/', authorize('team_leader', 'dept_head', 'hr'), async (req, res) => {
  try {
    const {
      project_id, title, description, issue_type, role,
      priority, assignee_id, due_date, start_date, cycle_id
    } = req.body;
    if (!project_id || !title || !due_date)
      return res.status(400).json({ error: 'project_id, title, due_date required' });

    // Next issue number for this project
    const [[p]] = await pool.query('SELECT project_key FROM projects WHERE id=?', [project_id]);
    if (!p) return res.status(404).json({ error: 'Project not found' });
    const [[{ n }]] = await pool.query(
      'SELECT COUNT(*) + 1 AS n FROM project_issues WHERE project_id=?', [project_id]);
    const issueKey = `${p.project_key}-${n}`;

    const [r] = await pool.query(
      `INSERT INTO project_issues
         (issue_key, project_id, cycle_id, title, description, issue_type, role,
          priority, assignee_id, reporter_id, start_date, due_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [issueKey, project_id, cycle_id || null, title, description || null,
       issue_type || 'task', role || null, priority || 'medium',
       assignee_id || null, req.user.id, start_date || null, due_date]);

    // Log creation
    await pool.query(
      `INSERT INTO issue_activity_log (issue_id, user_id, action, to_value, comment)
       VALUES (?, ?, 'created', 'to_do', ?)`,
      [r.insertId, req.user.id, `Issue created: ${title}`]);

    // Log initial assignment
    if (assignee_id) {
      const [[assignee]] = await pool.query('SELECT name FROM users WHERE id=?', [assignee_id]);
      await pool.query(
        `INSERT INTO issue_activity_log (issue_id, user_id, action, to_value, comment)
         VALUES (?, ?, 'assigned', ?, ?)`,
        [r.insertId, req.user.id, String(assignee_id), `Assigned to ${assignee?.name || 'user'}`]);
    }

    res.status(201).json({ id: r.insertId, issue_key: issueKey });
  } catch (e) {
    console.error(e); res.status(500).json({ error: 'Failed to create issue' });
  }
});

/* ---------------------------------------------------------
 * PUT /api/issues/:id — update (assignee or team_leader+)
 * --------------------------------------------------------- */
router.put('/:id', async (req, res) => {
  const [[existing]] = await pool.query('SELECT * FROM project_issues WHERE id=?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'Not found' });

  const canEdit =
    req.user.id === existing.assignee_id ||
    req.user.id === existing.reporter_id ||
    ['team_leader', 'dept_head', 'hr'].includes(req.user.role);
  if (!canEdit) return res.status(403).json({ error: 'Not allowed' });

  const { title, description, role, priority, assignee_id,
          due_date, start_date } = req.body;
  await pool.query(
    `UPDATE project_issues SET
       title=COALESCE(?, title),
       description=COALESCE(?, description),
       role=COALESCE(?, role),
       priority=COALESCE(?, priority),
       assignee_id=COALESCE(?, assignee_id),
       due_date=COALESCE(?, due_date),
       start_date=COALESCE(?, start_date)
     WHERE id=?`,
    [title || null, description || null, role || null, priority || null,
     assignee_id || null, due_date || null, start_date || null, req.params.id]);

  // Log re-assignment if assignee changed
  if (assignee_id && assignee_id !== existing.assignee_id) {
    const [[a]] = await pool.query('SELECT name FROM users WHERE id=?', [assignee_id]);
    await pool.query(
      `INSERT INTO issue_activity_log (issue_id, user_id, action, from_value, to_value, comment)
       VALUES (?, ?, 'assigned', ?, ?, ?)`,
      [req.params.id, req.user.id, String(existing.assignee_id || ''), String(assignee_id),
       `Reassigned to ${a?.name || 'user'}`]);
  }

  // Log edit
  const editedFields = [];
  if (title && title !== existing.title) editedFields.push('title');
  if (priority && priority !== existing.priority) editedFields.push('priority');
  if (due_date && due_date !== existing.due_date) editedFields.push('due date');
  if (role && role !== existing.role) editedFields.push('role');
  if (editedFields.length > 0) {
    await pool.query(
      `INSERT INTO issue_activity_log (issue_id, user_id, action, comment)
       VALUES (?, ?, 'edited', ?)`,
      [req.params.id, req.user.id, `Edited: ${editedFields.join(', ')}`]);
  }

  res.json({ success: true });
});

/* ---------------------------------------------------------
 * PUT /api/issues/:id/status — change status (the Jira workflow)
 * body: { status: 'to_do'|'in_progress'|'in_review'|'done'|'blocked', comment? }
 * --------------------------------------------------------- */
router.put('/:id/status', async (req, res) => {
  const { status, comment } = req.body;
  const ALLOWED = ['to_do', 'in_progress', 'in_review', 'done', 'blocked'];
  if (!ALLOWED.includes(status))
    return res.status(400).json({ error: 'Invalid status' });

  const [[issue]] = await pool.query('SELECT * FROM project_issues WHERE id=?', [req.params.id]);
  if (!issue) return res.status(404).json({ error: 'Not found' });

  // Anyone in the project chain can move status; usually the assignee
  const canMove =
    req.user.id === issue.assignee_id ||
    req.user.id === issue.reporter_id ||
    ['team_leader', 'dept_head', 'hr'].includes(req.user.role);
  if (!canMove) return res.status(403).json({ error: 'Not allowed' });

  // Same status -> no-op
  if (issue.status === status)
    return res.json({ success: true, status, unchanged: true });

  // When moving to in_progress for the first time, auto-set start_date
  const setStart = status === 'in_progress' && !issue.start_date
    ? new Date().toISOString().slice(0, 10) : issue.start_date;

  // When moving to done, stamp completed_date (and clear if moving back)
  const setCompleted = status === 'done'
    ? new Date().toISOString().slice(0, 10) : null;

  await pool.query(
    `UPDATE project_issues SET status=?, start_date=?, completed_date=? WHERE id=?`,
    [status, setStart, setCompleted, req.params.id]);

  // Log activity
  await pool.query(
    `INSERT INTO issue_activity_log (issue_id, user_id, action, from_value, to_value, comment)
     VALUES (?, ?, 'status_change', ?, ?, ?)`,
    [req.params.id, req.user.id, issue.status, status, comment || null]);

  res.json({ success: true, status, start_date: setStart, completed_date: setCompleted });
});

/* ---------------------------------------------------------
 * GET /api/issues/:id/activity — activity log for one issue
 * --------------------------------------------------------- */
router.get('/:id/activity', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT l.*, u.name AS user_name, u.role AS user_role
     FROM issue_activity_log l
     JOIN users u ON u.id = l.user_id
     WHERE l.issue_id = ?
     ORDER BY l.created_at ASC`,
    [req.params.id]);
  res.json(rows);
});

router.delete('/:id', authorize('team_leader', 'dept_head', 'hr'), async (req, res) => {
  await pool.query('DELETE FROM project_issues WHERE id=?', [req.params.id]);
  res.json({ success: true });
});

module.exports = router;
