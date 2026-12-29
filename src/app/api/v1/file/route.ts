import { z } from 'zod';
import {
  corsJson,
  corsOptionsResponse,
  getClientIp,
  requireValidSession,
  validateClientApp,
} from '@/lib/api-v1';
import { query } from '@/lib/db';
import type { FileRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const fileSchema = z.object({
  app_id: z.string().min(1).max(128),
  app_secret: z.string().min(1).max(255),
  sessionid: z.string().max(128).optional().default(''),
  file_id: z.string().min(1).max(128),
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

  const parsed = fileSchema.safeParse(body);
  if (!parsed.success) {
    return corsJson({ success: false, message: 'app_id, app_secret, and file_id are required' }, 400);
  }

  const { app_id, app_secret, sessionid, file_id } = parsed.data;
  const check = await validateClientApp(app_id, app_secret, 'FILE', ip);
  if (check.error) return check.error;

  const res = await query<FileRecord>(
    `SELECT id, app_id, file_id, file_name, file_url, authed_only
     FROM files
     WHERE app_id = $1 AND file_id = $2
     LIMIT 1`,
    [check.app.app_id, file_id.trim()]
  );

  if (res.rows.length === 0) {
    return corsJson({ success: false, message: 'File not found' }, 404);
  }

  const file = res.rows[0];
  if (file.authed_only) {
    const ses = await requireValidSession(check.app, sessionid, ip, 'FILE');
    if (ses.error) return ses.error;
  }

  return corsJson({
    success: true,
    file_id: file.file_id,
    file_name: file.file_name,
    file_url: file.file_url,
    message: 'File retrieved',
  });
}
