import { Pool, type QueryResult, type QueryResultRow } from 'pg';

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super(
      'DATABASE_URL is not configured. Add your PostgreSQL connection string in environment variables.'
    );
    this.name = 'DatabaseNotConfiguredError';
  }
}

export function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL?.trim();
  return Boolean(url && (url.startsWith('postgres://') || url.startsWith('postgresql://')));
}

function getPool(): Pool {
  const url = process.env.DATABASE_URL?.trim();
  if (!url || (!url.startsWith('postgres://') && !url.startsWith('postgresql://'))) {
    throw new DatabaseNotConfiguredError();
  }

  const globalForDb = globalThis as unknown as {
    __xandipauthPool?: Pool;
    __xandipauthPoolUrl?: string;
  };

  if (globalForDb.__xandipauthPool && globalForDb.__xandipauthPoolUrl === url) {
    return globalForDb.__xandipauthPool;
  }

  const isLocalhost =
    url.includes('localhost') || url.includes('127.0.0.1') || url.includes('sslmode=disable');

  const pool = new Pool({
    connectionString: url,
    ssl: isLocalhost ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

  globalForDb.__xandipauthPool = pool;
  globalForDb.__xandipauthPoolUrl = url;
  return pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  const pool = getPool();
  return pool.query<T>(text, params);
}

const REQUIRED_TABLES = [
  'app_hashes',
  'app_variables',
  'apps',
  'audit_logs',
  'blacklists',
  'files',
  'licenses',
  'logs',
  'sessions',
  'subscriptions',
  'user_variables',
  'users',
  'webhooks',
];

const SCHEMA_SQL = `
-- 1. Core tables
CREATE TABLE IF NOT EXISTS apps (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  platform VARCHAR(100) NOT NULL DEFAULT 'Desktop & Android',
  app_id VARCHAR(128) UNIQUE NOT NULL,
  app_secret VARCHAR(255) NOT NULL,
  version VARCHAR(64) NOT NULL DEFAULT '1.0',
  download_url TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  paused_message TEXT NOT NULL DEFAULT 'Application is paused/maintenance',
  hwid_lock BOOLEAN NOT NULL DEFAULT true,
  min_hwid_length INT NOT NULL DEFAULT 4,
  hash_check BOOLEAN NOT NULL DEFAULT false,
  app_hash TEXT NOT NULL DEFAULT '',
  discord_webhook TEXT NOT NULL DEFAULT '',
  session_expiry_minutes INT NOT NULL DEFAULT 60,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_hashes (
  id SERIAL PRIMARY KEY,
  app_id VARCHAR(128) NOT NULL,
  hash_value VARCHAR(255) NOT NULL,
  label VARCHAR(160) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_app_hashes_app_hash UNIQUE (app_id, hash_value)
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id SERIAL PRIMARY KEY,
  app_id VARCHAR(128) NOT NULL,
  name VARCHAR(128) NOT NULL,
  level INT NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_subscriptions_app_name UNIQUE (app_id, name)
);

CREATE TABLE IF NOT EXISTS licenses (
  id SERIAL PRIMARY KEY,
  app_id VARCHAR(128) NOT NULL,
  license_key VARCHAR(255) NOT NULL,
  subscription VARCHAR(128) NOT NULL DEFAULT 'default',
  duration_days INT NOT NULL DEFAULT 30,
  duration_unit VARCHAR(32) NOT NULL DEFAULT 'days',
  max_uses INT NOT NULL DEFAULT 1,
  used_count INT NOT NULL DEFAULT 0,
  is_used BOOLEAN NOT NULL DEFAULT false,
  used_by VARCHAR(255) DEFAULT NULL,
  is_banned BOOLEAN NOT NULL DEFAULT false,
  ban_reason TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_licenses_app_key UNIQUE (app_id, license_key)
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  app_id VARCHAR(128) NOT NULL,
  username VARCHAR(255) NOT NULL,
  password_hash TEXT DEFAULT NULL,
  subscription VARCHAR(128) NOT NULL DEFAULT 'default',
  license_key VARCHAR(255) DEFAULT NULL,
  device_id VARCHAR(255) DEFAULT NULL,
  ip VARCHAR(128) NOT NULL DEFAULT '',
  expires_at TIMESTAMP DEFAULT NULL,
  is_banned BOOLEAN NOT NULL DEFAULT false,
  ban_reason TEXT NOT NULL DEFAULT '',
  last_login TIMESTAMP DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_users_app_username UNIQUE (app_id, username)
);

CREATE TABLE IF NOT EXISTS user_variables (
  id SERIAL PRIMARY KEY,
  app_id VARCHAR(128) NOT NULL,
  username VARCHAR(255) NOT NULL,
  var_name VARCHAR(128) NOT NULL,
  var_value TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_user_vars_app_user_name UNIQUE (app_id, username, var_name)
);

CREATE TABLE IF NOT EXISTS app_variables (
  id SERIAL PRIMARY KEY,
  app_id VARCHAR(128) NOT NULL,
  var_id VARCHAR(128) NOT NULL,
  var_value TEXT NOT NULL DEFAULT '',
  authed_only BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_app_vars_app_varid UNIQUE (app_id, var_id)
);

CREATE TABLE IF NOT EXISTS files (
  id SERIAL PRIMARY KEY,
  app_id VARCHAR(128) NOT NULL,
  file_id VARCHAR(128) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_url TEXT NOT NULL,
  authed_only BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_files_app_fileid UNIQUE (app_id, file_id)
);

CREATE TABLE IF NOT EXISTS webhooks (
  id SERIAL PRIMARY KEY,
  app_id VARCHAR(128) NOT NULL,
  web_id VARCHAR(128) NOT NULL,
  base_url TEXT NOT NULL,
  user_agent VARCHAR(255) NOT NULL DEFAULT 'XandipAuth/1.0',
  authed_only BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_webhooks_app_webid UNIQUE (app_id, web_id)
);

CREATE TABLE IF NOT EXISTS blacklists (
  id SERIAL PRIMARY KEY,
  app_id VARCHAR(128) NOT NULL,
  type VARCHAR(16) NOT NULL,
  value VARCHAR(255) NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_blacklists_app_type_val UNIQUE (app_id, type, value)
);

CREATE TABLE IF NOT EXISTS sessions (
  id SERIAL PRIMARY KEY,
  app_id VARCHAR(128) NOT NULL,
  session_id VARCHAR(128) UNIQUE NOT NULL,
  username VARCHAR(255) DEFAULT NULL,
  device_id VARCHAR(255) NOT NULL DEFAULT '',
  ip VARCHAR(128) NOT NULL DEFAULT '',
  validated BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS logs (
  id SERIAL PRIMARY KEY,
  app_id VARCHAR(128) NOT NULL,
  action VARCHAR(64) NOT NULL,
  username VARCHAR(255) NOT NULL DEFAULT '',
  device_id VARCHAR(255) NOT NULL DEFAULT '',
  ip VARCHAR(128) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  app_id VARCHAR(128) NOT NULL,
  target_type VARCHAR(32) NOT NULL,
  target_value VARCHAR(255) NOT NULL,
  action VARCHAR(32) NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  performed_by VARCHAR(128) NOT NULL DEFAULT 'admin',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- 2. Safe idempotent column migrations for existing deployments
ALTER TABLE apps ADD COLUMN IF NOT EXISTS paused_message TEXT NOT NULL DEFAULT 'Application is paused/maintenance';
ALTER TABLE apps ADD COLUMN IF NOT EXISTS min_hwid_length INT NOT NULL DEFAULT 4;
ALTER TABLE apps ADD COLUMN IF NOT EXISTS hash_check BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE apps ADD COLUMN IF NOT EXISTS app_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE apps ADD COLUMN IF NOT EXISTS discord_webhook TEXT NOT NULL DEFAULT '';
ALTER TABLE apps ADD COLUMN IF NOT EXISTS session_expiry_minutes INT NOT NULL DEFAULT 60;

ALTER TABLE licenses ADD COLUMN IF NOT EXISTS subscription VARCHAR(128) NOT NULL DEFAULT 'default';
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS duration_unit VARCHAR(32) NOT NULL DEFAULT 'days';
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS max_uses INT NOT NULL DEFAULT 1;
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS used_count INT NOT NULL DEFAULT 0;
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS ban_reason TEXT NOT NULL DEFAULT '';

-- Backfill legacy note column type safely & sync used_count on previously used keys
UPDATE licenses SET used_count = 1 WHERE is_used = true AND used_count = 0;

ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription VARCHAR(128) NOT NULL DEFAULT 'default';
ALTER TABLE users ADD COLUMN IF NOT EXISTS ip VARCHAR(128) NOT NULL DEFAULT '';

-- Ensure every existing app has a 'default' subscription tier
INSERT INTO subscriptions (app_id, name, level)
SELECT app_id, 'default', 1 FROM apps
ON CONFLICT (app_id, name) DO NOTHING;

-- Migrate any legacy single apps.app_hash into app_hashes (normalized lowercase)
INSERT INTO app_hashes (app_id, hash_value, label)
SELECT app_id, LOWER(TRIM(app_hash)), 'Migrated Legacy Hash'
FROM apps
WHERE TRIM(app_hash) <> ''
ON CONFLICT (app_id, hash_value) DO NOTHING;

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_app_hashes_app_id ON app_hashes(app_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_app_id ON subscriptions(app_id);
CREATE INDEX IF NOT EXISTS idx_licenses_app_id ON licenses(app_id);
CREATE INDEX IF NOT EXISTS idx_users_app_id ON users(app_id);
CREATE INDEX IF NOT EXISTS idx_users_app_license ON users(app_id, license_key);
CREATE INDEX IF NOT EXISTS idx_user_vars_app_user ON user_variables(app_id, username);
CREATE INDEX IF NOT EXISTS idx_app_vars_app_id ON app_variables(app_id);
CREATE INDEX IF NOT EXISTS idx_files_app_id ON files(app_id);
CREATE INDEX IF NOT EXISTS idx_webhooks_app_id ON webhooks(app_id);
CREATE INDEX IF NOT EXISTS idx_blacklists_app_type ON blacklists(app_id, type, value);
CREATE INDEX IF NOT EXISTS idx_sessions_app_id ON sessions(app_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_logs_app_id_created ON logs(app_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_app_created ON audit_logs(app_id, created_at DESC);
`;

const SCHEMA_VERSION = 'v3_multihash_hmac';

export async function ensureDbInitialized(): Promise<void> {
  const globalForDb = globalThis as unknown as {
    __xandipauthSchemaVersion?: string;
    __xandipauthInitUrl?: string;
    __xandipauthInitPromise?: Promise<void>;
  };

  const url = process.env.DATABASE_URL?.trim();
  if (!isDatabaseConfigured() || !url) {
    throw new DatabaseNotConfiguredError();
  }

  if (
    globalForDb.__xandipauthSchemaVersion === SCHEMA_VERSION &&
    globalForDb.__xandipauthInitUrl === url
  ) {
    return;
  }

  if (
    !globalForDb.__xandipauthInitPromise ||
    globalForDb.__xandipauthInitUrl !== url ||
    globalForDb.__xandipauthSchemaVersion !== SCHEMA_VERSION
  ) {
    globalForDb.__xandipauthInitUrl = url;
    globalForDb.__xandipauthInitPromise = (async () => {
      const pool = getPool();
      await pool.query(SCHEMA_SQL);
      globalForDb.__xandipauthSchemaVersion = SCHEMA_VERSION;
    })().catch((err) => {
      globalForDb.__xandipauthInitPromise = undefined;
      globalForDb.__xandipauthSchemaVersion = undefined;
      throw err;
    });
  }

  await globalForDb.__xandipauthInitPromise;
}

export async function forceInitializeDb(): Promise<{ tables: string[] }> {
  if (!isDatabaseConfigured()) {
    throw new DatabaseNotConfiguredError();
  }
  const pool = getPool();
  await pool.query(SCHEMA_SQL);
  const globalForDb = globalThis as unknown as {
    __xandipauthSchemaVersion?: string;
    __xandipauthInitUrl?: string;
  };
  globalForDb.__xandipauthSchemaVersion = SCHEMA_VERSION;
  globalForDb.__xandipauthInitUrl = process.env.DATABASE_URL?.trim();

  const res = await pool.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public'
       AND table_name = ANY($1::text[])
     ORDER BY table_name ASC`,
    [REQUIRED_TABLES]
  );
  return { tables: res.rows.map((r) => r.table_name) };
}

export async function checkDatabaseTables(): Promise<{
  configured: boolean;
  connected: boolean;
  initialized: boolean;
  tables: string[];
  error?: string;
}> {
  if (!isDatabaseConfigured()) {
    return {
      configured: false,
      connected: false,
      initialized: false,
      tables: [],
      error: 'DATABASE_URL environment variable is not set.',
    };
  }

  try {
    const pool = getPool();
    const res = await pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name = ANY($1::text[])
       ORDER BY table_name ASC`,
      [REQUIRED_TABLES]
    );
    const tables = res.rows.map((r) => r.table_name);
    const initialized = REQUIRED_TABLES.every((t) => tables.includes(t));
    return {
      configured: true,
      connected: true,
      initialized,
      tables,
    };
  } catch (err) {
    console.error('Database status check failed:', err);
    return {
      configured: true,
      connected: false,
      initialized: false,
      tables: [],
      error: 'Unable to connect to PostgreSQL. Verify DATABASE_URL and network access.',
    };
  }
}

export function isDbNotConfiguredError(err: unknown): boolean {
  return err instanceof DatabaseNotConfiguredError;
}

export function getSafeDbErrorMessage(err: unknown): string {
  if (isDbNotConfiguredError(err)) {
    return err instanceof Error ? err.message : 'Database is not configured.';
  }
  console.error('Database operation error:', err);
  return 'A database error occurred. Ensure tables are migrated via /api/setup and PostgreSQL is reachable.';
}
