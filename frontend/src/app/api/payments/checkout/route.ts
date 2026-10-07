// POST /api/payments/checkout — start a Chariow payment for a pass or a
// recharge pack. Body: { item, phone, phoneCountry, phoneLocal, firstName, lastName }.
// → { orderId, checkoutUrl }; the browser then navigates to checkoutUrl.
export const runtime = 'nodejs';

import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { verifyCsrf } from '@/lib/server/auth';
import { requireAuth } from '@/lib/server/middleware';
import { prisma } from '@/lib/server/prisma';
import { makeRequestContext, withRequestContext } from '@/lib/server/observability/request-context';
import { chariowConfig } from '@/lib/server/payments/chariow/client';
import { startChariowCheckout } from '@/lib/server/payments/chariow/checkout';
import { PURCHASE_ITEMS, purchaseItem } from '@/lib/reelo/offers';

const Body = z.object({
  item: z.enum(PURCHASE_ITEMS.map((i) => i.id) as [string, ...string[]]),
  phone: z.string().trim().max(32).optional(),
  phoneCountry: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/),
  phoneLocal: z.string().trim().min(4).max(32),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
});

export async function POST(req: NextRequest): Promise<NextResponse> {
  const ctx = makeRequestContext(req.headers);
  return withRequestContext(ctx, async () => {
    const csrfFail = verifyCsrf(req);
    if (csrfFail) return csrfFail;
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'VALIDATION_FAILED', message: 'Invalid request body' },
        { status: 400 },
      );
    }
    const cfg = chariowConfig();
    const appUrl = process.env.APP_URL?.trim() || req.nextUrl.origin;
    const item = purchaseItem(parsed.data.item);
    if (!cfg || !item) {
      return NextResponse.json(
        { error: 'PAYMENTS_NOT_CONFIGURED', message: 'Payments are not configured' },
        { status: 503 },
      );
    }
    const user = await prisma.user.findUnique({
      where: { id: auth.user.sub },
      select: { id: true, email: true },
    });
    if (!user) return NextResponse.json({ error: 'USER_NOT_FOUND' }, { status: 404 });

    const d = parsed.data;
    const res = await startChariowCheckout(prisma, cfg, {
      user,
      item,
      phone: { phone: d.phone, phoneCountry: d.phoneCountry, phoneLocal: d.phoneLocal },
      firstName: d.firstName,
      lastName: d.lastName,
      appUrl,
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.code, message: res.code }, { status: res.status });
    }
    return NextResponse.json(
      { orderId: res.orderId, checkoutUrl: res.checkoutUrl },
      { headers: { 'x-request-id': ctx.requestId } },
    );
  });
}
