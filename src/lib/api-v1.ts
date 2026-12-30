import { NextResponse } from 'next/server';
import { ensureDbInitialized, getSafeDbErrorMessage, isDbNotConfiguredError, query } from '@/lib/db';
import { generateSessionId, safeCompare, signApiResponse, validateSafeOutboundUrl } from '@/lib/crypto';
import type { AppRecord, AuditLogRecord, SessionRecord, UserRecord } from '@/lib/types';

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
  'Access-Control-Max-Age': '86400',
};

export function corsOptionsResponse(): NextResponse {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export function corsJson(body: Record<string, unknown>, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: CORS_HEADERS });
}

export function signedCorsJson(
  app: AppRecord,
  body: Record<string, unknown>,
  status = 200
): NextResponse {
  const timestamp = Date.now();
  const success = Boolean(body.success);
  const sessionid = typeof body.sessionid === 'string' ? body.sessionid : '';
  const signature = signApiResponse(app.app_secret, success, timestamp, sessionid, app.app_id);
  return corsJson({ ...body, timestamp, signature }, status);
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim().slice(0, 120);
  }
  const realIp = request.headers.get('x-real-ip');
  if (realIp) {
    return realIp.trim().slice(0, 120);
  }
  return 'unknown';
}

export async function logApiEvent(params: {
  app_id: string;
  action: string;
  username?: string;
  device_id?: string;
  ip: string;
  status: 'SUCCESS' | 'FAILED';
  message: string;
}): Promise<void> {
  try {
    await query(
      `INSERT INTO logs (app_id, action, username, device_id, ip, status, message)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        params.app_id.slice(0, 128),
        params.action.slice(0, 64),
        (params.username ?? '').slice(0, 255),
        (params.device_id ?? '').slice(0, 255),
        params.ip.slice(0, 128),
        params.status,
        params.message.slice(0, 1000),
      ]
    );
  } catch (err) {
    console.error('Failed to write log entry:', err);
  }
}

export async function logAuditEvent(params: {
  app_id: string;
  target_type: AuditLogRecord['target_type'];
  target_value: string;
  action: AuditLogRecord['action'];
  reason: string;
  performed_by: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await query(
      `INSERT INTO audit_logs (app_id, target_type, target_value, action, reason, performed_by, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [
        params.app_id.slice(0, 128),
        params.target_type,
        params.target_value.slice(0, 255),
        params.action,
        params.reason.trim().slice(0, 1000),
        params.performed_by.slice(0, 128),
        JSON.stringify(params.metadata ?? {}),
      ]
    );
  } catch (err) {
    console.error('Failed to write audit_logs entry:', err);
  }
}

export function sendDiscordWebhookAsync(
  webhookUrl: string,
  payload: { title: string; description: string; color: number; fields?: { name: string; value: string; inline?: boolean }[] }
): void {
  if (!webhookUrl) return;
  const check = validateSafeOutboundUrl(webhookUrl);
  if (!check.valid || !check.value) return;

  // Fire-and-forget async notification with strict timeout
  void fetch(check.value, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'XandipAuth',
      embeds: [
        {
          title: payload.title.slice(0, 200),
          description: payload.description.slice(0, 1000),
          color: payload.color,
          fields: (payload.fields ?? []).slice(0, 8).map((f) => ({
            name: f.name.slice(0, 100),
            value: (f.value || '—').slice(0, 250),
            inline: Boolean(f.inline),
          })),
          timestamp: new Date().toISOString(),
        },
      ],
    }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => {
    // Non-blocking: ignore Discord delivery errors
  });
}

