import { z } from 'zod';
import {
  corsJson,
  corsOptionsResponse,
  getClientIp,
  logApiEvent,
  validateClientApp,
} from '@/lib/api-v1';

export const dynamic = 'force-dynamic';

const initSchema = z.object({
  app_id: z.string().min(1).max(128),
  app_secret: z.string().min(1).max(255),
  version: z.string().max(64).optional().default(''),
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

  const parsed = initSchema.safeParse(body);
  if (!parsed.success) {
    return corsJson({ success: false, message: 'app_id and app_secret are required' }, 400);
  }

  const { app_id, app_secret, version } = parsed.data;
  const check = await validateClientApp(app_id, app_secret, 'INIT', ip);
  if (check.error) return check.error;

  const app = check.app;
  if (version.trim() !== app.version.trim()) {
    await logApiEvent({
      app_id: app.app_id,
      action: 'INIT',
      ip,
      status: 'FAILED',
      message: `Outdated client version (${version || 'empty'} vs ${app.version})`,
    });
    return corsJson(
      {
        success: false,
        code: 'OUTDATED',
        message: 'New update available',
        download_url: app.download_url,
        latest_version: app.version,
      },
      200
    );
  }

  await logApiEvent({
    app_id: app.app_id,
    action: 'INIT',
    ip,
    status: 'SUCCESS',
    message: `Initialized v${app.version}`,
  });

  return corsJson({
    success: true,
    message: 'Initialized',
    app_name: app.name,
    hwid_lock: app.hwid_lock,
  });
}
