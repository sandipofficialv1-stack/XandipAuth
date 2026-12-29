'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Eye, EyeOff, FlaskConical, Loader2, Play, X } from 'lucide-react';
import { getSdkSnippet, type SdkLanguage } from '@/lib/sdk-templates';
import type { AppRecord } from '@/lib/types';
import { useToast } from '@/components/ToastProvider';

interface IntegrationTabProps {
  app: AppRecord;
}

const LANGUAGES: { id: SdkLanguage; label: string; runtime: string }[] = [
  { id: 'python', label: 'Python', runtime: 'Desktop · requests + MachineGuid' },
  { id: 'csharp', label: 'C# (.NET)', runtime: 'Desktop · HttpClient + MachineGuid' },
  { id: 'cpp', label: 'C++', runtime: 'Windows · WinHTTP + Registry HWID' },
  { id: 'kotlin', label: 'Android (Kotlin)', runtime: 'Mobile · OkHttp + ANDROID_ID' },
  { id: 'javascript', label: 'JS / TS', runtime: 'Web / Node · fetch SDK' },
  { id: 'dart', label: 'Flutter / Dart', runtime: 'Cross-Platform · http package' },
  { id: 'curl', label: 'cURL', runtime: 'Shell · Direct REST calls' },
];

const ENDPOINTS = [
  { path: '/api/v1/init', method: 'POST', fields: 'app_id, app_secret, version, hash?', purpose: 'Validates version/hash, checks blacklist, returns sessionid.' },
  { path: '/api/v1/register', method: 'POST', fields: 'app_id, app_secret, sessionid?, username, password, license_key, device_id', purpose: 'Redeems a license key (respects max_uses & tier) and creates user.' },
  { path: '/api/v1/login', method: 'POST', fields: 'app_id, app_secret, sessionid?, username, password, device_id', purpose: 'Authenticates user, checks HWID/ban/expiry, upgrades session.' },
  { path: '/api/v1/license', method: 'POST', fields: 'app_id, app_secret, sessionid?, license_key, device_id', purpose: 'Key-only activation on first use or login on subsequent uses.' },
  { path: '/api/v1/check', method: 'POST', fields: 'app_id, app_secret, sessionid', purpose: 'Heartbeat to verify session validity, ban state, and expiry.' },
  { path: '/api/v1/var', method: 'POST', fields: 'app_id, app_secret, sessionid?, var_id', purpose: 'Reads a server-side app variable securely.' },
  { path: '/api/v1/setvar', method: 'POST', fields: 'app_id, app_secret, sessionid, var_name, var_value', purpose: 'Stores a per-user cloud variable.' },
  { path: '/api/v1/getvar', method: 'POST', fields: 'app_id, app_secret, sessionid, var_name', purpose: 'Reads a per-user cloud variable.' },
  { path: '/api/v1/file', method: 'POST', fields: 'app_id, app_secret, sessionid?, file_id', purpose: 'Retrieves a hosted download URL reference.' },
  { path: '/api/v1/webhook', method: 'POST', fields: 'app_id, app_secret, sessionid?, web_id, params?', purpose: 'Proxies a request to a hidden server-side webhook (SSRF-safe).' },
  { path: '/api/v1/log', method: 'POST', fields: 'app_id, app_secret, sessionid?, message', purpose: 'Writes a custom client telemetry log entry.' },
];

type TestEndpoint = 'init' | 'register' | 'login' | 'license' | 'check' | 'var';

