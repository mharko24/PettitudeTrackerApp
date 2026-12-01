const express = require('express');
const { query } = require('./db');
const { requireAuth, asyncHandler, httpError, methodNotAllowed } = require('./auth');

const router = express.Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_LIMIT = 1000;
const JSON_COLUMNS = new Set([
  'reminder_times',
  'details',
  'analysis_result',
  'business_hours',
]);

const TABLES = Object.freeze({
  users: {
    columns: [
      'id', 'google_id', 'email', 'display_name', 'avatar_url', 'created_at',
      'updated_at', 'sync_status', 'deleted_at',
    ],
    scope: 'self',
    writable: true,
  },
  pets: {
    columns: [
      'id', 'owner_id', 'name', 'species', 'breed', 'gender', 'birthday', 'weight',
      'color', 'notes', 'image_url', 'created_at', 'updated_at', 'sync_status', 'deleted_at',
    ],
    scope: 'owner',
    writable: true,
  },
  pet_health_records: {
    columns: [
      'id', 'pet_id', 'record_type', 'description', 'doctor_notes', 'record_date',
      'attachment_url', 'created_at', 'updated_at', 'sync_status', 'deleted_at',
    ],
    scope: 'pet',
    petColumn: 'pet_id',
    requirePet: true,
    writable: true,
  },
  vaccinations: {
    columns: [
      'id', 'pet_id', 'vaccine_name', 'status', 'date_administered', 'next_due_date',
      'created_at', 'updated_at', 'sync_status', 'deleted_at',
    ],
    scope: 'pet',
    petColumn: 'pet_id',
    requirePet: true,
    writable: true,
  },
  medications: {
    columns: [
      'id', 'pet_id', 'medicine_name', 'dosage', 'frequency', 'start_date', 'end_date',
      'notes', 'reminder_enabled', 'reminder_times', 'created_at', 'updated_at',
      'sync_status', 'deleted_at',
    ],
    scope: 'pet',
    petColumn: 'pet_id',
    requirePet: true,
    writable: true,
  },
  weight_records: {
    columns: [
      'id', 'pet_id', 'weight', 'record_date', 'notes', 'created_at', 'updated_at',
      'sync_status', 'deleted_at',
    ],
    scope: 'pet',
    petColumn: 'pet_id',
    requirePet: true,
    writable: true,
  },
  behavior_logs: {
    columns: [
      'id', 'pet_id', 'activity_type', 'details', 'logged_at', 'created_at', 'updated_at',
      'sync_status', 'deleted_at',
    ],
    scope: 'pet',
    petColumn: 'pet_id',
    requirePet: true,
    writable: true,
  },
  food_analysis: {
    columns: [
      'id', 'pet_id', 'product_name', 'food_score', 'risk_level', 'analysis_result',
      'image_url', 'created_at', 'updated_at', 'sync_status', 'deleted_at',
    ],
    scope: 'pet',
    petColumn: 'pet_id',
    requirePet: true,
    writable: true,
  },
  mood_analysis: {
    columns: [
      'id', 'pet_id', 'mood', 'mood_score', 'confidence_score', 'analysis_result',
      'image_url', 'created_at', 'updated_at', 'sync_status', 'deleted_at',
    ],
    scope: 'pet',
    petColumn: 'pet_id',
    requirePet: true,
    writable: true,
  },
  ai_conversations: {
    columns: [
      'id', 'user_id', 'pet_id', 'question', 'response', 'created_at', 'updated_at',
      'sync_status', 'deleted_at',
    ],
    scope: 'user',
    petColumn: 'pet_id',
    requirePet: false,
    writable: true,
  },
  appointments: {
    columns: [
      'id', 'user_id', 'pet_id', 'clinic_id', 'clinic_name', 'appointment_type', 'status',
      'appointment_date', 'remarks', 'created_at', 'updated_at', 'sync_status', 'deleted_at',
    ],
    scope: 'user',
    petColumn: 'pet_id',
    requirePet: false,
    writable: true,
  },
  pet_service_providers: {
    columns: [
      'id', 'business_name', 'service_type', 'contact_number', 'email', 'address',
      'latitude', 'longitude', 'business_hours', 'rating', 'verification_status',
      'photo_url', 'place_id', 'created_at', 'updated_at', 'sync_status', 'deleted_at',
    ],
    scope: 'public',
    writable: false,
  },
  veterinary_clinics: {
    columns: [
      'id', 'clinic_name', 'contact_number', 'email', 'address', 'latitude', 'longitude',
      'emergency_supported', 'rating', 'place_id', 'created_at', 'updated_at',
      'sync_status', 'deleted_at',
    ],
    scope: 'public',
    writable: false,
  },
});

