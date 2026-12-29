'use client';

export function CyberBackdrop() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#06080c]"
      aria-hidden="true"
    >
      {/* Animated subtle cyber grid */}
      <div className="xandip-cyber-grid absolute inset-0" />

      {/* Soft ambient gradient orbs */}
      <div className="animate-orb-a absolute -top-44 left-[12%] h-[34rem] w-[34rem] rounded-full bg-emerald-500/[0.09] blur-[110px]" />
      <div className="animate-orb-b absolute -bottom-48 right-[8%] h-[32rem] w-[32rem] rounded-full bg-indigo-500/[0.09] blur-[120px]" />
      <div className="absolute left-1/2 top-1/2 h-[26rem] w-[26rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-500/[0.04] blur-[120px]" />

      {/* Top hairline glow */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-500/35 to-transparent" />
    </div>
  );
}
