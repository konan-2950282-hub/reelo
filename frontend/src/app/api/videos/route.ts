// POST /api/videos — order a video (spends credits). Body: { template, script }
//   or { template, clipId } with the user's own audio. The first step runs
//   right away; the video-jobs cron and GET /api/videos/[id] do the rest.
// GET /api/videos — the caller's videos ("Mes vidéos").
export const runtime = 'nodejs';
export const maxDuration = 60;

import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { verifyCsrf } from '@/lib/server/auth';
import { requireAuth } from '@/lib/server/middleware';
import { prisma } from '@/lib/server/prisma';
import { makeRequestContext, withRequestContext } from '@/lib/server/observability/request-context';
import { advanceVideo, orderVideo, toView } from '@/lib/server/video/service';

const Body = z.union([
  z.object({ template: z.string().max(20), script: z.string().trim().min(5).max(2000) }),
  z.object({ template: z.string().max(20), clipId: z.string().min(1).max(200) }),
]);

export async function POST(req: NextRequest): Promise<NextResponse> {
  const ctx = makeRequestContext(req.headers);
  return withRequestContext(ctx, async () => {
    const csrfFail = verifyCsrf(req);
    if (csrfFail) return csrfFail;
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'VALIDATION_FAILED' }, { status: 400 });
    const res = await orderVideo(prisma, auth.user.sub, parsed.data);
    if (!res.ok) return NextResponse.json({ error: res.code }, { status: res.status });
    // Best effort: start the voice + avatar now so the user waits less.
    await advanceVideo(prisma, res.id).catch(() => undefined);
    return NextResponse.json({ id: res.id }, { status: 201 });
  });
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const ctx = makeRequestContext(req.headers);
  return withRequestContext(ctx, async () => {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    const rows = await prisma.video.findMany({
      where: { userId: auth.user.sub },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
    return NextResponse.json(
      { items: rows.map((v) => toView(v)) },
      { headers: { 'cache-control': 'no-store' } },
    );
  });
}
