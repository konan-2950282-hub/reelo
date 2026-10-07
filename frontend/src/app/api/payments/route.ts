// GET /api/payments — the caller's payment history (Mon compte → Crédits).
export const runtime = 'nodejs';

import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { requireAuth } from '@/lib/server/middleware';
import { prisma } from '@/lib/server/prisma';
import { makeRequestContext, withRequestContext } from '@/lib/server/observability/request-context';
import { CHARIOW_PROVIDER } from '@/lib/server/payments/chariow/reconcile';
import { purchaseItem, type PaymentRow } from '@/lib/reelo/offers';

export async function GET(req: NextRequest): Promise<NextResponse> {
  const ctx = makeRequestContext(req.headers);
  return withRequestContext(ctx, async () => {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const orders = await prisma.order.findMany({
      // Hide attempts that never reached Chariow (no sale id).
      where: { userId: auth.user.sub, provider: CHARIOW_PROVIDER, providerChargeId: { not: null } },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: {
        id: true,
        amount: true,
        currency: true,
        status: true,
        metadata: true,
        createdAt: true,
      },
    });
    const items: PaymentRow[] = orders.map((o) => {
      const itemId = (o.metadata as { item?: string } | null)?.item ?? '';
      return {
        id: o.id,
        label: purchaseItem(itemId)?.label ?? 'Paiement',
        amount: o.amount,
        currency: o.currency,
        status: o.status === 'PAID' ? 'PAID' : o.status === 'PENDING' ? 'PENDING' : 'FAILED',
        createdAt: o.createdAt.toISOString(),
      };
    });
    return NextResponse.json({ items }, { headers: { 'cache-control': 'no-store' } });
  });
}
