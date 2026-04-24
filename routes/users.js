const express = require('express');
const bcrypt  = require('bcryptjs');
const pool    = require('../config/db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// GET /api/users  — HR sees all; dept_head sees their dept; team_leader sees their team
router.get('/', async (req, res) => {
  const { role, id, department } = req.user;
  let sql = `SELECT id, name, email, role, department, sub_team, team_leader_id, is_active
             FROM users WHERE is_active = 1`;
  const params = [];

  if (role === 'team_leader') { sql += ' AND team_leader_id = ?'; params.push(id); }
  else if (role === 'dept_head') { sql += ' AND department = ?';   params.push(department); }
  else if (role === 'staff')     { sql += ' AND id = ?';           params.push(id); }

  sql += ' ORDER BY department, sub_team, name';
  const [rows] = await pool.query(sql, params);
  res.json(rows);
});

// GET /api/users/:id
router.get('/:id', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT id, name, email, role, department, sub_team, team_leader_id, is_active
     FROM users WHERE id = ?`, [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'User not found' });
  res.json(rows[0]);
});

// POST /api/users  — HR only
router.post('/', authorize('hr'), async (req, res) => {
  try {
    const { name, email, password, role, department, sub_team, team_leader_id } = req.body;
    if (!name || !email || !password || !role)
      return res.status(400).json({ error: 'Missing required fields' });

    const hash = await bcrypt.hash(password, 10);
    const [r] = await pool.query(
      `INSERT INTO users (name, email, password_hash, role, department, sub_team, team_leader_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [name, email.toLowerCase().trim(), hash, role, department || null,
       sub_team || null, team_leader_id || null]
    );
    res.status(201).json({ id: r.insertId });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Email already exists' });
    console.error(e); res.status(500).json({ error: 'Failed to create user' });
  }
});

// PUT /api/users/:id  — HR only
router.put('/:id', authorize('hr'), async (req, res) => {
  const { name, role, department, sub_team, team_leader_id, is_active } = req.body;
  await pool.query(
    `UPDATE users SET name=?, role=?, department=?, sub_team=?, team_leader_id=?, is_active=?
     WHERE id=?`,
    [name, role, department, sub_team, team_leader_id, is_active ?? 1, req.params.id]
  );
  res.json({ success: true });
});

module.exports = router;
