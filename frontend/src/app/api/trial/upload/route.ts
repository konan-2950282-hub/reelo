// POST /api/trial/upload — signed form for a direct, PRIVATE browser →
// Cloudinary upload of the trial's ~4 s voice clip. The clip is checked
// server-side when the trial starts (POST /api/trial).
export const runtime = 'nodejs';

import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { verifyCsrf } from '@/lib/server/auth';
import { requireAuth } from '@/lib/server/middleware';
import { makeRequestContext, withRequestContext } from '@/lib/server/observability/request-context';
import { signVoiceUpload } from '@/lib/server/trial/media';
import { StorageNotConfiguredError } from '@/lib/server/upload/cloudinary-client';

export async function POST(req: NextRequest): Promise<NextResponse> {
  const ctx = makeRequestContext(req.headers);
  return withRequestContext(ctx, async () => {
    const csrfFail = verifyCsrf(req);
    if (csrfFail) return csrfFail;
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    try {
      return NextResponse.json(signVoiceUpload(auth.user.sub), {
        headers: { 'cache-control': 'no-store' },
      });
    } catch (e) {
      if (e instanceof StorageNotConfiguredError) {
        return NextResponse.json({ error: 'STORAGE_NOT_CONFIGURED' }, { status: 503 });
      }
      throw e;
    }
  });
}
