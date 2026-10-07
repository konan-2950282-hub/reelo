import { describe, it, expect } from 'vitest';
import { allocateSpend, planActivation, settlement, type BalanceState } from './rules';

const D = (iso: string) => new Date(iso);
const bal = (p: Partial<BalanceState> = {}): BalanceState => ({
  planCredits: 0,
  carryCredits: 0,
  carryExpiresAt: null,
  rechargeCredits: 0,
  ...p,
});

describe('allocateSpend', () => {
  it('spends carry first, then plan, then recharge', () => {
    expect(allocateSpend(bal({ carryCredits: 1, planCredits: 1, rechargeCredits: 5 }), 3)).toEqual({
      CARRY: 1,
      PLAN: 1,
      RECHARGE: 1,
    });
  });

  it('uses only plan credits when enough', () => {
    expect(allocateSpend(bal({ planCredits: 4, rechargeCredits: 2 }), 2)).toEqual({
      CARRY: 0,
      PLAN: 2,
      RECHARGE: 0,
    });
  });

  it('returns null when the total is insufficient', () => {
    expect(allocateSpend(bal({ planCredits: 1 }), 2)).toBeNull();
  });

  it('rejects non-positive costs', () => {
    expect(() => allocateSpend(bal({ planCredits: 3 }), 0)).toThrow();
  });
});

describe('settlement', () => {
  const now = D('2026-11-10T00:00:00Z');

  it('expires an ended pass and its plan credits', () => {
    const s = settlement(
      { status: 'ACTIVE', currentPeriodEnd: D('2026-11-07T00:00:00Z') },
      bal({ planCredits: 3, rechargeCredits: 2 }),
      now,
    );
    expect(s).toEqual({ expireSubscription: true, expirePlan: 3, expireCarry: 0 });
  });

  it('expires carry credits past their own deadline', () => {
    const s = settlement(
      { status: 'ACTIVE', currentPeriodEnd: D('2026-12-01T00:00:00Z') },
      bal({ planCredits: 3, carryCredits: 2, carryExpiresAt: D('2026-11-09T00:00:00Z') }),
      now,
    );
    expect(s).toEqual({ expireSubscription: false, expirePlan: 0, expireCarry: 2 });
  });

  it('is a no-op for an active pass', () => {
    const s = settlement(
      { status: 'ACTIVE', currentPeriodEnd: D('2026-12-01T00:00:00Z') },
      bal({ planCredits: 3 }),
      now,
    );
    expect(s).toEqual({ expireSubscription: false, expirePlan: 0, expireCarry: 0 });
  });

  it('never touches recharge credits, even with no subscription', () => {
    expect(settlement(null, bal({ rechargeCredits: 4 }), now)).toEqual({
      expireSubscription: false,
      expirePlan: 0,
      expireCarry: 0,
    });
  });
});

describe('planActivation', () => {
  const now = D('2026-10-07T12:00:00Z');

  it('starts a 30-day pass with the plan allotment', () => {
    const a = planActivation(null, bal(), 'createur', now);
    expect(a.periodEnd.toISOString()).toBe('2026-11-06T12:00:00.000Z');
    expect(a.grant).toBe(6);
    expect(a.expirePlan).toBe(0);
    expect(a.carry).toBe(0);
  });

  it('Pro → Pro renewal carries unused pass credits, capped at 12', () => {
    const a = planActivation(
      { status: 'ACTIVE', planId: 'pro', currentPeriodEnd: D('2026-10-09T00:00:00Z') },
      bal({ planCredits: 15 }),
      'pro',
      now,
    );
    expect(a.carry).toBe(12);
    expect(a.expirePlan).toBe(3);
    expect(a.carryExpiresAt?.toISOString()).toBe(a.periodEnd.toISOString());
  });

  it('non-Pro renewal drops unused pass credits', () => {
    const a = planActivation(
      { status: 'ACTIVE', planId: 'createur', currentPeriodEnd: D('2026-10-09T00:00:00Z') },
      bal({ planCredits: 2 }),
      'createur',
      now,
    );
    expect(a.carry).toBe(0);
    expect(a.expirePlan).toBe(2);
  });

  it('an existing carry is not carried twice', () => {
    const a = planActivation(
      { status: 'ACTIVE', planId: 'pro', currentPeriodEnd: D('2026-10-09T00:00:00Z') },
      bal({ planCredits: 1, carryCredits: 5, carryExpiresAt: D('2026-10-09T00:00:00Z') }),
      'pro',
      now,
    );
    expect(a.expireCarry).toBe(5);
    expect(a.carry).toBe(1);
  });

  it('renewal after expiry carries nothing', () => {
    const a = planActivation(
      { status: 'EXPIRED', planId: 'pro', currentPeriodEnd: D('2026-10-01T00:00:00Z') },
      bal({ planCredits: 0 }),
      'pro',
      now,
    );
    expect(a.carry).toBe(0);
    expect(a.grant).toBe(12);
  });
});
