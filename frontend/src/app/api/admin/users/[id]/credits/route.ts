// GET  /api/admin/users/[id]/credits — a user's pass + credit buckets + recent ledger.
// POST /api/admin/users/[id]/credits — audited manual adjustment:
//   { action: 'recharge', credits: ±N, reason } → never-expiring credits
//   { action: 'plan', planId, reason }          → start/renew a 30-day pass
// Every POST writes an AdminAction row in the same transaction (CLAUDE.md).
export const runtime = 'nodejs';

import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { verifyCsrf } from '@/lib/server/auth';
import { requireAdmin } from '@/lib/server/middleware';
import { prisma } from '@/lib/server/prisma';
import { logAdminAction } from '@/lib/server/admin/audit';
import { enforceAdminRateLimit } from '@/lib/server/middleware/rate-limit-by-userid';
import { makeRequestContext, withRequestContext } from '@/lib/server/observability/request-context';
import {
  CREDIT_TX_OPTIONS,
  activatePlanTx,
  adjustRechargeTx,
  getCreditSummary,
} from '@/lib/server/credits/service';
import { PLAN_IDS } from '@/lib/reelo/offers';

const Body = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('recharge'),
    credits: z
      .number()
      .int()
      .min(-500)
      .max(500)
      .refine((n) => n !== 0, 'credits must not be 0'),
    reason: z.string().trim().min(1).max(500),
  }),
  z.object({
    action: z.literal('plan'),
    planId: z.enum(PLAN_IDS as unknown as [string, ...string[]]),
    reason: z.string().trim().min(1).max(500),
  }),
]);

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Params): Promise<NextResponse> {
  const reqCtx = makeRequestContext(req.headers);
  return withRequestContext(reqCtx, async () => {
    const auth = await requireAdmin('ADMIN');
    if (auth instanceof NextResponse) return auth;
    const limited = await enforceAdminRateLimit(auth.admin.id);
    if (limited) return limited;

    const { id } = await ctx.params;
    const exists = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!exists) {
      return NextResponse.json(
        { error: 'USER_NOT_FOUND', message: 'User not found' },
        { status: 404 },
      );
    }
    const [summary, ledger] = await Promise.all([
      getCreditSummary(prisma, id),
      prisma.creditTransaction.findMany({
        where: { userId: id },
        orderBy: { createdAt: 'desc' },
        take: 30,
        select: {
          id: true,
          delta: true,
          bucket: true,
          reason: true,
          refType: true,
          refId: true,
          note: true,
          createdAt: true,
        },
      }),
    ]);
    return NextResponse.json({ summary, ledger });
  });
}

export async function POST(req: NextRequest, ctx: Params): Promise<NextResponse> {
  const reqCtx = makeRequestContext(req.headers);
  return withRequestContext(reqCtx, async () => {
    const csrfFail = verifyCsrf(req);
    if (csrfFail) return csrfFail;
    const auth = await requireAdmin('ADMIN');
    if (auth instanceof NextResponse) return auth;
    const limited = await enforceAdminRateLimit(auth.admin.id);
    if (limited) return limited;

    const { id } = await ctx.params;
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'VALIDATION_FAILED', message: 'Invalid request body' },
        { status: 400 },
      );
    }
    const body = parsed.data;

    const found = await prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id }, select: { id: true } });
      if (!target) return false;

      if (body.action === 'recharge') {
        const { applied } = await adjustRechargeTx(tx, {
          userId: id,
          delta: body.credits,
          reason: 'ADMIN_ADJUST',
          refType: 'admin',
          refId: auth.admin.id,
          note: body.reason,
        });
        await logAdminAction(tx, {
          actorId: auth.admin.id,
          action: 'credits.adjust',
          targetType: 'User',
          targetId: id,
          metadata: { requested: body.credits, applied, reason: body.reason },
        });
      } else {
        await activatePlanTx(tx, {
          userId: id,
          planId: body.planId as (typeof PLAN_IDS)[number],
          refType: 'admin',
          refId: auth.admin.id,
        });
        await logAdminAction(tx, {
          actorId: auth.admin.id,
          action: 'subscription.grant',
          targetType: 'User',
          targetId: id,
          metadata: { planId: body.planId, reason: body.reason },
        });
      }
      return true;
    }, CREDIT_TX_OPTIONS);

    if (!found) {
      return NextResponse.json(
        { error: 'USER_NOT_FOUND', message: 'User not found' },
        { status: 404 },
      );
    }
    const summary = await getCreditSummary(prisma, id);
    return NextResponse.json({ summary });
  });
}
