import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import { generateAppSecret, validateDownloadUrl } from '@/lib/crypto';
import {
  ensureDbInitialized,
  getSafeDbErrorMessage,
  isDbNotConfiguredError,
  query,
} from '@/lib/db';
import type { AppRecord, AppStats } from '@/lib/types';

export const dynamic = 'force-dynamic';

const patchAppSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  platform: z.string().min(1).max(100).optional(),
  version: z.string().min(1).max(64).optional(),
  download_url: z.string().max(1000).optional(),
  is_active: z.boolean().optional(),
  hwid_lock: z.boolean().optional(),
  regenerate_secret: z.boolean().optional(),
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
    const appRes = await query<AppRecord>(
      `SELECT id, name, platform, app_id, app_secret, version, download_url, is_active, hwid_lock, created_at
       FROM apps WHERE app_id = $1 LIMIT 1`,
      [appId]
    );
    if (appRes.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Application not found.' }, { status: 404 });
    }

    const [usersAgg, keysAgg, logsAgg, recentLoginsRes] = await Promise.all([
      query<{ total_users: string; active_users: string }>(
        `SELECT
           COUNT(*)::text AS total_users,
           COUNT(*) FILTER (
             WHERE is_banned = false AND (expires_at IS NULL OR expires_at > NOW())
           )::text AS active_users
         FROM users WHERE app_id = $1`,
        [appId]
      ),
      query<{ total_keys: string; unused_keys: string }>(
        `SELECT
           COUNT(*)::text AS total_keys,
           COUNT(*) FILTER (WHERE is_used = false AND is_banned = false)::text AS unused_keys
         FROM licenses WHERE app_id = $1`,
        [appId]
      ),
      query<{ recent_logins: string }>(
        `SELECT COUNT(*)::text AS recent_logins
         FROM logs
         WHERE app_id = $1
           AND status = 'SUCCESS'
           AND action IN ('LOGIN', 'LICENSE_LOGIN', 'REGISTER')
           AND created_at >= NOW() - INTERVAL '7 days'`,
        [appId]
      ),
      query<{ day: string; count: string }>(
        `SELECT TO_CHAR(created_at, 'YYYY-MM-DD') AS day, COUNT(*)::text AS count
         FROM logs
         WHERE app_id = $1
           AND status = 'SUCCESS'
           AND action IN ('LOGIN', 'LICENSE_LOGIN', 'REGISTER')
           AND created_at >= NOW() - INTERVAL '7 days'
         GROUP BY TO_CHAR(created_at, 'YYYY-MM-DD')
         ORDER BY day ASC`,
        [appId]
      ),
    ]);

    const stats: AppStats = {
      total_users: Number(usersAgg.rows[0]?.total_users ?? 0),
      active_users: Number(usersAgg.rows[0]?.active_users ?? 0),
      unused_keys: Number(keysAgg.rows[0]?.unused_keys ?? 0),
      total_keys: Number(keysAgg.rows[0]?.total_keys ?? 0),
      recent_logins: Number(logsAgg.rows[0]?.recent_logins ?? 0),
    };

    const activity = recentLoginsRes.rows.map((r) => ({
      day: r.day,
      count: Number(r.count),
    }));

    return NextResponse.json({ success: true, app: appRes.rows[0], stats, activity });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}

export async function PATCH(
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

  const parsed = patchAppSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ success: false, message: 'Invalid update parameters.' }, { status: 400 });
  }

  const data = parsed.data;
  if (data.download_url !== undefined) {
    const check = validateDownloadUrl(data.download_url);
    if (!check.valid) {
      return NextResponse.json(
        { success: false, message: 'Download URL must start with http:// or https://.' },
        { status: 400 }
      );
    }
    data.download_url = check.value;
  }

  try {
    await ensureDbInitialized();
    const sets: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (data.name !== undefined) {
      sets.push(`name = $${idx++}`);
      values.push(data.name.trim());
    }
    if (data.platform !== undefined) {
      sets.push(`platform = $${idx++}`);
      values.push(data.platform.trim());
    }
    if (data.version !== undefined) {
      sets.push(`version = $${idx++}`);
      values.push(data.version.trim());
    }
    if (data.download_url !== undefined) {
      sets.push(`download_url = $${idx++}`);
      values.push(data.download_url);
    }
    if (data.is_active !== undefined) {
      sets.push(`is_active = $${idx++}`);
      values.push(data.is_active);
    }
    if (data.hwid_lock !== undefined) {
      sets.push(`hwid_lock = $${idx++}`);
      values.push(data.hwid_lock);
    }
    if (data.regenerate_secret) {
      sets.push(`app_secret = $${idx++}`);
      values.push(generateAppSecret());
    }

    if (sets.length === 0) {
      return NextResponse.json({ success: false, message: 'No changes provided.' }, { status: 400 });
    }

    values.push(appId);
    const res = await query<AppRecord>(
      `UPDATE apps SET ${sets.join(', ')}
       WHERE app_id = $${idx}
       RETURNING id, name, platform, app_id, app_secret, version, download_url, is_active, hwid_lock, created_at`,
      values
    );

    if (res.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Application not found.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, app: res.rows[0] });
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
    const res = await query<{ id: number }>(`DELETE FROM apps WHERE app_id = $1 RETURNING id`, [appId]);
    if (res.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Application not found.' }, { status: 404 });
    }
    await Promise.all([
      query(`DELETE FROM licenses WHERE app_id = $1`, [appId]),
      query(`DELETE FROM users WHERE app_id = $1`, [appId]),
      query(`DELETE FROM logs WHERE app_id = $1`, [appId]),
    ]);
    return NextResponse.json({ success: true, message: 'Application deleted.' });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
