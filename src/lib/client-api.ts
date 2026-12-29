export async function apiFetch<T = Record<string, unknown>>(
  url: string,
  options: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: T }> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });

  let data: T;
  try {
    data = (await response.json()) as T;
  } catch {
    data = {} as T;
  }

  return {
    ok: response.ok,
    status: response.status,
    data,
  };
}

export function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatExpiryStatus(
  expiresAt: string | null,
  isBanned: boolean
): {
  label: string;
  tone: 'emerald' | 'amber' | 'rose' | 'zinc';
} {
  if (isBanned) return { label: 'Banned', tone: 'rose' };
  if (!expiresAt) return { label: 'Lifetime', tone: 'emerald' };

  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return { label: 'Expired', tone: 'rose' };

  const totalMinutes = Math.floor(diffMs / (1000 * 60));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  if (days > 30) return { label: `${days}d left`, tone: 'emerald' };
  if (days >= 1) return { label: `${days}d ${hours}h left`, tone: days <= 3 ? 'amber' : 'emerald' };
  if (hours >= 1) return { label: `${hours}h ${mins}m left`, tone: 'amber' };
  return { label: `${Math.max(1, mins)}m left`, tone: 'amber' };
}

export function formatDurationLabel(amount: number, unit = 'days'): string {
  if (unit === 'lifetime' || amount === 0) return 'Lifetime';
  if (unit === 'minutes') return amount === 1 ? '1 Minute' : `${amount} Minutes`;
  if (unit === 'hours') return amount === 1 ? '1 Hour' : `${amount} Hours`;
  return amount === 1 ? '1 Day' : `${amount} Days`;
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function csvEscape(value: unknown): string {
  const s = String(value ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}
