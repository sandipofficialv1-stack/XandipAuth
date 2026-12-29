import { NextResponse, type NextRequest } from 'next/server';
import { getSecurityWarnings, requireAdminApi } from '@/lib/auth';
import { isDatabaseConfigured } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi(request, false);
  if (auth.error) return auth.error;

  return NextResponse.json({
    success: true,
    username: auth.session.username,
    warnings: getSecurityWarnings(),
    dbConfigured: isDatabaseConfigured(),
  });
}
