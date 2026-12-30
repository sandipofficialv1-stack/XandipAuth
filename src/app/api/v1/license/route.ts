import { z } from 'zod';
import {
  buildKeyAuthUserInfo,
  corsJson,
  corsOptionsResponse,
  getClientIp,
  isExpiredDate,
  logApiEvent,
  sendDiscordWebhookAsync,
  signedCorsJson,
  upgradeOrCreateSession,
  validateClientApp,
  verifyAppHash,
} from '@/lib/api-v1';
import { computeExpiryFromDuration } from '@/lib/crypto';
import { query } from '@/lib/db';
import type { LicenseRecord, UserRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const licenseSchema = z.object({
  app_id: z.string().min(1).max(128),
  app_secret: z.string().min(1).max(255),
  sessionid: z.string().max(128).optional().default(''),
  license_key: z.string().min(1).max(255),
  device_id: z.string().max(255).optional().default(''),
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

  const parsed = licenseSchema.safeParse(body);
  if (!parsed.success) {
    return corsJson(
      { success: false, message: 'app_id, app_secret, and license_key are required' },
      400
    );
  }

  const { app_id, app_secret, sessionid, license_key, device_id, hash } = parsed.data;
  const cleanKey = license_key.trim();
  const cleanDevice = device_id.trim();

  const check = await validateClientApp(
    app_id,
    app_secret,
    'LICENSE_LOGIN',
    ip,
    cleanKey,
    cleanDevice
  );
  if (check.error) return check.error;

  const app = check.app;

  // Multi-hash verification against app_hashes
  const hashError = await verifyAppHash(app, hash, 'LICENSE_LOGIN', ip, cleanKey, cleanDevice);
  if (hashError) return hashError;

  if (app.hwid_lock) {
    const minLen = Math.max(1, Number(app.min_hwid_length || 4));
    if (!cleanDevice || cleanDevice.length < minLen) {
      await logApiEvent({
        app_id: app.app_id,
        action: 'LICENSE_LOGIN',
        username: cleanKey,
        device_id: cleanDevice,
        ip,
        status: 'FAILED',
        message: `Device ID missing or shorter than ${minLen} chars`,
      });
      return signedCorsJson(
        app,
        { success: false, message: `Device ID / HWID is required (min ${minLen} characters)` },
        400
      );
    }
  }

  const licRes = await query<LicenseRecord>(
    `SELECT id, app_id, license_key, subscription, duration_days, duration_unit, max_uses, used_count, is_used, used_by, is_banned, ban_reason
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
    return signedCorsJson(app, { success: false, message: 'Invalid license key' }, 401);
  }

  const license = licRes.rows[0];
  if (license.is_banned) {
    const reason = license.ban_reason?.trim() || 'License key banned by administrator';
    await logApiEvent({
      app_id: app.app_id,
      action: 'BANNED',
      username: cleanKey,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: `Banned license key: ${reason}`,
    });
    return signedCorsJson(
      app,
      { success: false, code: 'KEY_BANNED', message: 'License key is banned', ban_reason: reason },
      403
    );
  }

  if (!license.is_used && license.used_count < Math.max(1, license.max_uses || 1)) {
    const unit = license.duration_days === 0 ? 'lifetime' : license.duration_unit || 'days';
    const expiresAt = computeExpiryFromDuration(license.duration_days, unit);
    const boundDevice = app.hwid_lock ? cleanDevice : null;

    await query(
      `UPDATE licenses
       SET used_count = used_count + 1,
           is_used = CASE WHEN used_count + 1 >= max_uses THEN true ELSE is_used END,
           used_by = CASE WHEN used_by IS NULL OR used_by = '' THEN $1 ELSE used_by END
       WHERE id = $2`,
      [cleanKey, license.id]
    );

    const userRes = await query<UserRecord>(
      `INSERT INTO users (app_id, username, password_hash, subscription, license_key, device_id, ip, expires_at, last_login)
       VALUES ($1, $2, NULL, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (app_id, username) DO UPDATE
         SET last_login = NOW(),
             ip = EXCLUDED.ip,
             device_id = COALESCE(users.device_id, EXCLUDED.device_id)
       RETURNING id, app_id, username, subscription, license_key, device_id, ip, expires_at, is_banned, ban_reason, last_login, created_at`,
      [app.app_id, cleanKey, license.subscription || 'default', cleanKey, boundDevice, ip, expiresAt]
    );

    const user = userRes.rows[0];
    const session = await upgradeOrCreateSession({
      app,
      existingSessionId: sessionid,
      username: user.username,
      device_id: cleanDevice,
      ip,
    });

    await logApiEvent({
      app_id: app.app_id,
      action: 'LICENSE_LOGIN',
      username: cleanKey,
      device_id: cleanDevice,
      ip,
      status: 'SUCCESS',
      message:
        unit === 'lifetime'
          ? `Key activated (${user.subscription} · Lifetime)`
          : `Key activated (${user.subscription} · ${license.duration_days} ${unit})`,
    });

    sendDiscordWebhookAsync(app.discord_webhook, {
      title: `${app.name} — License Activated`,
      description: `Key \`${cleanKey}\` activated.`,
      color: 0x10b981,
      fields: [
        { name: 'Subscription', value: user.subscription, inline: true },
        { name: 'IP', value: ip, inline: true },
      ],
    });

    const info = buildKeyAuthUserInfo(user, ip);
    return signedCorsJson(app, {
      success: true,
      message: 'License valid',
      sessionid: session.session_id,
      info,
      user: info,
    });
  }

  // Subsequent login on existing key
  const userRes = await query<UserRecord>(
    `SELECT id, app_id, username, subscription, license_key, device_id, ip, expires_at, is_banned, ban_reason, last_login, created_at
     FROM users
     WHERE app_id = $1 AND license_key = $2
     LIMIT 1`,
    [app.app_id, cleanKey]
  );

  if (userRes.rows.length === 0) {
    return signedCorsJson(
      app,
      { success: false, message: 'No user associated with this license key' },
      404
    );
  }

  const user = userRes.rows[0];
  if (user.is_banned) {
    const reason = user.ban_reason?.trim() || 'Account banned by administrator';
    await logApiEvent({
      app_id: app.app_id,
      action: 'BANNED',
      username: user.username,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: `Banned user login: ${reason}`,
    });
    return signedCorsJson(
      app,
      { success: false, code: 'BANNED', message: 'Account banned', ban_reason: reason },
      403
    );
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
    return signedCorsJson(app, { success: false, code: 'EXPIRED', message: 'Subscription expired' }, 403);
  }

  let effectiveDeviceId = user.device_id;
  if (app.hwid_lock) {
    if (!user.device_id) {
      effectiveDeviceId = cleanDevice;
      await query(`UPDATE users SET device_id = $1, ip = $2, last_login = NOW() WHERE id = $3`, [
        cleanDevice,
        ip,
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
      return signedCorsJson(
        app,
        { success: false, code: 'HWID_MISMATCH', message: 'Device ID / HWID mismatch' },
        403
      );
    } else {
      await query(`UPDATE users SET ip = $1, last_login = NOW() WHERE id = $2`, [ip, user.id]);
    }
  } else {
    await query(`UPDATE users SET ip = $1, last_login = NOW() WHERE id = $2`, [ip, user.id]);
  }

  const session = await upgradeOrCreateSession({
    app,
    existingSessionId: sessionid,
    username: user.username,
    device_id: cleanDevice || effectiveDeviceId || '',
    ip,
  });

  await logApiEvent({
    app_id: app.app_id,
    action: 'LICENSE_LOGIN',
    username: user.username,
    device_id: cleanDevice || effectiveDeviceId || '',
    ip,
    status: 'SUCCESS',
    message: 'License verified',
  });

  const info = buildKeyAuthUserInfo({ ...user, device_id: effectiveDeviceId, ip }, ip);
  return signedCorsJson(app, {
    success: true,
    message: 'License valid',
    sessionid: session.session_id,
    info,
    user: info,
  });
}
