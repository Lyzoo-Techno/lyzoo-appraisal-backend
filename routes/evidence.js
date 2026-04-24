const express = require('express');
const multer  = require('multer');
const path    = require('path');
const fs      = require('fs');
const pool    = require('../config/db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// Ensure upload dir exists
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (_req, file, cb) => {
    const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}_${safe}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (_req, file, cb) => {
    const allowed = /\.(pdf|png|jpe?g|gif|docx?|xlsx?|txt|csv|zip)$/i;
    cb(allowed.test(file.originalname) ? null : new Error('Unsupported file type'),
       allowed.test(file.originalname));
  },
});

// GET /api/evidence?appraisal_id=
router.get('/', async (req, res) => {
  const { appraisal_id } = req.query;
  const [rows] = await pool.query(
    `SELECT e.*, u.name AS uploader_name FROM evidence e
     JOIN users u ON u.id = e.uploaded_by
     WHERE appraisal_id = ? ORDER BY created_at DESC`,
    [appraisal_id]);
  res.json(rows);
});

// POST /api/evidence  (multipart: file + appraisal_id + description)
router.post('/', upload.single('file'), async (req, res) => {
  try {
    const { appraisal_id, description, link_url } = req.body;
    if (!appraisal_id) return res.status(400).json({ error: 'appraisal_id required' });
    // Must be either a file or a link URL
    const url = req.file ? `/uploads/${req.file.filename}` : link_url;
    if (!url) return res.status(400).json({ error: 'Upload a file or provide link_url' });

    const [r] = await pool.query(
      `INSERT INTO evidence (appraisal_id, file_url, description, uploaded_by)
       VALUES (?, ?, ?, ?)`,
      [appraisal_id, url, description || null, req.user.id]);
    res.status(201).json({ id: r.insertId, file_url: url });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message || 'Upload failed' });
  }
});

router.delete('/:id', async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM evidence WHERE id=?', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Not found' });
  // Only uploader or HR can delete
  if (rows[0].uploaded_by !== req.user.id && req.user.role !== 'hr')
    return res.status(403).json({ error: 'Forbidden' });
  // Remove local file if it's one we stored
  if (rows[0].file_url.startsWith('/uploads/')) {
    const p = path.join(UPLOAD_DIR, path.basename(rows[0].file_url));
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
  await pool.query('DELETE FROM evidence WHERE id=?', [req.params.id]);
  res.json({ success: true });
});

module.exports = router;
