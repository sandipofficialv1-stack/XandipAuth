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

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS apps (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  platform VARCHAR(100) NOT NULL DEFAULT 'Desktop & Android',
  app_id VARCHAR(128) UNIQUE NOT NULL,
  app_secret VARCHAR(255) NOT NULL,
  version VARCHAR(64) NOT NULL DEFAULT '1.0',
  download_url TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  hwid_lock BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS licenses (
  id SERIAL PRIMARY KEY,
  app_id VARCHAR(128) NOT NULL,
  license_key VARCHAR(255) NOT NULL,
  duration_days INT NOT NULL DEFAULT 30,
  is_used BOOLEAN NOT NULL DEFAULT false,
  used_by VARCHAR(255) DEFAULT NULL,
  is_banned BOOLEAN NOT NULL DEFAULT false,
  note VARCHAR(500) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_licenses_app_key UNIQUE (app_id, license_key)
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  app_id VARCHAR(128) NOT NULL,
  username VARCHAR(255) NOT NULL,
  password_hash TEXT DEFAULT NULL,
  license_key VARCHAR(255) DEFAULT NULL,
  device_id VARCHAR(255) DEFAULT NULL,
  expires_at TIMESTAMP DEFAULT NULL,
  is_banned BOOLEAN NOT NULL DEFAULT false,
  ban_reason TEXT NOT NULL DEFAULT '',
  last_login TIMESTAMP DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_users_app_username UNIQUE (app_id, username)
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

CREATE INDEX IF NOT EXISTS idx_licenses_app_id ON licenses(app_id);
CREATE INDEX IF NOT EXISTS idx_users_app_id ON users(app_id);
CREATE INDEX IF NOT EXISTS idx_users_app_license ON users(app_id, license_key);
CREATE INDEX IF NOT EXISTS idx_logs_app_id_created ON logs(app_id, created_at DESC);
`;

export async function ensureDbInitialized(): Promise<void> {
  const globalForDb = globalThis as unknown as {
    __xandipauthInitialized?: boolean;
    __xandipauthInitUrl?: string;
    __xandipauthInitPromise?: Promise<void>;
  };

  const url = process.env.DATABASE_URL?.trim();
  if (!isDatabaseConfigured() || !url) {
    throw new DatabaseNotConfiguredError();
  }

  if (globalForDb.__xandipauthInitialized && globalForDb.__xandipauthInitUrl === url) {
    return;
  }

  if (!globalForDb.__xandipauthInitPromise || globalForDb.__xandipauthInitUrl !== url) {
    globalForDb.__xandipauthInitUrl = url;
    globalForDb.__xandipauthInitPromise = (async () => {
      const pool = getPool();
      await pool.query(SCHEMA_SQL);
      globalForDb.__xandipauthInitialized = true;
    })().catch((err) => {
      globalForDb.__xandipauthInitPromise = undefined;
      globalForDb.__xandipauthInitialized = false;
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
    __xandipauthInitialized?: boolean;
    __xandipauthInitUrl?: string;
  };
  globalForDb.__xandipauthInitialized = true;
  globalForDb.__xandipauthInitUrl = process.env.DATABASE_URL?.trim();

  const res = await pool.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public'
       AND table_name IN ('apps', 'licenses', 'users', 'logs')
     ORDER BY table_name ASC`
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
         AND table_name IN ('apps', 'licenses', 'users', 'logs')
       ORDER BY table_name ASC`
    );
    const tables = res.rows.map((r) => r.table_name);
    const required = ['apps', 'licenses', 'logs', 'users'];
    const initialized = required.every((t) => tables.includes(t));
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
  return 'A database error occurred. Ensure tables are initialized and PostgreSQL is reachable.';
}
