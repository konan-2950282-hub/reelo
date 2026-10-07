// GET /api/videos/[id] — one video; nudges its next step while processing
// (the Studio polls this every few seconds).
// DELETE /api/videos/[id] — delete the video and its files.
export const runtime = 'nodejs';
export const maxDuration = 60;

import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { verifyCsrf } from '@/lib/server/auth';
import { requireAuth } from '@/lib/server/middleware';
import { prisma } from '@/lib/server/prisma';
import { makeRequestContext, withRequestContext } from '@/lib/server/observability/request-context';
import { advanceVideo, deleteVideo, toView } from '@/lib/server/video/service';

/** Don't hit HeyGen more than every ~10 s per video. */
const NUDGE_EVERY_MS = 10_000;

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const ctx = makeRequestContext(req.headers);
  return withRequestContext(ctx, async () => {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    const { id } = await params;
    let v = await prisma.video.findFirst({ where: { id, userId: auth.user.sub } });
    if (!v) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    if (
      (v.status === 'QUEUED' || v.status === 'AVATAR') &&
      Date.now() - v.updatedAt.getTime() > NUDGE_EVERY_MS
    ) {
      await advanceVideo(prisma, v.id).catch(() => undefined);
      v = (await prisma.video.findUnique({ where: { id: v.id } })) ?? v;
    }
    return NextResponse.json(toView(v), { headers: { 'cache-control': 'no-store' } });
  });
}

export async function DELETE(req: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const ctx = makeRequestContext(req.headers);
  return withRequestContext(ctx, async () => {
    const csrfFail = verifyCsrf(req);
    if (csrfFail) return csrfFail;
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    const { id } = await params;
    const res = await deleteVideo(prisma, auth.user.sub, id);
    if (!res.ok) return NextResponse.json({ error: res.code }, { status: res.status });
    return NextResponse.json({ ok: true });
  });
}