export async function checkBlacklist(
  appId: string,
  ip: string,
  deviceId = ''
): Promise<{ blocked: boolean; type?: 'IP' | 'HWID'; reason?: string }> {
  const candidates: Array<{ type: 'IP' | 'HWID'; value: string }> = [];
  if (ip && ip !== 'unknown') {
    candidates.push({ type: 'IP', value: ip });
  }
  if (deviceId.trim()) {
    candidates.push({ type: 'HWID', value: deviceId.trim() });
  }
  if (candidates.length === 0) return { blocked: false };

  for (const c of candidates) {
    const res = await query<{ type: 'IP' | 'HWID'; reason: string }>(
      `SELECT type, reason FROM blacklists WHERE app_id = $1 AND type = $2 AND LOWER(value) = LOWER($3) LIMIT 1`,
      [appId, c.type, c.value]
    );
    if (res.rows.length > 0) {
      return {
        blocked: true,
        type: res.rows[0].type,
        reason: res.rows[0].reason || `Blacklisted ${res.rows[0].type}`,
      };
    }
  }
  return { blocked: false };
}

export async function validateClientApp(
  appId: string,
  appSecret: string,
  action: string,
  ip: string,
  username = '',
  deviceId = '',
  options?: { allowPaused?: boolean }
): Promise<{ app: AppRecord; error?: never } | { app?: never; error: NextResponse }> {
  try {
    await ensureDbInitialized();
  } catch (err) {
    const status = isDbNotConfiguredError(err) ? 503 : 500;
    return {
      error: corsJson({ success: false, message: getSafeDbErrorMessage(err) }, status),
    };
  }

  const trimmedAppId = appId.trim();
  const trimmedSecret = appSecret.trim();

  if (!trimmedAppId || !trimmedSecret) {
    return {
      error: corsJson({ success: false, message: 'app_id and app_secret are required.' }, 400),
    };
  }

  const result = await query<AppRecord>(
    `SELECT id, name, platform, app_id, app_secret, version, download_url, is_active, paused_message,
            hwid_lock, min_hwid_length, hash_check, app_hash, discord_webhook, session_expiry_minutes, created_at
     FROM apps
     WHERE app_id = $1
     LIMIT 1`,
    [trimmedAppId]
  );

  if (result.rows.length === 0) {
    await logApiEvent({
      app_id: trimmedAppId,
      action,
      username,
      device_id: deviceId,
      ip,
      status: 'FAILED',
      message: 'Application not found',
    });
    return {
      error: corsJson({ success: false, message: 'Invalid app_id or app_secret' }, 401),
    };
  }

  const app = result.rows[0];
  if (!safeCompare(trimmedSecret, app.app_secret)) {
    await logApiEvent({
      app_id: app.app_id,
      action,
      username,
      device_id: deviceId,
      ip,
      status: 'FAILED',
      message: 'Invalid app_secret',
    });
    return {
      error: corsJson({ success: false, message: 'Invalid app_id or app_secret' }, 401),
    };
  }

  // Check IP & HWID Blacklist
  const blacklist = await checkBlacklist(app.app_id, ip, deviceId);
  if (blacklist.blocked) {
    const reason = blacklist.reason || `Blacklisted ${blacklist.type}`;
    await logApiEvent({
      app_id: app.app_id,
      action: 'BLACKLISTED',
      username,
      device_id: deviceId,
      ip,
      status: 'FAILED',
      message: `${blacklist.type} blacklisted: ${reason}`,
    });
    sendDiscordWebhookAsync(app.discord_webhook, {
      title: `${app.name} — Blacklisted Attempt`,
      description: `Blocked ${blacklist.type} attempted \`${action}\`.`,
      color: 0xf43f5e,
      fields: [
        { name: 'User / Key', value: username || '—', inline: true },
        { name: 'IP', value: ip, inline: true },
        { name: 'Reason', value: reason },
      ],
    });
    return {
      error: corsJson(
        {
          success: false,
          code: 'BLACKLISTED',
          message: `You are blacklisted (${blacklist.type}): ${reason}`,
          reason,
        },
        403
      ),
    };
  }

  if (!options?.allowPaused && !app.is_active) {
    const msg = app.paused_message?.trim() || 'Application is paused/maintenance';
    await logApiEvent({
      app_id: app.app_id,
      action,
      username,
      device_id: deviceId,
      ip,
      status: 'FAILED',
      message: msg,
    });
    return {
      error: corsJson({ success: false, code: 'PAUSED', message: msg }, 403),
    };
  }

  return { app };
}