export function IntegrationTab({ app }: IntegrationTabProps) {
  const toast = useToast();
  const [origin, setOrigin] = useState('https://your-domain.vercel.app');
  const [language, setLanguage] = useState<SdkLanguage>('python');
  const [showSecretInCode, setShowSecretInCode] = useState(true);
  const [copied, setCopied] = useState(false);

  // Live API Tester Drawer state
  const [testerOpen, setTesterOpen] = useState(false);
  const [testEp, setTestEp] = useState<TestEndpoint>('init');
  const [sessionId, setSessionId] = useState('');
  const [testVersion, setTestVersion] = useState(app.version);
  const [testHash, setTestHash] = useState('');
  const [testUsername, setTestUsername] = useState('');
  const [testPassword, setTestPassword] = useState('');
  const [testKey, setTestKey] = useState('');
  const [testHwid, setTestHwid] = useState('TEST-HWID-123456');
  const [testVarId, setTestVarId] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ status: number; body: unknown } | null>(null);

  useEffect(() => {
    setTestVersion(app.version);
  }, [app.version]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.origin) {
      setOrigin(window.location.origin);
    }
  }, []);

  const code = useMemo(() => {
    return getSdkSnippet(language, {
      baseUrl: origin,
      appId: app.app_id,
      appSecret: showSecretInCode ? app.app_secret : 'YOUR_APP_SECRET',
      version: app.version,
      appName: app.name,
    });
  }, [language, origin, app.app_id, app.app_secret, app.version, app.name, showSecretInCode]);

  async function handleCopyCode() {
    const fullCode = getSdkSnippet(language, {
      baseUrl: origin,
      appId: app.app_id,
      appSecret: app.app_secret,
      version: app.version,
      appName: app.name,
    });
    try {
      await navigator.clipboard.writeText(fullCode);
      setCopied(true);
      toast.success('SDK snippet copied to clipboard.');
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error('Clipboard access denied.');
    }
  }

  async function handleRunLiveTest() {
    setTesting(true);
    setTestResult(null);

    const payload: Record<string, unknown> = {
      app_id: app.app_id,
      app_secret: app.app_secret,
    };

    if (sessionId.trim() && testEp !== 'init') payload.sessionid = sessionId.trim();
    if (testEp === 'init') {
      payload.version = testVersion.trim();
      if (testHash.trim()) payload.hash = testHash.trim();
    } else if (testEp === 'register') {
      payload.username = testUsername.trim();
      payload.password = testPassword;
      payload.license_key = testKey.trim();
      payload.device_id = testHwid.trim();
    } else if (testEp === 'login') {
      payload.username = testUsername.trim();
      payload.password = testPassword;
      payload.device_id = testHwid.trim();
    } else if (testEp === 'license') {
      payload.license_key = testKey.trim();
      payload.device_id = testHwid.trim();
    } else if (testEp === 'var') {
      payload.var_id = testVarId.trim();
    }

    try {
      const response = await fetch(`/api/v1/${testEp}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await response.json()) as Record<string, unknown>;
      setTestResult({ status: response.status, body: json });
      if (typeof json.sessionid === 'string' && json.sessionid) {
        setSessionId(json.sessionid);
        toast.info('Captured sessionid automatically for follow-up requests.');
      }
    } catch (err) {
      setTestResult({
        status: 0,
        body: { success: false, message: err instanceof Error ? err.message : 'Request failed' },
      });
    } finally {
      setTesting(false);
    }
  }

  const activeLang = LANGUAGES.find((l) => l.id === language) ?? LANGUAGES[0];

  return (
    <div className="space-y-6">
      <section className="xandip-glass overflow-hidden rounded-2xl">
        <div className="flex flex-col gap-4 border-b border-zinc-800/80 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Universal Client SDKs</h2>
            <p className="mt-1 text-xs text-zinc-400">
              Live endpoint <span className="font-mono text-zinc-200">{origin}/api/v1</span> ·{' '}
              {activeLang.runtime}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setTesterOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20 whitespace-nowrap"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span>{testerOpen ? 'Close Live Tester' : 'Test API Live'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-800/60 bg-zinc-950/50 px-5 py-3">
          {LANGUAGES.map((lang) => (
            <button
              key={lang.id}
              type="button"
              onClick={() => setLanguage(lang.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                language === lang.id
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {lang.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/60 bg-zinc-950/60 px-5 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-zinc-400">
            <span>App ID:</span>
            <code className="font-mono text-zinc-200">{app.app_id}</code>
            <span aria-hidden="true">·</span>
            <span>Version:</span>
            <code className="font-mono text-zinc-200">{app.version}</code>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSecretInCode((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-zinc-800 whitespace-nowrap"
            >
              {showSecretInCode ? (
                <>
                  <EyeOff className="h-3 w-3" />
                  <span>Mask Secret</span>
                </>
              ) : (
                <>
                  <Eye className="h-3 w-3" />
                  <span>Reveal Secret</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleCopyCode}
              className={`xandip-btn-primary inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-[11px] font-semibold whitespace-nowrap ${
                copied ? 'animate-copy-pulse' : ''
              }`}
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3" />
                  <span>Copied Snippet</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Copy Code</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="max-h-[460px] overflow-auto bg-zinc-950 p-5">
          <pre className="font-mono text-xs leading-relaxed text-zinc-200">
            <code>{code}</code>
          </pre>
        </div>
      </section>

      {/* Interactive Live API Tester Panel */}
      {testerOpen ? (
        <section className="xandip-glass animate-slide-up rounded-2xl p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">Interactive Live API Tester</h3>
              <p className="mt-1 text-xs text-zinc-400">
                Execute real requests against <code className="font-mono text-zinc-300">/api/v1/{testEp}</code>{' '}
                with this app&apos;s credentials. <code className="font-mono text-emerald-400">sessionid</code> is auto-captured.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTesterOpen(false)}
              className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mb-4 flex flex-wrap gap-1.5">
            {(['init', 'register', 'login', 'license', 'check', 'var'] as TestEndpoint[]).map((ep) => (
              <button
                key={ep}
                type="button"
                onClick={() => setTestEp(ep)}
                className={`rounded-md px-3 py-1.5 font-mono text-xs font-medium transition-colors ${
                  testEp === ep
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100'
                }`}
              >
                /{ep}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {testEp !== 'init' ? (
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                  sessionid (auto-filled from /init or /login)
                </label>
                <input
                  type="text"
                  value={sessionId}
                  onChange={(e) => setSessionId(e.target.value)}
                  placeholder="Run /init first to generate a sessionid"
                  className="xandip-input w-full rounded-lg px-3 py-1.5 font-mono text-xs placeholder-zinc-600"
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-400">version</label>
                  <input
                    type="text"
                    value={testVersion}
                    onChange={(e) => setTestVersion(e.target.value)}
                    className="xandip-input w-full rounded-lg px-3 py-1.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-400">hash (optional)</label>
                  <input
                    type="text"
                    value={testHash}
                    onChange={(e) => setTestHash(e.target.value)}
                    placeholder="Client checksum"
                    className="xandip-input w-full rounded-lg px-3 py-1.5 font-mono text-xs placeholder-zinc-600"
                  />
                </div>
              </>
            )}

            {testEp === 'register' || testEp === 'login' ? (
              <>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-400">username</label>
                  <input
                    type="text"
                    value={testUsername}
                    onChange={(e) => setTestUsername(e.target.value)}
                    className="xandip-input w-full rounded-lg px-3 py-1.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-400">password</label>
                  <input
                    type="password"
                    value={testPassword}
                    onChange={(e) => setTestPassword(e.target.value)}
                    className="xandip-input w-full rounded-lg px-3 py-1.5 font-mono text-xs"
                  />
                </div>
              </>
            ) : null}

            {testEp === 'register' || testEp === 'license' ? (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">license_key</label>
                <input
                  type="text"
                  value={testKey}
                  onChange={(e) => setTestKey(e.target.value)}
                  className="xandip-input w-full rounded-lg px-3 py-1.5 font-mono text-xs"
                />
              </div>
            ) : null}

            {testEp === 'register' || testEp === 'login' || testEp === 'license' ? (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">device_id (HWID)</label>
                <input
                  type="text"
                  value={testHwid}
                  onChange={(e) => setTestHwid(e.target.value)}
                  className="xandip-input w-full rounded-lg px-3 py-1.5 font-mono text-xs"
                />
              </div>
            ) : null}

            {testEp === 'var' ? (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">var_id</label>
                <input
                  type="text"
                  value={testVarId}
                  onChange={(e) => setTestVarId(e.target.value)}
                  className="xandip-input w-full rounded-lg px-3 py-1.5 font-mono text-xs"
                />
              </div>
            ) : null}
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              disabled={testing}
              onClick={handleRunLiveTest}
              className="xandip-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              <span>Send POST /api/v1/{testEp}</span>
            </button>
          </div>

          {testResult ? (
            <div className="mt-4 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
              <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-2 text-[11px]">
                <span className="font-medium text-zinc-400">Response Body</span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono font-medium ${
                    testResult.status >= 200 && testResult.status < 300
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'bg-rose-500/15 text-rose-400'
                  }`}
                >
                  HTTP {testResult.status}
                </span>
              </div>
              <pre className="max-h-72 overflow-auto p-4 font-mono text-xs text-zinc-200">
                {JSON.stringify(testResult.body, null, 2)}
              </pre>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* REST API Reference */}
      <section className="xandip-glass overflow-hidden rounded-2xl">
        <div className="border-b border-zinc-800/80 px-5 py-4">
          <h3 className="text-sm font-semibold text-zinc-100">Complete REST API Reference (11 Endpoints)</h3>
          <p className="mt-1 text-xs text-zinc-400">
            All endpoints accept JSON payloads over HTTPS and include CORS headers for cross-origin clients.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-400">
                <th className="px-5 py-3">Endpoint</th>
                <th className="px-5 py-3">Method</th>
                <th className="px-5 py-3">JSON Body Fields</th>
                <th className="px-5 py-3">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {ENDPOINTS.map((ep) => (
                <tr key={ep.path} className="hover:bg-zinc-800/20">
                  <td className="px-5 py-2.5 font-mono text-emerald-400">{ep.path}</td>
                  <td className="px-5 py-2.5 font-mono text-zinc-300">{ep.method}</td>
                  <td className="px-5 py-2.5 font-mono text-[11px] text-zinc-400">{ep.fields}</td>
                  <td className="px-5 py-2.5 text-zinc-300">{ep.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
