// POST /api/payments/verify — called every 3 s by the return page.
// Re-reads the user's open Chariow sales and credits what's paid; never
// trusts URL params. Body: { orderId }. → { status: PENDING|PAID|FAILED|… }
export const runtime = 'nodejs';

import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { verifyCsrf } from '@/lib/server/auth';
import { requireAuth } from '@/lib/server/middleware';
import { prisma } from '@/lib/server/prisma';
import { makeRequestContext, withRequestContext } from '@/lib/server/observability/request-context';
import { chariowConfig } from '@/lib/server/payments/chariow/client';
import { reconcileUserOrders } from '@/lib/server/payments/chariow/reconcile';

const Body = z.object({ orderId: z.string().min(1).max(64) });

export async function POST(req: NextRequest): Promise<NextResponse> {
  const ctx = makeRequestContext(req.headers);
  return withRequestContext(ctx, async () => {
    const csrfFail = verifyCsrf(req);
    if (csrfFail) return csrfFail;
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: 'VALIDATION_FAILED' }, { status: 400 });
    }
    const userId = auth.user.sub;
    const order = await prisma.order.findFirst({
      where: { id: parsed.data.orderId, userId },
      select: { id: true },
    });
    if (!order) return NextResponse.json({ error: 'ORDER_NOT_FOUND' }, { status: 404 });

    const cfg = chariowConfig();
    if (cfg) await reconcileUserOrders(prisma, cfg, userId);

    const fresh = await prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      select: { status: true, metadata: true },
    });
    const item = (fresh.metadata as { item?: string } | null)?.item ?? null;
    return NextResponse.json(
      { status: fresh.status, item },
      { headers: { 'cache-control': 'no-store' } },
    );
  });
}
