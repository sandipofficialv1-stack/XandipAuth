import { z } from 'zod';
import {
  corsJson,
  corsOptionsResponse,
  getClientIp,
  requireValidSession,
  validateClientApp,
} from '@/lib/api-v1';
import { query } from '@/lib/db';

export const dynamic = 'force-dynamic';

const getVarSchema = z.object({
  app_id: z.string().min(1).max(128),
  app_secret: z.string().min(1).max(255),
  sessionid: z.string().min(1).max(128),
  var_name: z.string().min(1).max(128),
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

  const parsed = getVarSchema.safeParse(body);
  if (!parsed.success) {
    return corsJson(
      { success: false, message: 'app_id, app_secret, sessionid, and var_name are required' },
      400
    );
  }

  const { app_id, app_secret, sessionid, var_name } = parsed.data;
  const check = await validateClientApp(app_id, app_secret, 'GETVAR', ip);
  if (check.error) return check.error;

  const ses = await requireValidSession(check.app, sessionid, ip, 'GETVAR');
  if (ses.error) return ses.error;

  const res = await query<{ var_value: string; updated_at: string }>(
    `SELECT var_value, updated_at
     FROM user_variables
     WHERE app_id = $1 AND username = $2 AND var_name = $3
     LIMIT 1`,
    [check.app.app_id, ses.user.username, var_name.trim()]
  );

  if (res.rows.length === 0) {
    return corsJson({ success: false, message: 'User variable not found' }, 404);
  }

  return corsJson({
    success: true,
    var_name: var_name.trim(),
    response: res.rows[0].var_value,
    value: res.rows[0].var_value,
    updated_at: new Date(res.rows[0].updated_at).toISOString(),
  });
}
