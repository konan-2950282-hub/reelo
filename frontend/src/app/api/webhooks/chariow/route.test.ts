import { prismaMock } from '@/test-utils/prisma-mock';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/server/payments/chariow/reconcile', () => ({
  reconcileSale: vi.fn(async () => 'paid'),
  reconcileUserOrders: vi.fn(async () => ({})),
}));

import { reconcileSale } from '@/lib/server/payments/chariow/reconcile';
import { POST } from './route';

const req = (secret: string, body: unknown) =>
  new NextRequest(`http://localhost/api/webhooks/chariow?secret=${secret}`, {
    method: 'POST',
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('CHARIOW_API_KEY', 'k');
  vi.stubEnv('CHARIOW_WEBHOOK_SECRET', 'good-secret');
  void prismaMock;
});
afterEach(() => vi.unstubAllEnvs());

describe('POST /api/webhooks/chariow', () => {
  it('401 on a wrong secret, without touching anything', async () => {
    const res = await POST(req('bad', { sale: { id: 's1' } }));
    expect(res.status).toBe(401);
    expect(reconcileSale).not.toHaveBeenCalled();
  });

  it('reconciles the sale (never credits from the body directly)', async () => {
    const res = await POST(req('good-secret', { event: 'settled.sale', sale: { id: 's1' } }));
    expect(res.status).toBe(200);
    expect(reconcileSale).toHaveBeenCalledWith(expect.anything(), expect.anything(), 's1');
  });

  it('503 when no webhook secret is configured', async () => {
    vi.stubEnv('CHARIOW_WEBHOOK_SECRET', '');
    const res = await POST(req('x', {}));
    expect(res.status).toBe(503);
  });
});
