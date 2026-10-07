// Start a Chariow checkout for one purchase item (pass or recharge pack).
// Flow: settle older attempts → insert PENDING Order → POST /checkout →
// store sale id + real charged amount → caller redirects to checkoutUrl.
import 'server-only';
import type { PrismaClient } from '@prisma/client';
import { createLogger } from '@/lib/server/logger';
import type { PurchaseItem } from '@/lib/reelo/offers';
import {
  ChariowError,
  createCheckout,
  resolveChariowPhone,
  type ChariowConfig,
  type PhoneInput,
} from './client';
import { CHARIOW_PROVIDER, reconcileUserOrders, type ReconcileDeps } from './reconcile';

const log = createLogger();
const EXPIRE_HOURS = Number(process.env.MOBILE_MONEY_EXPIRE_HOURS) || 2;
const PRICE_TOLERANCE = 0.05;

export type CheckoutResult =
  | { ok: true; orderId: string; checkoutUrl: string }
  | {
      ok: false;
      status: number;
      code: 'PAYMENTS_NOT_CONFIGURED' | 'INVALID_PHONE' | 'PAYMENT_PROVIDER_ERROR';
    };

export interface CheckoutDeps {
  createCheckout: typeof createCheckout;
  reconcile?: ReconcileDeps;
}

export async function startChariowCheckout(
  prisma: PrismaClient,
  cfg: ChariowConfig,
  input: {
    user: { id: string; email: string };
    item: PurchaseItem;
    phone: PhoneInput;
    firstName: string;
    lastName: string;
    appUrl: string;
  },
  deps: CheckoutDeps = { createCheckout },
): Promise<CheckoutResult> {
  const productId = cfg.products[input.item.id];
  if (!productId) {
    log.error('[Chariow] produit non configuré', { item: input.item.id });
    return { ok: false, status: 503, code: 'PAYMENTS_NOT_CONFIGURED' };
  }
  const phone = resolveChariowPhone(input.phone);
  if (!phone) return { ok: false, status: 400, code: 'INVALID_PHONE' };

  // One open attempt per user: credit anything that went through, then
  // close the rest (the cron still re-checks closed ones for 14 days).
  await reconcileUserOrders(prisma, cfg, input.user.id, deps.reconcile);
  await prisma.order.updateMany({
    where: { userId: input.user.id, provider: CHARIOW_PROVIDER, status: 'PENDING' },
    data: { status: 'EXPIRED' },
  });

  const order = await prisma.order.create({
    data: {
      userId: input.user.id,
      amount: input.item.priceFcfa,
      currency: 'XOF',
      status: 'PENDING',
      provider: CHARIOW_PROVIDER,
      customerEmail: input.user.email,
      customerPhone: `+${phone.country_code}:${phone.number}`,
      customerName: `${input.firstName} ${input.lastName}`.trim(),
      metadata: { item: input.item.id },
      expiresAt: new Date(Date.now() + EXPIRE_HOURS * 3_600_000),
    },
    select: { id: true },
  });

  const fail = async (reason: string, extra: Record<string, unknown> = {}) => {
    await prisma.order.update({
      where: { id: order.id },
      data: { status: 'FAILED', metadata: { item: input.item.id, error: reason, ...extra } },
    });
  };

  let created;
  try {
    created = await deps.createCheckout(cfg, {
      productId,
      email: input.user.email,
      firstName: input.firstName,
      lastName: input.lastName,
      phone,
      redirectUrl: `${input.appUrl.replace(/\/$/, '')}/paiement/retour?commande=${order.id}`,
      metadata: { userId: input.user.id, orderId: order.id, item: input.item.id },
    });
  } catch (err) {
    const status = err instanceof ChariowError ? err.status : 0;
    log.error('[Chariow] checkout refusé', { orderId: order.id, status, err: String(err) });
    await fail('checkout_error', { providerStatus: status });
    if (status === 400 && /phone/i.test(String((err as Error).message))) {
      return { ok: false, status: 400, code: 'INVALID_PHONE' };
    }
    return { ok: false, status: 502, code: 'PAYMENT_PROVIDER_ERROR' };
  }

  // The Chariow product's price must match ours, or we'd grant a pass for
  // the wrong amount. Refuse rather than redirect.
  const { value, currency } = created.amount;
  if (Math.abs(value - input.item.priceFcfa) > input.item.priceFcfa * PRICE_TOLERANCE) {
    log.error('[Chariow] prix du produit ≠ prix Reelo', {
      item: input.item.id,
      expected: input.item.priceFcfa,
      chariow: value,
      currency,
    });
    await fail('price_mismatch', { chariowAmount: value, chariowCurrency: currency });
    return { ok: false, status: 503, code: 'PAYMENTS_NOT_CONFIGURED' };
  }

  await prisma.order.update({
    where: { id: order.id },
    data: {
      providerChargeId: created.saleId,
      paymentUrl: created.checkoutUrl,
      amount: Math.round(value),
      currency: currency || 'XOF',
    },
  });
  return { ok: true, orderId: order.id, checkoutUrl: created.checkoutUrl };
}
