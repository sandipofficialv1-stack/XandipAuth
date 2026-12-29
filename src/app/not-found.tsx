import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { CyberBackdrop } from '@/components/CyberBackdrop';

export default function NotFound() {
  return (
    <div className="relative flex min-h-screen items-center justify-center bg-[#06080c] p-6 text-zinc-100">
      <CyberBackdrop />
      <div className="xandip-glass animate-slide-up relative z-10 w-full max-w-md rounded-2xl p-8 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10">
          <ShieldCheck className="h-5 w-5 text-emerald-400" />
        </div>
        <p className="mt-4 font-mono text-xs text-emerald-400 tabular-nums">404</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-zinc-100">Page not found</h1>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          The page you requested does not exist in XandipAuth.
        </p>
        <Link
          href="/"
          className="xandip-btn-primary mt-6 inline-flex items-center justify-center rounded-lg px-4 py-2 text-xs font-semibold"
        >
          Return Home
        </Link>
      </div>
    </div>
  );
}
