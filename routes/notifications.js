const express = require('express');
const pool    = require('../config/db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const [rows] = await pool.query(
    'SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 50',
    [req.user.id]);
  res.json(rows);
});

router.put('/:id/read', async (req, res) => {
  await pool.query(
    'UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?',
    [req.params.id, req.user.id]);
  res.json({ success: true });
});

router.put('/read-all', async (req, res) => {
  await pool.query('UPDATE notifications SET is_read=1 WHERE user_id=?', [req.user.id]);
  res.json({ success: true });
});

module.exports = router;
