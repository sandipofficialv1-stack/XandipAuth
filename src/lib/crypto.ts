import crypto from 'crypto';
import type { DurationUnit } from '@/lib/types';

export function generateAppId(): string {
  return `app_${crypto.randomBytes(8).toString('hex')}`;
}

export function generateAppSecret(): string {
  return `sk_${crypto.randomBytes(24).toString('hex')}`;
}

export function generateSessionId(): string {
  return `ses_${crypto.randomBytes(16).toString('hex')}`;
}

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomChar(): string {
  return KEY_ALPHABET[crypto.randomBytes(1)[0] % KEY_ALPHABET.length];
}

function randomSegment(length: number): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
  }
  return out;
}

/**
 * Generates a license key using either a custom mask (where `X` or `*` is replaced
 * with random alphanumeric chars, e.g. `XANDIP-XXXX-XXXX`) or a prefix.
 */
export function generateLicenseKey(prefix = '', mask = ''): string {
  const cleanMask = mask.trim().slice(0, 64);
  if (cleanMask) {
    let out = '';
    for (let i = 0; i < cleanMask.length; i++) {
      const ch = cleanMask[i];
      if (ch === 'X' || ch === '*') {
        out += randomChar();
      } else {
        out += ch;
      }
    }
    return out;
  }

  const cleanPrefix = prefix
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 20);

  const core = `${randomSegment(4)}-${randomSegment(4)}-${randomSegment(4)}-${randomSegment(4)}`;
  if (!cleanPrefix) return core;
  const separator = cleanPrefix.endsWith('-') || cleanPrefix.endsWith('_') ? '' : '-';
  return `${cleanPrefix}${separator}${core}`;
}

export function safeCompare(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Signs client API responses with HMAC-SHA256 using the application secret so
 * client binaries can reject spoofed or proxy-tampered payloads.
 * Signed payload format: `${success}|${timestamp}|${sessionid}|${app_id}`
 */
export function signApiResponse(
  appSecret: string,
  success: boolean,
  timestamp: number,
  sessionid: string,
  appId: string
): string {
  const message = `${success}|${timestamp}|${sessionid}|${appId}`;
  return crypto.createHmac('sha256', appSecret).update(message, 'utf8').digest('hex');
}

export function validateDownloadUrl(raw: string): { valid: boolean; value: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, value: '' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return { valid: true, value: parsed.toString() };
    }
    return { valid: false, value: '' };
  } catch {
    return { valid: false, value: '' };
  }
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower === '::' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  // Check IPv4 private / loopback / link-local ranges
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  // IPv6 unique local / link-local
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) {
    return true;
  }
  return false;
}

/**
 * Validates URLs intended for server-side outbound HTTP requests (webhooks / Discord).
 * Blocks non-HTTP(S) schemes and private/loopback/metadata IP ranges (SSRF protection).
 */
export function validateSafeOutboundUrl(raw: string): { valid: boolean; value: string; reason?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, value: '' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, value: '', reason: 'URL must use http:// or https://.' };
    }
    if (isPrivateOrLocalHostname(parsed.hostname)) {
      return {
        valid: false,
        value: '',
        reason: 'Private, loopback, and link-local hosts are not allowed for outbound webhooks.',
      };
    }
    return { valid: true, value: parsed.toString() };
  } catch {
    return { valid: false, value: '', reason: 'Please enter a valid URL.' };
  }
}

export function computeExpiryFromDuration(
  amount: number,
  unit: DurationUnit,
  baseDateMs: number = Date.now()
): string | null {
  if (unit === 'lifetime' || amount <= 0) {
    return null;
  }
  const multiplierMs =
    unit === 'minutes'
      ? 60 * 1000
      : unit === 'hours'
      ? 60 * 60 * 1000
      : 24 * 60 * 60 * 1000;
  return new Date(baseDateMs + amount * multiplierMs).toISOString();
}
