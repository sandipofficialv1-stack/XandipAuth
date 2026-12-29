'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Loader2, Plus, Search, Trash2 } from 'lucide-react';
import { apiFetch, formatRelativeTime } from '@/lib/client-api';
import type { AppVariableRecord, UserVariableRecord } from '@/lib/types';
import { useToast } from '@/components/ToastProvider';

interface VariablesTabProps {
  appId: string;
  refreshSignal: number;
}

export function VariablesTab({ appId, refreshSignal }: VariablesTabProps) {
  const toast = useToast();
  const [subTab, setSubTab] = useState<'app' | 'user'>('app');
  const [appVars, setAppVars] = useState<AppVariableRecord[]>([]);
  const [userVars, setUserVars] = useState<UserVariableRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Form
  const [varId, setVarId] = useState('');
  const [varValue, setVarValue] = useState('');
  const [authedOnly, setAuthedOnly] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiFetch<{
        success?: boolean;
        app_variables?: AppVariableRecord[];
        user_variables?: UserVariableRecord[];
      }>(`/api/admin/apps/${encodeURIComponent(appId)}/variables?${qs.toString()}`);
      if (res.ok) {
        setAppVars(res.data.app_variables ?? []);
        setUserVars(res.data.user_variables ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [appId, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 150);
    return () => clearTimeout(timer);
  }, [load, refreshSignal]);

  async function handleSaveAppVar(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/variables`,
        {
          method: 'POST',
          body: JSON.stringify({ var_id: varId.trim(), var_value: varValue, authed_only: authedOnly }),
        }
      );
      if (res.ok) {
        toast.success(`Saved variable "${varId.trim()}".`);
        setVarId('');
        setVarValue('');
        await load();
      } else {
        toast.error(res.data.message || 'Failed to save variable.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(kind: 'app' | 'user', id: number, label: string) {
    const res = await apiFetch<{ success?: boolean; message?: string }>(
      `/api/admin/apps/${encodeURIComponent(appId)}/variables?kind=${kind}&id=${id}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      toast.success(`Deleted variable "${label}".`);
      await load();
    } else {
      toast.error(res.data.message || 'Failed to delete variable.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
        <button
          type="button"
          onClick={() => setSubTab('app')}
          className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            subTab === 'app' ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Server App Variables ({appVars.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('user')}
          className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            subTab === 'user' ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          User Variables ({userVars.length})
        </button>
      </div>

      {subTab === 'app' ? (
        <>
          <section className="xandip-glass rounded-2xl p-6">
            <h2 className="text-sm font-semibold text-zinc-100">Create / Update App Variable</h2>
            <p className="mt-1 text-xs text-zinc-400">
              Global server-side secrets or config served via <code className="font-mono text-zinc-300">POST /api/v1/var</code>.
            </p>
            <form onSubmit={handleSaveAppVar} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-3">
                <label htmlFor="var-id" className="mb-1.5 block text-xs font-medium text-zinc-400">
                  Variable ID
                </label>
                <input
                  id="var-id"
                  type="text"
                  required
                  maxLength={128}
                  placeholder="API_ENDPOINT"
                  value={varId}
                  onChange={(e) => setVarId(e.target.value)}
                  className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-xs placeholder-zinc-600"
                />
              </div>
              <div className="sm:col-span-5">
                <label htmlFor="var-val" className="mb-1.5 block text-xs font-medium text-zinc-400">
                  Value
                </label>
                <input
                  id="var-val"
                  type="text"
                  maxLength={4000}
                  placeholder="Secret or config payload"
                  value={varValue}
                  onChange={(e) => setVarValue(e.target.value)}
                  className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-xs placeholder-zinc-600"
                />
              </div>
              <div className="flex items-end sm:col-span-2">
                <label className="flex h-[34px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={authedOnly}
                    onChange={(e) => setAuthedOnly(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <span>Auth only</span>
                </label>
              </div>
              <div className="flex items-end sm:col-span-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="xandip-btn-primary inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  <span>Save Var</span>
                </button>
              </div>
            </form>
          </section>

          <section className="xandip-glass rounded-2xl">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-400">
                    <th className="px-4 py-3">Variable ID</th>
                    <th className="px-4 py-3">Value</th>
                    <th className="px-4 py-3">Access</th>
                    <th className="px-4 py-3">Created</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {loading ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-zinc-500">
                        Loading variables...
                      </td>
                    </tr>
                  ) : appVars.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-zinc-500">
                        No server app variables created yet.
                      </td>
                    </tr>
                  ) : (
                    appVars.map((v) => (
                      <tr key={v.id} className="transition-colors hover:bg-zinc-800/30">
                        <td className="px-4 py-2.5 font-mono text-emerald-400">{v.var_id}</td>
                        <td className="max-w-[280px] truncate px-4 py-2.5 font-mono text-zinc-200" title={v.var_value}>
                          {v.var_value}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[11px] text-zinc-300">
                            {v.authed_only ? 'Authed Only' : 'Public Init'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-zinc-500 tabular-nums">
                          {formatRelativeTime(v.created_at)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleDelete('app', v.id, v.var_id)}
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
        </>
      ) : (
        <section className="xandip-glass rounded-2xl">
          <div className="flex items-center justify-between gap-3 border-b border-zinc-800/80 p-4">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                placeholder="Filter by username, key, or value..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="xandip-input w-full rounded-lg py-1.5 pl-9 pr-3 text-xs placeholder-zinc-500"
              />
            </div>
            <p className="text-[11px] text-zinc-500">
              Saved via <code className="font-mono text-zinc-400">/api/v1/setvar</code>
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-400">
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Variable Name</th>
                  <th className="px-4 py-3">Value</th>
                  <th className="px-4 py-3">Updated</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-zinc-500">
                      Loading user variables...
                    </td>
                  </tr>
                ) : userVars.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-zinc-500">
                      No per-user cloud variables stored yet.
                    </td>
                  </tr>
                ) : (
                  userVars.map((uv) => (
                    <tr key={uv.id} className="transition-colors hover:bg-zinc-800/30">
                      <td className="px-4 py-2.5 font-medium text-zinc-100">{uv.username}</td>
                      <td className="px-4 py-2.5 font-mono text-emerald-400">{uv.var_name}</td>
                      <td className="max-w-[280px] truncate px-4 py-2.5 font-mono text-zinc-200" title={uv.var_value}>
                        {uv.var_value}
                      </td>
                      <td className="px-4 py-2.5 text-zinc-500 tabular-nums">
                        {formatRelativeTime(uv.updated_at)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete('user', uv.id, `${uv.username}.${uv.var_name}`)}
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
      )}
    </div>
  );
}
