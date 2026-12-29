import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import {
  ensureDbInitialized,
  getSafeDbErrorMessage,
  isDbNotConfiguredError,
  query,
} from '@/lib/db';
import type { UserRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const patchUserSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('reset_hwid') }),
  z.object({
    action: z.literal('extend_days'),
    days: z.number().int().min(1).max(3650),
  }),
  z.object({
    action: z.literal('set_lifetime'),
  }),
  z.object({
    action: z.literal('ban'),
    reason: z.string().max(300).optional().default(''),
  }),
  z.object({
    action: z.literal('unban'),
  }),
]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ appId: string; userId: string }> }
) {
  const auth = await requireAdminApi(request, true);
  if (auth.error) return auth.error;

  const { appId, userId } = await context.params;
  const numericId = Number(userId);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ success: false, message: 'Invalid user ID.' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, message: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = patchUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ success: false, message: 'Invalid user action.' }, { status: 400 });
  }

  try {
    await ensureDbInitialized();
    const data = parsed.data;
    let res;

    if (data.action === 'reset_hwid') {
      res = await query<UserRecord>(
        `UPDATE users SET device_id = NULL
         WHERE id = $1 AND app_id = $2
         RETURNING id, app_id, username, license_key, device_id, expires_at, is_banned, ban_reason, last_login, created_at`,
        [numericId, appId]
      );
    } else if (data.action === 'extend_days') {
      res = await query<UserRecord>(
        `UPDATE users
         SET expires_at = CASE
           WHEN expires_at IS NULL THEN NOW() + ($3 || ' days')::INTERVAL
           WHEN expires_at < NOW() THEN NOW() + ($3 || ' days')::INTERVAL
           ELSE expires_at + ($3 || ' days')::INTERVAL
         END
         WHERE id = $1 AND app_id = $2
         RETURNING id, app_id, username, license_key, device_id, expires_at, is_banned, ban_reason, last_login, created_at`,
        [numericId, appId, data.days]
      );
    } else if (data.action === 'set_lifetime') {
      res = await query<UserRecord>(
        `UPDATE users SET expires_at = NULL
         WHERE id = $1 AND app_id = $2
         RETURNING id, app_id, username, license_key, device_id, expires_at, is_banned, ban_reason, last_login, created_at`,
        [numericId, appId]
      );
    } else if (data.action === 'ban') {
      res = await query<UserRecord>(
        `UPDATE users SET is_banned = true, ban_reason = $3
         WHERE id = $1 AND app_id = $2
         RETURNING id, app_id, username, license_key, device_id, expires_at, is_banned, ban_reason, last_login, created_at`,
        [numericId, appId, data.reason.trim()]
      );
    } else {
      res = await query<UserRecord>(
        `UPDATE users SET is_banned = false, ban_reason = ''
         WHERE id = $1 AND app_id = $2
         RETURNING id, app_id, username, license_key, device_id, expires_at, is_banned, ban_reason, last_login, created_at`,
        [numericId, appId]
      );
    }

    if (res.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'User not found.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, user: res.rows[0] });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ appId: string; userId: string }> }
) {
  const auth = await requireAdminApi(request, true);
  if (auth.error) return auth.error;

  const { appId, userId } = await context.params;
  const numericId = Number(userId);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ success: false, message: 'Invalid user ID.' }, { status: 400 });
  }

  try {
    await ensureDbInitialized();
    const res = await query<{ id: number }>(
      `DELETE FROM users WHERE id = $1 AND app_id = $2 RETURNING id`,
      [numericId, appId]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'User not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, message: 'User deleted.' });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
