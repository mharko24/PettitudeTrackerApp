const express = require('express');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const { randomUUID } = require('node:crypto');
const { query } = require('./db');

const router = express.Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function methodNotAllowed(allowed) {
  const allow = Array.isArray(allowed) ? allowed.join(', ') : String(allowed);
  return (req, res) => {
    res.set('Allow', allow);
    res.status(405).json({ error: 'Method not allowed' });
  };
}

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw httpError(500, 'JWT_SECRET is not configured');
  }
  return secret;
}

function getGoogleClient() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw httpError(500, 'GOOGLE_CLIENT_ID is not configured');
  }
  return { client: new OAuth2Client(clientId), clientId };
}

function requireAuth(req, res, next) {
  const header = req.get('authorization');
  if (!header || !header.startsWith('Bearer ')) {
    return next(httpError(401, 'Bearer token required'));
  }

  const token = header.slice(7).trim();
  if (!token) {
    return next(httpError(401, 'Bearer token required'));
  }

  let secret;
  try {
    secret = getJwtSecret();
  } catch (error) {
    return next(error);
  }

  try {
    const decoded = jwt.verify(token, secret);
    if (!decoded || typeof decoded !== 'object' || typeof decoded.sub !== 'string' || !UUID_RE.test(decoded.sub)) {
      throw new Error('Invalid token subject');
    }
    req.auth = { userId: decoded.sub };
    return next();
  } catch {
    return next(httpError(401, 'Invalid or expired token'));
  }
}

router.post('/auth/google', asyncHandler(async (req, res) => {
  const body = req.body || {};
  const idToken = body.idToken || body.id_token || body.token;
  if (typeof idToken !== 'string' || !idToken.trim()) {
    throw httpError(400, 'Google ID token is required');
  }

  const { client, clientId } = getGoogleClient();
  let payload;
  try {
    const ticket = await client.verifyIdToken({ idToken, audience: clientId });
    payload = ticket.getPayload();
  } catch {
    throw httpError(401, 'Invalid Google ID token');
  }
  if (!payload || !payload.sub) {
    throw httpError(401, 'Invalid Google ID token');
  }

  const googleId = payload.sub;
  const email = payload.email || null;
  const displayName = payload.name || payload.given_name || null;
  const avatarUrl = payload.picture || null;

  const existing = await query('SELECT * FROM public.users WHERE google_id = $1 LIMIT 1', [googleId]);
  let user = existing.rows[0];

  if (!user) {
    const created = await query(
      `INSERT INTO public.users (id, google_id, email, display_name, avatar_url, created_at, updated_at, sync_status)
       VALUES ($1, $2, $3, $4, $5, now(), now(), 'pending')
       ON CONFLICT (google_id) DO UPDATE
       SET email = EXCLUDED.email,
           display_name = EXCLUDED.display_name,
           avatar_url = EXCLUDED.avatar_url,
           updated_at = now()
       RETURNING *`,
      [randomUUID(), googleId, email, displayName, avatarUrl]
    );
    user = created.rows[0];
  } else {
    const updated = await query(
      `UPDATE public.users
       SET email = $2, display_name = $3, avatar_url = $4, updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [user.id, email, displayName, avatarUrl]
    );
    user = updated.rows[0];
  }

  const token = jwt.sign({ sub: user.id }, getJwtSecret(), { expiresIn: '30d' });
  res.json({ token, user });
}));

router.get('/auth/me', requireAuth, asyncHandler(async (req, res) => {
  const result = await query(
    'SELECT * FROM public.users WHERE id = $1 AND deleted_at IS NULL LIMIT 1',
    [req.auth.userId]
  );
  if (!result.rows.length) {
    throw httpError(404, 'User not found');
  }
  res.json(result.rows[0]);
}));

router.post('/auth/signout', requireAuth, (req, res) => {
  res.status(204).end();
});

router.all('/auth/google', methodNotAllowed('POST'));
router.all('/auth/me', methodNotAllowed('GET'));
router.all('/auth/signout', methodNotAllowed('POST'));

module.exports = { router, requireAuth, asyncHandler, httpError, methodNotAllowed };