function has(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function requireUuid(value, field) {
  if (typeof value !== 'string' || !UUID_RE.test(value)) {
    throw httpError(400, `${field} must be a UUID`);
  }
  return value;
}

function resolveTable(req, res, next) {
  const name = req.params.table;
  if (!has(TABLES, name)) {
    return next('route');
  }
  req.syncTable = { name, meta: TABLES[name] };
  return next();
}

function parseSince(value) {
  if (value === undefined) {
    return null;
  }
  if (typeof value !== 'string' || !value.trim()) {
    throw httpError(400, 'since must be an ISO date string');
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw httpError(400, 'since must be a valid ISO date string');
  }
  return parsed.toISOString();
}

function parseLimit(value) {
  if (value === undefined) {
    return 500;
  }
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw httpError(400, 'limit must be a positive integer');
  }
  const limit = Number(value);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw httpError(400, `limit must be between 1 and ${MAX_LIMIT}`);
  }
  return limit;
}

function toIso(value, field) {
  if (value === undefined || value === null || typeof value !== 'string' || !value.trim()) {
    return null;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw httpError(400, `${field} must be a valid ISO date string`);
  }
  return parsed.toISOString();
}

function buildRow(body, meta, userId) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw httpError(400, 'Request body must be a single row object');
  }

  const allowed = new Set(meta.columns);
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) {
      throw httpError(400, `Unknown column: ${key}`);
    }
  }

  const row = { id: requireUuid(body.id, 'id') };
  for (const column of meta.columns) {
    if (column !== 'id' && has(body, column)) {
      row[column] = body[column];
    }
  }

  for (const column of JSON_COLUMNS) {
    if (has(row, column) && row[column] !== null && typeof row[column] !== 'string') {
      row[column] = JSON.stringify(row[column]);
    }
  }

  if (has(row, 'created_at')) {
    const createdAt = toIso(row.created_at, 'created_at');
    if (!createdAt) {
      throw httpError(400, 'created_at must be a valid ISO date string');
    }
    row.created_at = createdAt;
  }

  const updatedAt = has(body, 'updated_at')
    ? toIso(body.updated_at, 'updated_at')
    : new Date().toISOString();
  if (!updatedAt) {
    throw httpError(400, 'updated_at must be a valid ISO date string');
  }
  row.updated_at = updatedAt;

  if (meta.scope === 'owner') {
    row.owner_id = userId;
  }
  if (meta.scope === 'user') {
    row.user_id = userId;
  }
  if (meta.scope === 'self') {
    row.id = userId;
  }

  if (meta.petColumn) {
    if (meta.requirePet && (!has(row, meta.petColumn) || row[meta.petColumn] === null)) {
      throw httpError(400, `${meta.petColumn} is required`);
    }
    if (has(row, meta.petColumn) && row[meta.petColumn] !== null) {
      row[meta.petColumn] = requireUuid(row[meta.petColumn], meta.petColumn);
    }
  }

  return row;
}

async function isPetOwned(petId, userId) {
  if (!petId) {
    return false;
  }
  const result = await query(
    'SELECT 1 FROM public.pets WHERE id = $1 AND owner_id = $2 LIMIT 1',
    [petId, userId]
  );
  return result.rows.length > 0;
}

async function canAccessRow(meta, row, userId) {
  if (meta.scope === 'public') {
    return true;
  }
  if (meta.scope === 'owner') {
    return row.owner_id === userId;
  }
  if (meta.scope === 'user') {
    return row.user_id === userId;
  }
  if (meta.scope === 'self') {
    return row.id === userId;
  }
  if (meta.scope === 'pet') {
    return isPetOwned(row.pet_id, userId);
  }
  return false;
}

function buildReadSql(name, meta, userId, since, limit) {
  const params = [];
  const conditions = [];

  if (meta.scope === 'owner') {
    params.push(userId);
    conditions.push(`t.owner_id = $${params.length}`);
  }
  if (meta.scope === 'user') {
    params.push(userId);
    conditions.push(`t.user_id = $${params.length}`);
  }
  if (meta.scope === 'self') {
    params.push(userId);
    conditions.push(`t.id = $${params.length}`);
  }
  if (meta.scope === 'pet') {
    params.push(userId);
    conditions.push(`p.owner_id = $${params.length}`);
  }
  if (since) {
    params.push(since);
    conditions.push(`t.updated_at > $${params.length}`);
  }
  conditions.push('t.deleted_at IS NULL');

  let from = `public.${name} AS t`;
  if (meta.scope === 'pet') {
    from += ' JOIN public.pets AS p ON p.id = t.pet_id';
  }

  params.push(limit);
  const sql = `SELECT t.* FROM ${from} WHERE ${conditions.join(' AND ')} ORDER BY t.updated_at ASC, t.id ASC LIMIT $${params.length}`;
  return { sql, params };
}

