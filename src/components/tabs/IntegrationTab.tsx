'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Eye, EyeOff } from 'lucide-react';
import { getSdkSnippet, type SdkLanguage } from '@/lib/sdk-templates';
import type { AppRecord } from '@/lib/types';

interface IntegrationTabProps {
  app: AppRecord;
}

const LANGUAGES: { id: SdkLanguage; label: string; runtime: string }[] = [
  { id: 'python', label: 'Python', runtime: 'Desktop · requests + MachineGuid' },
  { id: 'csharp', label: 'C# (.NET)', runtime: 'Desktop · HttpClient + MachineGuid' },
  { id: 'cpp', label: 'C++', runtime: 'Windows · WinHTTP + Registry HWID' },
  { id: 'kotlin', label: 'Android (Kotlin)', runtime: 'Mobile · OkHttp + ANDROID_ID' },
];

const ENDPOINTS = [
  {
    path: '/api/v1/init',
    method: 'POST',
    fields: 'app_id, app_secret, version',
    purpose: 'Checks app status and enforces required client version.',
  },
  {
    path: '/api/v1/register',
    method: 'POST',
    fields: 'app_id, app_secret, username, password, license_key, device_id',
    purpose: 'Redeems an unused license key and creates a user account.',
  },
  {
    path: '/api/v1/login',
    method: 'POST',
    fields: 'app_id, app_secret, username, password, device_id',
    purpose: 'Authenticates user credentials, expiry, ban state, and HWID.',
  },
  {
    path: '/api/v1/license',
    method: 'POST',
    fields: 'app_id, app_secret, license_key, device_id',
    purpose: 'Key-only activation on first use and login on subsequent uses.',
  },
];

export function IntegrationTab({ app }: IntegrationTabProps) {
  const [origin, setOrigin] = useState('https://your-domain.vercel.app');
  const [language, setLanguage] = useState<SdkLanguage>('python');
  const [showSecretInCode, setShowSecretInCode] = useState(true);
  const [copied, setCopied] = useState(false);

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
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  }

  const activeLang = LANGUAGES.find((l) => l.id === language) ?? LANGUAGES[0];

  return (
    <div className="space-y-6">
      <section className="xandip-glass overflow-hidden rounded-2xl">
        <div className="flex flex-col gap-4 border-b border-zinc-800/80 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Client SDK Integration</h2>
            <p className="mt-1 text-xs text-zinc-400">
              Live endpoint <span className="font-mono text-zinc-200">{origin}/api/v1</span> ·{' '}
              {activeLang.runtime}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
              {LANGUAGES.map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => setLanguage(lang.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    language === lang.id
                      ? 'bg-emerald-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>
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

        <div className="overflow-x-auto bg-zinc-950 p-5">
          <pre className="font-mono text-xs leading-relaxed text-zinc-200">
            <code>{code}</code>
          </pre>
        </div>
      </section>

      {/* REST API Reference */}
      <section className="xandip-glass overflow-hidden rounded-2xl">
        <div className="border-b border-zinc-800/80 px-5 py-4">
          <h3 className="text-sm font-semibold text-zinc-100">REST API Endpoints</h3>
          <p className="mt-1 text-xs text-zinc-400">
            All endpoints accept JSON payloads over HTTPS and include CORS headers for cross-origin
            clients.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-xs">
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
                <tr key={ep.path}>
                  <td className="px-5 py-3 font-mono text-emerald-400">{ep.path}</td>
                  <td className="px-5 py-3 font-mono text-zinc-300">{ep.method}</td>
                  <td className="px-5 py-3 font-mono text-[11px] text-zinc-400">{ep.fields}</td>
                  <td className="px-5 py-3 text-zinc-300">{ep.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
