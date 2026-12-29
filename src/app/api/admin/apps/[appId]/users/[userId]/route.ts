import { NextResponse, type NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import { logAuditEvent } from '@/lib/api-v1';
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

const patchUserSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('reset_hwid') }),
  z.object({
    action: z.literal('extend_time'),
    amount: z.number().int().min(-525600).max(525600).refine((v) => v !== 0),
    unit: z.enum(['minutes', 'hours', 'days']).default('days'),
  }),
  z.object({
    action: z.literal('extend_days'),
    days: z.number().int().min(-3650).max(3650).refine((v) => v !== 0),
  }),
  z.object({
    action: z.literal('set_lifetime'),
  }),
  z.object({
    action: z.literal('edit'),
    password: z.string().min(4).max(128).optional(),
    subscription: z.string().trim().min(1).max(64).optional(),
  }),
  z.object({
    action: z.literal('ban'),
    reason: z.string().max(500).optional().default(''),
  }),
  z.object({
    action: z.literal('unban'),
    reason: z.string().max(500).optional().default(''),
  }),
]);

const deleteUserSchema = z.object({
  reason: z.string().max(500).optional().default(''),
});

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
    return NextResponse.json({ success: false, message: 'Invalid user update action.' }, { status: 400 });
  }

  try {
    await ensureDbInitialized();
    const data = parsed.data;
    let res;

    if (data.action === 'reset_hwid') {
      res = await query<UserRecord>(
        `UPDATE users SET device_id = NULL
         WHERE id = $1 AND app_id = $2
         RETURNING ${USER_COLS}`,
        [numericId, appId]
      );
    } else if (data.action === 'extend_time' || data.action === 'extend_days') {
      const amount = data.action === 'extend_days' ? data.days : data.amount;
      const unit = data.action === 'extend_days' ? 'days' : data.unit;
      const unitMs = unit === 'minutes' ? 60_000 : unit === 'hours' ? 3_600_000 : 86_400_000;
      const deltaMs = amount * unitMs;

      const cur = await query<{ id: number; expires_at: string | null }>(
        `SELECT id, expires_at FROM users WHERE id = $1 AND app_id = $2 LIMIT 1`,
        [numericId, appId]
      );
      if (cur.rows.length === 0) {
        return NextResponse.json({ success: false, message: 'User not found.' }, { status: 404 });
      }
      const existing = cur.rows[0].expires_at ? new Date(cur.rows[0].expires_at).getTime() : null;
      const base = existing !== null && existing > Date.now() ? existing : Date.now();
      const newExpiry = new Date(base + deltaMs).toISOString();

      res = await query<UserRecord>(
        `UPDATE users SET expires_at = $3
         WHERE id = $1 AND app_id = $2
         RETURNING ${USER_COLS}`,
        [numericId, appId, newExpiry]
      );
    } else if (data.action === 'set_lifetime') {
      res = await query<UserRecord>(
        `UPDATE users SET expires_at = NULL
         WHERE id = $1 AND app_id = $2
         RETURNING ${USER_COLS}`,
        [numericId, appId]
      );
    } else if (data.action === 'edit') {
      const sets: string[] = [];
      const values: unknown[] = [];
      let idx = 1;
      if (data.password) {
        const hash = await bcrypt.hash(data.password, 10);
        sets.push(`password_hash = $${idx++}`);
        values.push(hash);
      }
      if (data.subscription) {
        const cleanSub = data.subscription.trim();
        await query(
          `INSERT INTO subscriptions (app_id, name, level)
           VALUES ($1, $2, 1)
           ON CONFLICT (app_id, name) DO NOTHING`,
          [appId, cleanSub]
        );
        sets.push(`subscription = $${idx++}`);
        values.push(cleanSub);
      }
      if (sets.length === 0) {
        return NextResponse.json({ success: false, message: 'No changes provided.' }, { status: 400 });
      }
      values.push(numericId, appId);
      res = await query<UserRecord>(
        `UPDATE users SET ${sets.join(', ')}
         WHERE id = $${idx++} AND app_id = $${idx}
         RETURNING ${USER_COLS}`,
        values
      );
    } else if (data.action === 'ban') {
      const reason = data.reason.trim();
      if (!reason) {
        return NextResponse.json(
          { success: false, message: 'A ban reason is required when banning a user.' },
          { status: 400 }
        );
      }
      res = await query<UserRecord>(
        `UPDATE users SET is_banned = true, ban_reason = $3
         WHERE id = $1 AND app_id = $2
         RETURNING ${USER_COLS}`,
        [numericId, appId, reason]
      );
      if (res.rows[0]) {
        // Immediately kill active sessions for banned user
        await query(`DELETE FROM sessions WHERE app_id = $1 AND username = $2`, [
          appId,
          res.rows[0].username,
        ]);
        await logAuditEvent({
          app_id: appId,
          target_type: 'USER',
          target_value: res.rows[0].username,
          action: 'BAN',
          reason,
          performed_by: auth.session.username,
          metadata: {
            user_id: res.rows[0].id,
            subscription: res.rows[0].subscription,
            ip: res.rows[0].ip,
            device_id: res.rows[0].device_id,
          },
        });
      }
    } else {
      const reason = data.reason.trim();
      res = await query<UserRecord>(
        `UPDATE users SET is_banned = false, ban_reason = ''
         WHERE id = $1 AND app_id = $2
         RETURNING ${USER_COLS}`,
        [numericId, appId]
      );
      if (res.rows[0]) {
        await logAuditEvent({
          app_id: appId,
          target_type: 'USER',
          target_value: res.rows[0].username,
          action: 'UNBAN',
          reason: reason || 'Unbanned by administrator',
          performed_by: auth.session.username,
          metadata: { user_id: res.rows[0].id },
        });
      }
    }

    if (!res || res.rows.length === 0) {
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

  let reason = request.nextUrl.searchParams.get('reason')?.trim() ?? '';
  try {
    const raw = await request.text();
    if (raw) {
      const parsed = deleteUserSchema.safeParse(JSON.parse(raw));
      if (parsed.success && parsed.data.reason.trim()) {
        reason = parsed.data.reason.trim();
      }
    }
  } catch {
    // Allow empty body if reason was passed via query param
  }

  try {
    await ensureDbInitialized();
    const res = await query<UserRecord>(
      `DELETE FROM users WHERE id = $1 AND app_id = $2 RETURNING ${USER_COLS}`,
      [numericId, appId]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'User not found.' }, { status: 404 });
    }

    const deleted = res.rows[0];
    await Promise.all([
      query(`DELETE FROM sessions WHERE app_id = $1 AND username = $2`, [appId, deleted.username]),
      query(`DELETE FROM user_variables WHERE app_id = $1 AND username = $2`, [
        appId,
        deleted.username,
      ]),
    ]);

    await logAuditEvent({
      app_id: appId,
      target_type: 'USER',
      target_value: deleted.username,
      action: 'DELETE',
      reason: reason || 'Deleted by administrator',
      performed_by: auth.session.username,
      metadata: {
        user_id: deleted.id,
        subscription: deleted.subscription,
        license_key: deleted.license_key,
        device_id: deleted.device_id,
        ip: deleted.ip,
      },
    });

    return NextResponse.json({ success: true, message: 'User deleted.' });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
