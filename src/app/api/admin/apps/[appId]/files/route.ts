import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import { validateDownloadUrl } from '@/lib/crypto';
import {
  ensureDbInitialized,
  getSafeDbErrorMessage,
  isDbNotConfiguredError,
  query,
} from '@/lib/db';
import type { FileRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const createFileSchema = z.object({
  file_id: z.string().trim().min(1).max(128),
  file_name: z.string().trim().min(1).max(255),
  file_url: z.string().trim().min(1).max(2000),
  authed_only: z.boolean().optional().default(true),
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
    const res = await query<FileRecord>(
      `SELECT id, app_id, file_id, file_name, file_url, authed_only, created_at
       FROM files
       WHERE app_id = $1
       ORDER BY created_at DESC`,
      [appId]
    );
    return NextResponse.json({ success: true, files: res.rows });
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

  const parsed = createFileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: 'File ID, name, and URL are required.' },
      { status: 400 }
    );
  }

  const urlCheck = validateDownloadUrl(parsed.data.file_url);
  if (!urlCheck.valid || !urlCheck.value) {
    return NextResponse.json(
      { success: false, message: 'File URL must start with http:// or https://.' },
      { status: 400 }
    );
  }

  try {
    await ensureDbInitialized();
    const res = await query<FileRecord>(
      `INSERT INTO files (app_id, file_id, file_name, file_url, authed_only)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (app_id, file_id)
       DO UPDATE SET file_name = EXCLUDED.file_name, file_url = EXCLUDED.file_url, authed_only = EXCLUDED.authed_only
       RETURNING id, app_id, file_id, file_name, file_url, authed_only, created_at`,
      [appId, parsed.data.file_id.trim(), parsed.data.file_name.trim(), urlCheck.value, parsed.data.authed_only]
    );
    return NextResponse.json({ success: true, file: res.rows[0] }, { status: 201 });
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
    return NextResponse.json({ success: false, message: 'Invalid file ID.' }, { status: 400 });
  }

  try {
    await ensureDbInitialized();
    const res = await query<{ id: number }>(
      `DELETE FROM files WHERE id = $1 AND app_id = $2 RETURNING id`,
      [numericId, appId]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'File record not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, message: 'File removed.' });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