/**
 * Validates the incoming binary/APK hash against all approved hashes stored in
 * `app_hashes` for this application when `app.hash_check` is enabled.
 * Returns a signed 403 NextResponse on failure, or null when valid / disabled.
 */
export async function verifyAppHash(
  app: AppRecord,
  submittedHash: string,
  action: string,
  ip: string,
  username = '',
  deviceId = ''
): Promise<NextResponse | null> {
  if (!app.hash_check) return null;

  const cleanHash = submittedHash.trim().toLowerCase();
  const approvedRes = await query<{ hash_value: string }>(
    `SELECT hash_value FROM app_hashes WHERE app_id = $1`,
    [app.app_id]
  );

  const isMatched =
    cleanHash.length > 0 &&
    approvedRes.rows.some((row) => safeCompare(cleanHash, row.hash_value.trim().toLowerCase()));

  if (isMatched) return null;

  const message = cleanHash
    ? `Invalid hash: ${cleanHash}`
    : 'Missing hash: Application integrity check failed';

  await logApiEvent({
    app_id: app.app_id,
    action: 'INVALID_HASH',
    username,
    device_id: deviceId,
    ip,
    status: 'FAILED',
    message,
  });

  sendDiscordWebhookAsync(app.discord_webhook, {
    title: `${app.name} — Invalid Hash Blocked`,
    description: `Rejected \`${action}\` due to unapproved application hash.`,
    color: 0xf43f5e,
    fields: [
      { name: 'User / Key', value: username || '—', inline: true },
      { name: 'IP', value: ip, inline: true },
      { name: 'Submitted Hash', value: cleanHash || '(missing)' },
    ],
  });

  return signedCorsJson(
    app,
    {
      success: false,
      code: 'INVALID_HASH',
      message: 'Application integrity check failed (Invalid Hash)',
      ...(cleanHash ? { submitted_hash: cleanHash } : {}),
    },
    403
  );
}

