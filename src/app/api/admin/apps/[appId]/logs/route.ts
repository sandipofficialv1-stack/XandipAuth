import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import {
  ensureDbInitialized,
  getSafeDbErrorMessage,
  isDbNotConfiguredError,
  query,
} from '@/lib/db';
import type { LogRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ appId: string }> }
) {
  const auth = await requireAdminApi(request, false);
  if (auth.error) return auth.error;

  const { appId } = await context.params;
  const statusFilter = request.nextUrl.searchParams.get('status') ?? 'all';
  const actionFilter = request.nextUrl.searchParams.get('action') ?? 'all';
  const search = request.nextUrl.searchParams.get('search')?.trim() ?? '';

  try {
    await ensureDbInitialized();
    const conditions: string[] = ['app_id = $1'];
    const params: unknown[] = [appId];
    let idx = 2;

    if (statusFilter === 'SUCCESS' || statusFilter === 'FAILED') {
      conditions.push(`status = $${idx}`);
      params.push(statusFilter);
      idx++;
    }

    if (actionFilter && actionFilter !== 'all') {
      conditions.push(`action = $${idx}`);
      params.push(actionFilter.toUpperCase());
      idx++;
    }

    if (search) {
      conditions.push(
        `(LOWER(username) LIKE $${idx} OR LOWER(action) LIKE $${idx} OR LOWER(message) LIKE $${idx} OR LOWER(ip) LIKE $${idx} OR LOWER(device_id) LIKE $${idx})`
      );
      params.push(`%${search.toLowerCase()}%`);
      idx++;
    }

    const res = await query<LogRecord>(
      `SELECT id, app_id, action, username, device_id, ip, status, message, created_at
       FROM logs
       WHERE ${conditions.join(' AND ')}
       ORDER BY created_at DESC
       LIMIT 250`,
      params
    );

    return NextResponse.json({ success: true, logs: res.rows });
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
  try {
    await ensureDbInitialized();
    await query(`DELETE FROM logs WHERE app_id = $1`, [appId]);
    return NextResponse.json({ success: true, message: 'Logs cleared.' });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
