// /api/trial — the free trial before the paywall (spec: « Essai gratuit »).
//   GET  → { status, videoUrl, sentence }; also advances a PENDING render.
//   POST → start it. Body: { voicePublicId, consent }. Needs the double's photo
//          (POST /api/double/media kind=photo) and a voice clip uploaded with
//          POST /api/trial/upload. 1 per account, global daily cap.
export const runtime = 'nodejs';

import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { verifyCsrf } from '@/lib/server/auth';
import { requireAuth } from '@/lib/server/middleware';
import { prisma } from '@/lib/server/prisma';
import { makeRequestContext, withRequestContext } from '@/lib/server/observability/request-context';
import { getTrial, startTrial } from '@/lib/server/trial/service';
import { StorageNotConfiguredError } from '@/lib/server/upload/cloudinary-client';

const Body = z.object({
  voicePublicId: z.string().min(1).max(200),
  consent: z.boolean(),
});

export async function GET(req: NextRequest): Promise<NextResponse> {
  const ctx = makeRequestContext(req.headers);
  return withRequestContext(ctx, async () => {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    return NextResponse.json(await getTrial(prisma, auth.user.sub), {
      headers: { 'cache-control': 'no-store' },
    });
  });
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const ctx = makeRequestContext(req.headers);
  return withRequestContext(ctx, async () => {
    const csrfFail = verifyCsrf(req);
    if (csrfFail) return csrfFail;
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'VALIDATION_FAILED' }, { status: 400 });
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
    try {
      const res = await startTrial(prisma, auth.user.sub, { ...parsed.data, ip });
      if (!res.ok) return NextResponse.json({ error: res.code }, { status: res.status });
      return NextResponse.json(res.trial, { status: 202 });
    } catch (e) {
      if (e instanceof StorageNotConfiguredError) {
        return NextResponse.json({ error: 'STORAGE_NOT_CONFIGURED' }, { status: 503 });
      }
      throw e;
    }
  });
}
