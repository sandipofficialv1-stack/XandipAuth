import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import {
  ensureDbInitialized,
  getSafeDbErrorMessage,
  isDbNotConfiguredError,
  query,
} from '@/lib/db';
import type { LicenseRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const patchLicenseSchema = z.object({
  is_banned: z.boolean(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ appId: string; licenseId: string }> }
) {
  const auth = await requireAdminApi(request, true);
  if (auth.error) return auth.error;

  const { appId, licenseId } = await context.params;
  const numericId = Number(licenseId);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ success: false, message: 'Invalid license ID.' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, message: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = patchLicenseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ success: false, message: 'Invalid request body.' }, { status: 400 });
  }

  try {
    await ensureDbInitialized();
    const res = await query<LicenseRecord>(
      `UPDATE licenses SET is_banned = $1
       WHERE id = $2 AND app_id = $3
       RETURNING id, app_id, license_key, duration_days, is_used, used_by, is_banned, note, created_at`,
      [parsed.data.is_banned, numericId, appId]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'License key not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, license: res.rows[0] });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ appId: string; licenseId: string }> }
) {
  const auth = await requireAdminApi(request, true);
  if (auth.error) return auth.error;

  const { appId, licenseId } = await context.params;
  const numericId = Number(licenseId);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ success: false, message: 'Invalid license ID.' }, { status: 400 });
  }

  try {
    await ensureDbInitialized();
    const res = await query<{ id: number }>(
      `DELETE FROM licenses WHERE id = $1 AND app_id = $2 RETURNING id`,
      [numericId, appId]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'License key not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, message: 'License key deleted.' });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
