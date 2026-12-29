import { z } from 'zod';
import {
  corsJson,
  corsOptionsResponse,
  getClientIp,
  requireValidSession,
  validateClientApp,
} from '@/lib/api-v1';
import { query } from '@/lib/db';
import type { AppVariableRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const varSchema = z.object({
  app_id: z.string().min(1).max(128),
  app_secret: z.string().min(1).max(255),
  sessionid: z.string().max(128).optional().default(''),
  var_id: z.string().min(1).max(128),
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

  const parsed = varSchema.safeParse(body);
  if (!parsed.success) {
    return corsJson({ success: false, message: 'app_id, app_secret, and var_id are required' }, 400);
  }

  const { app_id, app_secret, sessionid, var_id } = parsed.data;
  const check = await validateClientApp(app_id, app_secret, 'VAR', ip);
  if (check.error) return check.error;

  const varRes = await query<AppVariableRecord>(
    `SELECT id, app_id, var_id, var_value, authed_only
     FROM app_variables
     WHERE app_id = $1 AND var_id = $2
     LIMIT 1`,
    [check.app.app_id, var_id.trim()]
  );

  if (varRes.rows.length === 0) {
    return corsJson({ success: false, message: 'Variable not found' }, 404);
  }

  const variable = varRes.rows[0];
  if (variable.authed_only) {
    const ses = await requireValidSession(check.app, sessionid, ip, 'VAR');
    if (ses.error) return ses.error;
  }

  return corsJson({
    success: true,
    var_id: variable.var_id,
    message: variable.var_value,
    value: variable.var_value,
  });
}
