import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import {
  ensureDbInitialized,
  getSafeDbErrorMessage,
  isDbNotConfiguredError,
  query,
} from '@/lib/db';
import type { AppVariableRecord, UserVariableRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const upsertAppVarSchema = z.object({
  var_id: z.string().trim().min(1).max(128),
  var_value: z.string().max(4000),
  authed_only: z.boolean().optional().default(true),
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
    const [appVarsRes, userVarsRes] = await Promise.all([
      query<AppVariableRecord>(
        `SELECT id, app_id, var_id, var_value, authed_only, created_at
         FROM app_variables
         WHERE app_id = $1
         ORDER BY var_id ASC`,
        [appId]
      ),
      search
        ? query<UserVariableRecord>(
            `SELECT id, app_id, username, var_name, var_value, updated_at
             FROM user_variables
             WHERE app_id = $1 AND (LOWER(username) LIKE $2 OR LOWER(var_name) LIKE $2 OR LOWER(var_value) LIKE $2)
             ORDER BY updated_at DESC
             LIMIT 300`,
            [appId, `%${search.toLowerCase()}%`]
          )
        : query<UserVariableRecord>(
            `SELECT id, app_id, username, var_name, var_value, updated_at
             FROM user_variables
             WHERE app_id = $1
             ORDER BY updated_at DESC
             LIMIT 300`,
            [appId]
          ),
    ]);

    return NextResponse.json({
      success: true,
      app_variables: appVarsRes.rows,
      user_variables: userVarsRes.rows,
    });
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

  const parsed = upsertAppVarSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: 'Variable ID and value are required.' },
      { status: 400 }
    );
  }

  try {
    await ensureDbInitialized();
    const res = await query<AppVariableRecord>(
      `INSERT INTO app_variables (app_id, var_id, var_value, authed_only)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (app_id, var_id)
       DO UPDATE SET var_value = EXCLUDED.var_value, authed_only = EXCLUDED.authed_only
       RETURNING id, app_id, var_id, var_value, authed_only, created_at`,
      [appId, parsed.data.var_id.trim(), parsed.data.var_value, parsed.data.authed_only]
    );

    return NextResponse.json({ success: true, variable: res.rows[0] }, { status: 201 });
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
  const kind = request.nextUrl.searchParams.get('kind') ?? 'app';
  const numericId = Number(request.nextUrl.searchParams.get('id'));
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ success: false, message: 'Invalid variable ID.' }, { status: 400 });
  }

  try {
    await ensureDbInitialized();
    const table = kind === 'user' ? 'user_variables' : 'app_variables';
    const res = await query<{ id: number }>(
      `DELETE FROM ${table} WHERE id = $1 AND app_id = $2 RETURNING id`,
      [numericId, appId]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Variable not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, message: 'Variable deleted.' });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
