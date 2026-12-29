import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import {
  ensureDbInitialized,
  getSafeDbErrorMessage,
  isDbNotConfiguredError,
  query,
} from '@/lib/db';
import type { SubscriptionRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const createSubSchema = z.object({
  name: z.string().trim().min(1).max(64),
  level: z.number().int().min(1).max(1000).default(1),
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
    const res = await query<SubscriptionRecord>(
      `SELECT id, app_id, name, level, created_at
       FROM subscriptions
       WHERE app_id = $1
       ORDER BY level ASC, name ASC`,
      [appId]
    );
    return NextResponse.json({ success: true, subscriptions: res.rows });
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

  const parsed = createSubSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: 'Subscription name and valid level (1–1000) are required.' },
      { status: 400 }
    );
  }

  try {
    await ensureDbInitialized();
    const cleanName = parsed.data.name.trim();
    const dup = await query<{ id: number }>(
      `SELECT id FROM subscriptions WHERE app_id = $1 AND LOWER(name) = LOWER($2) LIMIT 1`,
      [appId, cleanName]
    );
    if (dup.rows.length > 0) {
      return NextResponse.json(
        { success: false, message: 'Subscription tier already exists.' },
        { status: 409 }
      );
    }

    const res = await query<SubscriptionRecord>(
      `INSERT INTO subscriptions (app_id, name, level)
       VALUES ($1, $2, $3)
       RETURNING id, app_id, name, level, created_at`,
      [appId, cleanName, parsed.data.level]
    );

    return NextResponse.json({ success: true, subscription: res.rows[0] }, { status: 201 });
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
    return NextResponse.json({ success: false, message: 'Invalid subscription ID.' }, { status: 400 });
  }

  try {
    await ensureDbInitialized();
    const existing = await query<SubscriptionRecord>(
      `SELECT id, name FROM subscriptions WHERE id = $1 AND app_id = $2 LIMIT 1`,
      [numericId, appId]
    );
    if (existing.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Subscription not found.' }, { status: 404 });
    }
    if (existing.rows[0].name.toLowerCase() === 'default') {
      return NextResponse.json(
        { success: false, message: 'The default subscription tier cannot be deleted.' },
        { status: 400 }
      );
    }

    await query(`DELETE FROM subscriptions WHERE id = $1 AND app_id = $2`, [numericId, appId]);
    return NextResponse.json({ success: true, message: 'Subscription deleted.' });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
