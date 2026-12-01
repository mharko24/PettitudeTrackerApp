require('dotenv').config();

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { app } = require('../src/server');
const { pool } = require('../src/db');

let server;
let baseUrl;

function request(method, path, options = {}) {
  return fetch(`${baseUrl}${path}`, { method, ...options });
}

function bearer(token) {
  return { headers: { Authorization: `Bearer ${token}` } };
}

function validToken() {
  return jwt.sign({ sub: randomUUID() }, process.env.JWT_SECRET, { expiresIn: '5m' });
}

function assertMethodNotAllowed(res, allowed) {
  assert.equal(res.status, 405);
  const allow = (res.headers.get('allow') || '').split(',').map((value) => value.trim());
  for (const method of allowed) {
    assert.ok(allow.includes(method), `Allow header should include ${method}, got "${allow.join(', ')}"`);
  }
}

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => {
    server.close(resolve);
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
  });
  await pool.end();
});

test('GET /api/v1/health returns 200', async () => {
  const res = await request('GET', '/api/v1/health');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });
});

test('GET /api/v1/does-not-exist returns 404 without auth', async () => {
  const res = await request('GET', '/api/v1/does-not-exist');
  assert.equal(res.status, 404);
});

test('POST /api/v1/does-not-exist returns 404 without auth', async () => {
  const res = await request('POST', '/api/v1/does-not-exist');
  assert.equal(res.status, 404);
});

test('GET /api/v1/does-not-exist returns 404 with a valid token', async () => {
  const res = await request('GET', '/api/v1/does-not-exist', bearer(validToken()));
  assert.equal(res.status, 404);
});

test('POST /api/v1/health returns 405 with Allow: GET', async () => {
  const res = await request('POST', '/api/v1/health');
  assertMethodNotAllowed(res, ['GET']);
});

test('PUT /api/v1/health returns 405 with Allow: GET', async () => {
  const res = await request('PUT', '/api/v1/health');
  assertMethodNotAllowed(res, ['GET']);
});

test('GET /api/v1/pets without token returns 401', async () => {
  const res = await request('GET', '/api/v1/pets');
  assert.equal(res.status, 401);
});

test('GET /api/v1/pets with an invalid token returns 401', async () => {
  const res = await request('GET', '/api/v1/pets', bearer('not-a-jwt'));
  assert.equal(res.status, 401);
});

test('GET /api/v1/pets with a valid token is allowed', async () => {
  const res = await request('GET', '/api/v1/pets', bearer(validToken()));
  assert.equal(res.status, 200);
});

test('DELETE /api/v1/pets/:id without token returns 401', async () => {
  const res = await request('DELETE', `/api/v1/pets/${randomUUID()}`);
  assert.equal(res.status, 401);
});

test('GET /api/v1/pets/:id returns 405 with Allow: DELETE', async () => {
  const res = await request('GET', `/api/v1/pets/${randomUUID()}`);
  assertMethodNotAllowed(res, ['DELETE']);
});

test('PUT /api/v1/pets returns 405 with Allow: GET, POST', async () => {
  const res = await request('PUT', '/api/v1/pets');
  assertMethodNotAllowed(res, ['GET', 'POST']);
});

test('POST /api/v1/unknown_table with a valid token returns 404', async () => {
  const res = await request('POST', '/api/v1/unknown_table', bearer(validToken()));
  assert.equal(res.status, 404);
});

test('DELETE /api/v1/unknown_table/:id with a valid token returns 404', async () => {
  const res = await request('DELETE', `/api/v1/unknown_table/${randomUUID()}`, bearer(validToken()));
  assert.equal(res.status, 404);
});

test('GET /api/v1/uploads returns 405 with Allow: POST', async () => {
  const res = await request('GET', '/api/v1/uploads');
  assertMethodNotAllowed(res, ['POST']);
});

test('POST /api/v1/uploads/:id returns 405 with Allow: GET', async () => {
  const res = await request('POST', `/api/v1/uploads/${randomUUID()}`);
  assertMethodNotAllowed(res, ['GET']);
});

test('GET /api/v1/auth/google returns 405 with Allow: POST', async () => {
  const res = await request('GET', '/api/v1/auth/google');
  assertMethodNotAllowed(res, ['POST']);
});

test('GET /api/v1/auth/me without token returns 401', async () => {
  const res = await request('GET', '/api/v1/auth/me');
  assert.equal(res.status, 401);
});

test('POST /api/v1/auth/me returns 405 with Allow: GET', async () => {
  const res = await request('POST', '/api/v1/auth/me');
  assertMethodNotAllowed(res, ['GET']);
});

test('GET /api/v1/auth/signout returns 405 with Allow: POST', async () => {
  const res = await request('GET', '/api/v1/auth/signout');
  assertMethodNotAllowed(res, ['POST']);
});

test('POST /api/v1/auth/signout without token returns 401', async () => {
  const res = await request('POST', '/api/v1/auth/signout');
  assert.equal(res.status, 401);
});

test('GET /api/v1/ai/chat returns 405 with Allow: POST', async () => {
  const res = await request('GET', '/api/v1/ai/chat');
  assertMethodNotAllowed(res, ['POST']);
});

test('GET /api/v1/ai/analyze-behavior returns 405 with Allow: POST', async () => {
  const res = await request('GET', '/api/v1/ai/analyze-behavior');
  assertMethodNotAllowed(res, ['POST']);
});

test('GET /api/v1/ai/analyze-food returns 405 with Allow: POST', async () => {
  const res = await request('GET', '/api/v1/ai/analyze-food');
  assertMethodNotAllowed(res, ['POST']);
});

test('POST /api/v1/auth/google without a token returns 400', async () => {
  const res = await request('POST', '/api/v1/auth/google', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(res.status, 400);
});

test('POST /api/v1/ai/chat without a message returns 400', async () => {
  const res = await request('POST', '/api/v1/ai/chat', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(res.status, 400);
});
