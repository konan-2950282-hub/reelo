// POST /api/scripts — Claude writes the script for a video.
// Body: { model, topic, previous? }. Free to use (the preview is free), but
// reserved to users with a pass or credits, limited per hour, and bound to
// the plan's rules (allowed models, max duration).
export const runtime = 'nodejs';

import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { verifyCsrf } from '@/lib/server/auth';
import { requireAuth } from '@/lib/server/middleware';
import { prisma } from '@/lib/server/prisma';
import { redis } from '@/lib/server/redis';
import { createLogger } from '@/lib/server/logger';
import { makeRequestContext, withRequestContext } from '@/lib/server/observability/request-context';
import {
  MemoryRateLimitStore,
  RedisRateLimitStore,
  type RateLimitStore,
} from '@/lib/server/rate-limit-store';
import { getCreditSummary } from '@/lib/server/credits/service';
import { generateScript, scriptsConfigured } from '@/lib/server/scripts/generate';

const log = createLogger();
const PER_HOUR = 30;
const WINDOW_MS = 3_600_000;
let store: RateLimitStore | null = null;
function limiter(): RateLimitStore {
  store ??= redis
    ? new RedisRateLimitStore({ redis, prefix: 'rl:scripts:', windowMs: WINDOW_MS })
    : new MemoryRateLimitStore({ windowMs: WINDOW_MS });
  return store;
}

const Body = z.object({
  model: z.enum(['pub', 'astuce', 'annonce', 'presentation', 'temoignage']),
  topic: z.string().trim().min(3).max(500),
  previous: z.array(z.string().max(2000)).max(5).optional(),
});

const err = (code: string, status: number, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error: code, ...extra }, { status });

export async function POST(req: NextRequest): Promise<NextResponse> {
  const ctx = makeRequestContext(req.headers);
  return withRequestContext(ctx, async () => {
    const csrfFail = verifyCsrf(req);
    if (csrfFail) return csrfFail;
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return err('VALIDATION_FAILED', 400);
    if (!scriptsConfigured()) return err('AI_NOT_CONFIGURED', 503);

    const userId = auth.user.sub;
    const summary = await getCreditSummary(prisma, userId);
    if (!summary.plan && summary.credits.total <= 0) return err('PLAN_REQUIRED', 402);
    if (!summary.rules.models.includes(parsed.data.model)) return err('MODEL_NOT_IN_PLAN', 403);

    const { totalHits } = await limiter().increment(userId);
    if (totalHits > PER_HOUR) return err('TOO_MANY_SCRIPTS', 429);

    try {
      const res = await generateScript({
        model: parsed.data.model,
        topic: parsed.data.topic,
        maxSeconds: summary.rules.maxSeconds,
        ...(parsed.data.previous ? { previous: parsed.data.previous } : {}),
      });
      if (!res.ok) return err(res.code, 422, { reason: res.reason });
      return NextResponse.json(
        { script: res.script, seconds: res.seconds, maxSeconds: summary.rules.maxSeconds },
        { headers: { 'x-request-id': ctx.requestId } },
      );
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError) {
        log.warn('[scripts] Claude busy', { status: e.status });
        return err('AI_BUSY', 503);
      }
      if (
        e instanceof Anthropic.AuthenticationError ||
        e instanceof Anthropic.PermissionDeniedError
      ) {
        log.error('[scripts] Claude key rejected', { status: e.status });
        return err('AI_NOT_CONFIGURED', 503);
      }
      // Connection errors extend APIError: check them first.
      if (e instanceof Anthropic.APIConnectionError) return err('AI_BUSY', 503);
      if (e instanceof Anthropic.APIError) {
        log.error('[scripts] Claude error', { status: e.status, message: e.message });
        return err('AI_ERROR', 502);
      }
      throw e;
    }
  });
}
