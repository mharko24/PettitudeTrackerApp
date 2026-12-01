require('dotenv').config();

const express = require('express');
const cors = require('cors');
const { query } = require('./db');
const { router: authRouter, asyncHandler, methodNotAllowed } = require('./auth');
const { router: aiRouter } = require('./ai');
const { router: uploadsRouter } = require('./uploads');
const { router: syncRouter } = require('./sync');

const app = express();
const PORT = Number(process.env.PORT) || 3001;

function corsOrigin() {
  const configured = (process.env.CORS_ORIGIN || '*').trim();
  if (!configured || configured === '*') {
    return true;
  }
  const origins = configured.split(',').map((value) => value.trim()).filter(Boolean);
  return origins.length ? origins : true;
}

app.use(cors({ origin: corsOrigin() }));
app.use(express.json({ limit: '5mb' }));

app.get('/api/v1/health', asyncHandler(async (req, res) => {
  await query('SELECT 1');
  res.json({ status: 'ok' });
}));
app.all('/api/v1/health', methodNotAllowed('GET'));

app.use('/api/v1', authRouter);
app.use('/api/v1', aiRouter);
app.use('/api/v1', uploadsRouter);
app.use('/api/v1', syncRouter);

app.use('/api/v1', (req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'File is too large' });
  }
  if (err && err.code === 'LIMIT_UNEXPECTED_FILE') {
    return res.status(400).json({ error: 'Unexpected upload field' });
  }
  if (err && err.name === 'MulterError') {
    return res.status(400).json({ error: 'Invalid upload' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large' });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  if (err && err.code === '22P02') {
    return res.status(400).json({ error: 'Invalid UUID or input value' });
  }
  if (err && err.code === '23505') {
    return res.status(409).json({ error: 'Duplicate value' });
  }
  if (err && err.code === '23503') {
    return res.status(400).json({ error: 'Referenced record does not exist' });
  }

  const status = err && Number.isInteger(err.status) ? err.status : 500;
  if (status >= 500 && err && err.message) {
    console.error(err.message);
  }
  return res.status(status).json({
    error: status >= 500 ? 'Internal server error' : (err && err.message) || 'Request failed',
  });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Pettitude Tracker API listening on port ${PORT}`);
  });
}

module.exports = { app };
