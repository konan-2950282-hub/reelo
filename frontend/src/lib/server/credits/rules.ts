// Pure credit arithmetic — no I/O, so every rule is unit-testable.
// The service layer (./service.ts) applies these decisions inside a
// user-locked Serializable transaction.
import { PERIOD_DAYS, PLAN_RULES, planById, isPlanId, type PlanId } from '@/lib/reelo/offers';

export type Bucket = 'CARRY' | 'PLAN' | 'RECHARGE';

export interface BalanceState {
  planCredits: number;
  carryCredits: number;
  carryExpiresAt: Date | null;
  rechargeCredits: number;
}

export interface SubscriptionState {
  status: string;
  currentPeriodEnd: Date;
}

/** Order of consumption: what expires soonest goes first. */
export const SPEND_ORDER: readonly Bucket[] = ['CARRY', 'PLAN', 'RECHARGE'];

export function bucketAmount(b: BalanceState, bucket: Bucket): number {
  return bucket === 'CARRY'
    ? b.carryCredits
    : bucket === 'PLAN'
      ? b.planCredits
      : b.rechargeCredits;
}

export function totalCredits(b: BalanceState): number {
  return b.carryCredits + b.planCredits + b.rechargeCredits;
}

/** How many credits to take from each bucket, or null if not enough. */
export function allocateSpend(b: BalanceState, cost: number): Record<Bucket, number> | null {
  if (!Number.isInteger(cost) || cost <= 0) throw new Error('cost must be a positive integer');
  if (totalCredits(b) < cost) return null;
  const out: Record<Bucket, number> = { CARRY: 0, PLAN: 0, RECHARGE: 0 };
  let left = cost;
  for (const bucket of SPEND_ORDER) {
    const take = Math.min(left, bucketAmount(b, bucket));
    out[bucket] = take;
    left -= take;
  }
  return out;
}

/** What has expired by `now` and must be written off. */
export function settlement(
  sub: SubscriptionState | null,
  b: BalanceState,
  now: Date,
): { expireSubscription: boolean; expirePlan: number; expireCarry: number } {
  const passOver = !!sub && sub.status === 'ACTIVE' && sub.currentPeriodEnd <= now;
  const carryOver =
    b.carryCredits > 0 && (passOver || (!!b.carryExpiresAt && b.carryExpiresAt <= now));
  return {
    expireSubscription: passOver,
    expirePlan: passOver ? b.planCredits : 0,
    expireCarry: carryOver ? b.carryCredits : 0,
  };
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}

/**
 * Buying (or renewing) a pass. Starts a fresh 30-day period from `now`.
 * Unused pass credits are carried only on a Pro → Pro renewal while the
 * previous pass is still active (max 12, valid for the new period); any
 * previous carry and the rest of the old allotment are written off.
 */
export function planActivation(
  prev: (SubscriptionState & { planId: string }) | null,
  b: BalanceState,
  planId: PlanId,
  now: Date,
): {
  periodStart: Date;
  periodEnd: Date;
  grant: number;
  carry: number;
  carryExpiresAt: Date | null;
  expirePlan: number;
  expireCarry: number;
} {
  const periodEnd = addDays(now, PERIOD_DAYS);
  const stillActive = !!prev && prev.status === 'ACTIVE' && prev.currentPeriodEnd > now;
  const carryMax =
    stillActive && isPlanId(prev.planId) && prev.planId === 'pro' && planId === 'pro'
      ? PLAN_RULES.pro.carryOverMax
      : 0;
  const carry = Math.min(b.planCredits, carryMax);
  return {
    periodStart: now,
    periodEnd,
    grant: planById(planId).credits,
    carry,
    carryExpiresAt: carry > 0 ? periodEnd : null,
    expirePlan: b.planCredits - carry,
    expireCarry: b.carryCredits,
  };
}
