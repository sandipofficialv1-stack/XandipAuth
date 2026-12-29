'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { apiFetch, formatRelativeTime } from '@/lib/client-api';
import type { WebhookRecord } from '@/lib/types';
import { useToast } from '@/components/ToastProvider';

interface WebhooksTabProps {
  appId: string;
  refreshSignal: number;
}

export function WebhooksTab({ appId, refreshSignal }: WebhooksTabProps) {
  const toast = useToast();
  const [hooks, setHooks] = useState<WebhookRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [webId, setWebId] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [userAgent, setUserAgent] = useState('XandipAuth/1.0');
  const [authedOnly, setAuthedOnly] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ success?: boolean; webhooks?: WebhookRecord[] }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/webhooks`
      );
      if (res.ok && res.data.webhooks) setHooks(res.data.webhooks);
    } finally {
      setLoading(false);
    }
  }, [appId]);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/webhooks`,
        {
          method: 'POST',
          body: JSON.stringify({
            web_id: webId.trim(),
            base_url: baseUrl.trim(),
            user_agent: userAgent.trim() || 'XandipAuth/1.0',
            authed_only: authedOnly,
          }),
        }
      );
      if (res.ok) {
        toast.success(`Saved webhook "${webId.trim()}".`);
        setWebId('');
        setBaseUrl('');
        await load();
      } else {
        toast.error(res.data.message || 'Failed to save webhook.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(w: WebhookRecord) {
    const res = await apiFetch<{ success?: boolean; message?: string }>(
      `/api/admin/apps/${encodeURIComponent(appId)}/webhooks?id=${w.id}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      toast.success(`Removed webhook "${w.web_id}".`);
      await load();
    } else {
      toast.error(res.data.message || 'Failed to remove webhook.');
    }
  }

  return (
    <div className="space-y-6">
      <section className="xandip-glass rounded-2xl p-6">
        <h2 className="text-sm font-semibold text-zinc-100">Add Proxied Webhook</h2>
        <p className="mt-1 text-xs text-zinc-400">
          Keep external API endpoints hidden from clients. Triggered via{' '}
          <code className="font-mono text-zinc-300">POST /api/v1/webhook</code> with SSRF protection.
        </p>

        <form onSubmit={handleSave} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="sm:col-span-3">
            <label htmlFor="wh-id" className="mb-1.5 block text-xs font-medium text-zinc-400">
              Webhook ID
            </label>
            <input
              id="wh-id"
              type="text"
              required
              maxLength={128}
              placeholder="notify-login"
              value={webId}
              onChange={(e) => setWebId(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-xs placeholder-zinc-600"
            />
          </div>
          <div className="sm:col-span-6">
            <label htmlFor="wh-url" className="mb-1.5 block text-xs font-medium text-zinc-400">
              Target URL (public HTTPS/HTTP only)
            </label>
            <input
              id="wh-url"
              type="url"
              required
              placeholder="https://api.example.com/hook"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 text-xs placeholder-zinc-600"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="wh-ua" className="mb-1.5 block text-xs font-medium text-zinc-400">
              User-Agent
            </label>
            <input
              id="wh-ua"
              type="text"
              maxLength={255}
              value={userAgent}
              onChange={(e) => setUserAgent(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-xs"
            />
          </div>
          <div className="flex items-center justify-between gap-3 sm:col-span-12">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={authedOnly}
                onChange={(e) => setAuthedOnly(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Require authenticated session</span>
            </label>
            <button
              type="submit"
              disabled={saving}
              className="xandip-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              <span>Save Webhook</span>
            </button>
          </div>
        </form>
      </section>

      <section className="xandip-glass rounded-2xl">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-400">
                <th className="px-4 py-3">Webhook ID</th>
                <th className="px-4 py-3">Base URL</th>
                <th className="px-4 py-3">User-Agent</th>
                <th className="px-4 py-3">Access</th>
                <th className="px-4 py-3">Added</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-zinc-500">
                    Loading webhooks...
                  </td>
                </tr>
              ) : hooks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-zinc-500">
                    No server-side webhooks configured yet.
                  </td>
                </tr>
              ) : (
                hooks.map((w) => (
                  <tr key={w.id} className="transition-colors hover:bg-zinc-800/30">
                    <td className="px-4 py-2.5 font-mono text-emerald-400">{w.web_id}</td>
                    <td className="max-w-[260px] truncate px-4 py-2.5 font-mono text-zinc-300" title={w.base_url}>
                      {w.base_url}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-zinc-400">{w.user_agent}</td>
                    <td className="px-4 py-2.5">
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[11px] text-zinc-300">
                        {w.authed_only ? 'Authed Only' : 'Public'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-zinc-500 tabular-nums">
                      {formatRelativeTime(w.created_at)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(w)}
                        className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-rose-400"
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
