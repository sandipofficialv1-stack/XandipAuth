'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Ban,
  Check,
  Copy,
  Download,
  Loader2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { apiFetch, formatDurationLabel, formatRelativeTime } from '@/lib/client-api';
import type { LicenseRecord } from '@/lib/types';

interface LicensesTabProps {
  appId: string;
  appName: string;
  refreshSignal: number;
  onMutated: () => void;
}

const DURATION_PRESETS = [
  { label: '1 Day', value: 1 },
  { label: '7 Days', value: 7 },
  { label: '30 Days', value: 30 },
  { label: '365 Days', value: 365 },
  { label: 'Lifetime', value: 0 },
];

export function LicensesTab({ appId, appName, refreshSignal, onMutated }: LicensesTabProps) {
  const [licenses, setLicenses] = useState<LicenseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'unused' | 'used' | 'banned'>('all');

  // Bulk generator state
  const [quantity, setQuantity] = useState(5);
  const [durationPreset, setDurationPreset] = useState<number | 'custom'>(30);
  const [customDays, setCustomDays] = useState(14);
  const [prefix, setPrefix] = useState('');
  const [note, setNote] = useState('');
  const [generating, setGenerating] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [copiedId, setCopiedId] = useState<number | 'all' | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadLicenses = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('filter', filter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiFetch<{ success?: boolean; licenses?: LicenseRecord[] }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/licenses?${qs.toString()}`
      );
      if (res.ok && res.data.licenses) {
        setLicenses(res.data.licenses);
      }
    } finally {
      setLoading(false);
    }
  }, [appId, filter, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadLicenses();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadLicenses, refreshSignal]);

  async function handleGenerate(e: FormEvent) {
    e.preventDefault();
    setGenerating(true);
    setStatusMessage(null);

    const days = durationPreset === 'custom' ? Number(customDays) : durationPreset;
    if (!Number.isFinite(days) || days < 0) {
      setStatusMessage({ tone: 'error', text: 'Duration must be 0 (Lifetime) or a positive number of days.' });
      setGenerating(false);
      return;
    }

    try {
      const res = await apiFetch<{ success?: boolean; count?: number; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/licenses`,
        {
          method: 'POST',
          body: JSON.stringify({
            quantity: Math.min(100, Math.max(1, Number(quantity))),
            duration_days: Math.round(days),
            prefix,
            note,
          }),
        }
      );

      if (res.ok && res.data.success) {
        setStatusMessage({
          tone: 'success',
          text: `Generated ${res.data.count ?? quantity} license key(s).`,
        });
        setNote('');
        await loadLicenses();
        onMutated();
      } else {
        setStatusMessage({ tone: 'error', text: res.data.message || 'Failed to generate keys.' });
      }
    } finally {
      setGenerating(false);
    }
  }

  async function handleCopyKey(id: number, key: string) {
    try {
      await navigator.clipboard.writeText(key);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  }

  async function handleCopyAllUnused() {
    const unused = licenses.filter((k) => !k.is_used && !k.is_banned).map((k) => k.license_key);
    if (unused.length === 0) {
      setStatusMessage({ tone: 'error', text: 'No unused keys in the current view.' });
      return;
    }
    try {
      await navigator.clipboard.writeText(unused.join('\n'));
      setCopiedId('all');
      setStatusMessage({ tone: 'success', text: `Copied ${unused.length} unused key(s) to clipboard.` });
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  }

  function handleExportTxt() {
    const lines = licenses.map((k) => k.license_key);
    if (lines.length === 0) return;
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = appName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.download = `${safeName}-keys-${filter}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function handleToggleBan(lic: LicenseRecord) {
    setBusyId(lic.id);
    try {
      const res = await apiFetch<{ success?: boolean }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/licenses/${lic.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ is_banned: !lic.is_banned }),
        }
      );
      if (res.ok) {
        await loadLicenses();
        onMutated();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(lic: LicenseRecord) {
    setBusyId(lic.id);
    try {
      const res = await apiFetch<{ success?: boolean }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/licenses/${lic.id}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        await loadLicenses();
        onMutated();
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Bulk Key Generator */}
      <section className="xandip-glass rounded-2xl p-6">
        <div className="mb-5">
          <h2 className="text-sm font-semibold text-zinc-100">Bulk Key Generator</h2>
          <p className="mt-1 text-xs text-zinc-400">
            Generate between 1 and 100 cryptographically random license keys.
          </p>
        </div>

        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {DURATION_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setDurationPreset(preset.value)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  durationPreset === preset.value
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'border border-zinc-800 bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                {preset.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setDurationPreset('custom')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                durationPreset === 'custom'
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'border border-zinc-800 bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              Custom Days
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label htmlFor="key-qty" className="mb-1.5 block text-xs font-medium text-zinc-400">
                Quantity (1–100)
              </label>
              <input
                id="key-qty"
                type="number"
                min={1}
                max={100}
                required
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100 tabular-nums outline-none focus:border-emerald-500"
              />
            </div>

            {durationPreset === 'custom' ? (
              <div>
                <label
                  htmlFor="key-custom-days"
                  className="mb-1.5 block text-xs font-medium text-zinc-400"
                >
                  Duration (Days)
                </label>
                <input
                  id="key-custom-days"
                  type="number"
                  min={0}
                  max={36500}
                  required
                  value={customDays}
                  onChange={(e) => setCustomDays(Number(e.target.value))}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100 tabular-nums outline-none focus:border-emerald-500"
                />
              </div>
            ) : null}

            <div>
              <label
                htmlFor="key-prefix"
                className="mb-1.5 block text-xs font-medium text-zinc-400"
              >
                Prefix (Optional)
              </label>
              <input
                id="key-prefix"
                type="text"
                maxLength={16}
                placeholder="PRO-"
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100 placeholder-zinc-600 outline-none focus:border-emerald-500"
              />
            </div>

            <div className={durationPreset === 'custom' ? 'lg:col-span-1' : 'lg:col-span-2'}>
              <label htmlFor="key-note" className="mb-1.5 block text-xs font-medium text-zinc-400">
                Note (Optional)
              </label>
              <input
                id="key-note"
                type="text"
                maxLength={250}
                placeholder="Campaign or customer reference"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={generating}
                className="xandip-btn-primary inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
              >
                {generating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>{generating ? 'Generating...' : 'Generate Keys'}</span>
              </button>
            </div>
          </div>

          {statusMessage ? (
            <p
              className={`text-xs font-medium ${
                statusMessage.tone === 'success' ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {statusMessage.text}
            </p>
          ) : null}
        </form>
      </section>

      {/* Filter Toolbar & Table */}
      <section className="xandip-glass rounded-2xl">
        <div className="flex flex-col gap-4 border-b border-zinc-800/80 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                placeholder="Search key, user, or note..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-1.5 pl-9 pr-3 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500"
              />
            </div>

            <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
              {(['all', 'unused', 'used', 'banned'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                    filter === tab
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyAllUnused}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                copiedId === 'all'
                  ? 'animate-copy-pulse border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-700/70 bg-zinc-950/80 text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              {copiedId === 'all' ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-zinc-400" />
              )}
              <span>Copy All Unused</span>
            </button>
            <button
              type="button"
              onClick={handleExportTxt}
              disabled={licenses.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-zinc-400" />
              <span>Export .txt</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-400">
                <th className="px-4 py-3">License Key</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Used By</th>
                <th className="px-4 py-3">Note</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                    Loading license keys...
                  </td>
                </tr>
              ) : licenses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                    No license keys match your filter. Generate keys above to get started.
                  </td>
                </tr>
              ) : (
                licenses.map((lic) => {
                  const statusLabel = lic.is_banned ? 'Banned' : lic.is_used ? 'Used' : 'Unused';
                  const statusClass = lic.is_banned
                    ? 'bg-rose-500/10 text-rose-400'
                    : lic.is_used
                    ? 'bg-indigo-500/10 text-indigo-300'
                    : 'bg-emerald-500/10 text-emerald-400';

                  return (
                    <tr key={lic.id} className="transition-colors hover:bg-zinc-800/30">
                      <td className="px-4 py-2.5 font-mono text-zinc-100">{lic.license_key}</td>
                      <td className="px-4 py-2.5 text-zinc-300 tabular-nums">
                        {formatDurationLabel(lic.duration_days)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-medium ${statusClass}`}>
                          {statusLabel}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-zinc-400">
                        {lic.used_by || '—'}
                      </td>
                      <td className="max-w-[180px] truncate px-4 py-2.5 text-zinc-400">
                        {lic.note || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-zinc-500 tabular-nums whitespace-nowrap">
                        {formatRelativeTime(lic.created_at)}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyKey(lic.id, lic.license_key)}
                            title="Copy key"
                            className="rounded p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
                          >
                            {copiedId === lic.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === lic.id}
                            onClick={() => handleToggleBan(lic)}
                            title={lic.is_banned ? 'Unban key' : 'Ban key'}
                            className={`rounded p-1.5 transition-colors hover:bg-zinc-800 ${
                              lic.is_banned
                                ? 'text-emerald-400 hover:text-emerald-300'
                                : 'text-amber-400 hover:text-amber-300'
                            }`}
                          >
                            <Ban className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === lic.id}
                            onClick={() => handleDelete(lic)}
                            title="Delete key"
                            className="rounded p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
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
