import { prismaMock } from '@/test-utils/prisma-mock';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { purchaseItem } from '@/lib/reelo/offers';
import type { ChariowConfig } from './client';
import { startChariowCheckout } from './checkout';

const cfg: ChariowConfig = {
  apiUrl: 'x',
  apiKey: 'k',
  webhookSecret: null,
  products: { pro: 'prod_pro' },
};
const input = {
  user: { id: 'u1', email: 'a@b.ci' },
  item: purchaseItem('pro')!,
  phone: { phoneCountry: 'CI', phoneLocal: '0707123456' },
  firstName: 'Awa',
  lastName: 'Koné',
  appUrl: 'https://reelo.test/',
};

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.order.findMany.mockResolvedValue([]);
  prismaMock.order.create.mockResolvedValue({ id: 'o1' } as never);
});

describe('startChariowCheckout', () => {
  it('creates the order, calls Chariow, stores the sale id', async () => {
    const createCheckout = vi.fn(async () => ({
      saleId: 'sale_1',
      checkoutUrl: 'https://pay.chariow/x',
      amount: { value: 18000, currency: 'XOF' },
    }));
    const r = await startChariowCheckout(prismaMock as never, cfg, input, { createCheckout });
    expect(r).toEqual({ ok: true, orderId: 'o1', checkoutUrl: 'https://pay.chariow/x' });
    expect(createCheckout).toHaveBeenCalledWith(
      cfg,
      expect.objectContaining({
        productId: 'prod_pro',
        phone: { number: '0707123456', country_code: 'CI' },
        redirectUrl: 'https://reelo.test/paiement/retour?commande=o1',
      }),
    );
    expect(prismaMock.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ providerChargeId: 'sale_1', amount: 18000 }),
      }),
    );
  });

  it('refuses when the Chariow product price differs from ours', async () => {
    const createCheckout = vi.fn(async () => ({
      saleId: 'sale_1',
      checkoutUrl: 'https://pay.chariow/x',
      amount: { value: 100, currency: 'XOF' },
    }));
    const r = await startChariowCheckout(prismaMock as never, cfg, input, { createCheckout });
    expect(r).toEqual({ ok: false, status: 503, code: 'PAYMENTS_NOT_CONFIGURED' });
    expect(prismaMock.order.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    );
  });

  it('503 when the item has no Chariow product', async () => {
    const r = await startChariowCheckout(
      prismaMock as never,
      cfg,
      { ...input, item: purchaseItem('mini')! },
      { createCheckout: vi.fn() },
    );
    expect(r).toMatchObject({ ok: false, code: 'PAYMENTS_NOT_CONFIGURED' });
    expect(prismaMock.order.create).not.toHaveBeenCalled();
  });

  it('400 on an unusable phone', async () => {
    const r = await startChariowCheckout(
      prismaMock as never,
      cfg,
      { ...input, phone: { phoneLocal: '12' } },
      { createCheckout: vi.fn() },
    );
    expect(r).toMatchObject({ ok: false, status: 400, code: 'INVALID_PHONE' });
  });

  it('closes older pending attempts before opening a new one', async () => {
    const createCheckout = vi.fn(async () => ({
      saleId: 'sale_2',
      checkoutUrl: 'u',
      amount: { value: 18000, currency: 'XOF' },
    }));
    await startChariowCheckout(prismaMock as never, cfg, input, { createCheckout });
    expect(prismaMock.order.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', provider: 'chariow', status: 'PENDING' },
      data: { status: 'EXPIRED' },
    });
  });
});
