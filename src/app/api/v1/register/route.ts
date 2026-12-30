import bcrypt from 'bcryptjs';
import { z } from 'zod';
import {
  buildKeyAuthUserInfo,
  corsJson,
  corsOptionsResponse,
  getClientIp,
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

const registerSchema = z.object({
  app_id: z.string().min(1).max(128),
  app_secret: z.string().min(1).max(255),
  sessionid: z.string().max(128).optional().default(''),
  username: z.string().min(3).max(64),
  password: z.string().min(4).max(128),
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

  const { app_id, app_secret, sessionid, username, password, license_key, device_id, hash } =
    parsed.data;
  const cleanUser = username.trim();
  const cleanKey = license_key.trim();
  const cleanDevice = device_id.trim();

  const check = await validateClientApp(app_id, app_secret, 'REGISTER', ip, cleanUser, cleanDevice);
  if (check.error) return check.error;

  const app = check.app;

  // Multi-hash verification against app_hashes
  const hashError = await verifyAppHash(app, hash, 'REGISTER', ip, cleanUser, cleanDevice);
  if (hashError) return hashError;

  if (app.hwid_lock) {
    const minLen = Math.max(1, Number(app.min_hwid_length || 4));
    if (!cleanDevice || cleanDevice.length < minLen) {
      const msg = `Device ID / HWID is required (minimum ${minLen} characters)`;
      await logApiEvent({
        app_id: app.app_id,
        action: 'REGISTER',
        username: cleanUser,
        device_id: cleanDevice,
        ip,
        status: 'FAILED',
        message: msg,
      });
      return signedCorsJson(app, { success: false, message: msg }, 400);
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
      action: 'REGISTER',
      username: cleanUser,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: 'Invalid license key',
    });
    return signedCorsJson(app, { success: false, message: 'Invalid license key' }, 400);
  }

  const license = licRes.rows[0];
  if (license.is_banned) {
    const reason = license.ban_reason?.trim() || 'License key banned by administrator';
    await logApiEvent({
      app_id: app.app_id,
      action: 'BANNED',
      username: cleanUser,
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

  const maxUses = Math.max(1, Number(license.max_uses || 1));
  if (license.used_count >= maxUses || (maxUses === 1 && license.is_used)) {
    await logApiEvent({
      app_id: app.app_id,
      action: 'REGISTER',
      username: cleanUser,
      device_id: cleanDevice,
      ip,
      status: 'FAILED',
      message: 'License key has reached max uses',
    });
    return signedCorsJson(app, { success: false, message: 'License key has already been used' }, 409);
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
    return signedCorsJson(app, { success: false, message: 'Username already exists' }, 409);
  }

  const claimRes = await query<{ id: number }>(
    `UPDATE licenses
     SET used_count = used_count + 1,
         is_used = CASE WHEN used_count + 1 >= max_uses THEN true ELSE is_used END,
         used_by = CASE WHEN used_by IS NULL OR used_by = '' THEN $1 ELSE used_by END
     WHERE id = $2 AND used_count < max_uses AND is_banned = false
     RETURNING id`,
    [cleanUser, license.id]
  );
  if (claimRes.rows.length === 0) {
    return signedCorsJson(
      app,
      { success: false, message: 'License key is no longer available' },
      409
    );
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const unit = license.duration_days === 0 ? 'lifetime' : license.duration_unit || 'days';
  const expiresAt = computeExpiryFromDuration(license.duration_days, unit);

  const insertUser = await query<UserRecord>(
    `INSERT INTO users (app_id, username, password_hash, subscription, license_key, device_id, ip, expires_at, last_login)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
     RETURNING id, app_id, username, subscription, license_key, device_id, ip, expires_at, is_banned, ban_reason, last_login, created_at`,
    [
      app.app_id,
      cleanUser,
      passwordHash,
      license.subscription || 'default',
      cleanKey,
      app.hwid_lock ? cleanDevice : null,
      ip,
      expiresAt,
    ]
  );

  const user = insertUser.rows[0];
  const session = await upgradeOrCreateSession({
    app,
    existingSessionId: sessionid,
    username: user.username,
    device_id: cleanDevice,
    ip,
  });

  await logApiEvent({
    app_id: app.app_id,
    action: 'REGISTER',
    username: user.username,
    device_id: cleanDevice,
    ip,
    status: 'SUCCESS',
    message:
      unit === 'lifetime'
        ? `Registered (${user.subscription} · Lifetime)`
        : `Registered (${user.subscription} · ${license.duration_days} ${unit})`,
  });

  sendDiscordWebhookAsync(app.discord_webhook, {
    title: `${app.name} — New User Registered`,
    description: `**${user.username}** redeemed license key \`${cleanKey}\`.`,
    color: 0x10b981,
    fields: [
      { name: 'Subscription', value: user.subscription, inline: true },
      {
        name: 'Duration',
        value: unit === 'lifetime' ? 'Lifetime' : `${license.duration_days} ${unit}`,
        inline: true,
      },
      { name: 'IP', value: ip, inline: true },
    ],
  });

  const info = buildKeyAuthUserInfo(user, ip);
  return signedCorsJson(app, {
    success: true,
    message: 'Registered successfully',
    sessionid: session.session_id,
    info,
    user: info,
  });
}
