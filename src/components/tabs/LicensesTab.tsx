'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Ban,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  apiFetch,
  csvEscape,
  downloadTextFile,
  formatDurationLabel,
  formatRelativeTime,
} from '@/lib/client-api';
import type { DurationUnit, LicenseRecord, SubscriptionRecord } from '@/lib/types';
import { Modal } from '@/components/Modal';
import { useToast } from '@/components/ToastProvider';

interface LicensesTabProps {
  appId: string;
  appName: string;
  refreshSignal: number;
  onMutated: () => void;
}

export function LicensesTab({ appId, appName, refreshSignal, onMutated }: LicensesTabProps) {
  const toast = useToast();
  const [licenses, setLicenses] = useState<LicenseRecord[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'unused' | 'used' | 'banned'>('all');

  // Generator state
  const [mode, setMode] = useState<'bulk' | 'custom'>('bulk');
  const [quantity, setQuantity] = useState(5);
  const [customKey, setCustomKey] = useState('');
  const [mask, setMask] = useState('XANDIP-XXXX-XXXX-XXXX');
  const [prefix, setPrefix] = useState('');
  const [subscription, setSubscription] = useState('default');
  const [durationAmount, setDurationAmount] = useState(30);
  const [durationUnit, setDurationUnit] = useState<DurationUnit>('days');
  const [maxUses, setMaxUses] = useState(1);
  const [note, setNote] = useState('');
  const [generating, setGenerating] = useState(false);

  const [copiedId, setCopiedId] = useState<number | 'all' | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  // Ban modal
  const [banTarget, setBanTarget] = useState<LicenseRecord | null>(null);
  const [banReason, setBanReason] = useState('');
  const [modalBusy, setModalBusy] = useState(false);

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<LicenseRecord | null>(null);
  const [deleteReason, setDeleteReason] = useState('');

  const loadSubscriptions = useCallback(async () => {
    const res = await apiFetch<{ success?: boolean; subscriptions?: SubscriptionRecord[] }>(
      `/api/admin/apps/${encodeURIComponent(appId)}/subscriptions`
    );
    if (res.ok && res.data.subscriptions) {
      setSubscriptions(res.data.subscriptions);
      if (
        res.data.subscriptions.length > 0 &&
        !res.data.subscriptions.some((s) => s.name === subscription)
      ) {
        setSubscription(res.data.subscriptions[0].name);
      }
    }
  }, [appId, subscription]);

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
    void loadSubscriptions();
  }, [loadSubscriptions, refreshSignal]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadLicenses();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadLicenses, refreshSignal]);

  async function handleGenerate(e: FormEvent) {
    e.preventDefault();
    setGenerating(true);

    const amount = durationUnit === 'lifetime' ? 0 : Math.max(0, Math.round(Number(durationAmount)));
    const payload =
      mode === 'custom'
        ? {
            mode: 'custom',
            license_key: customKey.trim(),
            subscription,
            duration_amount: amount,
            duration_unit: amount === 0 ? 'lifetime' : durationUnit,
            max_uses: Math.max(1, Number(maxUses) || 1),
            note,
          }
        : {
            mode: 'bulk',
            quantity: Math.min(100, Math.max(1, Number(quantity) || 1)),
            mask: mask.trim(),
            prefix: prefix.trim(),
            subscription,
            duration_amount: amount,
            duration_unit: amount === 0 ? 'lifetime' : durationUnit,
            max_uses: Math.max(1, Number(maxUses) || 1),
            note,
          };

    try {
      const res = await apiFetch<{ success?: boolean; count?: number; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/licenses`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );

      if (res.ok && res.data.success) {
        toast.success(
          mode === 'custom'
            ? `Created custom key "${customKey.trim()}".`
            : `Generated ${res.data.count ?? quantity} license key(s).`
        );
        setNote('');
        if (mode === 'custom') setCustomKey('');
        await loadLicenses();
        onMutated();
      } else {
        toast.error(res.data.message || 'Failed to create license key(s).');
      }
    } finally {
      setGenerating(false);
    }
  }

  async function handleCopyKey(id: number, key: string) {
    try {
      await navigator.clipboard.writeText(key);
      setCopiedId(id);
      toast.success('License key copied.');
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      toast.error('Clipboard access denied.');
    }
  }

  async function handleCopyAllUnused() {
    const unused = licenses.filter((k) => !k.is_used && !k.is_banned).map((k) => k.license_key);
    if (unused.length === 0) {
      toast.warning('No unused keys in the current view.');
      return;
    }
    try {
      await navigator.clipboard.writeText(unused.join('\n'));
      setCopiedId('all');
      toast.success(`Copied ${unused.length} unused key(s).`);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      toast.error('Clipboard access denied.');
    }
  }

  function handleExportTxt() {
    if (licenses.length === 0) return;
    const safeName = appName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadTextFile(`${safeName}-keys-${filter}.txt`, licenses.map((k) => k.license_key).join('\n') + '\n');
    toast.success(`Exported ${licenses.length} key(s) as .txt`);
  }

  function handleExportCsv() {
    if (licenses.length === 0) return;
    const header = [
      'license_key',
      'subscription',
      'duration',
      'used_count',
      'max_uses',
      'status',
      'used_by',
      'ban_reason',
      'note',
      'created_at',
    ].join(',');
    const rows = licenses.map((k) => {
      const status = k.is_banned ? 'Banned' : k.is_used ? 'Used' : 'Unused';
      return [
        csvEscape(k.license_key),
        csvEscape(k.subscription),
        csvEscape(formatDurationLabel(k.duration_days, k.duration_unit)),
        csvEscape(k.used_count),
        csvEscape(k.max_uses),
        csvEscape(status),
        csvEscape(k.used_by || ''),
        csvEscape(k.ban_reason || ''),
        csvEscape(k.note || ''),
        csvEscape(k.created_at),
      ].join(',');
    });
    const safeName = appName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadTextFile(`${safeName}-keys-${filter}.csv`, [header, ...rows].join('\n') + '\n', 'text/csv;charset=utf-8');
    toast.success(`Exported ${licenses.length} key(s) as .csv`);
  }

  async function handleConfirmBan(e: FormEvent) {
    e.preventDefault();
    if (!banTarget) return;
    if (!banReason.trim()) {
      toast.error('Please enter a ban reason.');
      return;
    }
    setModalBusy(true);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/licenses/${banTarget.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ is_banned: true, reason: banReason.trim() }),
        }
      );
      if (res.ok) {
        toast.success(`Banned key ${banTarget.license_key}.`);
        setBanTarget(null);
        setBanReason('');
        await loadLicenses();
        onMutated();
      } else {
        toast.error(res.data.message || 'Failed to ban key.');
      }
    } finally {
      setModalBusy(false);
    }
  }

  async function handleUnban(lic: LicenseRecord) {
    setBusyId(lic.id);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/licenses/${lic.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ is_banned: false, reason: 'Unbanned by administrator' }),
        }
      );
      if (res.ok) {
        toast.success(`Unbanned key ${lic.license_key}.`);
        await loadLicenses();
        onMutated();
      } else {
        toast.error(res.data.message || 'Failed to unban key.');
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete(e: FormEvent) {
    e.preventDefault();
    if (!deleteTarget) return;
    if (!deleteReason.trim()) {
      toast.error('Please enter a delete reason for the audit log.');
      return;
    }
    setModalBusy(true);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/licenses/${deleteTarget.id}`,
        {
          method: 'DELETE',
          body: JSON.stringify({ reason: deleteReason.trim() }),
        }
      );
      if (res.ok) {
        toast.success(`Deleted key ${deleteTarget.license_key}.`);
        setDeleteTarget(null);
        setDeleteReason('');
        await loadLicenses();
        onMutated();
      } else {
        toast.error(res.data.message || 'Failed to delete key.');
      }
    } finally {
      setModalBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Key Generator Card */}
      <section className="xandip-glass rounded-2xl p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">License Key Generator</h2>
            <p className="mt-1 text-xs text-zinc-400">
              Generate masked bulk keys or create an exact custom license key with duplicate protection.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
            <button
              type="button"
              onClick={() => setMode('bulk')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'bulk' ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Random / Masked Bulk
            </button>
            <button
              type="button"
              onClick={() => setMode('custom')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'custom' ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Custom Exact Key
            </button>
          </div>
        </div>

        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {mode === 'bulk' ? (
              <>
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
                    className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-sm tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="key-mask" className="mb-1.5 block text-xs font-medium text-zinc-400">
                    Key Mask (X = random)
                  </label>
                  <input
                    id="key-mask"
                    type="text"
                    maxLength={64}
                    placeholder="XANDIP-XXXX-XXXX"
                    value={mask}
                    onChange={(e) => setMask(e.target.value)}
                    className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-sm placeholder-zinc-600"
                  />
                </div>

                <div>
                  <label htmlFor="key-prefix" className="mb-1.5 block text-xs font-medium text-zinc-400">
                    Prefix (if mask empty)
                  </label>
                  <input
                    id="key-prefix"
                    type="text"
                    maxLength={20}
                    placeholder="PRO-"
                    value={prefix}
                    onChange={(e) => setPrefix(e.target.value)}
                    className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-sm placeholder-zinc-600"
                  />
                </div>
              </>
            ) : (
              <div className="sm:col-span-2 lg:col-span-3">
                <label htmlFor="custom-key" className="mb-1.5 block text-xs font-medium text-zinc-400">
                  Custom Exact License Key
                </label>
                <input
                  id="custom-key"
                  type="text"
                  required
                  minLength={2}
                  maxLength={128}
                  placeholder="e.g., VIP-FOUNDER-2026"
                  value={customKey}
                  onChange={(e) => setCustomKey(e.target.value)}
                  className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-sm placeholder-zinc-600"
                />
              </div>
            )}

            <div>
              <label htmlFor="key-sub" className="mb-1.5 block text-xs font-medium text-zinc-400">
                Subscription Tier
              </label>
              <select
                id="key-sub"
                value={subscription}
                onChange={(e) => setSubscription(e.target.value)}
                className="xandip-input w-full rounded-lg px-3 py-2 text-sm text-zinc-100"
              >
                {(subscriptions.length > 0
                  ? subscriptions
                  : [{ id: 0, app_id: appId, name: 'default', level: 1, created_at: '' }]
                ).map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name} (Lv {s.level})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label htmlFor="key-unit" className="mb-1.5 block text-xs font-medium text-zinc-400">
                Duration Unit
              </label>
              <select
                id="key-unit"
                value={durationUnit}
                onChange={(e) => setDurationUnit(e.target.value as DurationUnit)}
                className="xandip-input w-full rounded-lg px-3 py-2 text-sm text-zinc-100"
              >
                <option value="minutes">Minutes</option>
                <option value="hours">Hours</option>
                <option value="days">Days</option>
                <option value="lifetime">Lifetime</option>
              </select>
            </div>

            <div>
              <label htmlFor="key-amount" className="mb-1.5 block text-xs font-medium text-zinc-400">
                Duration Amount
              </label>
              <input
                id="key-amount"
                type="number"
                min={0}
                max={525600}
                disabled={durationUnit === 'lifetime'}
                value={durationUnit === 'lifetime' ? 0 : durationAmount}
                onChange={(e) => setDurationAmount(Number(e.target.value))}
                className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-sm tabular-nums disabled:opacity-40"
              />
            </div>

            <div>
              <label htmlFor="key-max-uses" className="mb-1.5 block text-xs font-medium text-zinc-400">
                Max Uses
              </label>
              <input
                id="key-max-uses"
                type="number"
                min={1}
                max={10000}
                value={maxUses}
                onChange={(e) => setMaxUses(Number(e.target.value))}
                className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-sm tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="key-note" className="mb-1.5 block text-xs font-medium text-zinc-400">
                Note (Optional)
              </label>
              <input
                id="key-note"
                type="text"
                maxLength={250}
                placeholder="Reseller / promo note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="xandip-input w-full rounded-lg px-3 py-2 text-sm placeholder-zinc-600"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={generating}
                className="xandip-btn-primary inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
              >
                {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                <span>{mode === 'custom' ? 'Create Key' : 'Generate Keys'}</span>
              </button>
            </div>
          </div>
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
                placeholder="Search key, tier, user, or note..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="xandip-input w-full rounded-lg py-1.5 pl-9 pr-3 text-xs placeholder-zinc-500"
              />
            </div>

            <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
              {(['all', 'unused', 'used', 'banned'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                    filter === tab ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              <span>Copy Unused</span>
            </button>
            <button
              type="button"
              onClick={handleExportTxt}
              disabled={licenses.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-zinc-400" />
              <span>.txt</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={licenses.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 disabled:opacity-40 whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-zinc-400" />
              <span>.csv</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-400">
                <th className="px-4 py-3">License Key</th>
                <th className="px-4 py-3">Tier</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">Uses</th>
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
                  <td colSpan={9} className="px-4 py-10 text-center text-zinc-500">
                    Loading license keys...
                  </td>
                </tr>
              ) : licenses.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-zinc-500">
                    No license keys match your filter. Generate or create keys above.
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
                      <td className="px-4 py-2.5">
                        <span className="inline-block rounded border border-zinc-700/70 bg-zinc-900 px-1.5 py-0.5 text-[11px] font-medium text-zinc-300">
                          {lic.subscription || 'default'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-zinc-300 tabular-nums whitespace-nowrap">
                        {formatDurationLabel(lic.duration_days, lic.duration_unit)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-zinc-300 tabular-nums">
                        {lic.used_count}/{lic.max_uses}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          title={lic.is_banned && lic.ban_reason ? `Ban reason: ${lic.ban_reason}` : undefined}
                          className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-medium ${statusClass}`}
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-zinc-400">{lic.used_by || '—'}</td>
                      <td className="max-w-[160px] truncate px-4 py-2.5 text-zinc-400" title={lic.note}>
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
                          {lic.is_banned ? (
                            <button
                              type="button"
                              disabled={busyId === lic.id}
                              onClick={() => handleUnban(lic)}
                              title="Unban key"
                              className="rounded p-1.5 text-emerald-400 transition-colors hover:bg-zinc-800 hover:text-emerald-300"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setBanReason('');
                                setBanTarget(lic);
                              }}
                              title="Ban key"
                              className="rounded p-1.5 text-amber-400 transition-colors hover:bg-zinc-800 hover:text-amber-300"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteReason('');
                              setDeleteTarget(lic);
                            }}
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

      {/* Ban License Modal */}
      <Modal
        open={Boolean(banTarget)}
        onClose={() => setBanTarget(null)}
        title={`Ban License Key`}
        description={banTarget ? `Key: ${banTarget.license_key}` : undefined}
      >
        <form onSubmit={handleConfirmBan} className="space-y-4">
          <div>
            <label htmlFor="lic-ban-reason" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Ban Reason (Required)
            </label>
            <input
              id="lic-ban-reason"
              type="text"
              required
              maxLength={500}
              placeholder="e.g., Chargeback / leaked key"
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 text-sm text-zinc-100 focus:border-amber-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBanTarget(null)}
              className="rounded-lg border border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={modalBusy || !banReason.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {modalBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span>Ban License</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete License Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete License Key"
        description={
          deleteTarget
            ? `Permanently delete ${deleteTarget.license_key}. A record is saved in Audit History.`
            : undefined
        }
      >
        <form onSubmit={handleConfirmDelete} className="space-y-4">
          <div>
            <label htmlFor="lic-del-reason" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Delete Reason (Required)
            </label>
            <input
              id="lic-del-reason"
              type="text"
              required
              maxLength={500}
              placeholder="e.g., Issued in error / cleanup"
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 text-sm text-zinc-100 focus:border-rose-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-lg border border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={modalBusy || !deleteReason.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
            >
              {modalBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span>Delete Key</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
