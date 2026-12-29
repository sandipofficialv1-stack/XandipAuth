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

const setVarSchema = z.object({
  app_id: z.string().min(1).max(128),
  app_secret: z.string().min(1).max(255),
  sessionid: z.string().min(1).max(128),
  var_name: z.string().min(1).max(128),
  var_value: z.string().max(4000),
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

  const parsed = setVarSchema.safeParse(body);
  if (!parsed.success) {
    return corsJson(
      { success: false, message: 'app_id, app_secret, sessionid, var_name, and var_value are required' },
      400
    );
  }

  const { app_id, app_secret, sessionid, var_name, var_value } = parsed.data;
  const check = await validateClientApp(app_id, app_secret, 'SETVAR', ip);
  if (check.error) return check.error;

  const ses = await requireValidSession(check.app, sessionid, ip, 'SETVAR');
  if (ses.error) return ses.error;

  await query(
    `INSERT INTO user_variables (app_id, username, var_name, var_value, updated_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (app_id, username, var_name)
     DO UPDATE SET var_value = EXCLUDED.var_value, updated_at = NOW()`,
    [check.app.app_id, ses.user.username, var_name.trim(), var_value]
  );

  return corsJson({
    success: true,
    message: 'User variable saved',
    var_name: var_name.trim(),
  });
}
