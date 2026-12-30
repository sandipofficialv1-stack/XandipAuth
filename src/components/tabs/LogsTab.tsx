'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, Search, ShieldPlus, Trash2 } from 'lucide-react';
import { apiFetch, formatRelativeTime } from '@/lib/client-api';
import type { LogRecord } from '@/lib/types';
import { Modal } from '@/components/Modal';
import { useToast } from '@/components/ToastProvider';

interface LogsTabProps {
  appId: string;
  refreshSignal: number;
}

const ACTION_OPTIONS = [
  'all',
  'INIT',
  'REGISTER',
  'LOGIN',
  'LICENSE_LOGIN',
  'CHECK',
  'VAR',
  'SETVAR',
  'GETVAR',
  'FILE',
  'WEBHOOK',
  'CLIENT_LOG',
  'BANNED',
  'BLACKLISTED',
  'INVALID_HASH',
];

function extractInvalidHash(log: LogRecord): string | null {
  if (log.action !== 'INVALID_HASH' || typeof log.message !== 'string') {
    return null;
  }
  const match = log.message.trim().match(/^Invalid hash:\s*([a-f0-9:_-]+)$/i);
  if (!match || !match[1]) return null;
  return match[1].toLowerCase();
}

export function LogsTab({ appId, refreshSignal }: LogsTabProps) {
  const toast = useToast();
  const [logs, setLogs] = useState<LogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'SUCCESS' | 'FAILED'>('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [approvingHash, setApprovingHash] = useState<string | null>(null);
  const [approvedHashes, setApprovedHashes] = useState<Record<string, boolean>>({});

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (actionFilter !== 'all') qs.set('action', actionFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiFetch<{ success?: boolean; logs?: LogRecord[] }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/logs?${qs.toString()}`
      );
      if (res.ok && res.data.logs) {
        setLogs(res.data.logs);
      }
    } finally {
      setLoading(false);
    }
  }, [appId, statusFilter, actionFilter, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadLogs();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadLogs, refreshSignal]);

  async function handleClearLogs() {
    setClearing(true);
    try {
      const res = await apiFetch<{ success?: boolean }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/logs`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setLogs([]);
        setClearModalOpen(false);
        toast.success('API logs cleared.');
      } else {
        toast.error('Failed to clear logs.');
      }
    } finally {
      setClearing(false);
    }
  }

  async function handleApproveHash(hashValue: string) {
    setApprovingHash(hashValue);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/hashes`,
        {
          method: 'POST',
          body: JSON.stringify({
            hash_value: hashValue,
            label: 'Approved from API Logs',
          }),
        }
      );
      if (res.status === 409) {
        setApprovedHashes((prev) => ({ ...prev, [hashValue]: true }));
        toast.info('This hash is already in the Approved Hashes list.');
        return;
      }
      if (!res.ok) {
        toast.error(res.data.message || 'Failed to approve hash.');
        return;
      }
      setApprovedHashes((prev) => ({ ...prev, [hashValue]: true }));
      toast.success('Build hash whitelisted and added to Approved Hashes.');
    } catch {
      toast.error('Network error while approving hash.');
    } finally {
      setApprovingHash(null);
    }
  }

  return (
    <div className="space-y-4">
      <section className="xandip-glass rounded-2xl">
        <div className="flex flex-col gap-3 border-b border-zinc-800/80 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                placeholder="Search user, HWID, IP, or message..."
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
              {ACTION_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === 'all' ? 'All Actions' : opt}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
              {(['all', 'SUCCESS', 'FAILED'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    statusFilter === status
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {status === 'all' ? 'All' : status === 'SUCCESS' ? 'Success' : 'Failed'}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={logs.length === 0}
            onClick={() => setClearModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-950/20 px-3 py-1.5 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-950/40 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear Logs</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-400">
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">Device ID</th>
                <th className="px-4 py-3">IP Address</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Message</th>
                <th className="px-4 py-3 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                    Loading logs...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                    No API activity recorded for this application yet.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const invalidHash = extractInvalidHash(log);
                  const isApproved = invalidHash ? Boolean(approvedHashes[invalidHash]) : false;
                  return (
                    <tr key={log.id} className="transition-colors hover:bg-zinc-800/30">
                      <td className="px-4 py-2.5 font-mono text-[11px] font-medium text-zinc-200">
                        {log.action}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-zinc-300">{log.username || '—'}</td>
                      <td className="max-w-[140px] truncate px-4 py-2.5 font-mono text-zinc-400" title={log.device_id}>
                        {log.device_id || '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-zinc-400 tabular-nums">
                        {log.ip || '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-medium ${
                            log.status === 'SUCCESS'
                              ? 'bg-emerald-500/10 text-emerald-400'
                              : 'bg-rose-500/10 text-rose-400'
                          }`}
                        >
                          {log.status === 'SUCCESS' ? 'Success' : 'Failed'}
                        </span>
                      </td>
                      <td className="max-w-[340px] px-4 py-2.5 text-zinc-300" title={log.message}>
                        {invalidHash ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-mono text-[11px] text-rose-200">
                              {invalidHash}
                            </span>
                            {isApproved ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300 whitespace-nowrap">
                                <Check className="h-3 w-3" />
                                <span>Approved</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={approvingHash === invalidHash}
                                onClick={() => void handleApproveHash(invalidHash)}
                                className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 disabled:opacity-50 whitespace-nowrap"
                              >
                                {approvingHash === invalidHash ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <ShieldPlus className="h-3 w-3" />
                                )}
                                <span>Approve &amp; Add Hash</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="block truncate">{log.message}</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right text-zinc-500 tabular-nums whitespace-nowrap">
                        {formatRelativeTime(log.created_at)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        open={clearModalOpen}
        onClose={() => setClearModalOpen(false)}
        title="Clear Activity Logs"
        description="This permanently deletes all recorded client API logs for the selected application. Permanent Audit History records are NOT affected."
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setClearModalOpen(false)}
            className="rounded-lg border border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={clearing}
            onClick={handleClearLogs}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
          >
            {clearing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            <span>Clear Logs</span>
          </button>
        </div>
      </Modal>
    </div>
  );
}
