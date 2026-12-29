'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { apiFetch, formatRelativeTime } from '@/lib/client-api';
import type { AuditLogRecord } from '@/lib/types';

interface AuditLogsTabProps {
  appId: string;
  refreshSignal: number;
}

export function AuditLogsTab({ appId, refreshSignal }: AuditLogsTabProps) {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [targetFilter, setTargetFilter] = useState('all');
  const [scope, setScope] = useState<'app' | 'all'>('app');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('scope', scope);
      if (actionFilter !== 'all') qs.set('action', actionFilter);
      if (targetFilter !== 'all') qs.set('target_type', targetFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiFetch<{ success?: boolean; audit_logs?: AuditLogRecord[] }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/audit-logs?${qs.toString()}`
      );
      if (res.ok && res.data.audit_logs) {
        setLogs(res.data.audit_logs);
      }
    } finally {
      setLoading(false);
    }
  }, [appId, scope, actionFilter, targetFilter, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 150);
    return () => clearTimeout(timer);
  }, [load, refreshSignal]);

  return (
    <div className="space-y-4">
      <section className="xandip-glass rounded-2xl">
        <div className="flex flex-col gap-3 border-b border-zinc-800/80 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                placeholder="Search target, reason, admin..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="xandip-input w-full rounded-lg py-1.5 pl-9 pr-3 text-xs placeholder-zinc-500"
              />
            </div>

            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="xandip-input rounded-lg px-2.5 py-1.5 text-xs text-zinc-200"
            >
              <option value="all">All Actions</option>
              <option value="BAN">BAN</option>
              <option value="UNBAN">UNBAN</option>
              <option value="DELETE">DELETE</option>
              <option value="CREATE_USER">CREATE_USER</option>
              <option value="CREATE_LICENSE">CREATE_LICENSE</option>
            </select>

            <select
              value={targetFilter}
              onChange={(e) => setTargetFilter(e.target.value)}
              className="xandip-input rounded-lg px-2.5 py-1.5 text-xs text-zinc-200"
            >
              <option value="all">All Targets</option>
              <option value="USER">USER</option>
              <option value="LICENSE">LICENSE</option>
              <option value="APP">APP</option>
              <option value="BLACKLIST">BLACKLIST</option>
            </select>
          </div>

          <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
            <button
              type="button"
              onClick={() => setScope('app')}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                scope === 'app' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              This App
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                scope === 'all' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              All Apps (Incl. Deleted)
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-400">
                <th className="w-8 px-3 py-3" />
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Admin</th>
                <th className="px-4 py-3 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-zinc-500">
                    Loading audit history...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-zinc-500">
                    No audit records found. Bans, deletions, and creations are permanently archived here.
                  </td>
                </tr>
              ) : (
                logs.map((entry) => {
                  const isOpen = expandedId === entry.id;
                  const badgeClass =
                    entry.action === 'DELETE'
                      ? 'bg-rose-500/10 text-rose-400'
                      : entry.action === 'BAN'
                      ? 'bg-amber-500/10 text-amber-400'
                      : entry.action === 'UNBAN'
                      ? 'bg-sky-500/10 text-sky-400'
                      : 'bg-emerald-500/10 text-emerald-400';

                  return (
                    <Fragment key={entry.id}>
                      <tr
                        onClick={() => setExpandedId(isOpen ? null : entry.id)}
                        className="cursor-pointer transition-colors hover:bg-zinc-800/30"
                      >
                        <td className="px-3 py-2.5 text-zinc-500">
                          {isOpen ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-medium ${badgeClass}`}>
                            {entry.action}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="mr-1.5 text-[10px] font-medium text-zinc-500">
                            {entry.target_type}
                          </span>
                          <span className="font-mono text-zinc-100">{entry.target_value}</span>
                        </td>
                        <td className="max-w-[280px] truncate px-4 py-2.5 text-zinc-200" title={entry.reason}>
                          {entry.reason || '—'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-zinc-400">{entry.performed_by}</td>
                        <td className="px-4 py-2.5 text-right text-zinc-500 tabular-nums whitespace-nowrap">
                          {formatRelativeTime(entry.created_at)}
                        </td>
                      </tr>
                      {isOpen ? (
                        <tr className="bg-zinc-950/60">
                          <td colSpan={6} className="px-8 py-3">
                            <div className="mb-1 text-[11px] font-medium text-zinc-400">
                              Archived Metadata (App ID: <code className="font-mono text-zinc-300">{entry.app_id}</code> ·{' '}
                              {new Date(entry.created_at).toLocaleString()})
                            </div>
                            <pre className="overflow-x-auto rounded-lg border border-zinc-800/80 bg-zinc-950 p-3 font-mono text-[11px] text-zinc-300">
                              {JSON.stringify(entry.metadata ?? {}, null, 2)}
                            </pre>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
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
