import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { getAdminSession, getSecurityWarnings } from '@/lib/auth';
import { isDatabaseConfigured } from '@/lib/db';
import { CyberBackdrop } from '@/components/CyberBackdrop';
import { DashboardShell } from '@/components/DashboardShell';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const session = await getAdminSession();
  if (!session) {
    redirect('/login');
  }

  const warnings = getSecurityWarnings();
  const dbConfigured = isDatabaseConfigured();

  return (
    <Suspense
      fallback={
        <div className="relative flex min-h-screen items-center justify-center bg-[#06080c] text-zinc-300">
          <CyberBackdrop />
          <div className="xandip-glass relative z-10 flex items-center gap-3 rounded-xl px-5 py-3.5 text-xs font-medium">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
            <span>Loading XandipAuth workspace...</span>
          </div>
        </div>
      }
    >
      <DashboardShell
        username={session.username}
        warnings={warnings}
        initialDbConfigured={dbConfigured}
      />
    </Suspense>
  );
}
