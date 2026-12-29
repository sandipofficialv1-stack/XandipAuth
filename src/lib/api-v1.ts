import { NextResponse } from 'next/server';
import { ensureDbInitialized, getSafeDbErrorMessage, isDbNotConfiguredError, query } from '@/lib/db';
import { safeCompare } from '@/lib/crypto';
import type { AppRecord } from '@/lib/types';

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
  action: 'INIT' | 'REGISTER' | 'LOGIN' | 'LICENSE_LOGIN';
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
        params.action,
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

export async function validateClientApp(
  appId: string,
  appSecret: string,
  action: 'INIT' | 'REGISTER' | 'LOGIN' | 'LICENSE_LOGIN',
  ip: string,
  username = '',
  deviceId = ''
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
    `SELECT id, name, platform, app_id, app_secret, version, download_url, is_active, hwid_lock, created_at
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

  if (!app.is_active) {
    const msg = 'Application is paused/maintenance';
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
      error: corsJson({ success: false, message: msg }, 403),
    };
  }

  return { app };
}

export function isExpiredDate(expiresAt: string | Date | null): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() <= Date.now();
}

export function formatIsoOrNull(val: string | Date | null): string | null {
  if (!val) return null;
  return new Date(val).toISOString();
}
