import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi } from '@/lib/auth';
import {
  ensureDbInitialized,
  getSafeDbErrorMessage,
  isDbNotConfiguredError,
  query,
} from '@/lib/db';
import type { AuditLogRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ appId: string }> }
) {
  const auth = await requireAdminApi(request, false);
  if (auth.error) return auth.error;

  const { appId } = await context.params;
  const search = request.nextUrl.searchParams.get('search')?.trim() ?? '';
  const action = request.nextUrl.searchParams.get('action') ?? 'all';
  const targetType = request.nextUrl.searchParams.get('target_type') ?? 'all';
  const scope = request.nextUrl.searchParams.get('scope') ?? 'app';

  try {
    await ensureDbInitialized();
    const conditions: string[] = [];
    const params: unknown[] = [];
    let idx = 1;

    if (scope !== 'all') {
      conditions.push(`app_id = $${idx++}`);
      params.push(appId);
    }

    if (['BAN', 'UNBAN', 'DELETE', 'CREATE_USER', 'CREATE_LICENSE'].includes(action)) {
      conditions.push(`action = $${idx++}`);
      params.push(action);
    }

    if (['USER', 'LICENSE', 'APP', 'BLACKLIST'].includes(targetType)) {
      conditions.push(`target_type = $${idx++}`);
      params.push(targetType);
    }

    if (search) {
      conditions.push(
        `(LOWER(target_value) LIKE $${idx} OR LOWER(reason) LIKE $${idx} OR LOWER(performed_by) LIKE $${idx})`
      );
      params.push(`%${search.toLowerCase()}%`);
      idx++;
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await query<AuditLogRecord>(
      `SELECT id, app_id, target_type, target_value, action, reason, performed_by, metadata, created_at
       FROM audit_logs
       ${whereSql}
       ORDER BY created_at DESC
       LIMIT 300`,
      params
    );

    return NextResponse.json({ success: true, audit_logs: res.rows });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
