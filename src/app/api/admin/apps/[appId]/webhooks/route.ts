import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import { validateSafeOutboundUrl } from '@/lib/crypto';
import {
  ensureDbInitialized,
  getSafeDbErrorMessage,
  isDbNotConfiguredError,
  query,
} from '@/lib/db';
import type { WebhookRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const createWebhookSchema = z.object({
  web_id: z.string().trim().min(1).max(128),
  base_url: z.string().trim().min(1).max(2000),
  user_agent: z.string().trim().max(255).optional().default('XandipAuth/1.0'),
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
    const res = await query<WebhookRecord>(
      `SELECT id, app_id, web_id, base_url, user_agent, authed_only, created_at
       FROM webhooks
       WHERE app_id = $1
       ORDER BY created_at DESC`,
      [appId]
    );
    return NextResponse.json({ success: true, webhooks: res.rows });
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

  const parsed = createWebhookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: 'Webhook ID and valid base URL are required.' },
      { status: 400 }
    );
  }

  const urlCheck = validateSafeOutboundUrl(parsed.data.base_url);
  if (!urlCheck.valid || !urlCheck.value) {
    return NextResponse.json(
      { success: false, message: urlCheck.reason || 'Invalid outbound webhook URL.' },
      { status: 400 }
    );
  }

  try {
    await ensureDbInitialized();
    const res = await query<WebhookRecord>(
      `INSERT INTO webhooks (app_id, web_id, base_url, user_agent, authed_only)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (app_id, web_id)
       DO UPDATE SET base_url = EXCLUDED.base_url, user_agent = EXCLUDED.user_agent, authed_only = EXCLUDED.authed_only
       RETURNING id, app_id, web_id, base_url, user_agent, authed_only, created_at`,
      [
        appId,
        parsed.data.web_id.trim(),
        urlCheck.value,
        parsed.data.user_agent.trim() || 'XandipAuth/1.0',
        parsed.data.authed_only,
      ]
    );
    return NextResponse.json({ success: true, webhook: res.rows[0] }, { status: 201 });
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
    return NextResponse.json({ success: false, message: 'Invalid webhook ID.' }, { status: 400 });
  }

  try {
    await ensureDbInitialized();
    const res = await query<{ id: number }>(
      `DELETE FROM webhooks WHERE id = $1 AND app_id = $2 RETURNING id`,
      [numericId, appId]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Webhook not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, message: 'Webhook removed.' });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: getSafeDbErrorMessage(err) },
      { status: isDbNotConfiguredError(err) ? 503 : 500 }
    );
  }
}
