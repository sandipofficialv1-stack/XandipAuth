import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  buildAdminCookieHeader,
  getSecurityWarnings,
  isHttpsRequest,
  signAdminToken,
  verifyAdminCredentials,
  verifyCsrfOrigin,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

const loginSchema = z.object({
  username: z.string().min(1).max(128),
  password: z.string().min(1).max(256),
});

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json(
      { success: false, message: 'Request origin verification failed.' },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, message: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: 'Username and password are required.' },
      { status: 400 }
    );
  }

  const { username, password } = parsed.data;
  if (!verifyAdminCredentials(username, password)) {
    return NextResponse.json(
      { success: false, message: 'Invalid administrator credentials.' },
      { status: 401 }
    );
  }

  const cleanUser = username.trim();
  const token = await signAdminToken(cleanUser);
  const secure = isHttpsRequest(request);

  const response = NextResponse.json({
    success: true,
    user: { username: cleanUser },
    warnings: getSecurityWarnings(),
  });
  response.headers.set('Set-Cookie', buildAdminCookieHeader(token, secure));
  return response;
}
