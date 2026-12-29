import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import { generateLicenseKey } from '@/lib/crypto';
import {
  ensureDbInitialized,
  getSafeDbErrorMessage,
  isDbNotConfiguredError,
  query,
} from '@/lib/db';
import type { LicenseRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const generateSchema = z.object({
  quantity: z.number().int().min(1).max(100),
  duration_days: z.number().int().min(0).max(36500),
  prefix: z.string().max(16).optional().default(''),
  note: z.string().max(250).optional().default(''),
});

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
        `(LOWER(license_key) LIKE $${idx} OR LOWER(COALESCE(used_by, '')) LIKE $${idx} OR LOWER(note) LIKE $${idx})`
      );
      params.push(`%${search.toLowerCase()}%`);
      idx++;
    }

    const res = await query<LicenseRecord>(
      `SELECT id, app_id, license_key, duration_days, is_used, used_by, is_banned, note, created_at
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
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, message: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = generateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: 'Quantity must be 1–100 and duration must be 0 or more days.' },
      { status: 400 }
    );
  }

  const { quantity, duration_days, prefix, note } = parsed.data;
  const cleanNote = note.trim();

  try {
    await ensureDbInitialized();
    const appExists = await query<{ id: number }>(`SELECT id FROM apps WHERE app_id = $1 LIMIT 1`, [
      appId,
    ]);
    if (appExists.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Application not found.' }, { status: 404 });
    }

    const generated = new Set<string>();
    while (generated.size < quantity) {
      generated.add(generateLicenseKey(prefix));
    }

    const keys = Array.from(generated);
    const created: LicenseRecord[] = [];
    for (const key of keys) {
      const insertRes = await query<LicenseRecord>(
        `INSERT INTO licenses (app_id, license_key, duration_days, note)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (app_id, license_key) DO NOTHING
         RETURNING id, app_id, license_key, duration_days, is_used, used_by, is_banned, note, created_at`,
        [appId, key, duration_days, cleanNote]
      );
      if (insertRes.rows[0]) {
        created.push(insertRes.rows[0]);
      }
    }

    return NextResponse.json({ success: true, licenses: created, count: created.length }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
