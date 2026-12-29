import { z } from 'zod';
import {
  corsJson,
  corsOptionsResponse,
  formatIsoOrNull,
  getClientIp,
  isExpiredDate,
  logApiEvent,
  validateClientApp,
} from '@/lib/api-v1';
import { query } from '@/lib/db';
import type { LicenseRecord, UserRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const licenseSchema = z.object({
  app_id: z.string().min(1).max(128),
  app_secret: z.string().min(1).max(255),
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

  const parsed = licenseSchema.safeParse(body);
  if (!parsed.success) {
    return corsJson({ success: false, message: 'app_id, app_secret, and license_key are required' }, 400);
  }

  const { app_id, app_secret, license_key, device_id } = parsed.data;
  const cleanKey = license_key.trim();
  const cleanDevice = device_id.trim();

  const check = await validateClientApp(app_id, app_secret, 'LICENSE_LOGIN', ip, cleanKey, cleanDevice);
  if (check.error) return check.error;

  const app = check.app;

  if (app.hwid_lock && !cleanDevice) {
    await logApiEvent({
      app_id: app.app_id,
      action: 'LICENSE_LOGIN',
      username: cleanKey,
      ip,
      status: 'FAILED',
      message: 'Device ID missing',
    });
    return corsJson({ success: false, message: 'Device ID / HWID is required' }, 400);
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
      action: 'LICENSE_LOGIN',
      username: cleanKey,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: 'Invalid license key',
    });
    return corsJson({ success: false, message: 'Invalid license key' }, 401);
  }

  const license = licRes.rows[0];
  if (license.is_banned) {
    await logApiEvent({
      app_id: app.app_id,
      action: 'LICENSE_LOGIN',
      username: cleanKey,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: 'License key is banned',
    });
    return corsJson({ success: false, message: 'License key is banned' }, 403);
  }

  if (!license.is_used) {
    const expiresAt =
      license.duration_days === 0
        ? null
        : new Date(Date.now() + license.duration_days * 24 * 60 * 60 * 1000).toISOString();

    const boundDevice = app.hwid_lock ? cleanDevice : null;

    await query(
      `UPDATE licenses SET is_used = true, used_by = $1 WHERE id = $2`,
      [cleanKey, license.id]
    );

    await query(
      `INSERT INTO users (app_id, username, password_hash, license_key, device_id, expires_at, last_login)
       VALUES ($1, $2, NULL, $3, $4, $5, NOW())
       ON CONFLICT (app_id, username) DO UPDATE SET last_login = NOW(), device_id = COALESCE(users.device_id, EXCLUDED.device_id)`,
      [app.app_id, cleanKey, cleanKey, boundDevice, expiresAt]
    );

    await logApiEvent({
      app_id: app.app_id,
      action: 'LICENSE_LOGIN',
      username: cleanKey,
      device_id: cleanDevice,
      ip,
      status: 'SUCCESS',
      message:
        license.duration_days === 0
          ? 'Key activated (Lifetime)'
          : `Key activated (${license.duration_days}d)`,
    });

    return corsJson({
      success: true,
      message: 'License valid',
      user: {
        username: cleanKey,
        expires_at: formatIsoOrNull(expiresAt),
        is_lifetime: expiresAt === null,
        device_id: boundDevice,
      },
    });
  }

  // Already used: look up linked user
  const userRes = await query<UserRecord>(
    `SELECT id, app_id, username, license_key, device_id, expires_at, is_banned, ban_reason, last_login, created_at
     FROM users
     WHERE app_id = $1 AND license_key = $2
     LIMIT 1`,
    [app.app_id, cleanKey]
  );

  if (userRes.rows.length === 0) {
    await logApiEvent({
      app_id: app.app_id,
      action: 'LICENSE_LOGIN',
      username: cleanKey,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: 'No user associated with this license key',
    });
    return corsJson({ success: false, message: 'No user associated with this license key' }, 404);
  }

  const user = userRes.rows[0];
  if (user.is_banned) {
    const reason = user.ban_reason?.trim() || 'Account banned by administrator';
    await logApiEvent({
      app_id: app.app_id,
      action: 'LICENSE_LOGIN',
      username: user.username,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: `Banned: ${reason}`,
    });
    return corsJson({ success: false, message: 'Account banned', ban_reason: reason }, 403);
  }

  if (isExpiredDate(user.expires_at)) {
    await logApiEvent({
      app_id: app.app_id,
      action: 'LICENSE_LOGIN',
      username: user.username,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: 'Subscription expired',
    });
    return corsJson({ success: false, message: 'Subscription expired' }, 403);
  }

  let effectiveDeviceId = user.device_id;
  if (app.hwid_lock) {
    if (!user.device_id) {
      effectiveDeviceId = cleanDevice;
      await query(`UPDATE users SET device_id = $1, last_login = NOW() WHERE id = $2`, [
        cleanDevice,
        user.id,
      ]);
    } else if (user.device_id !== cleanDevice) {
      await logApiEvent({
        app_id: app.app_id,
        action: 'LICENSE_LOGIN',
        username: user.username,
        device_id: cleanDevice,
        ip,
        status: 'FAILED',
        message: 'Device ID / HWID mismatch',
      });
      return corsJson({ success: false, message: 'Device ID / HWID mismatch' }, 403);
    } else {
      await query(`UPDATE users SET last_login = NOW() WHERE id = $1`, [user.id]);
    }
  } else {
    await query(`UPDATE users SET last_login = NOW() WHERE id = $1`, [user.id]);
  }

  await logApiEvent({
    app_id: app.app_id,
    action: 'LICENSE_LOGIN',
    username: user.username,
    device_id: cleanDevice || effectiveDeviceId || '',
    ip,
    status: 'SUCCESS',
    message: 'License verified',
  });

  return corsJson({
    success: true,
    message: 'License valid',
    user: {
      username: user.username,
      expires_at: formatIsoOrNull(user.expires_at),
      is_lifetime: user.expires_at === null,
      device_id: effectiveDeviceId,
    },
  });
}
