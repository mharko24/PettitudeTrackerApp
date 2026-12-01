const express = require('express');
const multer = require('multer');
const { Readable } = require('node:stream');
const { randomUUID } = require('node:crypto');
const { query } = require('./db');
const { requireAuth, asyncHandler, httpError, methodNotAllowed } = require('./auth');

const router = express.Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

router.post('/uploads', requireAuth, upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) {
    throw httpError(400, 'Multipart field "file" is required');
  }

  const result = await query(
    `INSERT INTO public.app_uploads (id, user_id, file_name, mime_type, data, created_at)
     VALUES ($1, $2, $3, $4, $5, now())
     RETURNING id`,
    [
      randomUUID(),
      req.auth.userId,
      req.file.originalname || 'upload',
      req.file.mimetype || 'application/octet-stream',
      req.file.buffer,
    ]
  );

  res.status(201).json({ url: `/api/v1/uploads/${result.rows[0].id}` });
}));

router.get('/uploads/:id', requireAuth, asyncHandler(async (req, res) => {
  const id = req.params.id;
  if (!UUID_RE.test(id)) {
    throw httpError(400, 'id must be a UUID');
  }

  const result = await query(
    'SELECT file_name, mime_type, data FROM public.app_uploads WHERE id = $1 AND user_id = $2 LIMIT 1',
    [id, req.auth.userId]
  );
  if (!result.rows.length) {
    throw httpError(404, 'Upload not found');
  }

  const row = result.rows[0];
  const mimeType = String(row.mime_type || 'application/octet-stream').replace(/[\r\n]/g, '');
  const fileName = String(row.file_name || 'download').replace(/[\r\n"]/g, '');

  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
  res.setHeader('Content-Length', String(row.data.length));
  Readable.from([row.data]).pipe(res);
}));

router.all('/uploads', methodNotAllowed('POST'));
router.all('/uploads/:id', methodNotAllowed('GET'));

module.exports = { router };
