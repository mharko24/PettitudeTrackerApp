const { Pool } = require('pg');

function getSslMode() {
  const value = String(process.env.DATABASE_SSL || process.env.DB_SSL || '')
    .trim()
    .toLowerCase();
  if (['', 'disable', 'disabled', 'false', '0', 'no', 'off', 'none'].includes(value)) {
    return '';
  }
  if (['true', '1', 'yes'].includes(value)) {
    return 'require';
  }
  return value;
}

function usesSsl(databaseUrl) {
  if (getSslMode()) {
    return true;
  }

  try {
    const parsed = new URL(databaseUrl);
    return parsed.searchParams.get('sslmode') === 'require';
  } catch {
    return /(?:^|[?&])sslmode=require(?:&|$)/i.test(databaseUrl);
  }
}

function buildDatabaseUrl() {
  const explicit = (process.env.DATABASE_URL || '').trim();
  if (/^postgres(ql)?:\/\//i.test(explicit)) {
    return explicit;
  }

  const host = explicit || (process.env.DATABASE_HOST || '').trim();
  if (!host) {
    return '';
  }

  const port = (process.env.DATABASE_PORT || '5432').trim();
  const user = (process.env.DATABASE_USER || 'postgres').trim();
  const password = process.env.DATABASE_PASSWORD || '';
  const database = (process.env.DATABASE_NAME || 'postgres').trim();
  const sslMode = getSslMode();
  const auth = password
    ? `${encodeURIComponent(user)}:${encodeURIComponent(password)}`
    : encodeURIComponent(user);
  const query = sslMode ? `?sslmode=${encodeURIComponent(sslMode)}` : '';
  return `postgresql://${auth}@${host}:${port}/${encodeURIComponent(database)}${query}`;
}

const databaseUrl = buildDatabaseUrl();
const ssl = usesSsl(databaseUrl);

const pool = new Pool({
  connectionString: databaseUrl,
  ssl: ssl ? { rejectUnauthorized: true } : false,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000,
  max: 10,
});

async function query(text, params) {
  return pool.query(text, params);
}

module.exports = { pool, query, usesSsl };
