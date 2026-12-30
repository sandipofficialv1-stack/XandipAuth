import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import {
  ensureDbInitialized,
  getSafeDbErrorMessage,
  isDbNotConfiguredError,
  query,
} from '@/lib/db';
import type { AppHashRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const addHashSchema = z.object({
  hash_value: z
    .string()
    .trim()
    .min(8, 'Hash value must be at least 8 characters (MD5, SHA-1, or SHA-256).')
    .max(255)
    .regex(/^[a-fA-F0-9:_-]+$/, 'Hash must contain only hexadecimal characters (optional colons, dashes, or underscores).'),
  label: z.string().trim().max(160).optional().default(''),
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
    const res = await query<AppHashRecord>(
      `SELECT id, app_id, hash_value, label, created_at
       FROM app_hashes
       WHERE app_id = $1
       ORDER BY created_at DESC`,
      [appId]
    );
    return NextResponse.json({ success: true, hashes: res.rows });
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

  const parsed = addHashSchema.safeParse(body);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message || 'Please provide a valid MD5/SHA-256 hex hash.';
    return NextResponse.json({ success: false, message: msg }, { status: 400 });
  }

  try {
    await ensureDbInitialized();
    const appExists = await query<{ id: number }>(`SELECT id FROM apps WHERE app_id = $1 LIMIT 1`, [
      appId,
    ]);
    if (appExists.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Application not found.' }, { status: 404 });
    }

    const normalizedHash = parsed.data.hash_value.trim().toLowerCase();
    const dup = await query<{ id: number }>(
      `SELECT id FROM app_hashes WHERE app_id = $1 AND LOWER(hash_value) = $2 LIMIT 1`,
      [appId, normalizedHash]
    );
    if (dup.rows.length > 0) {
      return NextResponse.json(
        { success: false, message: 'This hash is already in the approved list.' },
        { status: 409 }
      );
    }

    const res = await query<AppHashRecord>(
      `INSERT INTO app_hashes (app_id, hash_value, label)
       VALUES ($1, $2, $3)
       RETURNING id, app_id, hash_value, label, created_at`,
      [appId, normalizedHash, parsed.data.label.trim()]
    );

    return NextResponse.json({ success: true, hash: res.rows[0] }, { status: 201 });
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
    return NextResponse.json({ success: false, message: 'Invalid hash ID.' }, { status: 400 });
  }

  try {
    await ensureDbInitialized();
    const res = await query<{ id: number }>(
      `DELETE FROM app_hashes WHERE id = $1 AND app_id = $2 RETURNING id`,
      [numericId, appId]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Approved hash not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, message: 'Approved hash removed.' });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
