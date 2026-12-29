'use client';

import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '@/lib/client-api';
import { BrandMark } from '@/components/BrandMark';
import { CyberBackdrop } from '@/components/CyberBackdrop';

interface DbCheckResult {
  success?: boolean;
  configured?: boolean;
  connected?: boolean;
  initialized?: boolean;
  tables?: string[];
  message?: string;
  error?: string;
}

export function LoginPortal() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [initializingDb, setInitializingDb] = useState(false);
  const [dbStatus, setDbStatus] = useState<{
    tone: 'idle' | 'success' | 'warning' | 'error';
    text: string;
    detail?: string;
  }>({ tone: 'idle', text: '' });

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setLoginError('');
    setSubmitting(true);

    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });

      if (!res.ok || !res.data.success) {
        setLoginError(res.data.message || 'Sign in failed. Verify your credentials.');
        setSubmitting(false);
        return;
      }

      // Full document navigation guarantees fresh SSR auth state and clean CSS hydration in dev/prod
      window.location.assign('/dashboard');
    } catch {
      setLoginError('Network error while signing in. Please try again.');
      setSubmitting(false);
    }
  }

  async function handleInitDatabase() {
    setInitializingDb(true);
    setDbStatus({ tone: 'idle', text: '' });

    try {
      const res = await apiFetch<DbCheckResult>('/api/setup', { method: 'POST' });
      if (res.ok && res.data.success) {
        setDbStatus({
          tone: 'success',
          text: 'PostgreSQL connected and tables initialized.',
          detail: res.data.tables?.length
            ? `Tables verified: ${res.data.tables.join(', ')}`
            : undefined,
        });
      } else if (res.data.configured === false) {
        setDbStatus({
          tone: 'warning',
          text: 'DATABASE_URL is not configured yet.',
          detail:
            'Add your Neon, Supabase, or Vercel Postgres connection string to environment variables, then retry.',
        });
      } else {
        setDbStatus({
          tone: 'error',
          text: res.data.message || 'Failed to initialize database.',
        });
      }
    } catch {
      setDbStatus({
        tone: 'error',
        text: 'Unable to reach /api/setup endpoint.',
      });
    } finally {
      setInitializingDb(false);
    }
  }

  return (
    <div className="relative grid min-h-screen w-full grid-cols-1 bg-[#06080c] lg:grid-cols-12">
      <CyberBackdrop />

      {/* Left Architectural Visual Panel */}
      <aside className="relative z-10 hidden overflow-hidden border-r border-zinc-800/70 lg:col-span-6 lg:flex lg:flex-col lg:justify-between xl:col-span-7">
        <img
          src="/images/auth-visual.jpg"
          alt="Interlocking anodized security rings around an emerald glass prism"
          referrerPolicy="no-referrer"
          className="animate-fade-in absolute inset-0 h-full w-full object-cover object-center opacity-60"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#06080c] via-[#06080c]/65 to-[#06080c]/35" />

        <div className="animate-slide-down relative z-10 p-10 xl:p-14">
          <BrandMark />
        </div>

        <div className="animate-slide-up relative z-10 max-w-xl p-10 xl:p-14">
          <h1
            className="text-3xl font-semibold leading-tight tracking-tight text-zinc-50 xl:text-4xl"
            style={{ textWrap: 'balance' }}
          >
            Centralized licensing and device-locked authentication for every app you ship.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-zinc-300">
            Manage isolated multi-app credentials, generate bulk license keys, enforce hardware ID
            bindings, and inspect live API audit logs from one unified XandipAuth control plane.
          </p>

          <div className="mt-10 grid grid-cols-2 gap-x-8 gap-y-6 border-t border-zinc-800/80 pt-8 text-xs">
            <div className="animate-slide-up" style={{ animationDelay: '80ms' }}>
              <p className="font-semibold text-zinc-100">Multi-App Isolation</p>
              <p className="mt-1 leading-relaxed text-zinc-400">
                Separate secrets, versions, keys, and users across unlimited applications.
              </p>
            </div>
            <div className="animate-slide-up" style={{ animationDelay: '140ms' }}>
              <p className="font-semibold text-zinc-100">Hardware ID Lock</p>
              <p className="mt-1 leading-relaxed text-zinc-400">
                Automatic device binding with one-click administrator reset workflows.
              </p>
            </div>
            <div className="animate-slide-up" style={{ animationDelay: '200ms' }}>
              <p className="font-semibold text-zinc-100">Key & User Lifecycle</p>
              <p className="mt-1 leading-relaxed text-zinc-400">
                Bulk generate timed or lifetime keys, extend subscriptions, and revoke access.
              </p>
            </div>
            <div className="animate-slide-up" style={{ animationDelay: '260ms' }}>
              <p className="font-semibold text-zinc-100">Ready SDK Snippets</p>
              <p className="mt-1 leading-relaxed text-zinc-400">
                Pre-filled integration templates for Python, C#, C++, and Android Kotlin.
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* Right Authentication Form Panel */}
      <main className="relative z-10 flex flex-col justify-center px-6 py-12 sm:px-12 lg:col-span-6 lg:px-16 xl:col-span-5">
        <div className="animate-slide-up mx-auto w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <BrandMark />
          </div>

          <div className="xandip-glass rounded-2xl p-7 sm:p-8">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-zinc-50">
                Sign in to XandipAuth
              </h2>
              <p className="mt-2 text-sm text-zinc-400">
                Manage applications, license keys, users, and API credentials.
              </p>
            </div>

            <form onSubmit={handleLogin} className="mt-7 space-y-5">
              <div>
                <label
                  htmlFor="admin-username"
                  className="mb-1.5 block text-xs font-medium text-zinc-300"
                >
                  Username
                </label>
                <input
                  id="admin-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                  className="xandip-input w-full rounded-lg px-3.5 py-2.5 text-sm placeholder-zinc-500"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-password"
                  className="mb-1.5 block text-xs font-medium text-zinc-300"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="xandip-input w-full rounded-lg px-3.5 py-2.5 pr-10 text-sm placeholder-zinc-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 transition-colors hover:text-zinc-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {loginError ? (
                <div
                  role="alert"
                  className="animate-fade-in flex items-start gap-2.5 rounded-lg border border-rose-500/30 bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-200"
                >
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{loginError}</span>
                </div>
              ) : null}

              <button
                type="submit"
                disabled={submitting}
                className="xandip-btn-primary flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" />
                    <span>Sign In</span>
                  </>
                )}
              </button>
            </form>

            {/* Subtle Database Setup Section */}
            <div className="mt-7 border-t border-zinc-800/80 pt-5">
              <div className="flex items-center justify-between gap-3">
                <div className="text-xs text-zinc-400">
                  First deployment? Prepare PostgreSQL tables automatically.
                </div>
                <button
                  type="button"
                  onClick={handleInitDatabase}
                  disabled={initializingDb}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-700/70 bg-zinc-900/90 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-all hover:border-emerald-500/40 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
                >
                  {initializingDb ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                  ) : (
                    <Database className="h-3.5 w-3.5 text-emerald-400" />
                  )}
                  <span>Initialize / Migrate Database</span>
                </button>
              </div>

              {dbStatus.tone !== 'idle' ? (
                <div
                  className={`animate-fade-in mt-3 rounded-lg border px-3.5 py-2.5 text-xs ${
                    dbStatus.tone === 'success'
                      ? 'border-emerald-500/30 bg-emerald-950/25 text-emerald-200'
                      : dbStatus.tone === 'warning'
                      ? 'border-amber-500/30 bg-amber-950/25 text-amber-200'
                      : 'border-rose-500/30 bg-rose-950/25 text-rose-200'
                  }`}
                >
                  <div className="flex items-center gap-2 font-medium">
                    {dbStatus.tone === 'success' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <XCircle
                        className={`h-3.5 w-3.5 shrink-0 ${
                          dbStatus.tone === 'warning' ? 'text-amber-400' : 'text-rose-400'
                        }`}
                      />
                    )}
                    <span>{dbStatus.text}</span>
                  </div>
                  {dbStatus.detail ? (
                    <p className="mt-1 pl-5 text-[11px] leading-relaxed opacity-85">
                      {dbStatus.detail}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          <p className="mt-6 text-center text-[11px] text-zinc-500">
            Configure <code className="font-mono text-zinc-400">ADMIN_USERNAME</code>,{' '}
            <code className="font-mono text-zinc-400">ADMIN_PASSWORD</code>, and{' '}
            <code className="font-mono text-zinc-400">DATABASE_URL</code> in production.
          </p>
        </div>
      </main>
    </div>
  );
}
