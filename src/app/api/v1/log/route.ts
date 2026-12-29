import { z } from 'zod';
import {
  corsJson,
  corsOptionsResponse,
  getClientIp,
  logApiEvent,
  validateClientApp,
} from '@/lib/api-v1';
import { query } from '@/lib/db';

export const dynamic = 'force-dynamic';

const logSchema = z.object({
  app_id: z.string().min(1).max(128),
  app_secret: z.string().min(1).max(255),
  sessionid: z.string().max(128).optional().default(''),
  message: z.string().min(1).max(1000),
  device_id: z.string().max(255).optional().default(''),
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

  const parsed = logSchema.safeParse(body);
  if (!parsed.success) {
    return corsJson({ success: false, message: 'app_id, app_secret, and message are required' }, 400);
  }

  const { app_id, app_secret, sessionid, message, device_id } = parsed.data;
  const check = await validateClientApp(app_id, app_secret, 'CLIENT_LOG', ip, '', device_id);
  if (check.error) return check.error;

  let username = '';
  if (sessionid.trim()) {
    const sesRes = await query<{ username: string | null }>(
      `SELECT username FROM sessions WHERE app_id = $1 AND session_id = $2 LIMIT 1`,
      [check.app.app_id, sessionid.trim()]
    );
    username = sesRes.rows[0]?.username ?? '';
  }

  await logApiEvent({
    app_id: check.app.app_id,
    action: 'CLIENT_LOG',
    username,
    device_id: device_id.trim(),
    ip,
    status: 'SUCCESS',
    message: message.trim(),
  });

  return corsJson({ success: true, message: 'Log recorded' });
}
