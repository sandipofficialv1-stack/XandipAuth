import { NextResponse } from 'next/server';
import { buildAdminCookieHeader, isHttpsRequest, verifyCsrfOrigin } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json(
      { success: false, message: 'Request origin verification failed.' },
      { status: 403 }
    );
  }
  const secure = isHttpsRequest(request);
  const response = NextResponse.json({ success: true, message: 'Signed out.' });
  response.headers.set('Set-Cookie', buildAdminCookieHeader('', secure, true));
  return response;
}
