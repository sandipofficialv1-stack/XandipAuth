import { z } from 'zod';
import {
  corsJson,
  corsOptionsResponse,
  getClientIp,
  logApiEvent,
  requireValidSession,
  validateClientApp,
} from '@/lib/api-v1';
import { validateSafeOutboundUrl } from '@/lib/crypto';
import { query } from '@/lib/db';
import type { WebhookRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const webhookSchema = z.object({
  app_id: z.string().min(1).max(128),
  app_secret: z.string().min(1).max(255),
  sessionid: z.string().max(128).optional().default(''),
  web_id: z.string().min(1).max(128),
  params: z.record(z.string(), z.unknown()).optional().default({}),
});

export async function OPTIONS() {
  return corsOptionsResponse();
}

export async function POST(request: Request) {
  const ip = getClientIp(request);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return corsJson({ success: false, message: 'Invalid JSON body' }, 400);
  }

  const parsed = webhookSchema.safeParse(body);
  if (!parsed.success) {
    return corsJson({ success: false, message: 'app_id, app_secret, and web_id are required' }, 400);
  }

  const { app_id, app_secret, sessionid, web_id, params } = parsed.data;
  const check = await validateClientApp(app_id, app_secret, 'WEBHOOK', ip);
  if (check.error) return check.error;

  const res = await query<WebhookRecord>(
    `SELECT id, app_id, web_id, base_url, user_agent, authed_only
     FROM webhooks
     WHERE app_id = $1 AND web_id = $2
     LIMIT 1`,
    [check.app.app_id, web_id.trim()]
  );

  if (res.rows.length === 0) {
    return corsJson({ success: false, message: 'Webhook not found' }, 404);
  }

  const hook = res.rows[0];
  let actor = '';
  if (hook.authed_only) {
    const ses = await requireValidSession(check.app, sessionid, ip, 'WEBHOOK');
    if (ses.error) return ses.error;
    actor = ses.user.username;
  }

  const safeUrl = validateSafeOutboundUrl(hook.base_url);
  if (!safeUrl.valid || !safeUrl.value) {
    return corsJson(
      { success: false, message: safeUrl.reason || 'Webhook target URL is blocked.' },
      400
    );
  }

  try {
    const upstream = await fetch(safeUrl.value, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': hook.user_agent || 'XandipAuth/1.0',
      },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(8000),
    });
    const text = (await upstream.text()).slice(0, 4000);

    await logApiEvent({
      app_id: check.app.app_id,
      action: 'WEBHOOK',
      username: actor,
      ip,
      status: upstream.ok ? 'SUCCESS' : 'FAILED',
      message: `Webhook ${hook.web_id} -> HTTP ${upstream.status}`,
    });

    return corsJson({
      success: upstream.ok,
      status: upstream.status,
      response: text,
      message: upstream.ok ? 'Webhook executed' : 'Webhook returned error status',
    });
  } catch {
    await logApiEvent({
      app_id: check.app.app_id,
      action: 'WEBHOOK',
      username: actor,
      ip,
      status: 'FAILED',
      message: `Webhook ${hook.web_id} request failed`,
    });
    return corsJson({ success: false, message: 'Webhook upstream request failed' }, 502);
  }
}
