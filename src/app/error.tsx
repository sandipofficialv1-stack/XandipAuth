'use client';

import { useEffect } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { CyberBackdrop } from '@/components/CyberBackdrop';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('XandipAuth runtime error:', error);
  }, [error]);

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-[#06080c] p-6 text-zinc-100">
      <CyberBackdrop />
      <div className="xandip-glass animate-modal-zoom relative z-10 w-full max-w-md rounded-2xl p-8 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10">
          <AlertTriangle className="h-5 w-5 text-rose-400" />
        </div>
        <h2 className="mt-4 text-lg font-semibold tracking-tight text-zinc-100">
          Something went wrong
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          An unexpected view error occurred in XandipAuth. Retry loading the page to continue.
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="xandip-btn-primary mt-6 inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Try Again</span>
        </button>
      </div>
    </div>
  );
}
