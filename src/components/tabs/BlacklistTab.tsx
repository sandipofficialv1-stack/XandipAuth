'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Loader2, ShieldBan, Trash2 } from 'lucide-react';
import { apiFetch, formatRelativeTime } from '@/lib/client-api';
import type { BlacklistRecord } from '@/lib/types';
import { useToast } from '@/components/ToastProvider';

interface BlacklistTabProps {
  appId: string;
  refreshSignal: number;
  onMutated: () => void;
}

export function BlacklistTab({ appId, refreshSignal, onMutated }: BlacklistTabProps) {
  const toast = useToast();
  const [entries, setEntries] = useState<BlacklistRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState<'IP' | 'HWID'>('HWID');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ success?: boolean; blacklists?: BlacklistRecord[] }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/blacklists`
      );
      if (res.ok && res.data.blacklists) setEntries(res.data.blacklists);
    } finally {
      setLoading(false);
    }
  }, [appId]);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/blacklists`,
        {
          method: 'POST',
          body: JSON.stringify({ type, value: value.trim(), reason: reason.trim() }),
        }
      );
      if (res.ok) {
        toast.success(`Blacklisted ${type} "${value.trim()}" and terminated matching sessions.`);
        setValue('');
        setReason('');
        await load();
        onMutated();
      } else {
        toast.error(res.data.message || 'Failed to add blacklist entry.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(entry: BlacklistRecord) {
    const res = await apiFetch<{ success?: boolean; message?: string }>(
      `/api/admin/apps/${encodeURIComponent(appId)}/blacklists?id=${entry.id}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      toast.success(`Removed ${entry.type} "${entry.value}" from blacklist.`);
      await load();
      onMutated();
    } else {
      toast.error(res.data.message || 'Failed to remove blacklist entry.');
    }
  }

  return (
    <div className="space-y-6">
      <section className="xandip-glass rounded-2xl p-6">
        <h2 className="text-sm font-semibold text-zinc-100">Blacklist IP or Hardware ID</h2>
        <p className="mt-1 text-xs text-zinc-400">
          Blocked clients are rejected across all <code className="font-mono text-zinc-300">/api/v1/*</code>{' '}
          endpoints and active matching sessions are revoked immediately.
        </p>

        <form onSubmit={handleAdd} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="sm:col-span-2">
            <label htmlFor="bl-type" className="mb-1.5 block text-xs font-medium text-zinc-400">
              Type
            </label>
            <select
              id="bl-type"
              value={type}
              onChange={(e) => setType(e.target.value as 'IP' | 'HWID')}
              className="xandip-input w-full rounded-lg px-3 py-2 text-sm text-zinc-100"
            >
              <option value="HWID">HWID</option>
              <option value="IP">IP</option>
            </select>
          </div>
          <div className="sm:col-span-4">
            <label htmlFor="bl-val" className="mb-1.5 block text-xs font-medium text-zinc-400">
              {type === 'IP' ? 'IP Address' : 'Device ID / HWID'}
            </label>
            <input
              id="bl-val"
              type="text"
              required
              minLength={2}
              placeholder={type === 'IP' ? '203.0.113.42' : 'Device GUID / ANDROID_ID'}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-xs placeholder-zinc-600"
            />
          </div>
          <div className="sm:col-span-4">
            <label htmlFor="bl-reason" className="mb-1.5 block text-xs font-medium text-zinc-400">
              Reason (Required)
            </label>
            <input
              id="bl-reason"
              type="text"
              required
              maxLength={500}
              placeholder="e.g., Crack attempt / abuse"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 text-xs placeholder-zinc-600"
            />
          </div>
          <div className="flex items-end sm:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-500 disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldBan className="h-3.5 w-3.5" />}
              <span>Blacklist</span>
            </button>
          </div>
        </form>
      </section>

      <section className="xandip-glass rounded-2xl">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-400">
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Blocked Value</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Added</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-zinc-500">
                    Loading blacklist...
                  </td>
                </tr>
              ) : entries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-zinc-500">
                    No blacklisted IPs or HWIDs for this application.
                  </td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry.id} className="transition-colors hover:bg-zinc-800/30">
                    <td className="px-4 py-2.5">
                      <span className="rounded bg-rose-500/10 px-1.5 py-0.5 text-[11px] font-medium text-rose-400">
                        {entry.type}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-zinc-100">{entry.value}</td>
                    <td className="max-w-[260px] truncate px-4 py-2.5 text-zinc-300" title={entry.reason}>
                      {entry.reason}
                    </td>
                    <td className="px-4 py-2.5 text-zinc-500 tabular-nums">
                      {formatRelativeTime(entry.created_at)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(entry)}
                        title="Remove from blacklist"
                        className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-emerald-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
