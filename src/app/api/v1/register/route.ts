import bcrypt from 'bcryptjs';
import { z } from 'zod';
import {
  corsJson,
  corsOptionsResponse,
  formatIsoOrNull,
  getClientIp,
  logApiEvent,
  validateClientApp,
} from '@/lib/api-v1';
import { query } from '@/lib/db';
import type { LicenseRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const registerSchema = z.object({
  app_id: z.string().min(1).max(128),
  app_secret: z.string().min(1).max(255),
  username: z.string().min(3).max(64),
  password: z.string().min(4).max(128),
  license_key: z.string().min(1).max(255),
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

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return corsJson(
      {
        success: false,
        message: 'Provide app_id, app_secret, username (min 3 chars), password (min 4 chars), and license_key',
      },
      400
    );
  }

  const { app_id, app_secret, username, password, license_key, device_id } = parsed.data;
  const cleanUser = username.trim();
  const cleanKey = license_key.trim();
  const cleanDevice = device_id.trim();

  const check = await validateClientApp(app_id, app_secret, 'REGISTER', ip, cleanUser, cleanDevice);
  if (check.error) return check.error;

  const app = check.app;

  if (app.hwid_lock && !cleanDevice) {
    const msg = 'Device ID / HWID is required';
    await logApiEvent({
      app_id: app.app_id,
      action: 'REGISTER',
      username: cleanUser,
      ip,
      status: 'FAILED',
      message: msg,
    });
    return corsJson({ success: false, message: msg }, 400);
  }

  const licRes = await query<LicenseRecord>(
    `SELECT id, app_id, license_key, duration_days, is_used, used_by, is_banned
     FROM licenses
     WHERE app_id = $1 AND license_key = $2
     LIMIT 1`,
    [app.app_id, cleanKey]
  );

  if (licRes.rows.length === 0) {
    await logApiEvent({
      app_id: app.app_id,
      action: 'REGISTER',
      username: cleanUser,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: 'Invalid license key',
    });
    return corsJson({ success: false, message: 'Invalid license key' }, 400);
  }

  const license = licRes.rows[0];
  if (license.is_banned) {
    await logApiEvent({
      app_id: app.app_id,
      action: 'REGISTER',
      username: cleanUser,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: 'License key is banned',
    });
    return corsJson({ success: false, message: 'License key is banned' }, 403);
  }

  if (license.is_used) {
    await logApiEvent({
      app_id: app.app_id,
      action: 'REGISTER',
      username: cleanUser,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: 'License key has already been used',
    });
    return corsJson({ success: false, message: 'License key has already been used' }, 409);
  }

  const existingUser = await query<{ id: number }>(
    `SELECT id FROM users WHERE app_id = $1 AND username = $2 LIMIT 1`,
    [app.app_id, cleanUser]
  );
  if (existingUser.rows.length > 0) {
    await logApiEvent({
      app_id: app.app_id,
      action: 'REGISTER',
      username: cleanUser,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: 'Username already exists',
    });
    return corsJson({ success: false, message: 'Username already exists' }, 409);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const expiresAt =
    license.duration_days === 0
      ? null
      : new Date(Date.now() + license.duration_days * 24 * 60 * 60 * 1000).toISOString();

  const claimRes = await query<{ id: number }>(
    `UPDATE licenses SET is_used = true, used_by = $1 WHERE id = $2 AND is_used = false RETURNING id`,
    [cleanUser, license.id]
  );
  if (claimRes.rows.length === 0) {
    await logApiEvent({
      app_id: app.app_id,
      action: 'REGISTER',
      username: cleanUser,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: 'License key has already been used',
    });
    return corsJson({ success: false, message: 'License key has already been used' }, 409);
  }

  await query(
    `INSERT INTO users (app_id, username, password_hash, license_key, device_id, expires_at, last_login)
     VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
    [app.app_id, cleanUser, passwordHash, cleanKey, app.hwid_lock ? cleanDevice : null, expiresAt]
  );

  await logApiEvent({
    app_id: app.app_id,
    action: 'REGISTER',
    username: cleanUser,
    device_id: cleanDevice,
    ip,
    status: 'SUCCESS',
    message: license.duration_days === 0 ? 'Registered (Lifetime)' : `Registered (${license.duration_days}d)`,
  });

  return corsJson({
    success: true,
    message: 'Registered successfully',
    user: {
      username: cleanUser,
      expires_at: formatIsoOrNull(expiresAt),
      is_lifetime: expiresAt === null,
    },
  });
}
