require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const path    = require('path');

const app = express();

app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '5mb' }));

// Static uploads folder (for evidence files)
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Routes
app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'lyzoo-appraisal-api' }));
app.use('/api/auth',           require('./routes/auth'));
app.use('/api/users',          require('./routes/users'));
app.use('/api/cycles',         require('./routes/cycles'));
app.use('/api/appraisals',     require('./routes/appraisals'));
app.use('/api/tasks',          require('./routes/tasks'));
app.use('/api/peer-reviews',   require('./routes/peerReviews'));
app.use('/api/evidence',       require('./routes/evidence'));
app.use('/api/analytics',      require('./routes/analytics'));
app.use('/api/notifications',  require('./routes/notifications'));
app.use('/api/projects',       require('./routes/projects'));
app.use('/api/issues',         require('./routes/issues'));

// 404 fallback
app.use((req, res) => res.status(404).json({ error: 'Not found', path: req.path }));

// Error handler
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'Server error' });
});

const PORT = process.env.PORT || 5001;
app.listen(PORT, () => {
  console.log(`Lyzoo Appraisal API running on http://localhost:${PORT}`);
});
