const express = require('express');
const pool    = require('../config/db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

router.get('/', async (_req, res) => {
  const [rows] = await pool.query('SELECT * FROM appraisal_cycles ORDER BY start_date DESC');
  res.json(rows);
});

router.get('/active', async (_req, res) => {
  const [rows] = await pool.query(
    "SELECT * FROM appraisal_cycles WHERE status='active' ORDER BY start_date DESC LIMIT 1"
  );
  res.json(rows[0] || null);
});

router.post('/', authorize('hr'), async (req, res) => {
  const { name, start_date, end_date } = req.body;
  const [r] = await pool.query(
    'INSERT INTO appraisal_cycles (name, start_date, end_date, status) VALUES (?, ?, ?, ?)',
    [name, start_date, end_date, 'active']
  );
  res.status(201).json({ id: r.insertId });
});

router.put('/:id/close', authorize('hr'), async (req, res) => {
  await pool.query("UPDATE appraisal_cycles SET status='closed' WHERE id=?", [req.params.id]);
  res.json({ success: true });
});

module.exports = router;
