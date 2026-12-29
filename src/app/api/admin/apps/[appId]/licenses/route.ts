import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import { logAuditEvent } from '@/lib/api-v1';
import { generateLicenseKey } from '@/lib/crypto';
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

const durationUnitSchema = z.enum(['minutes', 'hours', 'days', 'lifetime']);

const createLicenseSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('bulk'),
    quantity: z.number().int().min(1).max(100),
    duration_amount: z.number().int().min(0).max(525600),
    duration_unit: durationUnitSchema.default('days'),
    subscription: z.string().min(1).max(64).default('default'),
    max_uses: z.number().int().min(1).max(10000).default(1),
    prefix: z.string().max(20).optional().default(''),
    mask: z.string().max(64).optional().default(''),
    note: z.string().max(250).optional().default(''),
  }),
  z.object({
    mode: z.literal('custom'),
    license_key: z.string().trim().min(2).max(128),
    duration_amount: z.number().int().min(0).max(525600),
    duration_unit: durationUnitSchema.default('days'),
    subscription: z.string().min(1).max(64).default('default'),
    max_uses: z.number().int().min(1).max(10000).default(1),
    note: z.string().max(250).optional().default(''),
  }),
]);

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ appId: string }> }
) {
  const auth = await requireAdminApi(request, false);
  if (auth.error) return auth.error;

  const { appId } = await context.params;
  const search = request.nextUrl.searchParams.get('search')?.trim() ?? '';
  const filter = request.nextUrl.searchParams.get('filter') ?? 'all';

  try {
    await ensureDbInitialized();
    const conditions: string[] = ['app_id = $1'];
    const params: unknown[] = [appId];
    let idx = 2;

    if (filter === 'unused') {
      conditions.push('is_used = false AND is_banned = false');
    } else if (filter === 'used') {
      conditions.push('is_used = true AND is_banned = false');
    } else if (filter === 'banned') {
      conditions.push('is_banned = true');
    }

    if (search) {
      conditions.push(
        `(LOWER(license_key) LIKE $${idx} OR LOWER(COALESCE(used_by, '')) LIKE $${idx} OR LOWER(note) LIKE $${idx} OR LOWER(subscription) LIKE $${idx})`
      );
      params.push(`%${search.toLowerCase()}%`);
      idx++;
    }

    const res = await query<LicenseRecord>(
      `SELECT ${LICENSE_COLS}
       FROM licenses
       WHERE ${conditions.join(' AND ')}
       ORDER BY created_at DESC
       LIMIT 500`,
      params
    );

    return NextResponse.json({ success: true, licenses: res.rows });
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
  let rawBody: Record<string, unknown>;
  try {
    rawBody = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, message: 'Invalid JSON payload.' }, { status: 400 });
  }

  // Backward compatibility if legacy payload omits mode/duration_amount
  const normalizedBody = rawBody.mode
    ? rawBody
    : {
        mode: 'bulk',
        quantity: rawBody.quantity,
        duration_amount: rawBody.duration_amount ?? rawBody.duration_days ?? 0,
        duration_unit: rawBody.duration_unit ?? 'days',
        subscription: rawBody.subscription ?? 'default',
        max_uses: rawBody.max_uses ?? 1,
        prefix: rawBody.prefix ?? '',
        mask: rawBody.mask ?? '',
        note: rawBody.note ?? '',
      };

  const parsed = createLicenseSchema.safeParse(normalizedBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: 'Please check license generation parameters and try again.' },
      { status: 400 }
    );
  }

  try {
    await ensureDbInitialized();
    const appExists = await query<{ id: number }>(`SELECT id FROM apps WHERE app_id = $1 LIMIT 1`, [
      appId,
    ]);
    if (appExists.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Application not found.' }, { status: 404 });
    }

    const data = parsed.data;
    const cleanSub = data.subscription.trim() || 'default';
    const cleanNote = data.note.trim();
    const normalizedUnit = data.duration_amount === 0 ? 'lifetime' : data.duration_unit;
    const storedAmount = normalizedUnit === 'lifetime' ? 0 : data.duration_amount;

    // Ensure subscription exists (convenient auto-registration if admin selects a new tier)
    await query(
      `INSERT INTO subscriptions (app_id, name, level)
       VALUES ($1, $2, 1)
       ON CONFLICT (app_id, name) DO NOTHING`,
      [appId, cleanSub]
    );

    if (data.mode === 'custom') {
      const customKey = data.license_key.trim();
      const dup = await query<{ id: number }>(
        `SELECT id FROM licenses WHERE app_id = $1 AND license_key = $2 LIMIT 1`,
        [appId, customKey]
      );
      if (dup.rows.length > 0) {
        return NextResponse.json(
          { success: false, message: 'License key already exists!' },
          { status: 409 }
        );
      }

      const insertRes = await query<LicenseRecord>(
        `INSERT INTO licenses (app_id, license_key, subscription, duration_days, duration_unit, max_uses, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING ${LICENSE_COLS}`,
        [appId, customKey, cleanSub, storedAmount, normalizedUnit, data.max_uses, cleanNote]
      );

      await logAuditEvent({
        app_id: appId,
        target_type: 'LICENSE',
        target_value: customKey,
        action: 'CREATE_LICENSE',
        reason: cleanNote || 'Custom license key created',
        performed_by: auth.session.username,
        metadata: {
          mode: 'custom',
          subscription: cleanSub,
          duration_amount: storedAmount,
          duration_unit: normalizedUnit,
          max_uses: data.max_uses,
        },
      });

      return NextResponse.json(
        { success: true, licenses: insertRes.rows, count: insertRes.rows.length },
        { status: 201 }
      );
    }

    // Bulk generation mode (supports prefix or mask e.g. XANDIP-XXXX-XXXX)
    const generated = new Set<string>();
    let attempts = 0;
    const maxAttempts = data.quantity * 12;
    while (generated.size < data.quantity && attempts < maxAttempts) {
      generated.add(generateLicenseKey(data.prefix, data.mask));
      attempts++;
    }

    if (generated.size === 0) {
      return NextResponse.json(
        { success: false, message: 'Could not generate unique keys. Include X placeholders in your mask.' },
        { status: 400 }
      );
    }

    const keys = Array.from(generated);
    const created: LicenseRecord[] = [];
    for (const key of keys) {
      const insertRes = await query<LicenseRecord>(
        `INSERT INTO licenses (app_id, license_key, subscription, duration_days, duration_unit, max_uses, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (app_id, license_key) DO NOTHING
         RETURNING ${LICENSE_COLS}`,
        [appId, key, cleanSub, storedAmount, normalizedUnit, data.max_uses, cleanNote]
      );
      if (insertRes.rows[0]) {
        created.push(insertRes.rows[0]);
      }
    }

    await logAuditEvent({
      app_id: appId,
      target_type: 'LICENSE',
      target_value: `${created.length} key(s)`,
      action: 'CREATE_LICENSE',
      reason: cleanNote || `Bulk generated ${created.length} license key(s)`,
      performed_by: auth.session.username,
      metadata: {
        mode: 'bulk',
        requested: data.quantity,
        created: created.length,
        subscription: cleanSub,
        duration_amount: storedAmount,
        duration_unit: normalizedUnit,
        max_uses: data.max_uses,
        mask: data.mask || undefined,
        prefix: data.prefix || undefined,
        sample_keys: created.slice(0, 5).map((k) => k.license_key),
      },
    });

    return NextResponse.json({ success: true, licenses: created, count: created.length }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
