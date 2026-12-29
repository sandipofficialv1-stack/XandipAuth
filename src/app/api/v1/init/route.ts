import { z } from 'zod';
import {
  corsJson,
  corsOptionsResponse,
  createAppSession,
  getClientIp,
  logApiEvent,
  validateClientApp,
} from '@/lib/api-v1';
import { query } from '@/lib/db';
import { safeCompare } from '@/lib/crypto';

export const dynamic = 'force-dynamic';

const initSchema = z.object({
  app_id: z.string().min(1).max(128),
  app_secret: z.string().min(1).max(255),
  version: z.string().max(64).optional().default(''),
  hash: z.string().max(256).optional().default(''),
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

  const { app_id, app_secret, version, hash } = parsed.data;
  const check = await validateClientApp(app_id, app_secret, 'INIT', ip);
  if (check.error) return check.error;

  const app = check.app;

  // Optional binary hash check
  if (app.hash_check && app.app_hash.trim()) {
    const providedHash = hash.trim();
    if (!providedHash || !safeCompare(providedHash.toLowerCase(), app.app_hash.trim().toLowerCase())) {
      await logApiEvent({
        app_id: app.app_id,
        action: 'INIT',
        ip,
        status: 'FAILED',
        message: 'Application hash mismatch',
      });
      return corsJson(
        {
          success: false,
          code: 'INVALID_HASH',
          message: 'Application integrity hash verification failed',
        },
        403
      );
    }
  }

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

  const [session, counts] = await Promise.all([
    createAppSession({ app, ip, validated: false }),
    query<{ num_users: string; num_keys: string }>(
      `SELECT
         (SELECT COUNT(*)::text FROM users WHERE app_id = $1) AS num_users,
         (SELECT COUNT(*)::text FROM licenses WHERE app_id = $1) AS num_keys`,
      [app.app_id]
    ),
  ]);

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
    sessionid: session.session_id,
    app_name: app.name,
    hwid_lock: app.hwid_lock,
    appinfo: {
      name: app.name,
      version: app.version,
      numUsers: Number(counts.rows[0]?.num_users ?? 0),
      numKeys: Number(counts.rows[0]?.num_keys ?? 0),
      hwid_lock: app.hwid_lock,
    },
  });
}
