'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Code2,
  Database,
  FolderDown,
  History,
  KeyRound,
  Layers,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  ScrollText,
  ShieldBan,
  ShieldCheck,
  Users,
  Variable,
  Webhook,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import type { AppRecord, AppStats, SecurityWarning } from '@/lib/types';
import { BrandMark } from '@/components/BrandMark';
import { CyberBackdrop } from '@/components/CyberBackdrop';
import { Modal } from '@/components/Modal';
import { ToastProvider, useToast } from '@/components/ToastProvider';
import { OverviewTab } from '@/components/tabs/OverviewTab';
import { LicensesTab } from '@/components/tabs/LicensesTab';
import { UsersTab } from '@/components/tabs/UsersTab';
import { SubscriptionsTab } from '@/components/tabs/SubscriptionsTab';
import { VariablesTab } from '@/components/tabs/VariablesTab';
import { FilesTab } from '@/components/tabs/FilesTab';
import { WebhooksTab } from '@/components/tabs/WebhooksTab';
import { BlacklistTab } from '@/components/tabs/BlacklistTab';
import { SessionsTab } from '@/components/tabs/SessionsTab';
import { LogsTab } from '@/components/tabs/LogsTab';
import { AuditLogsTab } from '@/components/tabs/AuditLogsTab';
import { IntegrationTab } from '@/components/tabs/IntegrationTab';

type TabId =
  | 'overview'
  | 'licenses'
  | 'users'
  | 'subscriptions'
  | 'variables'
  | 'files'
  | 'webhooks'
  | 'blacklist'
  | 'sessions'
  | 'logs'
  | 'audit'
  | 'integration';

interface ActivityPoint {
  day: string;
  count: number;
}

interface DashboardShellProps {
  username: string;
  warnings: SecurityWarning;
  initialDbConfigured: boolean;
}

const NAV_GROUPS: {
  title: string;
  items: { id: TabId; label: string; icon: typeof LayoutDashboard }[];
}[] = [
  {
    title: 'Core',
    items: [
      { id: 'overview', label: 'Overview & Settings', icon: LayoutDashboard },
      { id: 'licenses', label: 'Licenses', icon: KeyRound },
      { id: 'users', label: 'Users', icon: Users },
      { id: 'subscriptions', label: 'Subscriptions', icon: Layers },
    ],
  },
  {
    title: 'Cloud & Security',
    items: [
      { id: 'variables', label: 'Variables', icon: Variable },
      { id: 'files', label: 'Files', icon: FolderDown },
      { id: 'webhooks', label: 'Webhooks', icon: Webhook },
      { id: 'blacklist', label: 'Blacklist', icon: ShieldBan },
      { id: 'sessions', label: 'Sessions', icon: Activity },
    ],
  },
  {
    title: 'Observability',
    items: [
      { id: 'logs', label: 'API Logs', icon: ScrollText },
      { id: 'audit', label: 'Audit History', icon: History },
      { id: 'integration', label: 'SDK & API Tester', icon: Code2 },
    ],
  },
];

const ALL_TABS = NAV_GROUPS.flatMap((g) => g.items);

export function DashboardShell(props: DashboardShellProps) {
  return (
    <ToastProvider>
      <DashboardInner {...props} />
    </ToastProvider>
  );
}

