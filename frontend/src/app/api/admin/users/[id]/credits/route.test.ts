import { prismaMock } from '@/test-utils/prisma-mock';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/server/auth', () => ({ verifyCsrf: vi.fn(() => null) }));
vi.mock('@/lib/server/middleware', () => ({ requireAdmin: vi.fn() }));
vi.mock('@/lib/server/middleware/rate-limit-by-userid', () => ({
  enforceAdminRateLimit: vi.fn(),
}));
vi.mock('@/lib/server/admin/audit', () => ({ logAdminAction: vi.fn() }));
vi.mock('@/lib/server/credits/service', () => ({
  CREDIT_TX_OPTIONS: {},
  activatePlanTx: vi.fn(),
  adjustRechargeTx: vi.fn(async () => ({ applied: 3 })),
  getCreditSummary: vi.fn(async () => ({ credits: { total: 3 } })),
}));

import { requireAdmin } from '@/lib/server/middleware';
import { enforceAdminRateLimit } from '@/lib/server/middleware/rate-limit-by-userid';
import { logAdminAction } from '@/lib/server/admin/audit';
import { activatePlanTx, adjustRechargeTx } from '@/lib/server/credits/service';
import { POST } from './route';

const adminCtx = {
  user: { sub: 'admin_1', email: 'admin@test.local' },
  admin: { id: 'admin_1', email: 'admin@test.local', role: 'ADMIN' as const },
};
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (body: unknown) =>
  new NextRequest('http://localhost/api/admin/users/u1/credits', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue(adminCtx);
  vi.mocked(enforceAdminRateLimit).mockResolvedValue(null);
  prismaMock.$transaction.mockImplementation(((fn: (tx: unknown) => unknown) =>
    fn(prismaMock)) as never);
});

describe('POST /api/admin/users/[id]/credits', () => {
  it('rejects a missing reason', async () => {
    const res = await POST(post({ action: 'recharge', credits: 3 }), params('u1'));
    expect(res.status).toBe(400);
  });

  it('rejects 0 credits', async () => {
    const res = await POST(post({ action: 'recharge', credits: 0, reason: 'x' }), params('u1'));
    expect(res.status).toBe(400);
  });

  it('404s on an unknown user', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await POST(post({ action: 'recharge', credits: 3, reason: 'test' }), params('u1'));
    expect(res.status).toBe(404);
    expect(adjustRechargeTx).not.toHaveBeenCalled();
  });

  it('adds recharge credits and writes an audit row', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: 'u1' } as never);
    const res = await POST(post({ action: 'recharge', credits: 3, reason: 'test' }), params('u1'));
    expect(res.status).toBe(200);
    expect(adjustRechargeTx).toHaveBeenCalledWith(
      prismaMock,
      expect.objectContaining({ userId: 'u1', delta: 3, reason: 'ADMIN_ADJUST' }),
    );
    expect(logAdminAction).toHaveBeenCalledWith(
      prismaMock,
      expect.objectContaining({ action: 'credits.adjust', targetId: 'u1' }),
    );
  });

  it('grants a plan and writes an audit row', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: 'u1' } as never);
    const res = await POST(post({ action: 'plan', planId: 'pro', reason: 'test' }), params('u1'));
    expect(res.status).toBe(200);
    expect(activatePlanTx).toHaveBeenCalledWith(
      prismaMock,
      expect.objectContaining({ userId: 'u1', planId: 'pro' }),
    );
    expect(logAdminAction).toHaveBeenCalledWith(
      prismaMock,
      expect.objectContaining({ action: 'subscription.grant' }),
    );
  });

  it('rejects an unknown plan', async () => {
    const res = await POST(post({ action: 'plan', planId: 'gold', reason: 'x' }), params('u1'));
    expect(res.status).toBe(400);
  });
});
