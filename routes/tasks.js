const express = require('express');
const pool    = require('../config/db');
const { authenticate, authorize } = require('../middleware/auth');
const { onTimePointsFromDays } = require('../utils/scoring');

const router = express.Router();
router.use(authenticate);

// GET /api/tasks?user_id=&cycle_id=
router.get('/', async (req, res) => {
  const { user_id, cycle_id } = req.query;
  const uid = user_id || req.user.id;
  const params = [uid];
  let sql = 'SELECT * FROM tasks WHERE user_id = ?';
  if (cycle_id) { sql += ' AND cycle_id = ?'; params.push(cycle_id); }
  sql += ' ORDER BY deadline DESC';
  const [rows] = await pool.query(sql, params);

  // Enrich with days_diff + points
  const enriched = rows.map(t => {
    let days_diff = null, on_time_points = null;
    if (t.completed_date) {
      const d = (new Date(t.completed_date) - new Date(t.deadline)) / (1000 * 60 * 60 * 24);
      days_diff = Math.round(d);
      on_time_points = onTimePointsFromDays(days_diff);
    }
    return { ...t, days_diff, on_time_points };
  });
  res.json(enriched);
});

router.post('/', async (req, res) => {
  const { user_id, cycle_id, task_name, assigned_date, deadline,
          completed_date, project_type, complexity, status } = req.body;
  const uid = user_id || req.user.id;
  const [r] = await pool.query(
    `INSERT INTO tasks (user_id, cycle_id, task_name, assigned_date, deadline,
                        completed_date, project_type, complexity, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [uid, cycle_id, task_name, assigned_date, deadline,
     completed_date || null, project_type, complexity || 'medium', status || 'pending']);
  res.status(201).json({ id: r.insertId });
});

router.put('/:id', async (req, res) => {
  const { completed_date, status, complexity } = req.body;
  await pool.query(
    `UPDATE tasks SET completed_date=?, status=?, complexity=? WHERE id=?`,
    [completed_date || null, status, complexity, req.params.id]);
  res.json({ success: true });
});

router.delete('/:id', async (req, res) => {
  await pool.query('DELETE FROM tasks WHERE id=?', [req.params.id]);
  res.json({ success: true });
});

module.exports = router;