function DashboardInner({ username, warnings, initialDbConfigured }: DashboardShellProps) {
  const toast = useToast();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [dbReady, setDbReady] = useState(initialDbConfigured);
  const [dbError, setDbError] = useState('');
  const [initializingDb, setInitializingDb] = useState(false);

  const [apps, setApps] = useState<AppRecord[]>([]);
  const [appsLoading, setAppsLoading] = useState(true);
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [appSearch, setAppSearch] = useState('');

  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [stats, setStats] = useState<AppStats | null>(null);
  const [activity, setActivity] = useState<ActivityPoint[]>([]);
  const [statsLoading, setStatsLoading] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);

  // Create App modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newVersion, setNewVersion] = useState('1.0');
  const [newPlatform, setNewPlatform] = useState('Desktop & Android');
  const [newHwidLock, setNewHwidLock] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const selectedApp = apps.find((a) => a.app_id === selectedAppId) ?? null;

  const loadApps = useCallback(async (preferAppId?: string) => {
    setAppsLoading(true);
    setDbError('');
    try {
      const res = await apiFetch<{
        success?: boolean;
        apps?: AppRecord[];
        message?: string;
        notConfigured?: boolean;
      }>('/api/admin/apps');

      if (res.status === 401) {
        window.location.assign('/login');
        return;
      }

      if (!res.ok) {
        if (res.data.notConfigured) {
          setDbReady(false);
        }
        setDbError(res.data.message || 'Unable to load applications from PostgreSQL.');
        setApps([]);
        return;
      }

      setDbReady(true);
      const list = res.data.apps ?? [];
      setApps(list);
      setSelectedAppId((current) => {
        if (preferAppId && list.some((a) => a.app_id === preferAppId)) return preferAppId;
        if (current && list.some((a) => a.app_id === current)) return current;
        return list[0]?.app_id ?? null;
      });
    } catch {
      setDbError('Network error while connecting to the API.');
    } finally {
      setAppsLoading(false);
    }
  }, []);

  const loadAppDetail = useCallback(async (appId: string) => {
    setStatsLoading(true);
    try {
      const res = await apiFetch<{
        success?: boolean;
        app?: AppRecord;
        stats?: AppStats;
        activity?: ActivityPoint[];
      }>(`/api/admin/apps/${encodeURIComponent(appId)}`);

      if (res.ok && res.data.app) {
        setApps((prev) => prev.map((a) => (a.app_id === appId ? res.data.app! : a)));
        setStats(res.data.stats ?? null);
        setActivity(res.data.activity ?? []);
      }
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadApps();
  }, [loadApps]);

  useEffect(() => {
    if (selectedAppId && dbReady) {
      void loadAppDetail(selectedAppId);
    } else {
      setStats(null);
      setActivity([]);
    }
  }, [selectedAppId, dbReady, loadAppDetail, refreshSignal]);

  async function handleInitializeDb() {
    setInitializingDb(true);
    setDbError('');
    try {
      const res = await apiFetch<{ success?: boolean; message?: string; tables?: string[] }>(
        '/api/setup',
        { method: 'POST' }
      );
      if (res.ok && res.data.success) {
        setDbReady(true);
        toast.success(`Database schema verified (${res.data.tables?.length ?? 12} tables).`);
        await loadApps();
      } else {
        const msg = res.data.message || 'Database initialization failed.';
        setDbError(msg);
        toast.error(msg);
      }
    } finally {
      setInitializingDb(false);
    }
  }

  async function handleCreateApp(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setCreateError('');
    try {
      const res = await apiFetch<{ success?: boolean; app?: AppRecord; message?: string }>(
        '/api/admin/apps',
        {
          method: 'POST',
          body: JSON.stringify({
            name: newName,
            version: newVersion,
            platform: newPlatform,
            hwid_lock: newHwidLock,
          }),
        }
      );

      if (!res.ok || !res.data.app) {
        setCreateError(res.data.message || 'Failed to create application.');
        return;
      }

      const created = res.data.app;
      setApps((prev) => [created, ...prev]);
      setSelectedAppId(created.app_id);
      setActiveTab('overview');
      setCreateOpen(false);
      setNewName('');
      setNewVersion('1.0');
      setNewPlatform('Desktop & Android');
      setNewHwidLock(true);
      setSidebarOpen(false);
      toast.success(`Application "${created.name}" created.`);
    } finally {
      setCreating(false);
    }
  }

  async function handleLogout() {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    window.location.assign('/login');
  }

  function handleAppUpdated(updated: AppRecord) {
    setApps((prev) => prev.map((a) => (a.app_id === updated.app_id ? updated : a)));
  }

  function handleAppDeleted(deletedId: string) {
    setApps((prev) => {
      const next = prev.filter((a) => a.app_id !== deletedId);
      setSelectedAppId(next[0]?.app_id ?? null);
      return next;
    });
    setActiveTab('overview');
  }

  const filteredApps = apps.filter((a) =>
    appSearch.trim()
      ? a.name.toLowerCase().includes(appSearch.trim().toLowerCase()) ||
        a.platform.toLowerCase().includes(appSearch.trim().toLowerCase())
      : true
  );

  const warningParts: string[] = [];
  if (warnings.usingDefaultUsername) warningParts.push('ADMIN_USERNAME');
  if (warnings.usingDefaultPassword) warningParts.push('ADMIN_PASSWORD');
  if (warnings.usingDefaultJwtSecret) warningParts.push('JWT_SECRET');

  const activeTabLabel = ALL_TABS.find((t) => t.id === activeTab)?.label ?? 'Overview';

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#080b11]/90 backdrop-blur-2xl">
      {/* Brand */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-zinc-800/70 px-4">
        <BrandMark size="sm" />
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation"
          className="rounded-md p-1 text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-zinc-100 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Multi-App Selector + Grouped Nav */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="text-[11px] font-semibold text-zinc-400">Applications</span>
          <button
            type="button"
            disabled={!dbReady}
            onClick={() => {
              setCreateError('');
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-emerald-400 transition-all hover:bg-emerald-500/10 disabled:opacity-40 whitespace-nowrap"
          >
            <Plus className="h-3 w-3" />
            <span>New</span>
          </button>
        </div>

        {apps.length > 4 ? (
          <div className="mb-2 px-1">
            <input
              type="text"
              placeholder="Filter apps..."
              value={appSearch}
              onChange={(e) => setAppSearch(e.target.value)}
              className="xandip-input w-full rounded-lg px-2.5 py-1.5 text-xs placeholder-zinc-500"
            />
          </div>
        ) : null}

        <div className="space-y-1">
          {appsLoading ? (
            <div className="space-y-1.5 px-1">
              <div className="h-11 animate-pulse rounded-lg bg-zinc-900/80" />
            </div>
          ) : filteredApps.length === 0 ? (
            <div className="rounded-lg border border-dashed border-zinc-800 bg-zinc-900/30 px-3 py-3 text-center text-xs text-zinc-500">
              {dbReady ? 'No applications yet.' : 'Connect PostgreSQL first.'}
            </div>
          ) : (
            filteredApps.map((appItem) => {
              const selected = appItem.app_id === selectedAppId;
              return (
                <button
                  key={appItem.app_id}
                  type="button"
                  onClick={() => {
                    setSelectedAppId(appItem.app_id);
                    setSidebarOpen(false);
                  }}
                  className={`group w-full rounded-xl px-3 py-2 text-left transition-all duration-200 ${
                    selected
                      ? 'border border-emerald-500/30 bg-gradient-to-r from-emerald-500/12 via-zinc-900/90 to-zinc-900/70 text-zinc-50'
                      : 'border border-transparent text-zinc-400 hover:border-zinc-800/80 hover:bg-zinc-900/65 hover:text-zinc-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium">{appItem.name}</span>
                    {!appItem.is_active ? (
                      <span className="shrink-0 text-[10px] font-medium text-amber-400">Paused</span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-zinc-500 tabular-nums">
                    {appItem.platform} · v{appItem.version}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Grouped Workspace Navigation */}
        {selectedApp ? (
          <div className="mt-5 space-y-4 border-t border-zinc-800/70 pt-4">
            {NAV_GROUPS.map((group) => (
              <div key={group.title}>
                <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  {group.title}
                </div>
                <nav className="space-y-0.5" aria-label={group.title}>
                  {group.items.map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(tab.id);
                          setSidebarOpen(false);
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all duration-150 whitespace-nowrap ${
                          active
                            ? 'border border-emerald-500/25 bg-emerald-500/12 text-emerald-300'
                            : 'border border-transparent text-zinc-400 hover:bg-zinc-900/70 hover:text-zinc-100'
                        }`}
                      >
                        <Icon
                          className={`h-3.5 w-3.5 shrink-0 ${
                            active ? 'text-emerald-400' : 'text-zinc-500'
                          }`}
                        />
                        <span className="truncate">{tab.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* Admin Footer */}
      <div className="shrink-0 space-y-2 border-t border-zinc-800/70 p-3">
        <button
          type="button"
          disabled={initializingDb}
          onClick={handleInitializeDb}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-800/80 bg-zinc-900/60 px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition-colors hover:border-emerald-500/35 hover:text-emerald-300 disabled:opacity-50"
        >
          {initializingDb ? (
            <Loader2 className="h-3 w-3 animate-spin text-emerald-400" />
          ) : (
            <Database className="h-3 w-3 text-emerald-400" />
          )}
          <span>Migrate / Verify DB</span>
        </button>

        <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/70 bg-zinc-900/60 px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-zinc-100">{username}</p>
            <p className="text-[10px] text-zinc-500">Administrator</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="shrink-0 rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-rose-300"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="relative flex min-h-screen bg-[#06080c] text-zinc-100">
      <CyberBackdrop />

      {/* Desktop Sidebar */}
      <aside className="relative z-20 hidden w-64 shrink-0 border-r border-zinc-800/70 lg:fixed lg:inset-y-0 lg:left-0 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="animate-fade-in fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="animate-fade-in fixed inset-y-0 left-0 w-64 border-r border-zinc-800 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-zinc-800/70 bg-[#080b11]/75 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="shrink-0 rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex min-w-0 items-center gap-2 text-xs text-zinc-400 whitespace-nowrap">
              <span className="hidden sm:inline">Applications</span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="truncate font-semibold text-zinc-100">
                {selectedApp ? selectedApp.name : 'Workspace'}
              </span>
              {selectedApp ? (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="truncate text-emerald-400/90">{activeTabLabel}</span>
                </>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {selectedApp ? (
              <button
                type="button"
                onClick={() => setRefreshSignal((n) => n + 1)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800/80 bg-zinc-900/80 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-all hover:border-zinc-700 hover:bg-zinc-800 hover:text-zinc-100 whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${statsLoading ? 'animate-spin text-emerald-400' : ''}`}
                />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            ) : null}

            <button
              type="button"
              disabled={!dbReady}
              onClick={() => {
                setCreateError('');
                setCreateOpen(true);
              }}
              className="xandip-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create App</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1320px] flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
          {/* Default Credentials Warning Banner */}
          {warnings.hasWarning ? (
            <div className="animate-slide-down flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-950/25 px-4 py-3 text-xs text-amber-200 backdrop-blur-md">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div className="leading-relaxed">
                <span className="font-semibold text-amber-100">
                  Default security environment variables detected.
                </span>{' '}
                Set{' '}
                {warningParts.map((name, i) => (
                  <span key={name}>
                    {i > 0 ? ', ' : ''}
                    <code className="font-mono text-amber-100">{name}</code>
                  </span>
                ))}{' '}
                in your deployment settings before sharing this panel publicly.
              </div>
            </div>
          ) : null}

          {!dbReady || dbError ? (
            <div className="xandip-glass animate-slide-up rounded-2xl p-10 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-700/70 bg-zinc-900/90">
                <Database className="h-6 w-6 text-emerald-400" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-zinc-100">
                PostgreSQL Connection Required
              </h2>
              <p className="mx-auto mt-2 max-w-lg text-xs leading-relaxed text-zinc-400">
                {dbError ||
                  'Set the DATABASE_URL environment variable to your Neon, Supabase, or Vercel Postgres database, then initialize or migrate the schema.'}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={initializingDb}
                  onClick={handleInitializeDb}
                  className="xandip-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60"
                >
                  {initializingDb ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Database className="h-3.5 w-3.5" />
                  )}
                  <span>Initialize / Migrate Database</span>
                </button>
                <button
                  type="button"
                  onClick={() => void loadApps()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/70 bg-zinc-900/80 px-4 py-2 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Retry Connection</span>
                </button>
              </div>
            </div>
          ) : !appsLoading && apps.length === 0 ? (
            <div className="xandip-glass animate-slide-up rounded-2xl p-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10">
                <ShieldCheck className="h-6 w-6 text-emerald-400" />
              </div>
              <h2 className="mt-5 text-lg font-semibold text-zinc-50">
                Create your first application
              </h2>
              <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-zinc-400">
                Each application gets isolated credentials, subscriptions, cloud variables, files,
                webhooks, blacklists, sessions, audit history, and multi-language SDK snippets.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCreateError('');
                  setCreateOpen(true);
                }}
                className="xandip-btn-primary mt-6 inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                <span>Create New App</span>
              </button>
            </div>
          ) : selectedApp ? (
            <div key={`${selectedApp.app_id}-${activeTab}`} className="animate-slide-up">
              {activeTab === 'overview' ? (
                <OverviewTab
                  app={selectedApp}
                  stats={stats}
                  activity={activity}
                  loading={statsLoading}
                  onAppUpdated={handleAppUpdated}
                  onAppDeleted={handleAppDeleted}
                />
              ) : null}

              {activeTab === 'licenses' ? (
                <LicensesTab
                  appId={selectedApp.app_id}
                  appName={selectedApp.name}
                  refreshSignal={refreshSignal}
                  onMutated={() => void loadAppDetail(selectedApp.app_id)}
                />
              ) : null}

              {activeTab === 'users' ? (
                <UsersTab
                  appId={selectedApp.app_id}
                  refreshSignal={refreshSignal}
                  onMutated={() => void loadAppDetail(selectedApp.app_id)}
                />
              ) : null}

              {activeTab === 'subscriptions' ? (
                <SubscriptionsTab appId={selectedApp.app_id} refreshSignal={refreshSignal} />
              ) : null}

              {activeTab === 'variables' ? (
                <VariablesTab appId={selectedApp.app_id} refreshSignal={refreshSignal} />
              ) : null}

              {activeTab === 'files' ? (
                <FilesTab appId={selectedApp.app_id} refreshSignal={refreshSignal} />
              ) : null}

              {activeTab === 'webhooks' ? (
                <WebhooksTab appId={selectedApp.app_id} refreshSignal={refreshSignal} />
              ) : null}

              {activeTab === 'blacklist' ? (
                <BlacklistTab
                  appId={selectedApp.app_id}
                  refreshSignal={refreshSignal}
                  onMutated={() => void loadAppDetail(selectedApp.app_id)}
                />
              ) : null}

              {activeTab === 'sessions' ? (
                <SessionsTab
                  appId={selectedApp.app_id}
                  refreshSignal={refreshSignal}
                  onMutated={() => void loadAppDetail(selectedApp.app_id)}
                />
              ) : null}

              {activeTab === 'logs' ? (
                <LogsTab appId={selectedApp.app_id} refreshSignal={refreshSignal} />
              ) : null}

              {activeTab === 'audit' ? (
                <AuditLogsTab appId={selectedApp.app_id} refreshSignal={refreshSignal} />
              ) : null}

              {activeTab === 'integration' ? <IntegrationTab app={selectedApp} /> : null}
            </div>
          ) : (
            <div className="xandip-glass animate-fade-in flex items-center justify-center gap-3 rounded-2xl py-16 text-xs text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
              <span>Loading XandipAuth workspace...</span>
            </div>
          )}
        </main>
      </div>

      {/* Create New App Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Application"
        description="Provision an isolated app_id and app_secret for a new desktop or mobile client."
      >
        <form onSubmit={handleCreateApp} className="space-y-4">
          <div>
            <label htmlFor="new-app-name" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Application Name
            </label>
            <input
              id="new-app-name"
              type="text"
              required
              minLength={2}
              placeholder="e.g., Studio Pro Client"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 text-sm placeholder-zinc-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="new-app-version" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Initial Version
              </label>
              <input
                id="new-app-version"
                type="text"
                required
                value={newVersion}
                onChange={(e) => setNewVersion(e.target.value)}
                className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-sm"
              />
            </div>

            <div>
              <label htmlFor="new-app-platform" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Platform Tag
              </label>
              <input
                id="new-app-platform"
                type="text"
                required
                value={newPlatform}
                onChange={(e) => setNewPlatform(e.target.value)}
                className="xandip-input w-full rounded-lg px-3 py-2 text-sm"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-zinc-800/90 bg-zinc-950/70 px-3.5 py-3 transition-colors hover:border-emerald-500/30">
            <div>
              <p className="text-xs font-medium text-zinc-200">Enable Device ID / HWID Lock</p>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                Bind each account to its first authorized PC or Android device.
              </p>
            </div>
            <input
              type="checkbox"
              checked={newHwidLock}
              onChange={(e) => setNewHwidLock(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
            />
          </label>

          {createError ? <p className="text-xs text-rose-400">{createError}</p> : null}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-zinc-700/70 px-3.5 py-2 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="xandip-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span>{creating ? 'Creating...' : 'Create App'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
