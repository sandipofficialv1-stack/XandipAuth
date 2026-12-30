'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiFetch, formatRelativeTime } from '@/lib/client-api';
import type { AppHashRecord, AppRecord, AppStats } from '@/lib/types';
import { Modal } from '@/components/Modal';
import { useToast } from '@/components/ToastProvider';

interface ActivityPoint {
  day: string;
  count: number;
}

interface OverviewTabProps {
  app: AppRecord;
  stats: AppStats | null;
  activity: ActivityPoint[];
  loading: boolean;
  onAppUpdated: (updated: AppRecord) => void;
  onAppDeleted: (appId: string) => void;
}

export function OverviewTab({
  app,
  stats,
  activity,
  loading,
  onAppUpdated,
  onAppDeleted,
}: OverviewTabProps) {
  const toast = useToast();
  const [showSecret, setShowSecret] = useState(false);
  const [copiedField, setCopiedField] = useState<'id' | 'secret' | null>(null);

  const [name, setName] = useState(app.name);
  const [platform, setPlatform] = useState(app.platform);
  const [version, setVersion] = useState(app.version);
  const [downloadUrl, setDownloadUrl] = useState(app.download_url);
  const [isActive, setIsActive] = useState(app.is_active);
  const [pausedMessage, setPausedMessage] = useState(app.paused_message || '');
  const [hwidLock, setHwidLock] = useState(app.hwid_lock);
  const [minHwidLength, setMinHwidLength] = useState(app.min_hwid_length ?? 4);
  const [hashCheck, setHashCheck] = useState(Boolean(app.hash_check));
  const [discordWebhook, setDiscordWebhook] = useState(app.discord_webhook || '');
  const [sessionExpiryMinutes, setSessionExpiryMinutes] = useState(app.session_expiry_minutes ?? 60);

  const [saving, setSaving] = useState(false);

  const [hashes, setHashes] = useState<AppHashRecord[]>([]);
  const [hashesLoading, setHashesLoading] = useState(true);
  const [newHashValue, setNewHashValue] = useState('');
  const [newHashLabel, setNewHashLabel] = useState('');
  const [addingHash, setAddingHash] = useState(false);
  const [deletingHashId, setDeletingHashId] = useState<number | null>(null);
  const [copiedHashId, setCopiedHashId] = useState<number | null>(null);

  const [regenModalOpen, setRegenModalOpen] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);

  const loadHashes = useCallback(async () => {
    setHashesLoading(true);
    try {
      const res = await apiFetch<{ success?: boolean; hashes?: AppHashRecord[] }>(
        `/api/admin/apps/${encodeURIComponent(app.app_id)}/hashes`
      );
      if (res.ok && Array.isArray(res.data.hashes)) {
        setHashes(res.data.hashes);
      }
    } finally {
      setHashesLoading(false);
    }
  }, [app.app_id]);

  useEffect(() => {
    setName(app.name);
    setPlatform(app.platform);
    setVersion(app.version);
    setDownloadUrl(app.download_url);
    setIsActive(app.is_active);
    setPausedMessage(app.paused_message || '');
    setHwidLock(app.hwid_lock);
    setMinHwidLength(app.min_hwid_length ?? 4);
    setHashCheck(Boolean(app.hash_check));
    setDiscordWebhook(app.discord_webhook || '');
    setSessionExpiryMinutes(app.session_expiry_minutes ?? 60);
    setShowSecret(false);
    setNewHashValue('');
    setNewHashLabel('');
  }, [app]);

  useEffect(() => {
    void loadHashes();
  }, [loadHashes]);

  async function handleCopy(value: string, field: 'id' | 'secret') {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      toast.success(field === 'id' ? 'App ID copied.' : 'App Secret copied.');
      setTimeout(() => setCopiedField(null), 1500);
    } catch {
      toast.error('Unable to access clipboard.');
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSaving(true);

    try {
      const res = await apiFetch<{ success?: boolean; app?: AppRecord; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(app.app_id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name,
            platform,
            version,
            download_url: downloadUrl,
            is_active: isActive,
            paused_message: pausedMessage,
            hwid_lock: hwidLock,
            min_hwid_length: Math.max(1, Math.min(128, Number(minHwidLength) || 4)),
            hash_check: hashCheck,
            discord_webhook: discordWebhook,
            session_expiry_minutes: Math.max(5, Math.min(10080, Number(sessionExpiryMinutes) || 60)),
          }),
        }
      );

      if (!res.ok || !res.data.app) {
        toast.error(res.data.message || 'Failed to update settings.');
      } else {
        onAppUpdated(res.data.app);
        toast.success('Application settings saved.');
      }
    } catch {
      toast.error('Network error while saving settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddHash(e: FormEvent) {
    e.preventDefault();
    const cleaned = newHashValue.trim();
    if (cleaned.length < 8) {
      toast.error('Enter a valid hex hash (MD5 or SHA-256, at least 8 characters).');
      return;
    }
    setAddingHash(true);
    try {
      const res = await apiFetch<{ success?: boolean; hash?: AppHashRecord; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(app.app_id)}/hashes`,
        {
          method: 'POST',
          body: JSON.stringify({
            hash_value: cleaned,
            label: newHashLabel.trim(),
          }),
        }
      );
      if (res.status === 409) {
        toast.info(res.data.message || 'That hash is already approved for this app.');
        return;
      }
      if (!res.ok || !res.data.hash) {
        toast.error(res.data.message || 'Failed to add approved hash.');
        return;
      }
      setHashes((prev) => [res.data.hash!, ...prev]);
      setNewHashValue('');
      setNewHashLabel('');
      toast.success('Build hash added to allowlist.');
    } catch {
      toast.error('Network error while adding hash.');
    } finally {
      setAddingHash(false);
    }
  }

  async function handleDeleteHash(hashId: number) {
    setDeletingHashId(hashId);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(app.app_id)}/hashes?id=${encodeURIComponent(String(hashId))}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setHashes((prev) => prev.filter((item) => item.id !== hashId));
        toast.success('Hash removed from allowlist.');
      } else {
        toast.error(res.data.message || 'Failed to delete hash.');
      }
    } catch {
      toast.error('Network error while deleting hash.');
    } finally {
      setDeletingHashId(null);
    }
  }

  async function handleCopyHash(hash: AppHashRecord) {
    try {
      await navigator.clipboard.writeText(hash.hash_value);
      setCopiedHashId(hash.id);
      toast.success('Hash copied.');
      setTimeout(() => setCopiedHashId(null), 1500);
    } catch {
      toast.error('Unable to access clipboard.');
    }
  }

  async function handleRegenerateSecret() {
    setRegenerating(true);
    try {
      const res = await apiFetch<{ success?: boolean; app?: AppRecord; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(app.app_id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ regenerate_secret: true }),
        }
      );
      if (res.ok && res.data.app) {
        onAppUpdated(res.data.app);
        setShowSecret(true);
        setRegenModalOpen(false);
        toast.warning('App secret rotated. Update your client binaries with the new secret.');
      } else {
        toast.error(res.data.message || 'Failed to regenerate secret.');
        setRegenModalOpen(false);
      }
    } finally {
      setRegenerating(false);
    }
  }

  async function handleDeleteApp() {
    if (!deleteReason.trim()) {
      toast.error('Please enter a deletion reason for the permanent audit log.');
      return;
    }
    setDeleting(true);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(app.app_id)}`,
        {
          method: 'DELETE',
          body: JSON.stringify({ reason: deleteReason.trim() }),
        }
      );
      if (res.ok) {
        setDeleteModalOpen(false);
        toast.success(`Application "${app.name}" deleted and recorded in audit history.`);
        onAppDeleted(app.app_id);
      } else {
        toast.error(res.data.message || 'Failed to delete application.');
        setDeleteModalOpen(false);
      }
    } finally {
      setDeleting(false);
    }
  }

  const statItems = [
    { label: 'Total Users', value: stats?.total_users ?? 0, sub: 'Registered accounts' },
    { label: 'Active Users', value: stats?.active_users ?? 0, sub: 'Valid & unbanned' },
    {
      label: 'Total / Unused Keys',
      value: `${stats?.total_keys ?? 0} / ${stats?.unused_keys ?? 0}`,
      sub: 'Issued vs available',
    },
    { label: 'Active Sessions', value: stats?.active_sessions ?? 0, sub: 'Live client tokens' },
    { label: 'Blocked Attempts', value: stats?.blocked_attempts ?? 0, sub: 'Blacklisted & banned' },
    { label: 'Recent Logins', value: stats?.recent_logins ?? 0, sub: 'Past 7 days' },
  ];

  const days: ActivityPoint[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    const found = activity.find((a) => a.day === key);
    days.push({ day: key, count: found?.count ?? 0 });
  }
  const maxCount = Math.max(1, ...days.map((d) => d.count));

  return (
    <div className="space-y-6">
      {/* 6-Card KPI Stat Strip */}
      <section aria-label="Application metrics">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
          {statItems.map((item, idx) => (
            <div
              key={item.label}
              style={{ animationDelay: `${idx * 45}ms` }}
              className="xandip-glass xandip-glass-hover animate-slide-up rounded-xl p-4"
            >
              <p className="text-[11px] font-medium text-zinc-400">{item.label}</p>
              <p className="mt-2 font-mono text-xl font-semibold tracking-tight text-zinc-50 tabular-nums">
                {loading && !stats
                  ? '—'
                  : typeof item.value === 'number'
                  ? item.value.toLocaleString()
                  : item.value}
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">{item.sub}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Credentials + 7-Day Activity Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section
          className="xandip-glass animate-slide-up rounded-2xl p-6 lg:col-span-7"
          style={{ animationDelay: '150ms' }}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Application Credentials</h2>
              <p className="mt-1 text-xs text-zinc-400">
                Created {formatRelativeTime(app.created_at)} · {app.platform} · v{app.version}
              </p>
            </div>
            <span
              className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                app.is_active
                  ? 'border border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
                  : 'border border-amber-500/25 bg-amber-500/10 text-amber-400'
              }`}
            >
              {app.is_active ? 'Active' : 'Paused'}
            </span>
          </div>

          <div className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">App ID</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={app.app_id}
                  className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-xs text-zinc-200"
                />
                <button
                  type="button"
                  onClick={() => handleCopy(app.app_id, 'id')}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-all whitespace-nowrap ${
                    copiedField === 'id'
                      ? 'animate-copy-pulse border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-700/70 bg-zinc-900/90 text-zinc-200 hover:border-zinc-600 hover:bg-zinc-800'
                  }`}
                >
                  {copiedField === 'id' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-zinc-400" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">App Secret</label>
              <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <div className="relative w-full">
                  <input
                    type={showSecret ? 'text' : 'password'}
                    readOnly
                    value={app.app_secret}
                    className="xandip-input w-full rounded-lg px-3 py-2 pr-9 font-mono text-xs text-zinc-200"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((prev) => !prev)}
                    aria-label={showSecret ? 'Hide app secret' : 'Show app secret'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 transition-colors hover:text-zinc-200"
                  >
                    {showSecret ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(app.app_secret, 'secret')}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-all whitespace-nowrap ${
                    copiedField === 'secret'
                      ? 'animate-copy-pulse border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-700/70 bg-zinc-900/90 text-zinc-200 hover:border-zinc-600 hover:bg-zinc-800'
                  }`}
                >
                  {copiedField === 'secret' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-zinc-400" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setRegenModalOpen(true)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-700/70 bg-zinc-900/90 px-3 py-2 text-xs font-medium text-amber-300 transition-all hover:border-amber-500/40 hover:bg-amber-950/35 whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Regenerate</span>
                </button>
              </div>
              <p className="mt-2 text-[11px] text-zinc-500">
                Keep your app secret private. Rotating it immediately invalidates old client builds.
              </p>
            </div>
          </div>
        </section>

        {/* Real 7-day authentication activity */}
        <section
          className="xandip-glass animate-slide-up flex flex-col rounded-2xl p-6 lg:col-span-5"
          style={{ animationDelay: '210ms' }}
        >
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">7-Day Authentication Volume</h2>
            <p className="mt-1 text-xs text-zinc-400">
              Successful registrations, logins, and key activations.
            </p>
          </div>
          <div className="mt-6 flex flex-1 items-end gap-2 pt-4">
            {days.map((point, idx) => {
              const heightPct =
                point.count === 0 ? 8 : Math.max(16, Math.round((point.count / maxCount) * 100));
              const shortLabel = point.day.slice(5);
              return (
                <div key={point.day} className="flex flex-1 flex-col items-center gap-2">
                  <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
                    {point.count}
                  </span>
                  <div className="flex h-24 w-full items-end">
                    <div
                      title={`${point.day}: ${point.count} successful auths`}
                      style={{
                        height: `${heightPct}%`,
                        animationDelay: `${230 + idx * 45}ms`,
                      }}
                      className={`animate-bar-grow w-full rounded-t-md transition-colors ${
                        point.count > 0
                          ? 'bg-gradient-to-t from-emerald-600/75 to-emerald-400/90 shadow-[0_0_16px_-4px_rgba(16,185,129,0.5)]'
                          : 'bg-zinc-800/70'
                      }`}
                    />
                  </div>
                  <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
                    {shortLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Application Settings Form */}
      <section
        className="xandip-glass animate-slide-up rounded-2xl p-6"
        style={{ animationDelay: '260ms' }}
      >
        <h2 className="text-sm font-semibold text-zinc-100">Application Settings & Security</h2>
        <p className="mt-1 text-xs text-zinc-400">
          Control version enforcement, paused message, HWID rules, binary hash check, session expiry, and Discord alerts.
        </p>

        <form onSubmit={handleSaveSettings} className="mt-6 space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="app-name" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Application Name
              </label>
              <input
                id="app-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="xandip-input w-full rounded-lg px-3 py-2 text-sm text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="app-platform"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                Platform Tag
              </label>
              <input
                id="app-platform"
                type="text"
                required
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                placeholder="Desktop & Android"
                className="xandip-input w-full rounded-lg px-3 py-2 text-sm text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="app-version"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                Required Client Version
              </label>
              <input
                id="app-version"
                type="text"
                required
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="1.0"
                className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-sm text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="app-download-url"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                Update Download URL
              </label>
              <input
                id="app-download-url"
                type="url"
                value={downloadUrl}
                onChange={(e) => setDownloadUrl(e.target.value)}
                placeholder="https://example.com/releases/latest"
                className="xandip-input w-full rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600"
              />
            </div>

            <div>
              <label
                htmlFor="app-paused-msg"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                Paused / Maintenance Message
              </label>
              <input
                id="app-paused-msg"
                type="text"
                maxLength={500}
                value={pausedMessage}
                onChange={(e) => setPausedMessage(e.target.value)}
                placeholder="Scheduled maintenance — back shortly."
                className="xandip-input w-full rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600"
              />
            </div>

            <div>
              <label
                htmlFor="app-discord-webhook"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                Discord Alert Webhook URL
              </label>
              <input
                id="app-discord-webhook"
                type="url"
                value={discordWebhook}
                onChange={(e) => setDiscordWebhook(e.target.value)}
                placeholder="https://discord.com/api/webhooks/..."
                className="xandip-input w-full rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600"
              />
            </div>

            <div>
              <label
                htmlFor="app-min-hwid"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                Minimum HWID Length
              </label>
              <input
                id="app-min-hwid"
                type="number"
                min={1}
                max={128}
                value={minHwidLength}
                onChange={(e) => setMinHwidLength(Number(e.target.value))}
                className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-sm text-zinc-100 tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="app-session-expiry"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                Session Expiry (Minutes)
              </label>
              <input
                id="app-session-expiry"
                type="number"
                min={5}
                max={10080}
                value={sessionExpiryMinutes}
                onChange={(e) => setSessionExpiryMinutes(Number(e.target.value))}
                className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-sm text-zinc-100 tabular-nums"
              />
            </div>
          </div>

          {/* Toggles */}
          <div className="grid grid-cols-1 gap-4 border-t border-zinc-800/80 pt-5 md:grid-cols-3">
            <label className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-4 transition-colors hover:border-zinc-700">
              <div>
                <p className="text-xs font-semibold text-zinc-100">Application Status</p>
                <p className="mt-1 text-[11px] text-zinc-400">
                  {isActive ? 'Active — accepting client auth.' : 'Paused — shows maintenance message.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="mt-1 h-4 w-4 accent-emerald-500"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-4 transition-colors hover:border-zinc-700">
              <div>
                <p className="text-xs font-semibold text-zinc-100">Hardware ID Lock</p>
                <p className="mt-1 text-[11px] text-zinc-400">
                  {hwidLock ? 'Accounts bind to first device ID.' : 'Users can sign in on any device.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={hwidLock}
                onChange={(e) => setHwidLock(e.target.checked)}
                className="mt-1 h-4 w-4 accent-emerald-500"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-4 transition-colors hover:border-zinc-700">
              <div>
                <p className="text-xs font-semibold text-zinc-100">Client Hash Check</p>
                <p className="mt-1 text-[11px] text-zinc-400">
                  {hashCheck
                    ? 'Enforces approved SHA-256 / MD5 hashes across auth endpoints.'
                    : 'Disabled — skips client binary integrity check.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={hashCheck}
                onChange={(e) => setHashCheck(e.target.checked)}
                className="mt-1 h-4 w-4 accent-emerald-500"
              />
            </label>
          </div>

          {hashCheck ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3.5 py-2.5 text-xs text-emerald-200/90">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <p>
                Multi-hash verification is active on <span className="font-mono text-zinc-100">/init</span>,{' '}
                <span className="font-mono text-zinc-100">/login</span>,{' '}
                <span className="font-mono text-zinc-100">/register</span>, and{' '}
                <span className="font-mono text-zinc-100">/license</span>. Manage allowed SHA-256 / MD5 build
                hashes in the Approved Hashes Manager below.
              </p>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800/80 pt-5">
            <button
              type="button"
              onClick={() => {
                setDeleteConfirmText('');
                setDeleteReason('');
                setDeleteModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-950/20 px-3.5 py-2 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-950/40 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete Application</span>
            </button>

            <button
              type="submit"
              disabled={saving}
              className="xandip-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span>{saving ? 'Saving...' : 'Save Settings'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Approved Hashes Manager (Standalone section — no nested form) */}
      <section
        className="xandip-glass animate-slide-up rounded-2xl p-6"
        style={{ animationDelay: '300ms' }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-sm font-semibold text-zinc-100">Approved Hashes Manager</h2>
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                  hashCheck
                    ? 'border border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
                    : 'border border-zinc-700/70 bg-zinc-800/60 text-zinc-400'
                }`}
              >
                {hashCheck ? 'Enforced' : 'Bypassed'}
              </span>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Whitelist SHA-256 or MD5 checksums for multiple client builds (e.g., Android APKs, Windows EXEs).{' '}
              <span className="font-mono text-zinc-300 tabular-nums">{hashes.length}</span> approved{' '}
              {hashes.length === 1 ? 'hash' : 'hashes'}.
            </p>
          </div>
        </div>

        {hashCheck && !hashesLoading && hashes.length === 0 ? (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Hash Check is enabled but no hashes are approved yet. Clients will receive{' '}
              <span className="font-mono">403 INVALID_HASH</span> until you add at least one build hash below.
            </span>
          </div>
        ) : null}

        <form
          onSubmit={handleAddHash}
          className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-12"
        >
          <div className="md:col-span-6">
            <label htmlFor="new-hash-value" className="mb-1.5 block text-xs font-medium text-zinc-300">
              SHA-256 / MD5 Hash
            </label>
            <input
              id="new-hash-value"
              type="text"
              required
              maxLength={255}
              value={newHashValue}
              onChange={(e) => setNewHashValue(e.target.value)}
              placeholder="Paste hex checksum (case-insensitive)..."
              className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-xs text-zinc-100 placeholder-zinc-600"
            />
          </div>
          <div className="md:col-span-4">
            <label htmlFor="new-hash-label" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Label (Optional)
            </label>
            <input
              id="new-hash-label"
              type="text"
              maxLength={120}
              value={newHashLabel}
              onChange={(e) => setNewHashLabel(e.target.value)}
              placeholder="e.g., v1.2 Windows EXE"
              className="xandip-input w-full rounded-lg px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600"
            />
          </div>
          <div className="flex items-end md:col-span-2">
            <button
              type="submit"
              disabled={addingHash || !newHashValue.trim()}
              className="xandip-btn-primary inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
            >
              {addingHash ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>Add Hash</span>
            </button>
          </div>
        </form>

        <div className="mt-5 overflow-x-auto rounded-xl border border-zinc-800/80 bg-zinc-950/50">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-400">
                <th className="px-4 py-2.5">Approved Hash</th>
                <th className="px-4 py-2.5">Label</th>
                <th className="px-4 py-2.5">Added</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {hashesLoading ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-zinc-500">
                    Loading approved hashes...
                  </td>
                </tr>
              ) : hashes.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-zinc-500">
                    No approved hashes yet. Add one above or approve an unverified build directly from API Logs.
                  </td>
                </tr>
              ) : (
                hashes.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-zinc-800/30">
                    <td className="max-w-[320px] px-4 py-2.5 font-mono text-[11px] text-zinc-200">
                      <div className="flex items-center gap-2">
                        <span className="truncate" title={item.hash_value}>
                          {item.hash_value}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyHash(item)}
                          aria-label="Copy hash"
                          className={`shrink-0 rounded p-1 transition-colors ${
                            copiedHashId === item.id
                              ? 'text-emerald-400'
                              : 'text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200'
                          }`}
                        >
                          {copiedHashId === item.id ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-zinc-300">{item.label || '—'}</td>
                    <td className="px-4 py-2.5 text-zinc-500 tabular-nums whitespace-nowrap">
                      {formatRelativeTime(item.created_at)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        disabled={deletingHashId === item.id}
                        onClick={() => void handleDeleteHash(item.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-500/25 bg-rose-950/20 px-2.5 py-1 text-[11px] font-medium text-rose-300 transition-colors hover:bg-rose-950/40 disabled:opacity-50"
                      >
                        {deletingHashId === item.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Trash2 className="h-3 w-3" />
                        )}
                        <span>Delete</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Regenerate Secret Confirmation Modal */}
      <Modal
        open={regenModalOpen}
        onClose={() => setRegenModalOpen(false)}
        title="Regenerate App Secret"
        description="Existing client binaries using the current secret will immediately stop authenticating until updated."
      >
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <span>This action cannot be undone. Copy the new secret after regenerating.</span>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setRegenModalOpen(false)}
            className="rounded-lg border border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={regenerating}
            onClick={handleRegenerateSecret}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-60"
          >
            {regenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            <span>Regenerate Secret</span>
          </button>
        </div>
      </Modal>

      {/* Delete App Confirmation Modal with Mandatory Reason */}
      <Modal
        open={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        title={`Delete ${app.name}`}
        description="Permanently removes this app and all keys, users, variables, files, webhooks, blacklists, sessions, and logs. The audit history record is preserved."
      >
        <div className="space-y-4">
          <div>
            <label
              htmlFor="confirm-delete-name"
              className="mb-1.5 block text-xs text-zinc-400"
            >
              Type <span className="font-mono text-zinc-100">{app.name}</span> to confirm:
            </label>
            <input
              id="confirm-delete-name"
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 text-sm text-zinc-100 focus:border-rose-500"
            />
          </div>
          <div>
            <label
              htmlFor="confirm-delete-reason"
              className="mb-1.5 block text-xs font-medium text-zinc-300"
            >
              Delete Reason (Required for Audit Log)
            </label>
            <input
              id="confirm-delete-reason"
              type="text"
              required
              maxLength={500}
              placeholder="e.g., Retired legacy build"
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:border-rose-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteModalOpen(false)}
              className="rounded-lg border border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting || deleteConfirmText !== app.name || !deleteReason.trim()}
              onClick={handleDeleteApp}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span>Delete Permanently</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
