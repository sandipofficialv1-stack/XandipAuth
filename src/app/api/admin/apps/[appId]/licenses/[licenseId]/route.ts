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
import type { LicenseRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const LICENSE_COLS = `id, app_id, license_key, subscription, duration_days, duration_unit,
  max_uses, used_count, is_used, used_by, is_banned, ban_reason, note, created_at`;

const patchLicenseSchema = z.object({
  is_banned: z.boolean(),
  reason: z.string().max(500).optional().default(''),
});

const deleteLicenseSchema = z.object({
  reason: z.string().max(500).optional().default(''),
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

  const reason = parsed.data.reason.trim();
  if (parsed.data.is_banned && !reason) {
    return NextResponse.json(
      { success: false, message: 'A ban reason is required when banning a license key.' },
      { status: 400 }
    );
  }

  try {
    await ensureDbInitialized();
    const res = await query<LicenseRecord>(
      `UPDATE licenses
       SET is_banned = $1,
           ban_reason = CASE WHEN $1 = true THEN $4 ELSE '' END
       WHERE id = $2 AND app_id = $3
       RETURNING ${LICENSE_COLS}`,
      [parsed.data.is_banned, numericId, appId, reason]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'License key not found.' }, { status: 404 });
    }

    const updated = res.rows[0];
    await logAuditEvent({
      app_id: appId,
      target_type: 'LICENSE',
      target_value: updated.license_key,
      action: parsed.data.is_banned ? 'BAN' : 'UNBAN',
      reason: reason || (parsed.data.is_banned ? 'Banned by administrator' : 'Unbanned by administrator'),
      performed_by: auth.session.username,
      metadata: {
        license_id: updated.id,
        subscription: updated.subscription,
        used_by: updated.used_by,
      },
    });

    return NextResponse.json({ success: true, license: updated });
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

  let reason = request.nextUrl.searchParams.get('reason')?.trim() ?? '';
  try {
    const raw = await request.text();
    if (raw) {
      const parsed = deleteLicenseSchema.safeParse(JSON.parse(raw));
      if (parsed.success && parsed.data.reason.trim()) {
        reason = parsed.data.reason.trim();
      }
    }
  } catch {
    // Allow empty body if reason was provided via query param
  }

  try {
    await ensureDbInitialized();
    const res = await query<LicenseRecord>(
      `DELETE FROM licenses WHERE id = $1 AND app_id = $2 RETURNING ${LICENSE_COLS}`,
      [numericId, appId]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'License key not found.' }, { status: 404 });
    }

    const deleted = res.rows[0];
    await logAuditEvent({
      app_id: appId,
      target_type: 'LICENSE',
      target_value: deleted.license_key,
      action: 'DELETE',
      reason: reason || 'Deleted by administrator',
      performed_by: auth.session.username,
      metadata: {
        license_id: deleted.id,
        subscription: deleted.subscription,
        duration_days: deleted.duration_days,
        duration_unit: deleted.duration_unit,
        used_count: deleted.used_count,
        max_uses: deleted.max_uses,
        used_by: deleted.used_by,
        note: deleted.note,
      },
    });

    return NextResponse.json({ success: true, message: 'License key deleted.' });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
