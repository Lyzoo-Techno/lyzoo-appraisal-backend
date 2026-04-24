const express = require('express');
const pool    = require('../config/db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// GET /api/analytics/overview — high-level numbers for HR / Dept Head
router.get('/overview', authorize('hr', 'dept_head'), async (req, res) => {
  const { department } = req.user;
  const deptFilter = req.user.role === 'dept_head' ? 'AND u.department = ?' : '';
  const params = req.user.role === 'dept_head' ? [department] : [];

  const [[counts]] = await pool.query(
    `SELECT
       COUNT(*)                                               AS total,
       SUM(a.status='draft')                                  AS drafts,
       SUM(a.status='peer_review')                            AS peer_review,
       SUM(a.status='team_leader_review')                     AS tl_review,
       SUM(a.status='dept_head_review')                       AS dh_review,
       SUM(a.status='completed')                              AS completed,
       SUM(a.status='returned')                               AS returned
     FROM appraisals a JOIN users u ON u.id=a.user_id WHERE 1=1 ${deptFilter}`, params);

  const [ratingDist] = await pool.query(
    `SELECT a.final_rating AS rating, COUNT(*) AS count
     FROM appraisals a JOIN users u ON u.id=a.user_id
     WHERE a.final_rating IS NOT NULL ${deptFilter}
     GROUP BY a.final_rating`, params);

  const [byTeam] = await pool.query(
    `SELECT u.department, u.sub_team, AVG(a.final_total) AS avg_score, COUNT(*) AS n
     FROM appraisals a JOIN users u ON u.id=a.user_id
     WHERE a.final_total IS NOT NULL ${deptFilter}
     GROUP BY u.department, u.sub_team`, params);

  const [topPerformers] = await pool.query(
    `SELECT u.name, u.department, u.sub_team, a.final_total, a.final_rating
     FROM appraisals a JOIN users u ON u.id=a.user_id
     WHERE a.final_total IS NOT NULL ${deptFilter}
     ORDER BY a.final_total DESC LIMIT 10`, params);

  res.json({ counts, rating_distribution: ratingDist, by_team: byTeam, top_performers: topPerformers });
});

// GET /api/analytics/trends — quarter-over-quarter averages
router.get('/trends', authorize('hr', 'dept_head'), async (req, res) => {
  const deptFilter = req.user.role === 'dept_head' ? 'AND u.department = ?' : '';
  const params = req.user.role === 'dept_head' ? [req.user.department] : [];

  const [rows] = await pool.query(
    `SELECT c.name AS cycle, u.department,
            AVG(a.final_total) AS avg_score, COUNT(*) AS count
     FROM appraisals a
     JOIN appraisal_cycles c ON c.id=a.cycle_id
     JOIN users u ON u.id=a.user_id
     WHERE a.final_total IS NOT NULL ${deptFilter}
     GROUP BY c.id, u.department
     ORDER BY c.start_date`, params);
  res.json(rows);
});

module.exports = router;
