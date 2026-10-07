// POST /api/double/upload — signed form for a direct, PRIVATE browser →
// Cloudinary upload. Body: { kind: photo|voice|selfie }. The browser then
// confirms with POST /api/double/media, which re-checks the file server-side.
export const runtime = 'nodejs';

import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { verifyCsrf } from '@/lib/server/auth';
import { requireAuth } from '@/lib/server/middleware';
import { makeRequestContext, withRequestContext } from '@/lib/server/observability/request-context';
import { signUpload } from '@/lib/server/double/media';
import { StorageNotConfiguredError } from '@/lib/server/upload/cloudinary-client';

// `clip` = the user's own audio for a video (not attached to the double).
const Body = z.object({ kind: z.enum(['photo', 'voice', 'selfie', 'clip']) });

export async function POST(req: NextRequest): Promise<NextResponse> {
  const ctx = makeRequestContext(req.headers);
  return withRequestContext(ctx, async () => {
    const csrfFail = verifyCsrf(req);
    if (csrfFail) return csrfFail;
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'VALIDATION_FAILED' }, { status: 400 });
    try {
      return NextResponse.json(signUpload(auth.user.sub, parsed.data.kind), {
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
