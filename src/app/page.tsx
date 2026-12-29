import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { LoginPortal } from '@/components/LoginPortal';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const session = await getAdminSession();
  if (session) {
    redirect('/dashboard');
  }
  return <LoginPortal />;
}
