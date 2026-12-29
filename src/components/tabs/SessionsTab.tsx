'use client';

import { useCallback, useEffect, useState } from 'react';
import { PowerOff, Trash2 } from 'lucide-react';
import { apiFetch, formatRelativeTime } from '@/lib/client-api';
import type { SessionRecord } from '@/lib/types';
import { useToast } from '@/components/ToastProvider';

interface SessionsTabProps {
  appId: string;
  refreshSignal: number;
  onMutated: () => void;
}

export function SessionsTab({ appId, refreshSignal, onMutated }: SessionsTabProps) {
  const toast = useToast();
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ success?: boolean; sessions?: SessionRecord[] }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/sessions`
      );
      if (res.ok && res.data.sessions) setSessions(res.data.sessions);
    } finally {
      setLoading(false);
    }
  }, [appId]);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  async function handleKill(ses: SessionRecord) {
    setBusyId(ses.id);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/sessions?id=${ses.id}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        toast.success('Session terminated.');
        await load();
        onMutated();
      } else {
        toast.error(res.data.message || 'Failed to kill session.');
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleClearExpired() {
    const res = await apiFetch<{ success?: boolean; message?: string }>(
      `/api/admin/apps/${encodeURIComponent(appId)}/sessions?mode=expired`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      toast.success(res.data.message || 'Cleared expired sessions.');
      await load();
      onMutated();
    } else {
      toast.error(res.data.message || 'Failed to clear expired sessions.');
    }
  }

  const activeCount = sessions.filter((s) => new Date(s.expires_at).getTime() > Date.now()).length;

  return (
    <div className="space-y-4">
      <section className="xandip-glass rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 p-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Client Sessions</h2>
            <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
              {activeCount} active · {sessions.length} total tracked
            </p>
          </div>
          <button
            type="button"
            onClick={handleClearExpired}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/70 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5 text-zinc-400" />
            <span>Clear Expired</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-400">
                <th className="px-4 py-3">Session ID</th>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Device ID</th>
                <th className="px-4 py-3">IP</th>
                <th className="px-4 py-3">State</th>
                <th className="px-4 py-3">Expires</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                    Loading sessions...
                  </td>
                </tr>
              ) : sessions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                    No client sessions found. Sessions are issued on /api/v1/init and upgraded on login.
                  </td>
                </tr>
              ) : (
                sessions.map((s) => {
                  const expired = new Date(s.expires_at).getTime() <= Date.now();
                  return (
                    <tr key={s.id} className="transition-colors hover:bg-zinc-800/30">
                      <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-300">
                        {s.session_id.slice(0, 14)}...
                      </td>
                      <td className="px-4 py-2.5 font-medium text-zinc-100">
                        {s.username || <span className="text-zinc-500">Unauthed Init</span>}
                      </td>
                      <td className="max-w-[140px] truncate px-4 py-2.5 font-mono text-zinc-400" title={s.device_id}>
                        {s.device_id || '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-zinc-400 tabular-nums">
                        {s.ip || '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                            expired
                              ? 'bg-zinc-800 text-zinc-400'
                              : s.validated
                              ? 'bg-emerald-500/10 text-emerald-400'
                              : 'bg-amber-500/10 text-amber-400'
                          }`}
                        >
                          {expired ? 'Expired' : s.validated ? 'Validated' : 'Initialized'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-zinc-500 tabular-nums whitespace-nowrap">
                        {expired
                          ? formatRelativeTime(s.expires_at)
                          : new Date(s.expires_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() => handleKill(s)}
                          title="Kill session"
                          className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-950/20 px-2 py-1 text-[11px] font-medium text-rose-300 transition-colors hover:bg-rose-950/45"
                        >
                          <PowerOff className="h-3 w-3" />
                          <span>Kill</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
