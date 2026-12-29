'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, Loader2, Plus, Trash2 } from 'lucide-react';
import { apiFetch, formatRelativeTime } from '@/lib/client-api';
import type { FileRecord } from '@/lib/types';
import { useToast } from '@/components/ToastProvider';

interface FilesTabProps {
  appId: string;
  refreshSignal: number;
}

export function FilesTab({ appId, refreshSignal }: FilesTabProps) {
  const toast = useToast();
  const [files, setFiles] = useState<FileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [fileId, setFileId] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileUrl, setFileUrl] = useState('');
  const [authedOnly, setAuthedOnly] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ success?: boolean; files?: FileRecord[] }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/files`
      );
      if (res.ok && res.data.files) setFiles(res.data.files);
    } finally {
      setLoading(false);
    }
  }, [appId]);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string }>(
        `/api/admin/apps/${encodeURIComponent(appId)}/files`,
        {
          method: 'POST',
          body: JSON.stringify({
            file_id: fileId.trim(),
            file_name: fileName.trim(),
            file_url: fileUrl.trim(),
            authed_only: authedOnly,
          }),
        }
      );
      if (res.ok) {
        toast.success(`Saved file "${fileId.trim()}".`);
        setFileId('');
        setFileName('');
        setFileUrl('');
        await load();
      } else {
        toast.error(res.data.message || 'Failed to save file.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(f: FileRecord) {
    const res = await apiFetch<{ success?: boolean; message?: string }>(
      `/api/admin/apps/${encodeURIComponent(appId)}/files?id=${f.id}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      toast.success(`Removed file "${f.file_id}".`);
      await load();
    } else {
      toast.error(res.data.message || 'Failed to delete file.');
    }
  }

  return (
    <div className="space-y-6">
      <section className="xandip-glass rounded-2xl p-6">
        <h2 className="text-sm font-semibold text-zinc-100">Add Hosted File Reference</h2>
        <p className="mt-1 text-xs text-zinc-400">
          Serve protected download links through <code className="font-mono text-zinc-300">POST /api/v1/file</code>.
        </p>

        <form onSubmit={handleSave} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="sm:col-span-3">
            <label htmlFor="file-id" className="mb-1.5 block text-xs font-medium text-zinc-400">
              File ID
            </label>
            <input
              id="file-id"
              type="text"
              required
              maxLength={128}
              placeholder="latest-loader"
              value={fileId}
              onChange={(e) => setFileId(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 font-mono text-xs placeholder-zinc-600"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="file-name" className="mb-1.5 block text-xs font-medium text-zinc-400">
              File Name
            </label>
            <input
              id="file-name"
              type="text"
              required
              maxLength={255}
              placeholder="ClientSetup.exe"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 text-xs placeholder-zinc-600"
            />
          </div>
          <div className="sm:col-span-6">
            <label htmlFor="file-url" className="mb-1.5 block text-xs font-medium text-zinc-400">
              Direct Download URL
            </label>
            <input
              id="file-url"
              type="url"
              required
              placeholder="https://cdn.example.com/ClientSetup.exe"
              value={fileUrl}
              onChange={(e) => setFileUrl(e.target.value)}
              className="xandip-input w-full rounded-lg px-3 py-2 text-xs placeholder-zinc-600"
            />
          </div>
          <div className="flex items-center justify-between gap-3 sm:col-span-12">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={authedOnly}
                onChange={(e) => setAuthedOnly(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Require authenticated session</span>
            </label>
            <button
              type="submit"
              disabled={saving}
              className="xandip-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              <span>Save File</span>
            </button>
          </div>
        </form>
      </section>

      <section className="xandip-glass rounded-2xl">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-400">
                <th className="px-4 py-3">File ID</th>
                <th className="px-4 py-3">File Name</th>
                <th className="px-4 py-3">URL</th>
                <th className="px-4 py-3">Access</th>
                <th className="px-4 py-3">Added</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-zinc-500">
                    Loading files...
                  </td>
                </tr>
              ) : files.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-zinc-500">
                    No hosted file references configured yet.
                  </td>
                </tr>
              ) : (
                files.map((f) => (
                  <tr key={f.id} className="transition-colors hover:bg-zinc-800/30">
                    <td className="px-4 py-2.5 font-mono text-emerald-400">{f.file_id}</td>
                    <td className="px-4 py-2.5 text-zinc-100">{f.file_name}</td>
                    <td className="max-w-[260px] truncate px-4 py-2.5 font-mono text-zinc-400">
                      <a
                        href={f.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 hover:text-emerald-300"
                      >
                        <span className="truncate">{f.file_url}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[11px] text-zinc-300">
                        {f.authed_only ? 'Authed Only' : 'Public'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-zinc-500 tabular-nums">
                      {formatRelativeTime(f.created_at)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(f)}
                        className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
