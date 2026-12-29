'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Ban,
  CalendarPlus,
  Check,
  Copy,
  Loader2,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { apiFetch, formatExpiryStatus, formatRelativeTime } from '@/lib/client-api';
import type { UserRecord } from '@/lib/types';
import { Modal } from '@/components/Modal';

interface UsersTabProps {
  appId: string;
  refreshSignal: number;
  onMutated: () => void;
}

export function UsersTab({ appId, refreshSignal, onMutated }: UsersTabProps) {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Modals
  const [extendUser, setExtendUser] = useState<UserRecord | null>(null);
  const [extendDays, setExtendDays] = useState(30);
  const [modalBusy, setModalBusy] = useState(false);

  const [banUser, setBanUser] = useState<UserRecord | null>(null);
  const [banReason, setBanReason] = useState('');

  const [deleteUser, setDeleteUser] = useState<UserRecord | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiFetch<{ success?: boolean; users?: UserRecord[] }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/users?${qs.toString()}`
      );
      if (res.ok && res.data.users) {
        setUsers(res.data.users);
      }
    } finally {
      setLoading(false);
    }
  }, [appId, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadUsers();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadUsers, refreshSignal]);

  async function handleCopyDevice(id: number, deviceId: string) {
    try {
      await navigator.clipboard.writeText(deviceId);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  }

  async function handleResetHwid(user: UserRecord) {
    setBusyId(user.id);
    setFeedback(null);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/users/${user.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ action: 'reset_hwid' }),
        }
      );
      if (res.ok) {
        setFeedback({
          tone: 'success',
          text: `Cleared device binding for ${user.username}. They can sign in on a new device.`,
        });
        await loadUsers();
        onMutated();
      } else {
        setFeedback({ tone: 'error', text: res.data.message || 'Failed to reset device ID.' });
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleExtendSubmit(e: FormEvent) {
    e.preventDefault();
    if (!extendUser) return;
    setModalBusy(true);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/users/${extendUser.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ action: 'extend_days', days: Number(extendDays) }),
        }
      );
      if (res.ok) {
        setFeedback({
          tone: 'success',
          text: `Extended ${extendUser.username} by ${extendDays} day(s).`,
        });
        setExtendUser(null);
        await loadUsers();
        onMutated();
      } else {
        setFeedback({ tone: 'error', text: res.data.message || 'Failed to extend subscription.' });
      }
    } finally {
      setModalBusy(false);
    }
  }

  async function handleSetLifetime() {
    if (!extendUser) return;
    setModalBusy(true);
    try {
      const res = await apiFetch<{ success?: boolean }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/users/${extendUser.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ action: 'set_lifetime' }),
        }
      );
      if (res.ok) {
        setFeedback({ tone: 'success', text: `${extendUser.username} set to Lifetime.` });
        setExtendUser(null);
        await loadUsers();
        onMutated();
      }
    } finally {
      setModalBusy(false);
    }
  }

  async function handleBanSubmit(e: FormEvent) {
    e.preventDefault();
    if (!banUser) return;
    setModalBusy(true);
    try {
      const res = await apiFetch<{ success?: boolean }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/users/${banUser.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ action: 'ban', reason: banReason }),
        }
      );
      if (res.ok) {
        setFeedback({ tone: 'success', text: `Banned ${banUser.username}.` });
        setBanUser(null);
        setBanReason('');
        await loadUsers();
        onMutated();
      }
    } finally {
      setModalBusy(false);
    }
  }

  async function handleUnban(user: UserRecord) {
    setBusyId(user.id);
    try {
      const res = await apiFetch<{ success?: boolean }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/users/${user.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ action: 'unban' }),
        }
      );
      if (res.ok) {
        setFeedback({ tone: 'success', text: `Unbanned ${user.username}.` });
        await loadUsers();
        onMutated();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteUser) return;
    setModalBusy(true);
    try {
      const res = await apiFetch<{ success?: boolean }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/users/${deleteUser.id}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setFeedback({ tone: 'success', text: `Deleted user ${deleteUser.username}.` });
        setDeleteUser(null);
        await loadUsers();
        onMutated();
      }
    } finally {
      setModalBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {feedback ? (
        <div
          className={`rounded-lg border px-3.5 py-2.5 text-xs ${
            feedback.tone === 'success'
              ? 'border-emerald-500/30 bg-emerald-950/20 text-emerald-200'
              : 'border-rose-500/30 bg-rose-950/20 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <section className="xandip-glass rounded-2xl">
        <div className="flex flex-col gap-3 border-b border-zinc-800/80 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              placeholder="Search username, license, or device ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-1.5 pl-9 pr-3 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500"
            />
          </div>
          <p className="text-xs text-zinc-500 tabular-nums">
            {users.length} user{users.length === 1 ? '' : 's'} shown
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[840px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-400">
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">License Key</th>
                <th className="px-4 py-3">Device ID / HWID</th>
                <th className="px-4 py-3">Subscription</th>
                <th className="px-4 py-3">Last Login</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-zinc-500">
                    Loading users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-zinc-500">
                    No users registered yet. Users appear here after calling /api/v1/register or
                    /api/v1/license.
                  </td>
                </tr>
              ) : (
                users.map((user) => {
                  const expiry = formatExpiryStatus(user.expires_at, user.is_banned);
                  const expiryClass =
                    expiry.tone === 'emerald'
                      ? 'bg-emerald-500/10 text-emerald-400'
                      : expiry.tone === 'amber'
                      ? 'bg-amber-500/10 text-amber-400'
                      : 'bg-rose-500/10 text-rose-400';

                  return (
                    <tr key={user.id} className="transition-colors hover:bg-zinc-800/30">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-zinc-100">{user.username}</div>
                        {user.is_banned && user.ban_reason ? (
                          <div className="mt-0.5 text-[11px] text-rose-400/90">
                            Reason: {user.ban_reason}
                          </div>
                        ) : null}
                      </td>
                      <td className="max-w-[160px] truncate px-4 py-2.5 font-mono text-zinc-400">
                        {user.license_key || '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        {user.device_id ? (
                          <div className="inline-flex items-center gap-1.5 font-mono text-zinc-300">
                            <span title={user.device_id}>
                              {user.device_id.length > 16
                                ? `${user.device_id.slice(0, 8)}...${user.device_id.slice(-6)}`
                                : user.device_id}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyDevice(user.id, user.device_id!)}
                              title="Copy full Device ID"
                              className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                            >
                              {copiedId === user.id ? (
                                <Check className="h-3 w-3 text-emerald-400" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-zinc-500">Unbound</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${expiryClass}`}
                        >
                          {expiry.label}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-zinc-400 tabular-nums whitespace-nowrap">
                        {formatRelativeTime(user.last_login)}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === user.id || !user.device_id}
                            onClick={() => handleResetHwid(user)}
                            title="Reset Device ID"
                            className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Reset HWID</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setExtendDays(30);
                              setExtendUser(user);
                            }}
                            title="Extend days"
                            className="rounded p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-emerald-400"
                          >
                            <CalendarPlus className="h-3.5 w-3.5" />
                          </button>
                          {user.is_banned ? (
                            <button
                              type="button"
                              disabled={busyId === user.id}
                              onClick={() => handleUnban(user)}
                              title="Unban user"
                              className="rounded p-1.5 text-emerald-400 transition-colors hover:bg-zinc-800 hover:text-emerald-300"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setBanReason('');
                                setBanUser(user);
                              }}
                              title="Ban user"
                              className="rounded p-1.5 text-amber-400 transition-colors hover:bg-zinc-800 hover:text-amber-300"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteUser(user)}
                            title="Delete user"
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

      {/* Extend Subscription Modal */}
      <Modal
        open={Boolean(extendUser)}
        onClose={() => setExtendUser(null)}
        title={`Extend Subscription — ${extendUser?.username ?? ''}`}
        description="Add days to the user's current expiry (or start from today if expired or lifetime)."
      >
        <form onSubmit={handleExtendSubmit} className="space-y-4">
          <div>
            <label htmlFor="extend-days" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Additional Days
            </label>
            <input
              id="extend-days"
              type="number"
              min={1}
              max={3650}
              required
              value={extendDays}
              onChange={(e) => setExtendDays(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100 tabular-nums outline-none focus:border-emerald-500"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              disabled={modalBusy}
              onClick={handleSetLifetime}
              className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-950/40"
            >
              Set Lifetime
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setExtendUser(null)}
                className="rounded-lg border border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={modalBusy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60"
              >
                {modalBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                <span>Add Days</span>
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Ban User Modal */}
      <Modal
        open={Boolean(banUser)}
        onClose={() => setBanUser(null)}
        title={`Ban User — ${banUser?.username ?? ''}`}
        description="Banned users receive this reason when attempting to log in through the client API."
      >
        <form onSubmit={handleBanSubmit} className="space-y-4">
          <div>
            <label htmlFor="ban-reason" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Ban Reason (Optional)
            </label>
            <input
              id="ban-reason"
              type="text"
              maxLength={300}
              placeholder="e.g., Chargeback or terms violation"
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBanUser(null)}
              className="rounded-lg border border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={modalBusy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-60"
            >
              {modalBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span>Ban User</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete User Confirmation Modal */}
      <Modal
        open={Boolean(deleteUser)}
        onClose={() => setDeleteUser(null)}
        title={`Delete User — ${deleteUser?.username ?? ''}`}
        description="This permanently removes the user account from this application."
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteUser(null)}
            className="rounded-lg border border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={modalBusy}
            onClick={handleDeleteConfirm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
          >
            {modalBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            <span>Delete User</span>
          </button>
        </div>
      </Modal>
    </div>
  );
}
