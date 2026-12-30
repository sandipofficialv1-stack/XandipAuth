import { z } from 'zod';
import {
  buildKeyAuthUserInfo,
  corsJson,
  corsOptionsResponse,
  getClientIp,
  requireValidSession,
  signedCorsJson,
  validateClientApp,
} from '@/lib/api-v1';

export const dynamic = 'force-dynamic';

const checkSchema = z.object({
  app_id: z.string().min(1).max(128),
  app_secret: z.string().min(1).max(255),
  sessionid: z.string().min(1).max(128),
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

  const parsed = checkSchema.safeParse(body);
  if (!parsed.success) {
    return corsJson({ success: false, message: 'app_id, app_secret, and sessionid are required' }, 400);
  }

  const { app_id, app_secret, sessionid } = parsed.data;
  const check = await validateClientApp(app_id, app_secret, 'CHECK', ip);
  if (check.error) return check.error;

  const ses = await requireValidSession(check.app, sessionid, ip, 'CHECK');
  if (ses.error) {
    try {
      const errBody = (await ses.error.clone().json()) as Record<string, unknown>;
      return signedCorsJson(check.app, errBody, ses.error.status);
    } catch {
      return ses.error;
    }
  }

  return signedCorsJson(check.app, {
    success: true,
    message: 'Session is valid',
    sessionid: ses.session.session_id,
    expires_at: new Date(ses.session.expires_at).toISOString(),
    info: buildKeyAuthUserInfo(ses.user, ip),
  });
}
