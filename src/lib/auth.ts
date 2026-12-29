import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { SignJWT, jwtVerify } from 'jose';
import { safeCompare } from '@/lib/crypto';
import type { SecurityWarning } from '@/lib/types';

export const ADMIN_COOKIE_NAME = 'xandipauth_admin_session';

function getRuntimeJwtSecret(): Uint8Array {
  const envSecret = process.env.JWT_SECRET?.trim();
  if (envSecret && envSecret.length > 0) {
    return new TextEncoder().encode(envSecret);
  }
  const g = globalThis as unknown as { __xandipauthEphemeralJwtSecret?: string };
  if (!g.__xandipauthEphemeralJwtSecret) {
    g.__xandipauthEphemeralJwtSecret = crypto.randomBytes(32).toString('hex');
  }
  return new TextEncoder().encode(g.__xandipauthEphemeralJwtSecret);
}

export function getAdminCredentials(): { username: string; password: string } {
  const username = process.env.ADMIN_USERNAME?.trim() || 'admin';
  const password = process.env.ADMIN_PASSWORD?.trim() || 'admin123';
  return { username, password };
}

export function getSecurityWarnings(): SecurityWarning {
  const usingDefaultUsername = !process.env.ADMIN_USERNAME?.trim();
  const usingDefaultPassword = !process.env.ADMIN_PASSWORD?.trim();
  const usingDefaultJwtSecret = !process.env.JWT_SECRET?.trim();
  return {
    usingDefaultUsername,
    usingDefaultPassword,
    usingDefaultJwtSecret,
    hasWarning: usingDefaultUsername || usingDefaultPassword || usingDefaultJwtSecret,
  };
}

export function verifyAdminCredentials(username: string, password: string): boolean {
  const expected = getAdminCredentials();
  const userMatch = safeCompare(username.trim(), expected.username);
  const passMatch = safeCompare(password, expected.password);
  return userMatch && passMatch;
}

export async function signAdminToken(username: string): Promise<string> {
  const secret = getRuntimeJwtSecret();
  return new SignJWT({ sub: username, role: 'admin' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(secret);
}

export async function verifyAdminToken(token: string): Promise<{ username: string } | null> {
  try {
    const secret = getRuntimeJwtSecret();
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
    if (typeof payload.sub === 'string' && payload.role === 'admin') {
      return { username: payload.sub };
    }
    return null;
  } catch {
    return null;
  }
}

export function isHttpsRequest(request: Request): boolean {
  const proto = request.headers.get('x-forwarded-proto');
  if (proto) {
    return proto.split(',')[0].trim() === 'https';
  }
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return process.env.NODE_ENV === 'production';
  }
}

export function buildAdminCookieHeader(token: string, secure: boolean, clear = false): string {
  const maxAge = clear ? 0 : 60 * 60 * 24;
  const parts = [
    `${ADMIN_COOKIE_NAME}=${clear ? '' : token}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAge}`,
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function verifyCsrfOrigin(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const requestedWith = request.headers.get('x-requested-with');
  if (requestedWith === 'XMLHttpRequest') {
    return true;
  }
  const origin = request.headers.get('origin');
  const forwardedHost = request.headers.get('x-forwarded-host');
  const host = (forwardedHost ? forwardedHost.split(',')[0].trim() : request.headers.get('host')) || '';
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

export async function getAdminSession(): Promise<{ username: string } | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyAdminToken(token);
}

export async function requireAdminApi(
  request: NextRequest,
  checkCsrf = true
): Promise<{ session: { username: string }; error?: never } | { session?: never; error: NextResponse }> {
  if (checkCsrf && !verifyCsrfOrigin(request)) {
    return {
      error: NextResponse.json(
        { success: false, message: 'Request origin verification failed.' },
        { status: 403 }
      ),
    };
  }
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  if (!token) {
    return {
      error: NextResponse.json({ success: false, message: 'Authentication required.' }, { status: 401 }),
    };
  }
  const session = await verifyAdminToken(token);
  if (!session) {
    return {
      error: NextResponse.json({ success: false, message: 'Session expired or invalid.' }, { status: 401 }),
    };
  }
  return { session };
}
