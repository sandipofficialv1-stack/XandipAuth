import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import {
  ensureDbInitialized,
  getSafeDbErrorMessage,
  isDbNotConfiguredError,
  query,
} from '@/lib/db';
import type { UserRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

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
        `(LOWER(username) LIKE $2 OR LOWER(COALESCE(license_key, '')) LIKE $2 OR LOWER(COALESCE(device_id, '')) LIKE $2)`
      );
      params.push(`%${search.toLowerCase()}%`);
    }

    const res = await query<UserRecord>(
      `SELECT id, app_id, username, license_key, device_id, expires_at, is_banned, ban_reason, last_login, created_at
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
