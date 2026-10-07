// Fulfilment — the ONLY place that credits a Chariow payment. Called by the
// return page (verify), the webhook and the 5-min cron; all three converge
// here, so crediting is idempotent:
//   - the user's advisory lock is taken first, then the Order is flipped to
//     PAID with a status guard (updateMany … status IN (…)) — a second caller
//     sees count = 0 and does nothing;
//   - Order.providerChargeId is @unique (one sale = one order).
// We never trust a webhook body or URL params: the status is always re-read
// from GET /sales/{id}.
import 'server-only';
import type { Prisma, PrismaClient } from '@prisma/client';
import { lockUserTx } from '@/lib/server/withdrawals/lock';
import { activatePlanTx, adjustRechargeTx, inTx } from '@/lib/server/credits/service';
import { enqueueOutbox } from '@/lib/server/outbox';
import { createLogger } from '@/lib/server/logger';
import { purchaseItem } from '@/lib/reelo/offers';
import { getSale, type ChariowConfig, type Sale } from './client';

const log = createLogger();

export const CHARIOW_PROVIDER = 'chariow';
/** A FAILED/EXPIRED order is re-checked this long: late settlements still get credited. */
export const RECHECK_DAYS = 14;
const AMOUNT_TOLERANCE = 0.05;

export type ReconcileOutcome = 'paid' | 'already' | 'pending' | 'failed' | 'review' | 'skipped';

export interface ReconcileDeps {
  getSale: (cfg: ChariowConfig, saleId: string) => Promise<Sale>;
}
const defaultDeps: ReconcileDeps = { getSale };

const orderSelect = {
  id: true,
  userId: true,
  amount: true,
  currency: true,
  status: true,
  providerChargeId: true,
  metadata: true,
  createdAt: true,
} as const;
type OrderRow = Prisma.OrderGetPayload<{ select: typeof orderSelect }>;

const meta = (o: OrderRow): Record<string, unknown> =>
  o.metadata && typeof o.metadata === 'object' ? (o.metadata as Record<string, unknown>) : {};

const REOPENABLE = ['PENDING', 'EXPIRED', 'FAILED'];

export async function reconcileOrder(
  prisma: PrismaClient,
  cfg: ChariowConfig,
  order: OrderRow,
  deps: ReconcileDeps = defaultDeps,
): Promise<ReconcileOutcome> {
  if (order.status === 'PAID') return 'already';
  if (!order.userId || !order.providerChargeId || !REOPENABLE.includes(order.status)) {
    return 'skipped';
  }
  const userId = order.userId;
  const m = meta(order);

  let sale: Sale;
  try {
    sale = await deps.getSale(cfg, order.providerChargeId);
  } catch (err) {
    log.warn('chariow getSale failed', { orderId: order.id, err: String(err) });
    return 'pending';
  }

  const touch = (extra: Record<string, unknown>, status?: string) =>
    prisma.order.updateMany({
      where: { id: order.id, status: order.status },
      data: {
        ...(status ? { status } : {}),
        metadata: {
          ...m,
          ...extra,
          saleStatus: sale.rawStatus,
          checkedAt: new Date().toISOString(),
        },
      },
    });

  if (sale.status === 'pending') {
    await touch({});
    return 'pending';
  }
  if (sale.status !== 'succeeded') {
    await touch({}, order.status === 'PENDING' ? 'FAILED' : undefined);
    return 'failed';
  }

  // Anti-fraud: the amount actually charged must match what we priced.
  const item = typeof m.item === 'string' ? purchaseItem(m.item) : null;
  const remote = sale.amount?.value;
  if (
    !item ||
    remote === undefined ||
    Math.abs(remote - order.amount) > order.amount * AMOUNT_TOLERANCE
  ) {
    log.error('[Chariow] ANOMALIE montant — NON crédité', {
      orderId: order.id,
      expected: order.amount,
      remote,
      item: m.item,
    });
    await touch({ anomaly: 'amount_mismatch', remoteAmount: remote ?? null }, 'REVIEW');
    return 'review';
  }
  if (sale.amount && sale.amount.currency && sale.amount.currency !== order.currency) {
    log.warn('[Chariow] devise différente', { orderId: order.id, remote: sale.amount.currency });
  }

  const credited = await inTx(prisma, async (tx) => {
    await lockUserTx(tx, userId);
    const flipped = await tx.order.updateMany({
      where: { id: order.id, status: { in: REOPENABLE } },
      data: {
        status: 'PAID',
        // Provider's date, else when the order was made — never "now".
        paidAt: sale.paidAt ?? order.createdAt,
        metadata: { ...m, saleStatus: sale.rawStatus },
      },
    });
    if (flipped.count === 0) return false;

    const ref = { refType: 'order', refId: order.id };
    if (item.grant.kind === 'plan') {
      await activatePlanTx(tx, { userId, planId: item.grant.planId, ...ref });
    } else {
      await adjustRechargeTx(tx, {
        userId,
        delta: item.grant.credits,
        reason: 'RECHARGE',
        ...ref,
        note: item.label,
      });
    }
    await enqueueOutbox(tx, {
      kind: 'notification.payment_received',
      payload: { userId, orderId: order.id, amount: order.amount, currency: order.currency },
    });
    return true;
  });
  if (credited) log.info('[Chariow] paiement crédité', { orderId: order.id, item: item.id });
  return credited ? 'paid' : 'already';
}

function dueWhere(now: Date): Prisma.OrderWhereInput {
  return {
    provider: CHARIOW_PROVIDER,
    OR: [
      { status: 'PENDING' },
      {
        status: { in: ['FAILED', 'EXPIRED'] },
        createdAt: { gte: new Date(now.getTime() - RECHECK_DAYS * 86_400_000) },
      },
    ],
  };
}

/** Return page + webhook: everything still open for this user. */
export async function reconcileUserOrders(
  prisma: PrismaClient,
  cfg: ChariowConfig,
  userId: string,
  deps: ReconcileDeps = defaultDeps,
): Promise<Record<string, ReconcileOutcome>> {
  const orders = await prisma.order.findMany({
    where: { ...dueWhere(new Date()), userId },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: orderSelect,
  });
  const out: Record<string, ReconcileOutcome> = {};
  for (const o of orders) out[o.id] = await reconcileOrder(prisma, cfg, o, deps);
  return out;
}

/** Webhook: a specific sale. */
export async function reconcileSale(
  prisma: PrismaClient,
  cfg: ChariowConfig,
  saleId: string,
  deps: ReconcileDeps = defaultDeps,
): Promise<ReconcileOutcome | null> {
  const order = await prisma.order.findUnique({
    where: { providerChargeId: saleId },
    select: { ...orderSelect, provider: true },
  });
  if (!order || order.provider !== CHARIOW_PROVIDER) return null;
  return reconcileOrder(prisma, cfg, order, deps);
}

/** Cron: least-recently-checked first, so FAILED re-checks never starve new PENDING. */
export async function reconcileDueOrders(
  prisma: PrismaClient,
  cfg: ChariowConfig,
  batchSize = 50,
  deps: ReconcileDeps = defaultDeps,
): Promise<{ checked: number; paid: number }> {
  const orders = await prisma.order.findMany({
    where: dueWhere(new Date()),
    orderBy: { updatedAt: 'asc' },
    take: batchSize,
    select: orderSelect,
  });
  let paid = 0;
  for (const o of orders) {
    if ((await reconcileOrder(prisma, cfg, o, deps)) === 'paid') paid++;
  }
  return { checked: orders.length, paid };
}
