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

export function formatExpiryStatus(expiresAt: string | null, isBanned: boolean): {
  label: string;
  tone: 'emerald' | 'amber' | 'rose' | 'zinc';
} {
  if (isBanned) return { label: 'Banned', tone: 'rose' };
  if (!expiresAt) return { label: 'Lifetime', tone: 'emerald' };

  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return { label: 'Expired', tone: 'rose' };

  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));

  if (days > 30) {
    return { label: `${days}d left`, tone: 'emerald' };
  }
  if (days >= 1) {
    return { label: `${days}d ${hours}h left`, tone: days <= 3 ? 'amber' : 'emerald' };
  }
  return { label: `${Math.max(1, hours)}h left`, tone: 'amber' };
}

export function formatDurationLabel(days: number): string {
  if (days === 0) return 'Lifetime';
  if (days === 1) return '1 Day';
  if (days === 7) return '7 Days';
  if (days === 30) return '30 Days';
  if (days === 365) return '365 Days';
  return `${days} Days`;
}
