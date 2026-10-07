import { prismaMock } from '@/test-utils/prisma-mock';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/server/withdrawals/lock', () => ({ lockUserTx: vi.fn() }));
vi.mock('@/lib/server/outbox', () => ({ enqueueOutbox: vi.fn() }));
vi.mock('@/lib/server/credits/service', () => ({
  inTx: vi.fn((prisma: { $transaction: (fn: unknown) => unknown }, fn: unknown) =>
    prisma.$transaction(fn),
  ),
  activatePlanTx: vi.fn(),
  adjustRechargeTx: vi.fn(),
}));

import { activatePlanTx, adjustRechargeTx } from '@/lib/server/credits/service';
import { enqueueOutbox } from '@/lib/server/outbox';
import type { ChariowConfig, Sale } from './client';
import { reconcileOrder } from './reconcile';

const cfg = { apiUrl: 'x', apiKey: 'k', webhookSecret: null, products: {} } as ChariowConfig;
const order = (over: Record<string, unknown> = {}) =>
  ({
    id: 'o1',
    userId: 'u1',
    amount: 10000,
    currency: 'XOF',
    status: 'PENDING',
    providerChargeId: 'sale_1',
    metadata: { item: 'createur' },
    createdAt: new Date('2026-10-07T10:00:00Z'),
    ...over,
  }) as never;
const sale = (over: Partial<Sale> = {}): Sale => ({
  status: 'succeeded',
  rawStatus: 'settled',
  amount: { value: 10000, currency: 'XOF' },
  paidAt: new Date('2026-10-07T10:05:00Z'),
  ...over,
});
const deps = (s: Sale) => ({ getSale: vi.fn(async () => s) });

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.$transaction.mockImplementation(((fn: (tx: unknown) => unknown) =>
    fn(prismaMock)) as never);
  prismaMock.order.updateMany.mockResolvedValue({ count: 1 });
});

describe('reconcileOrder', () => {
  it('credits a settled pass once, dated from the provider', async () => {
    const r = await reconcileOrder(prismaMock as never, cfg, order(), deps(sale()));
    expect(r).toBe('paid');
    expect(prismaMock.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'PAID',
          paidAt: new Date('2026-10-07T10:05:00Z'),
        }),
      }),
    );
    expect(activatePlanTx).toHaveBeenCalledWith(
      prismaMock,
      expect.objectContaining({ userId: 'u1', planId: 'createur', refType: 'order', refId: 'o1' }),
    );
    expect(enqueueOutbox).toHaveBeenCalledOnce();
  });

  it('adds recharge credits for a recharge pack', async () => {
    const o = order({ amount: 5300, metadata: { item: 'recharge-3' } });
    const s = sale({ amount: { value: 5300, currency: 'XOF' } });
    expect(await reconcileOrder(prismaMock as never, cfg, o, deps(s))).toBe('paid');
    expect(adjustRechargeTx).toHaveBeenCalledWith(
      prismaMock,
      expect.objectContaining({ delta: 3, reason: 'RECHARGE' }),
    );
  });

  it('is idempotent: a concurrent caller that loses the flip credits nothing', async () => {
    prismaMock.order.updateMany.mockResolvedValue({ count: 0 });
    const r = await reconcileOrder(prismaMock as never, cfg, order(), deps(sale()));
    expect(r).toBe('already');
    expect(activatePlanTx).not.toHaveBeenCalled();
  });

  it('skips an order already PAID without calling Chariow', async () => {
    const d = deps(sale());
    expect(await reconcileOrder(prismaMock as never, cfg, order({ status: 'PAID' }), d)).toBe(
      'already',
    );
    expect(d.getSale).not.toHaveBeenCalled();
  });

  it('never credits when the charged amount differs (anti-fraud)', async () => {
    const s = sale({ amount: { value: 100, currency: 'XOF' } });
    const r = await reconcileOrder(prismaMock as never, cfg, order(), deps(s));
    expect(r).toBe('review');
    expect(activatePlanTx).not.toHaveBeenCalled();
    expect(prismaMock.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'REVIEW' }) }),
    );
  });

  it('marks a failed sale FAILED', async () => {
    const s = sale({ status: 'failed', rawStatus: 'failed' });
    expect(await reconcileOrder(prismaMock as never, cfg, order(), deps(s))).toBe('failed');
    expect(prismaMock.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    );
  });

  it('credits a late settlement on an EXPIRED order', async () => {
    const r = await reconcileOrder(
      prismaMock as never,
      cfg,
      order({ status: 'EXPIRED' }),
      deps(sale()),
    );
    expect(r).toBe('paid');
  });

  it('leaves a pending sale alone', async () => {
    const s = sale({ status: 'pending', rawStatus: 'unpaid' });
    expect(await reconcileOrder(prismaMock as never, cfg, order(), deps(s))).toBe('pending');
    expect(activatePlanTx).not.toHaveBeenCalled();
  });
});
