'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { apiFetch, formatRelativeTime } from '@/lib/client-api';
import type { SubscriptionRecord } from '@/lib/types';
import { useToast } from '@/components/ToastProvider';

interface SubscriptionsTabProps {
  appId: string;
  refreshSignal: number;
}

export function SubscriptionsTab({ appId, refreshSignal }: SubscriptionsTabProps) {
  const toast = useToast();
  const [items, setItems] = useState<SubscriptionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [level, setLevel] = useState(2);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ success?: boolean; subscriptions?: SubscriptionRecord[] }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/subscriptions`
      );
      if (res.ok && res.data.subscriptions) setItems(res.data.subscriptions);
    } finally {
      setLoading(false);
    }
  }, [appId]);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/subscriptions`,
        {
          method: 'POST',
          body: JSON.stringify({ name: name.trim(), level: Math.max(1, Number(level) || 1) }),
        }
      );
      if (res.ok) {
        toast.success(`Created subscription tier "${name.trim()}".`);
        setName('');
        setLevel((v) => v + 1);
        await load();
      } else {
        toast.error(res.data.message || 'Failed to create subscription.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(item: SubscriptionRecord) {
    setBusyId(item.id);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/subscriptions?id=${item.id}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        toast.success(`Deleted tier "${item.name}".`);
        await load();
      } else {
        toast.error(res.data.message || 'Failed to delete tier.');
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="xandip-glass rounded-2xl p-6">
        <h2 className="text-sm font-semibold text-zinc-100">Create Subscription Tier</h2>
        <p className="mt-1 text-xs text-zinc-400">
          Define access tiers (e.g., default, Pro, VIP) and numeric levels for keys and users.
        </p>

        <form onSubmit={handleCreate} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="sub-name" className="mb-1.5 block text-xs font-medium text-zinc-400">
              Tier Name
            </label>
            <input
              id="sub-name"
              type="text"
              required
              maxLength={64}
              placeholder="e.g., VIP"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 text-sm placeholder-zinc-600"
            />
          </div>
          <div>
            <label htmlFor="sub-level" className="mb-1.5 block text-xs font-medium text-zinc-400">
              Level (1–1000)
            </label>
            <input
              id="sub-level"
              type="number"
              min={1}
              max={1000}
              required
              value={level}
              onChange={(e) => setLevel(Number(e.target.value))}
              className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-sm tabular-nums"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={submitting}
              className="xandip-btn-primary inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              <span>Add Tier</span>
            </button>
          </div>
        </form>
      </section>

      <section className="xandip-glass rounded-2xl">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-400">
                <th className="px-4 py-3">Tier Name</th>
                <th className="px-4 py-3">Level</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-zinc-500">
                    Loading subscription tiers...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-zinc-500">
                    No subscription tiers yet.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-zinc-800/30">
                    <td className="px-4 py-3 font-medium text-zinc-100">{item.name}</td>
                    <td className="px-4 py-3 font-mono text-emerald-400 tabular-nums">
                      Lv {item.level}
                    </td>
                    <td className="px-4 py-3 text-zinc-500 tabular-nums">
                      {formatRelativeTime(item.created_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {item.name.toLowerCase() === 'default' ? (
                        <span className="text-[11px] text-zinc-500">Protected</span>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleDelete(item)}
                          title="Delete tier"
                          className="rounded p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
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
