'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { apiFetch, formatRelativeTime } from '@/lib/client-api';
import type { AppRecord, AppStats } from '@/lib/types';
import { Modal } from '@/components/Modal';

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
  const [showSecret, setShowSecret] = useState(false);
  const [copiedField, setCopiedField] = useState<'id' | 'secret' | null>(null);

  const [name, setName] = useState(app.name);
  const [platform, setPlatform] = useState(app.platform);
  const [version, setVersion] = useState(app.version);
  const [downloadUrl, setDownloadUrl] = useState(app.download_url);
  const [isActive, setIsActive] = useState(app.is_active);
  const [hwidLock, setHwidLock] = useState(app.hwid_lock);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null
  );

  const [regenModalOpen, setRegenModalOpen] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setName(app.name);
    setPlatform(app.platform);
    setVersion(app.version);
    setDownloadUrl(app.download_url);
    setIsActive(app.is_active);
    setHwidLock(app.hwid_lock);
    setFeedback(null);
    setShowSecret(false);
  }, [app]);

  async function handleCopy(value: string, field: 'id' | 'secret') {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1500);
    } catch {
      // Clipboard fallback omitted intentionally
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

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
            hwid_lock: hwidLock,
          }),
        }
      );

      if (!res.ok || !res.data.app) {
        setFeedback({ tone: 'error', text: res.data.message || 'Failed to update settings.' });
      } else {
        onAppUpdated(res.data.app);
        setFeedback({ tone: 'success', text: 'Application settings saved.' });
      }
    } catch {
      setFeedback({ tone: 'error', text: 'Network error while saving settings.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleRegenerateSecret() {
    setRegenerating(true);
    setFeedback(null);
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
        setFeedback({
          tone: 'success',
          text: 'App secret rotated. Update your client binaries with the new secret.',
        });
      } else {
        setFeedback({ tone: 'error', text: res.data.message || 'Failed to regenerate secret.' });
        setRegenModalOpen(false);
      }
    } finally {
      setRegenerating(false);
    }
  }

  async function handleDeleteApp() {
    setDeleting(true);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(app.app_id)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setDeleteModalOpen(false);
        onAppDeleted(app.app_id);
      } else {
        setFeedback({ tone: 'error', text: res.data.message || 'Failed to delete application.' });
        setDeleteModalOpen(false);
      }
    } finally {
      setDeleting(false);
    }
  }

  const statItems = [
    { label: 'Total Users', value: stats?.total_users ?? 0, sub: 'Registered accounts' },
    { label: 'Active Users', value: stats?.active_users ?? 0, sub: 'Valid & unbanned' },
    { label: 'Unused Keys', value: stats?.unused_keys ?? 0, sub: 'Ready to claim' },
    { label: 'Total Keys', value: stats?.total_keys ?? 0, sub: 'Issued across lifetime' },
    { label: 'Recent Logins', value: stats?.recent_logins ?? 0, sub: 'Past 7 days' },
  ];

  // Build 7-day timeline from PostgreSQL aggregates
  const days: ActivityPoint[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    const found = activity.find((a) => a.day === key);
    days.push({ day: key, count: found?.count ?? 0 });
  }
  const maxCount = Math.max(1, ...days.map((d) => d.count));

  return (
    <div className="space-y-8">
      {/* KPI Stat Strip */}
      <section aria-label="Application metrics">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {statItems.map((item, idx) => (
            <div
              key={item.label}
              style={{ animationDelay: `${idx * 55}ms` }}
              className="xandip-glass xandip-glass-hover animate-slide-up rounded-xl p-4"
            >
              <p className="text-xs font-medium text-zinc-400">{item.label}</p>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-zinc-50 tabular-nums">
                {loading && !stats ? '—' : item.value.toLocaleString()}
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
          style={{ animationDelay: '180ms' }}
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
          style={{ animationDelay: '240ms' }}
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
                        animationDelay: `${260 + idx * 55}ms`,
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
        style={{ animationDelay: '300ms' }}
      >
        <h2 className="text-sm font-semibold text-zinc-100">Application Settings</h2>
        <p className="mt-1 text-xs text-zinc-400">
          Control client version enforcement, maintenance mode, and hardware ID locking.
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
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-emerald-500"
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
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100 outline-none transition-colors focus:border-emerald-500"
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
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 outline-none transition-colors focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-zinc-800/80 pt-5 md:grid-cols-2">
            <label className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-4 transition-colors hover:border-zinc-700">
              <div>
                <p className="text-xs font-semibold text-zinc-100">Application Status</p>
                <p className="mt-1 text-xs text-zinc-400">
                  {isActive
                    ? 'Active — clients can initialize, register, and sign in.'
                    : 'Paused — API endpoints reject client requests for maintenance.'}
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
                <p className="text-xs font-semibold text-zinc-100">Hardware ID / Device Lock</p>
                <p className="mt-1 text-xs text-zinc-400">
                  {hwidLock
                    ? 'Enabled — accounts bind automatically to their first device ID.'
                    : 'Disabled — users can log in from any PC or mobile device.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={hwidLock}
                onChange={(e) => setHwidLock(e.target.checked)}
                className="mt-1 h-4 w-4 accent-emerald-500"
              />
            </label>
          </div>

          {feedback ? (
            <p
              className={`text-xs font-medium ${
                feedback.tone === 'success' ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {feedback.text}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800/80 pt-5">
            <button
              type="button"
              onClick={() => {
                setDeleteConfirmText('');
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

      {/* Delete App Confirmation Modal */}
      <Modal
        open={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        title={`Delete ${app.name}`}
        description="This permanently removes the application along with all of its license keys, users, and API logs."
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
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-rose-500"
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
              disabled={deleting || deleteConfirmText !== app.name}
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
