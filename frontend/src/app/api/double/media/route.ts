// POST /api/double/media — attach an uploaded file to the caller's double.
// Body: { kind, publicId }. The asset is re-read from Cloudinary and checked
// (format, size, duration); a bad file is deleted and refused.
export const runtime = 'nodejs';

import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { verifyCsrf } from '@/lib/server/auth';
import { requireAuth } from '@/lib/server/middleware';
import { prisma } from '@/lib/server/prisma';
import { makeRequestContext, withRequestContext } from '@/lib/server/observability/request-context';
import { attachMedia } from '@/lib/server/double/service';
import { StorageNotConfiguredError } from '@/lib/server/upload/cloudinary-client';

const Body = z.object({
  kind: z.enum(['photo', 'voice', 'selfie']),
  publicId: z.string().min(1).max(200),
});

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
      const res = await attachMedia(prisma, auth.user.sub, parsed.data.kind, parsed.data.publicId);
      if (!res.ok) return NextResponse.json({ error: res.code }, { status: res.status });
      return NextResponse.json({ ok: true });
    } catch (e) {
      if (e instanceof StorageNotConfiguredError) {
        return NextResponse.json({ error: 'STORAGE_NOT_CONFIGURED' }, { status: 503 });
      }
      throw e;
    }
  });
}
