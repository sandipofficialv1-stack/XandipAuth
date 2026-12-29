import { NextResponse } from 'next/server';
import {
  checkDatabaseTables,
  forceInitializeDb,
  getSafeDbErrorMessage,
  isDatabaseConfigured,
  isDbNotConfiguredError,
} from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const status = await checkDatabaseTables();
  return NextResponse.json({
    success: status.configured && status.connected && status.initialized,
    ...status,
  });
}

export async function POST() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        success: false,
        configured: false,
        connected: false,
        initialized: false,
        message:
          'DATABASE_URL is not configured yet. Add your PostgreSQL connection string in environment variables (e.g. Vercel or Secrets) and try again.',
      },
      { status: 503 }
    );
  }

  try {
    const result = await forceInitializeDb();
    return NextResponse.json({
      success: true,
      configured: true,
      connected: true,
      initialized: true,
      tables: result.tables,
      message: 'Database tables initialized successfully.',
    });
  } catch (err) {
    const status = isDbNotConfiguredError(err) ? 503 : 500;
    return NextResponse.json(
      {
        success: false,
        configured: true,
        connected: false,
        initialized: false,
        message: getSafeDbErrorMessage(err),
      },
      { status }
    );
  }
}
