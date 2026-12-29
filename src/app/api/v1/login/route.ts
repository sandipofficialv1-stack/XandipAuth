import bcrypt from 'bcryptjs';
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
import type { UserRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const loginSchema = z.object({
  app_id: z.string().min(1).max(128),
  app_secret: z.string().min(1).max(255),
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(128),
  device_id: z.string().max(255).optional().default(''),
});

interface DbUserWithPassword extends UserRecord {
  password_hash: string | null;
}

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

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return corsJson({ success: false, message: 'app_id, app_secret, username, and password are required' }, 400);
  }

  const { app_id, app_secret, username, password, device_id } = parsed.data;
  const cleanUser = username.trim();
  const cleanDevice = device_id.trim();

  const check = await validateClientApp(app_id, app_secret, 'LOGIN', ip, cleanUser, cleanDevice);
  if (check.error) return check.error;

  const app = check.app;

  const userRes = await query<DbUserWithPassword>(
    `SELECT id, app_id, username, password_hash, license_key, device_id, expires_at, is_banned, ban_reason, last_login, created_at
     FROM users
     WHERE app_id = $1 AND username = $2
     LIMIT 1`,
    [app.app_id, cleanUser]
  );

  if (userRes.rows.length === 0) {
    await logApiEvent({
      app_id: app.app_id,
      action: 'LOGIN',
      username: cleanUser,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: 'User not found',
    });
    return corsJson({ success: false, message: 'Invalid username or password' }, 401);
  }

  const user = userRes.rows[0];
  if (!user.password_hash) {
    await logApiEvent({
      app_id: app.app_id,
      action: 'LOGIN',
      username: cleanUser,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: 'Account uses license-only login',
    });
    return corsJson({ success: false, message: 'Use license key login for this account' }, 400);
  }

  const match = await bcrypt.compare(password, user.password_hash);
  if (!match) {
    await logApiEvent({
      app_id: app.app_id,
      action: 'LOGIN',
      username: cleanUser,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: 'Incorrect password',
    });
    return corsJson({ success: false, message: 'Invalid username or password' }, 401);
  }

  if (user.is_banned) {
    const reason = user.ban_reason?.trim() || 'Account banned by administrator';
    await logApiEvent({
      app_id: app.app_id,
      action: 'LOGIN',
      username: cleanUser,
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
      action: 'LOGIN',
      username: cleanUser,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: 'Subscription expired',
    });
    return corsJson({ success: false, message: 'Subscription expired' }, 403);
  }

  let effectiveDeviceId = user.device_id;
  if (app.hwid_lock) {
    if (!cleanDevice) {
      await logApiEvent({
        app_id: app.app_id,
        action: 'LOGIN',
        username: cleanUser,
        ip,
        status: 'FAILED',
        message: 'Device ID missing',
      });
      return corsJson({ success: false, message: 'Device ID / HWID is required' }, 400);
    }

    if (!user.device_id) {
      effectiveDeviceId = cleanDevice;
      await query(`UPDATE users SET device_id = $1, last_login = NOW() WHERE id = $2`, [
        cleanDevice,
        user.id,
      ]);
    } else if (user.device_id !== cleanDevice) {
      await logApiEvent({
        app_id: app.app_id,
        action: 'LOGIN',
        username: cleanUser,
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
    action: 'LOGIN',
    username: cleanUser,
    device_id: cleanDevice || effectiveDeviceId || '',
    ip,
    status: 'SUCCESS',
    message: 'Login successful',
  });

  return corsJson({
    success: true,
    message: 'Login successful',
    user: {
      username: user.username,
      expires_at: formatIsoOrNull(user.expires_at),
      is_lifetime: user.expires_at === null,
      device_id: effectiveDeviceId,
    },
  });
}