function buildUpsertSql(name, meta, row, userId) {
  const columns = Object.keys(row);
  const params = columns.map((column) => row[column]);
  const placeholders = columns.map((_, index) => `$${index + 1}`);
  const assignments = columns
    .filter((column) => column !== 'id' && column !== 'created_at')
    .map((column) => `${column} = EXCLUDED.${column}`);
  const conditions = ['t.updated_at < EXCLUDED.updated_at'];

  if (meta.scope !== 'public') {
    params.push(userId);
    const scopeParam = `$${params.length}`;
    if (meta.scope === 'owner') {
      conditions.push(`t.owner_id = ${scopeParam}`);
    } else if (meta.scope === 'user') {
      conditions.push(`t.user_id = ${scopeParam}`);
    } else if (meta.scope === 'self') {
      conditions.push(`t.id = ${scopeParam}`);
    } else if (meta.scope === 'pet') {
      conditions.push(`EXISTS (SELECT 1 FROM public.pets AS p WHERE p.id = t.pet_id AND p.owner_id = ${scopeParam})`);
    }
  }

  const sql = `INSERT INTO public.${name} AS t (${columns.join(', ')}) VALUES (${placeholders.join(', ')}) ON CONFLICT (id) DO UPDATE SET ${assignments.join(', ')} WHERE ${conditions.join(' AND ')} RETURNING t.*`;
  return { sql, params };
}

function buildSoftDeleteSql(name, meta, id, userId) {
  const params = [id];
  const conditions = ['t.id = $1'];

  if (meta.scope !== 'public') {
    params.push(userId);
    const scopeParam = `$${params.length}`;
    if (meta.scope === 'owner') {
      conditions.push(`t.owner_id = ${scopeParam}`);
    } else if (meta.scope === 'user') {
      conditions.push(`t.user_id = ${scopeParam}`);
    } else if (meta.scope === 'self') {
      conditions.push(`t.id = ${scopeParam}`);
    } else if (meta.scope === 'pet') {
      conditions.push(`EXISTS (SELECT 1 FROM public.pets AS p WHERE p.id = t.pet_id AND p.owner_id = ${scopeParam})`);
    }
  }

  const sql = `UPDATE public.${name} AS t SET updated_at = now(), deleted_at = now(), sync_status = 'deleted' WHERE ${conditions.join(' AND ')} RETURNING t.*`;
  return { sql, params };
}

router.get('/:table', resolveTable, requireAuth, asyncHandler(async (req, res) => {
  const { name, meta } = req.syncTable;
  const since = parseSince(req.query.since);
  const limit = parseLimit(req.query.limit);
  const { sql, params } = buildReadSql(name, meta, req.auth.userId, since, limit);
  const result = await query(sql, params);
  res.json(result.rows);
}));

router.post('/:table', resolveTable, requireAuth, asyncHandler(async (req, res) => {
  const { name, meta } = req.syncTable;
  if (!meta.writable) {
    throw httpError(403, 'Table is read-only');
  }

  const row = buildRow(req.body, meta, req.auth.userId);
  if (meta.petColumn && has(row, meta.petColumn) && row[meta.petColumn] !== null) {
    if (!(await isPetOwned(row[meta.petColumn], req.auth.userId))) {
      throw httpError(403, 'Pet does not belong to the authenticated user');
    }
  }

  const existingResult = await query(`SELECT * FROM public.${name} WHERE id = $1 LIMIT 1`, [row.id]);
  const existing = existingResult.rows[0];
  if (existing) {
    if (!(await canAccessRow(meta, existing, req.auth.userId))) {
      throw httpError(403, 'Not allowed to modify this row');
    }
    const existingTime = new Date(existing.updated_at).getTime();
    const incomingTime = new Date(row.updated_at).getTime();
    if (existingTime >= incomingTime) {
      return res.json(existing);
    }
  }

  const { sql, params } = buildUpsertSql(name, meta, row, req.auth.userId);
  const result = await query(sql, params);
  if (result.rows.length) {
    return res.json(result.rows[0]);
  }

  const conflictResult = await query(`SELECT * FROM public.${name} WHERE id = $1 LIMIT 1`, [row.id]);
  const conflict = conflictResult.rows[0];
  if (!conflict) {
    throw httpError(409, 'Write conflict');
  }
  if (!(await canAccessRow(meta, conflict, req.auth.userId))) {
    throw httpError(403, 'Not allowed to modify this row');
  }
  return res.json(conflict);
}));

router.delete('/:table/:id', resolveTable, requireAuth, asyncHandler(async (req, res) => {
  const { name, meta } = req.syncTable;
  if (!meta.writable) {
    throw httpError(403, 'Table is read-only');
  }

  const id = requireUuid(req.params.id, 'id');
  const { sql, params } = buildSoftDeleteSql(name, meta, id, req.auth.userId);
  const result = await query(sql, params);
  if (!result.rows.length) {
    throw httpError(404, 'Row not found');
  }
  res.json(result.rows[0]);
}));

router.all('/:table', resolveTable, methodNotAllowed(['GET', 'POST']));
router.all('/:table/:id', resolveTable, methodNotAllowed('DELETE'));

module.exports = { router };
