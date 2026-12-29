import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import { logAuditEvent } from '@/lib/api-v1';
import {
  ensureDbInitialized,
  getSafeDbErrorMessage,
  isDbNotConfiguredError,
  query,
} from '@/lib/db';
import type { BlacklistRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const createBlacklistSchema = z.object({
  type: z.enum(['IP', 'HWID']),
  value: z.string().trim().min(2).max(255),
  reason: z.string().trim().min(1).max(500),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ appId: string }> }
) {
  const auth = await requireAdminApi(request, false);
  if (auth.error) return auth.error;

  const { appId } = await context.params;
  try {
    await ensureDbInitialized();
    const res = await query<BlacklistRecord>(
      `SELECT id, app_id, type, value, reason, created_at
       FROM blacklists
       WHERE app_id = $1
       ORDER BY created_at DESC`,
      [appId]
    );
    return NextResponse.json({ success: true, blacklists: res.rows });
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

  const parsed = createBlacklistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: 'Type (IP/HWID), value, and reason are required.' },
      { status: 400 }
    );
  }

  try {
    await ensureDbInitialized();
    const dup = await query<{ id: number }>(
      `SELECT id FROM blacklists WHERE app_id = $1 AND type = $2 AND LOWER(value) = LOWER($3) LIMIT 1`,
      [appId, parsed.data.type, parsed.data.value]
    );
    if (dup.rows.length > 0) {
      return NextResponse.json(
        { success: false, message: `That ${parsed.data.type} is already blacklisted.` },
        { status: 409 }
      );
    }

    const res = await query<BlacklistRecord>(
      `INSERT INTO blacklists (app_id, type, value, reason)
       VALUES ($1, $2, $3, $4)
       RETURNING id, app_id, type, value, reason, created_at`,
      [appId, parsed.data.type, parsed.data.value.trim(), parsed.data.reason.trim()]
    );

    const entry = res.rows[0];
    // Revoke matching active sessions immediately
    if (entry.type === 'IP') {
      await query(`DELETE FROM sessions WHERE app_id = $1 AND LOWER(ip) = LOWER($2)`, [
        appId,
        entry.value,
      ]);
    } else {
      await query(`DELETE FROM sessions WHERE app_id = $1 AND LOWER(device_id) = LOWER($2)`, [
        appId,
        entry.value,
      ]);
    }

    await logAuditEvent({
      app_id: appId,
      target_type: 'BLACKLIST',
      target_value: `${entry.type}: ${entry.value}`,
      action: 'BAN',
      reason: entry.reason,
      performed_by: auth.session.username,
      metadata: { blacklist_id: entry.id, type: entry.type, value: entry.value },
    });

    return NextResponse.json({ success: true, entry }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ appId: string }> }
) {
  const auth = await requireAdminApi(request, true);
  if (auth.error) return auth.error;

  const { appId } = await context.params;
  const numericId = Number(request.nextUrl.searchParams.get('id'));
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ success: false, message: 'Invalid blacklist ID.' }, { status: 400 });
  }

  try {
    await ensureDbInitialized();
    const res = await query<BlacklistRecord>(
      `DELETE FROM blacklists WHERE id = $1 AND app_id = $2 RETURNING id, type, value, reason`,
      [numericId, appId]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Blacklist entry not found.' }, { status: 404 });
    }

    const removed = res.rows[0];
    await logAuditEvent({
      app_id: appId,
      target_type: 'BLACKLIST',
      target_value: `${removed.type}: ${removed.value}`,
      action: 'UNBAN',
      reason: 'Removed from blacklist by administrator',
      performed_by: auth.session.username,
      metadata: { blacklist_id: removed.id, original_reason: removed.reason },
    });

    return NextResponse.json({ success: true, message: 'Blacklist entry removed.' });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
