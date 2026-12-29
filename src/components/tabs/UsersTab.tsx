'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Ban,
  CalendarPlus,
  Check,
  Copy,
  Loader2,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { apiFetch, formatExpiryStatus, formatRelativeTime } from '@/lib/client-api';
import type { DurationUnit, SubscriptionRecord, UserRecord } from '@/lib/types';
import { Modal } from '@/components/Modal';
import { useToast } from '@/components/ToastProvider';

interface UsersTabProps {
  appId: string;
  refreshSignal: number;
  onMutated: () => void;
}

export function UsersTab({ appId, refreshSignal, onMutated }: UsersTabProps) {
  const toast = useToast();
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [modalBusy, setModalBusy] = useState(false);

  // Create User Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newSub, setNewSub] = useState('default');
  const [newAmount, setNewAmount] = useState(30);
  const [newUnit, setNewUnit] = useState<DurationUnit>('days');
  const [newDeviceId, setNewDeviceId] = useState('');

  // Extend / Subtract Time Modal
  const [extendUser, setExtendUser] = useState<UserRecord | null>(null);
  const [extendAmount, setExtendAmount] = useState(30);
  const [extendUnit, setExtendUnit] = useState<'minutes' | 'hours' | 'days'>('days');

  // Edit User Modal
  const [editUser, setEditUser] = useState<UserRecord | null>(null);
  const [editSub, setEditSub] = useState('default');
  const [editPassword, setEditPassword] = useState('');

  // Ban Modal
  const [banUser, setBanUser] = useState<UserRecord | null>(null);
  const [banReason, setBanReason] = useState('');

  // Delete Modal
  const [deleteUser, setDeleteUser] = useState<UserRecord | null>(null);
  const [deleteReason, setDeleteReason] = useState('');

  const loadSubscriptions = useCallback(async () => {
    const res = await apiFetch<{ success?: boolean; subscriptions?: SubscriptionRecord[] }>(
      `/api/admin/apps/${encodeURIComponent(appId)}/subscriptions`
    );
    if (res.ok && res.data.subscriptions) {
      setSubscriptions(res.data.subscriptions);
    }
  }, [appId]);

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
    void loadSubscriptions();
  }, [loadSubscriptions, refreshSignal]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadUsers();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadUsers, refreshSignal]);

  const subOptions =
    subscriptions.length > 0
      ? subscriptions
      : [{ id: 0, app_id: appId, name: 'default', level: 1, created_at: '' }];

  async function handleCopyDevice(id: number, deviceId: string) {
    try {
      await navigator.clipboard.writeText(deviceId);
      setCopiedId(id);
      toast.success('Device ID copied.');
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      toast.error('Clipboard access denied.');
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setModalBusy(true);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/users`,
        {
          method: 'POST',
          body: JSON.stringify({
            username: newUsername.trim(),
            password: newPassword,
            subscription: newSub,
            duration_amount: newUnit === 'lifetime' ? 0 : Math.max(0, Math.round(Number(newAmount))),
            duration_unit: newUnit,
            device_id: newDeviceId.trim(),
          }),
        }
      );
      if (res.ok) {
        toast.success(`Created user "${newUsername.trim()}".`);
        setCreateOpen(false);
        setNewUsername('');
        setNewPassword('');
        setNewDeviceId('');
        await loadUsers();
        onMutated();
      } else {
        toast.error(res.data.message || 'Failed to create user.');
      }
    } finally {
      setModalBusy(false);
    }
  }

  async function handleResetHwid(user: UserRecord) {
    setBusyId(user.id);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/users/${user.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ action: 'reset_hwid' }),
        }
      );
      if (res.ok) {
        toast.success(`Cleared device binding for ${user.username}.`);
        await loadUsers();
        onMutated();
      } else {
        toast.error(res.data.message || 'Failed to reset device ID.');
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleExtendSubmit(e: FormEvent) {
    e.preventDefault();
    if (!extendUser) return;
    const amt = Math.round(Number(extendAmount));
    if (!amt) {
      toast.error('Enter a non-zero number (positive to add, negative to subtract).');
      return;
    }
    setModalBusy(true);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/users/${extendUser.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ action: 'extend_time', amount: amt, unit: extendUnit }),
        }
      );
      if (res.ok) {
        toast.success(
          `${amt > 0 ? 'Added' : 'Subtracted'} ${Math.abs(amt)} ${extendUnit} ${
            amt > 0 ? 'to' : 'from'
          } ${extendUser.username}.`
        );
        setExtendUser(null);
        await loadUsers();
        onMutated();
      } else {
        toast.error(res.data.message || 'Failed to update expiry.');
      }
    } finally {
      setModalBusy(false);
    }
  }

  async function handleSetLifetime() {
    if (!extendUser) return;
    setModalBusy(true);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/users/${extendUser.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ action: 'set_lifetime' }),
        }
      );
      if (res.ok) {
        toast.success(`${extendUser.username} set to Lifetime.`);
        setExtendUser(null);
        await loadUsers();
        onMutated();
      } else {
        toast.error(res.data.message || 'Failed to update expiry.');
      }
    } finally {
      setModalBusy(false);
    }
  }

  async function handleEditSubmit(e: FormEvent) {
    e.preventDefault();
    if (!editUser) return;
    setModalBusy(true);
    try {
      const payload: { action: 'edit'; subscription?: string; password?: string } = {
        action: 'edit',
        subscription: editSub,
      };
      if (editPassword.trim()) payload.password = editPassword;

      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/users/${editUser.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      );
      if (res.ok) {
        toast.success(`Updated user ${editUser.username}.`);
        setEditUser(null);
        setEditPassword('');
        await loadUsers();
        onMutated();
      } else {
        toast.error(res.data.message || 'Failed to update user.');
      }
    } finally {
      setModalBusy(false);
    }
  }

  async function handleBanSubmit(e: FormEvent) {
    e.preventDefault();
    if (!banUser) return;
    if (!banReason.trim()) {
      toast.error('Please enter a ban reason.');
      return;
    }
    setModalBusy(true);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/users/${banUser.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ action: 'ban', reason: banReason.trim() }),
        }
      );
      if (res.ok) {
        toast.success(`Banned ${banUser.username} and revoked active sessions.`);
        setBanUser(null);
        setBanReason('');
        await loadUsers();
        onMutated();
      } else {
        toast.error(res.data.message || 'Failed to ban user.');
      }
    } finally {
      setModalBusy(false);
    }
  }

  async function handleUnban(user: UserRecord) {
    setBusyId(user.id);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/users/${user.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ action: 'unban', reason: 'Unbanned by administrator' }),
        }
      );
      if (res.ok) {
        toast.success(`Unbanned ${user.username}.`);
        await loadUsers();
        onMutated();
      } else {
        toast.error(res.data.message || 'Failed to unban user.');
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteConfirm(e: FormEvent) {
    e.preventDefault();
    if (!deleteUser) return;
    if (!deleteReason.trim()) {
      toast.error('Please enter a delete reason for the audit log.');
      return;
    }
    setModalBusy(true);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/users/${deleteUser.id}`,
        {
          method: 'DELETE',
          body: JSON.stringify({ reason: deleteReason.trim() }),
        }
      );
      if (res.ok) {
        toast.success(`Deleted user ${deleteUser.username}.`);
        setDeleteUser(null);
        setDeleteReason('');
        await loadUsers();
        onMutated();
      } else {
        toast.error(res.data.message || 'Failed to delete user.');
      }
    } finally {
      setModalBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="xandip-glass rounded-2xl">
        <div className="flex flex-col gap-3 border-b border-zinc-800/80 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              placeholder="Search username, tier, key, IP, or HWID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="xandip-input w-full rounded-lg py-1.5 pl-9 pr-3 text-xs placeholder-zinc-500"
            />
          </div>
          <div className="flex items-center gap-3">
            <p className="text-xs text-zinc-500 tabular-nums">
              {users.length} user{users.length === 1 ? '' : 's'}
            </p>
            <button
              type="button"
              onClick={() => {
                setNewSub(subOptions[0].name);
                setCreateOpen(true);
              }}
              className="xandip-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Create User</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-400">
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">Tier</th>
                <th className="px-4 py-3">Device ID / HWID</th>
                <th className="px-4 py-3">IP</th>
                <th className="px-4 py-3">Expiry / Status</th>
                <th className="px-4 py-3">Last Login</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                    Loading users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                    No users yet. Click Create User above or register via /api/v1/register.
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
                        ) : user.license_key ? (
                          <div className="mt-0.5 font-mono text-[10px] text-zinc-500">
                            {user.license_key}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="inline-block rounded border border-zinc-700/70 bg-zinc-900 px-1.5 py-0.5 text-[11px] font-medium text-zinc-300">
                          {user.subscription || 'default'}
                        </span>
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
                              title="Copy Device ID"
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
                      <td className="px-4 py-2.5 font-mono text-zinc-400 tabular-nums">
                        {user.ip || '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          title={user.is_banned && user.ban_reason ? user.ban_reason : undefined}
                          className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${expiryClass}`}
                        >
                          {expiry.label}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-zinc-400 tabular-nums whitespace-nowrap">
                        {formatRelativeTime(user.last_login)}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-1">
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
                              setExtendAmount(30);
                              setExtendUnit('days');
                              setExtendUser(user);
                            }}
                            title="Add or subtract time"
                            className="rounded p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-emerald-400"
                          >
                            <CalendarPlus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditSub(user.subscription || 'default');
                              setEditPassword('');
                              setEditUser(user);
                            }}
                            title="Edit password or subscription"
                            className="rounded p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-sky-400"
                          >
                            <Pencil className="h-3.5 w-3.5" />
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
                            onClick={() => {
                              setDeleteReason('');
                              setDeleteUser(user);
                            }}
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

      {/* Create User Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create User Directly"
        description="Provision a user account without requiring a license key. Duplicate usernames are blocked."
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="cu-user" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Username
              </label>
              <input
                id="cu-user"
                type="text"
                required
                minLength={2}
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                className="xandip-input w-full rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="cu-pass" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Password
              </label>
              <input
                id="cu-pass"
                type="password"
                required
                minLength={4}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="xandip-input w-full rounded-lg px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="cu-sub" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Tier
              </label>
              <select
                id="cu-sub"
                value={newSub}
                onChange={(e) => setNewSub(e.target.value)}
                className="xandip-input w-full rounded-lg px-3 py-2 text-xs text-zinc-100"
              >
                {subOptions.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="cu-unit" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Unit
              </label>
              <select
                id="cu-unit"
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value as DurationUnit)}
                className="xandip-input w-full rounded-lg px-3 py-2 text-xs text-zinc-100"
              >
                <option value="minutes">Minutes</option>
                <option value="hours">Hours</option>
                <option value="days">Days</option>
                <option value="lifetime">Lifetime</option>
              </select>
            </div>
            <div>
              <label htmlFor="cu-amt" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Amount
              </label>
              <input
                id="cu-amt"
                type="number"
                min={0}
                disabled={newUnit === 'lifetime'}
                value={newUnit === 'lifetime' ? 0 : newAmount}
                onChange={(e) => setNewAmount(Number(e.target.value))}
                className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-xs tabular-nums disabled:opacity-40"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cu-hwid" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Initial Device ID / HWID (Optional)
            </label>
            <input
              id="cu-hwid"
              type="text"
              placeholder="Leave blank to bind on first login"
              value={newDeviceId}
              onChange={(e) => setNewDeviceId(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-xs placeholder-zinc-600"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={modalBusy}
              className="xandip-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {modalBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span>Create User</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Extend / Subtract Time Modal */}
      <Modal
        open={Boolean(extendUser)}
        onClose={() => setExtendUser(null)}
        title={`Adjust Expiry — ${extendUser?.username ?? ''}`}
        description="Use a positive number to add time or a negative number to subtract time."
      >
        <form onSubmit={handleExtendSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="extend-amount" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Amount (+/-)
              </label>
              <input
                id="extend-amount"
                type="number"
                required
                value={extendAmount}
                onChange={(e) => setExtendAmount(Number(e.target.value))}
                className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="extend-unit" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Unit
              </label>
              <select
                id="extend-unit"
                value={extendUnit}
                onChange={(e) => setExtendUnit(e.target.value as 'minutes' | 'hours' | 'days')}
                className="xandip-input w-full rounded-lg px-3 py-2 text-sm text-zinc-100"
              >
                <option value="minutes">Minutes</option>
                <option value="hours">Hours</option>
                <option value="days">Days</option>
              </select>
            </div>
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
                className="xandip-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold disabled:opacity-60"
              >
                {modalBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                <span>Apply Time</span>
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal
        open={Boolean(editUser)}
        onClose={() => setEditUser(null)}
        title={`Edit User — ${editUser?.username ?? ''}`}
        description="Update subscription tier or reset the user's password."
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <div>
            <label htmlFor="edit-sub" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Subscription Tier
            </label>
            <select
              id="edit-sub"
              value={editSub}
              onChange={(e) => setEditSub(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 text-sm text-zinc-100"
            >
              {subOptions.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name} (Lv {s.level})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="edit-pass" className="mb-1.5 block text-xs font-medium text-zinc-300">
              New Password (leave blank to keep current)
            </label>
            <input
              id="edit-pass"
              type="password"
              minLength={4}
              value={editPassword}
              onChange={(e) => setEditPassword(e.target.value)}
              placeholder="••••••••"
              className="xandip-input w-full rounded-lg px-3 py-2 text-sm placeholder-zinc-600"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditUser(null)}
              className="rounded-lg border border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={modalBusy}
              className="xandip-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {modalBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span>Save Changes</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Ban User Modal */}
      <Modal
        open={Boolean(banUser)}
        onClose={() => setBanUser(null)}
        title={`Ban User — ${banUser?.username ?? ''}`}
        description="Immediately terminates active sessions and records the ban reason permanently in Audit History."
      >
        <form onSubmit={handleBanSubmit} className="space-y-4">
          <div>
            <label htmlFor="ban-reason" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Ban Reason (Required)
            </label>
            <input
              id="ban-reason"
              type="text"
              required
              maxLength={500}
              placeholder="e.g., Chargeback or sharing credentials"
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 text-sm text-zinc-100 focus:border-amber-500"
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
              disabled={modalBusy || !banReason.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {modalBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span>Ban User</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete User Modal */}
      <Modal
        open={Boolean(deleteUser)}
        onClose={() => setDeleteUser(null)}
        title={`Delete User — ${deleteUser?.username ?? ''}`}
        description="Permanently deletes the account and its active sessions. Logged in Audit History."
      >
        <form onSubmit={handleDeleteConfirm} className="space-y-4">
          <div>
            <label htmlFor="del-user-reason" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Delete Reason (Required)
            </label>
            <input
              id="del-user-reason"
              type="text"
              required
              maxLength={500}
              placeholder="e.g., Account removal request"
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 text-sm text-zinc-100 focus:border-rose-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteUser(null)}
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
              <span>Delete User</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
