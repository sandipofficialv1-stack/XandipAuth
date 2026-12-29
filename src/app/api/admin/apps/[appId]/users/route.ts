import { NextResponse, type NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import { logAuditEvent } from '@/lib/api-v1';
import { computeExpiryFromDuration } from '@/lib/crypto';
import {
  ensureDbInitialized,
  getSafeDbErrorMessage,
  isDbNotConfiguredError,
  query,
} from '@/lib/db';
import type { UserRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const USER_COLS = `id, app_id, username, subscription, license_key, device_id, ip,
  expires_at, is_banned, ban_reason, last_login, created_at`;

const createUserSchema = z.object({
  username: z.string().trim().min(2).max(64),
  password: z.string().min(4).max(128),
  subscription: z.string().trim().min(1).max(64).default('default'),
  duration_amount: z.number().int().min(0).max(525600).default(0),
  duration_unit: z.enum(['minutes', 'hours', 'days', 'lifetime']).default('days'),
  device_id: z.string().trim().max(255).optional().default(''),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ appId: string }> }
) {
  const auth = await requireAdminApi(request, false);
  if (auth.error) return auth.error;

  const { appId } = await context.params;
  const search = request.nextUrl.searchParams.get('search')?.trim() ?? '';

  try {
    await ensureDbInitialized();
    const conditions: string[] = ['app_id = $1'];
    const params: unknown[] = [appId];

    if (search) {
      conditions.push(
        `(LOWER(username) LIKE $2 OR LOWER(COALESCE(license_key, '')) LIKE $2 OR LOWER(COALESCE(device_id, '')) LIKE $2 OR LOWER(COALESCE(ip, '')) LIKE $2 OR LOWER(subscription) LIKE $2)`
      );
      params.push(`%${search.toLowerCase()}%`);
    }

    const res = await query<UserRecord>(
      `SELECT ${USER_COLS}
       FROM users
       WHERE ${conditions.join(' AND ')}
       ORDER BY created_at DESC
       LIMIT 500`,
      params
    );

    return NextResponse.json({ success: true, users: res.rows });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ appId: string }> }
) {
  const auth = await requireAdminApi(request, true);
  if (auth.error) return auth.error;

  const { appId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, message: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: 'Username (min 2 chars) and password (min 4 chars) are required.' },
      { status: 400 }
    );
  }

  try {
    await ensureDbInitialized();
    const appExists = await query<{ id: number }>(`SELECT id FROM apps WHERE app_id = $1 LIMIT 1`, [
      appId,
    ]);
    if (appExists.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Application not found.' }, { status: 404 });
    }

    const { username, password, subscription, duration_amount, duration_unit, device_id } = parsed.data;
    const cleanUser = username.trim();

    const dup = await query<{ id: number }>(
      `SELECT id FROM users WHERE app_id = $1 AND LOWER(username) = LOWER($2) LIMIT 1`,
      [appId, cleanUser]
    );
    if (dup.rows.length > 0) {
      return NextResponse.json(
        { success: false, message: 'Username already exists for this application!' },
        { status: 409 }
      );
    }

    const cleanSub = subscription.trim() || 'default';
    await query(
      `INSERT INTO subscriptions (app_id, name, level)
       VALUES ($1, $2, 1)
       ON CONFLICT (app_id, name) DO NOTHING`,
      [appId, cleanSub]
    );

    const passwordHash = await bcrypt.hash(password, 10);
    const expiresAt = computeExpiryFromDuration(duration_amount, duration_unit);
    const storedDeviceId = device_id.trim() || null;

    const res = await query<UserRecord>(
      `INSERT INTO users (app_id, username, password_hash, subscription, license_key, device_id, ip, expires_at, is_banned, ban_reason)
       VALUES ($1, $2, $3, $4, NULL, $5, '', $6, false, '')
       RETURNING ${USER_COLS}`,
      [appId, cleanUser, passwordHash, cleanSub, storedDeviceId, expiresAt]
    );

    await logAuditEvent({
      app_id: appId,
      target_type: 'USER',
      target_value: cleanUser,
      action: 'CREATE_USER',
      reason: 'Manually created by administrator',
      performed_by: auth.session.username,
      metadata: {
        subscription: cleanSub,
        duration_amount,
        duration_unit,
        expires_at: expiresAt,
        has_device_id: Boolean(storedDeviceId),
      },
    });

    return NextResponse.json({ success: true, user: res.rows[0] }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
