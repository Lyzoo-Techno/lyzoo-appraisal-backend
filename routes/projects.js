const express = require('express');
const pool    = require('../config/db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

/* ---------------------------------------------------------
 * GET /api/projects — list projects
 * scoped by role (staff see only projects they have issues in)
 * --------------------------------------------------------- */
router.get('/', async (req, res) => {
  const { role, id, department } = req.user;
  let sql = `
    SELECT p.*, u.name AS created_by_name,
      (SELECT COUNT(*) FROM project_issues WHERE project_id = p.id) AS total_issues,
      (SELECT COUNT(*) FROM project_issues WHERE project_id = p.id AND status = 'done') AS done_issues,
      (SELECT COUNT(DISTINCT assignee_id) FROM project_issues WHERE project_id = p.id AND assignee_id IS NOT NULL) AS team_size
    FROM projects p
    JOIN users u ON u.id = p.created_by
    WHERE 1=1`;
  const params = [];

  if (role === 'staff') {
    sql += ` AND p.id IN (SELECT DISTINCT project_id FROM project_issues WHERE assignee_id = ?)`;
    params.push(id);
  } else if (role === 'team_leader') {
    sql += ` AND (p.created_by = ? OR p.id IN (
               SELECT DISTINCT pi.project_id FROM project_issues pi
               JOIN users staff ON staff.id = pi.assignee_id
               WHERE staff.team_leader_id = ?))`;
    params.push(id, id);
  } else if (role === 'dept_head') {
    sql += ' AND p.department = ?';
    params.push(department);
  }

  sql += ' ORDER BY p.start_date DESC';
  const [rows] = await pool.query(sql, params);
  res.json(rows);
});

/* ---------------------------------------------------------
 * GET /api/projects/:id — detail + team + issues
 * --------------------------------------------------------- */
router.get('/:id', async (req, res) => {
  const [[project]] = await pool.query(
    `SELECT p.*, u.name AS created_by_name
     FROM projects p JOIN users u ON u.id = p.created_by
     WHERE p.id = ?`, [req.params.id]);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const [issues] = await pool.query(
    `SELECT pi.*, a.name AS assignee_name, r.name AS reporter_name
     FROM project_issues pi
     LEFT JOIN users a ON a.id = pi.assignee_id
     LEFT JOIN users r ON r.id = pi.reporter_id
     WHERE pi.project_id = ?
     ORDER BY
       FIELD(pi.status,'to_do','in_progress','in_review','blocked','done'),
       FIELD(pi.priority,'critical','high','medium','low'),
       pi.due_date`,
    [req.params.id]);

  // Derived team list (distinct assignees with their role)
  const [team] = await pool.query(
    `SELECT DISTINCT u.id, u.name, u.email, pi.role,
            COUNT(pi.id) AS issue_count,
            SUM(pi.status = 'done') AS done_count
     FROM project_issues pi
     JOIN users u ON u.id = pi.assignee_id
     WHERE pi.project_id = ?
     GROUP BY u.id, u.name, u.email, pi.role`, [req.params.id]);

  res.json({ ...project, issues, team });
});

/* ---------------------------------------------------------
 * POST /api/projects — create project (team_leader+)
 * body: { project_key?, name, client_name, description, department, start_date, expected_end_date }
 * --------------------------------------------------------- */
router.post('/', authorize('team_leader', 'dept_head', 'hr'), async (req, res) => {
  try {
    let { project_key, name, client_name, description, department, start_date, expected_end_date } = req.body;
    if (!name || !start_date || !expected_end_date)
      return res.status(400).json({ error: 'name, start_date, expected_end_date are required' });

    // Auto-generate key if not supplied: DEV-001, SEO-003, etc.
    if (!project_key) {
      const prefix = (department || 'gen').slice(0, 3).toUpperCase();
      const [[last]] = await pool.query(
        `SELECT project_key FROM projects WHERE project_key LIKE ?
         ORDER BY id DESC LIMIT 1`, [`${prefix}-%`]);
      const n = last ? (parseInt(last.project_key.split('-')[1], 10) + 1) : 1;
      project_key = `${prefix}-${String(n).padStart(3, '0')}`;
    }

    const [r] = await pool.query(
      `INSERT INTO projects
         (project_key, name, client_name, description, department,
          start_date, expected_end_date, created_by, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'planning')`,
      [project_key, name, client_name || null, description || null,
       department || null, start_date, expected_end_date, req.user.id]);
    res.status(201).json({ id: r.insertId, project_key });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY')
      return res.status(409).json({ error: 'Project key already exists' });
    console.error(e); res.status(500).json({ error: 'Failed to create project' });
  }
});

/* ---------------------------------------------------------
 * PUT /api/projects/:id — update (team_leader+)
 * --------------------------------------------------------- */
router.put('/:id', authorize('team_leader', 'dept_head', 'hr'), async (req, res) => {
  const { name, client_name, description, status,
          start_date, expected_end_date, actual_end_date } = req.body;
  await pool.query(
    `UPDATE projects SET
       name=COALESCE(?, name),
       client_name=COALESCE(?, client_name),
       description=COALESCE(?, description),
       status=COALESCE(?, status),
       start_date=COALESCE(?, start_date),
       expected_end_date=COALESCE(?, expected_end_date),
       actual_end_date=COALESCE(?, actual_end_date)
     WHERE id=?`,
    [name || null, client_name || null, description || null, status || null,
     start_date || null, expected_end_date || null, actual_end_date || null,
     req.params.id]);
  res.json({ success: true });
});

router.delete('/:id', authorize('team_leader', 'dept_head', 'hr'), async (req, res) => {
  await pool.query('DELETE FROM projects WHERE id=?', [req.params.id]);
  res.json({ success: true });
});

module.exports = router;
