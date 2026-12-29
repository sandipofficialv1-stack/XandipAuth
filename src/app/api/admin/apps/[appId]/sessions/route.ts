import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import {
  ensureDbInitialized,
  getSafeDbErrorMessage,
  isDbNotConfiguredError,
  query,
} from '@/lib/db';
import type { SessionRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ appId: string }> }
) {
  const auth = await requireAdminApi(request, false);
  if (auth.error) return auth.error;

  const { appId } = await context.params;
  try {
    await ensureDbInitialized();
    const res = await query<SessionRecord>(
      `SELECT id, app_id, session_id, username, device_id, ip, validated, expires_at, created_at
       FROM sessions
       WHERE app_id = $1
       ORDER BY created_at DESC
       LIMIT 300`,
      [appId]
    );
    return NextResponse.json({ success: true, sessions: res.rows });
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
  const mode = request.nextUrl.searchParams.get('mode');
  const idParam = request.nextUrl.searchParams.get('id');

  try {
    await ensureDbInitialized();
    if (mode === 'expired') {
      const del = await query(`DELETE FROM sessions WHERE app_id = $1 AND expires_at <= NOW()`, [
        appId,
      ]);
      return NextResponse.json({
        success: true,
        message: `Cleared ${del.rowCount ?? 0} expired session(s).`,
      });
    }

    const numericId = Number(idParam);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return NextResponse.json({ success: false, message: 'Invalid session ID.' }, { status: 400 });
    }

    const res = await query<{ id: number }>(
      `DELETE FROM sessions WHERE id = $1 AND app_id = $2 RETURNING id`,
      [numericId, appId]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Session not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, message: 'Session terminated.' });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
