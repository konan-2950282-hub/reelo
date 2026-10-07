// Cron (every minute): advance generating videos — start HeyGen, poll it,
// store finished videos, fail + refund stuck ones.
// Vercel Cron calls GET; POST is kept for the local dev-cron script.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { verifyCronSecret } from '@/lib/server/cron/auth';
import { withLease } from '@/lib/server/leader-lease';
import { prisma } from '@/lib/server/prisma';
import { redis } from '@/lib/server/redis';
import { createLogger } from '@/lib/server/logger';
import { makeRequestContext, withRequestContext } from '@/lib/server/observability/request-context';
import { advanceDueVideos } from '@/lib/server/video/service';

const log = createLogger();
const LEASE_TTL_MS = 120_000; // ~2 × maxDuration

export async function POST(req: NextRequest): Promise<NextResponse> {
  const fail = verifyCronSecret(req);
  if (fail) return fail;

  const ctx = makeRequestContext(req.headers);
  return withRequestContext(ctx, async () => {
    let checked = 0;
    await withLease(redis ?? undefined, 'video-jobs', LEASE_TTL_MS, async () => {
      ({ checked } = await advanceDueVideos(prisma));
      if (checked) log.info('video-jobs tick', { checked, requestId: ctx.requestId });
    });
    return NextResponse.json({ ok: true, checked }, { headers: { 'x-request-id': ctx.requestId } });
  });
}

export const GET = POST;
