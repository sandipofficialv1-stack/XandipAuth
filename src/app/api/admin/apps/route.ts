import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import { generateAppId, generateAppSecret } from '@/lib/crypto';
import {
  ensureDbInitialized,
  getSafeDbErrorMessage,
  isDbNotConfiguredError,
  query,
} from '@/lib/db';
import type { AppRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const APP_SELECT_COLS = `id, name, platform, app_id, app_secret, version, download_url, is_active,
  paused_message, hwid_lock, min_hwid_length, hash_check, app_hash,
  discord_webhook, session_expiry_minutes, created_at`;

const createAppSchema = z.object({
  name: z.string().min(2).max(120),
  platform: z.string().min(1).max(100).optional().default('Desktop & Android'),
  version: z.string().min(1).max(64).optional().default('1.0'),
  hwid_lock: z.boolean().optional().default(true),
});

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi(request, false);
  if (auth.error) return auth.error;

  try {
    await ensureDbInitialized();
    const res = await query<AppRecord>(
      `SELECT ${APP_SELECT_COLS}
       FROM apps
       ORDER BY created_at DESC`
    );
    return NextResponse.json({ success: true, apps: res.rows });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err), notConfigured: isDbNotConfiguredError(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminApi(request, true);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, message: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = createAppSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: 'Application name (min 2 chars) is required.' },
      { status: 400 }
    );
  }

  try {
    await ensureDbInitialized();
    const appId = generateAppId();
    const appSecret = generateAppSecret();
    const { name, platform, version, hwid_lock } = parsed.data;

    const res = await query<AppRecord>(
      `INSERT INTO apps (name, platform, app_id, app_secret, version, download_url, is_active, hwid_lock)
       VALUES ($1, $2, $3, $4, $5, '', true, $6)
       RETURNING ${APP_SELECT_COLS}`,
      [name.trim(), platform.trim(), appId, appSecret, version.trim(), hwid_lock]
    );

    // Seed default subscription tier for the newly created app
    await query(
      `INSERT INTO subscriptions (app_id, name, level)
       VALUES ($1, 'default', 1)
       ON CONFLICT (app_id, name) DO NOTHING`,
      [appId]
    );

    return NextResponse.json({ success: true, app: res.rows[0] }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
