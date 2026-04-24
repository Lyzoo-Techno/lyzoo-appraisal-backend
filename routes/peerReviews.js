const express = require('express');
const pool    = require('../config/db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// GET /api/peer-reviews/assigned — reviews I need to complete
router.get('/assigned', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT pr.id AS review_id, pr.submitted,
            a.id AS appraisal_id, u.name AS colleague_name, u.sub_team, u.department,
            c.name AS cycle_name
     FROM peer_reviews pr
     JOIN appraisals a ON a.id = pr.appraisal_id
     JOIN users u      ON u.id = a.user_id
     JOIN appraisal_cycles c ON c.id = a.cycle_id
     WHERE pr.reviewer_id = ? AND pr.submitted = 0`, [req.user.id]);
  res.json(rows);
});

// POST /api/peer-reviews/invite — team leader invites peers for an appraisal
router.post('/invite', async (req, res) => {
  const { appraisal_id, reviewer_ids } = req.body; // array of user ids
  if (!Array.isArray(reviewer_ids) || reviewer_ids.length < 3 || reviewer_ids.length > 5)
    return res.status(400).json({ error: 'Provide 3 to 5 reviewer_ids' });
  for (const rid of reviewer_ids) {
    try {
      await pool.query(
        'INSERT INTO peer_reviews (appraisal_id, reviewer_id) VALUES (?, ?)',
        [appraisal_id, rid]);
      await pool.query(
        'INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)',
        [rid, 'Peer review requested', 'You have been asked to review a teammate.']);
    } catch (e) { /* ignore duplicate */ }
  }
  res.status(201).json({ success: true });
});

// PUT /api/peer-reviews/:id  — submit my anonymous review
router.put('/:id', async (req, res) => {
  const { collaboration_score, reliability_score, communication_score, helpfulness_score, comment } = req.body;
  const [rows] = await pool.query('SELECT * FROM peer_reviews WHERE id=?', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Not found' });
  if (rows[0].reviewer_id !== req.user.id)
    return res.status(403).json({ error: 'Not your review to submit' });
  await pool.query(
    `UPDATE peer_reviews
     SET collaboration_score=?, reliability_score=?, communication_score=?,
         helpfulness_score=?, comment=?, submitted=1
     WHERE id=?`,
    [collaboration_score, reliability_score, communication_score,
     helpfulness_score, comment || null, req.params.id]);
  res.json({ success: true });
});

module.exports = router;