export async function createAppSession(params: {
  app: AppRecord;
  username?: string | null;
  device_id?: string;
  ip: string;
  validated: boolean;
}): Promise<{ session_id: string; expires_at: string }> {
  const sessionId = generateSessionId();
  const minutes = Math.max(5, Math.min(10080, Number(params.app.session_expiry_minutes || 60)));
  const expiresAt = new Date(Date.now() + minutes * 60 * 1000).toISOString();

  await query(
    `INSERT INTO sessions (app_id, session_id, username, device_id, ip, validated, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      params.app.app_id,
      sessionId,
      params.username ?? null,
      (params.device_id ?? '').slice(0, 255),
      params.ip.slice(0, 128),
      params.validated,
      expiresAt,
    ]
  );

  return { session_id: sessionId, expires_at: expiresAt };
}

export async function upgradeOrCreateSession(params: {
  app: AppRecord;
  existingSessionId?: string;
  username: string;
  device_id: string;
  ip: string;
}): Promise<{ session_id: string; expires_at: string }> {
  const minutes = Math.max(5, Math.min(10080, Number(params.app.session_expiry_minutes || 60)));
  const expiresAt = new Date(Date.now() + minutes * 60 * 1000).toISOString();

  if (params.existingSessionId?.trim()) {
    const upd = await query<SessionRecord>(
      `UPDATE sessions
       SET username = $1, device_id = $2, ip = $3, validated = true, expires_at = $4
       WHERE app_id = $5 AND session_id = $6 AND expires_at > NOW()
       RETURNING session_id, expires_at`,
      [
        params.username,
        params.device_id.slice(0, 255),
        params.ip.slice(0, 128),
        expiresAt,
        params.app.app_id,
        params.existingSessionId.trim(),
      ]
    );
    if (upd.rows.length > 0) {
      return {
        session_id: upd.rows[0].session_id,
        expires_at: new Date(upd.rows[0].expires_at).toISOString(),
      };
    }
  }

  return createAppSession({
    app: params.app,
    username: params.username,
    device_id: params.device_id,
    ip: params.ip,
    validated: true,
  });
}

export async function requireValidSession(
  app: AppRecord,
  sessionId: string,
  ip: string,
  action: string
): Promise<
  | { session: SessionRecord; user: UserRecord; error?: never }
  | { session?: never; user?: never; error: NextResponse }
> {
  const cleanSession = sessionId.trim();
  if (!cleanSession) {
    return {
      error: corsJson({ success: false, code: 'NO_SESSION', message: 'sessionid is required.' }, 401),
    };
  }

  const sesRes = await query<SessionRecord>(
    `SELECT id, app_id, session_id, username, device_id, ip, validated, expires_at, created_at
     FROM sessions
     WHERE app_id = $1 AND session_id = $2
     LIMIT 1`,
    [app.app_id, cleanSession]
  );

  if (sesRes.rows.length === 0) {
    await logApiEvent({
      app_id: app.app_id,
      action,
      ip,
      status: 'FAILED',
      message: 'Session not found or terminated',
    });
    return {
      error: corsJson(
        { success: false, code: 'SESSION_INVALID', message: 'Session not found or terminated.' },
        401
      ),
    };
  }

  const session = sesRes.rows[0];
  if (isExpiredDate(session.expires_at)) {
    await query(`DELETE FROM sessions WHERE id = $1`, [session.id]);
    return {
      error: corsJson(
        { success: false, code: 'SESSION_EXPIRED', message: 'Session has expired.' },
        401
      ),
    };
  }

  if (!session.validated || !session.username) {
    return {
      error: corsJson(
        { success: false, code: 'SESSION_UNAUTHED', message: 'Session is not authenticated.' },
        401
      ),
    };
  }

  const userRes = await query<UserRecord>(
    `SELECT id, app_id, username, subscription, license_key, device_id, ip, expires_at, is_banned, ban_reason, last_login, created_at
     FROM users
     WHERE app_id = $1 AND username = $2
     LIMIT 1`,
    [app.app_id, session.username]
  );

  if (userRes.rows.length === 0) {
    await query(`DELETE FROM sessions WHERE id = $1`, [session.id]);
    return {
      error: corsJson({ success: false, code: 'USER_DELETED', message: 'User account no longer exists.' }, 401),
    };
  }

  const user = userRes.rows[0];
  if (user.is_banned) {
    const reason = user.ban_reason?.trim() || 'Account banned by administrator';
    await logApiEvent({
      app_id: app.app_id,
      action: 'BANNED',
      username: user.username,
      device_id: session.device_id,
      ip,
      status: 'FAILED',
      message: `Session rejected (banned): ${reason}`,
    });
    return {
      error: corsJson({ success: false, code: 'BANNED', message: 'Account banned', ban_reason: reason }, 403),
    };
  }

  if (isExpiredDate(user.expires_at)) {
    return {
      error: corsJson({ success: false, code: 'EXPIRED', message: 'Subscription expired' }, 403),
    };
  }

  return { session, user };
}

export function isExpiredDate(expiresAt: string | Date | null): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() <= Date.now();
}

export function formatIsoOrNull(val: string | Date | null): string | null {
  if (!val) return null;
  return new Date(val).toISOString();
}

export function formatUnixSeconds(val: string | Date | null): string {
  if (!val) return '0';
  return String(Math.floor(new Date(val).getTime() / 1000));
}

export function buildKeyAuthUserInfo(user: UserRecord, ip: string) {
  const isLifetime = user.expires_at === null;
  const expiryTs = isLifetime ? null : Math.floor(new Date(user.expires_at!).getTime() / 1000);
  const timeleft = isLifetime
    ? 0
    : Math.max(0, expiryTs! - Math.floor(Date.now() / 1000));

  return {
    username: user.username,
    ip: ip || user.ip || '',
    hwid: user.device_id || '',
    subscription: user.subscription || 'default',
    expires_at: formatIsoOrNull(user.expires_at),
    is_lifetime: isLifetime,
    device_id: user.device_id,
    createdate: formatUnixSeconds(user.created_at),
    lastlogin: formatUnixSeconds(user.last_login ?? new Date()),
    subscriptions: [
      {
        subscription: user.subscription || 'default',
        expiry: isLifetime ? 'lifetime' : String(expiryTs),
        timeleft: isLifetime ? -1 : timeleft,
      },
    ],
  };
}
