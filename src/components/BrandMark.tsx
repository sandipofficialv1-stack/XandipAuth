import { ShieldCheck } from 'lucide-react';

interface BrandMarkProps {
  size?: 'sm' | 'md';
}

export function BrandMark({ size = 'md' }: BrandMarkProps) {
  const iconWrap = size === 'sm' ? 'h-7 w-7 rounded-lg' : 'h-8 w-8 rounded-lg';
  const iconSize = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';
  const textSize = size === 'sm' ? 'text-sm' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 whitespace-nowrap">
      <span
        className={`inline-flex ${iconWrap} items-center justify-center border border-emerald-500/35 bg-gradient-to-br from-emerald-500/20 via-emerald-500/10 to-zinc-900/90 shadow-[0_0_20px_-6px_rgba(16,185,129,0.55)]`}
      >
        <ShieldCheck className={`${iconSize} text-emerald-400`} />
      </span>
      <span className={`${textSize} font-semibold tracking-tight text-zinc-50`}>
        Xandip<span className="text-emerald-400">Auth</span>
      </span>
    </div>
  );
}
