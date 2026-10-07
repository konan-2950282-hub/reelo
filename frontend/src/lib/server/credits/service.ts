// Credit ledger service. Every mutation:
//   1. runs in a Serializable transaction,
//   2. takes the per-user advisory lock FIRST (same pattern as withdrawals),
//   3. settles expirations, then writes CreditBalance + CreditTransaction rows.
// Two concurrent "Générer" clicks therefore serialize and can't double-spend.
import 'server-only';
import { Prisma, type PrismaClient } from '@prisma/client';
import { lockUserTx, type TxClient } from '@/lib/server/withdrawals/lock';
import { PLAN_RULES, isPlanId, type PlanId, type PlanRules } from '@/lib/reelo/offers';
import {
  allocateSpend,
  planActivation,
  settlement,
  totalCredits,
  type BalanceState,
  type Bucket,
} from './rules';

// Under contention, callers queue on the advisory lock and the small Neon
// pool: wait longer than Prisma's 2 s default before giving up, and retry the
// rare Serializable conflict (P2034) — the retried tx re-reads fresh state.
export const CREDIT_TX_OPTIONS = {
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  maxWait: 15_000,
  timeout: 20_000,
};
const MAX_ATTEMPTS = 4;

/** Credit-safe transaction runner (Serializable + P2034 retry). */
export async function inTx<T>(prisma: PrismaClient, fn: (tx: TxClient) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(fn, CREDIT_TX_OPTIONS);
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code !== 'P2034' || attempt >= MAX_ATTEMPTS) throw err;
      await new Promise((r) => setTimeout(r, 25 * attempt + Math.random() * 50));
    }
  }
}

export interface CreditSummary {
  /** Active pass, or null when the user has none (expired / never bought). */
  plan: { id: PlanId; periodStart: string; periodEnd: string } | null;
  /** Rules in force: the pass's, or Mini's when spending recharge credits only. */
  effectivePlanId: PlanId;
  rules: PlanRules;
  credits: {
    total: number;
    plan: number;
    carry: number;
    carryExpiresAt: string | null;
    recharge: number;
  };
}

type Sub = { planId: string; status: string; currentPeriodStart: Date; currentPeriodEnd: Date };

async function loadState(
  tx: TxClient,
  userId: string,
): Promise<{ sub: Sub | null; bal: BalanceState }> {
  const [sub, balRow] = await Promise.all([
    tx.subscription.findUnique({
      where: { userId },
      select: { planId: true, status: true, currentPeriodStart: true, currentPeriodEnd: true },
    }),
    tx.creditBalance.findUnique({ where: { userId } }),
  ]);
  const bal: BalanceState = balRow
    ? {
        planCredits: balRow.planCredits,
        carryCredits: balRow.carryCredits,
        carryExpiresAt: balRow.carryExpiresAt,
        rechargeCredits: balRow.rechargeCredits,
      }
    : { planCredits: 0, carryCredits: 0, carryExpiresAt: null, rechargeCredits: 0 };
  return { sub, bal };
}

async function saveBalance(tx: TxClient, userId: string, bal: BalanceState): Promise<void> {
  const data = {
    planCredits: bal.planCredits,
    carryCredits: bal.carryCredits,
    carryExpiresAt: bal.carryExpiresAt,
    rechargeCredits: bal.rechargeCredits,
  };
  await tx.creditBalance.upsert({ where: { userId }, create: { userId, ...data }, update: data });
}

type TxRow = {
  delta: number;
  bucket: Bucket;
  reason: string;
  refType?: string | null;
  refId?: string | null;
  note?: string | null;
};

async function writeTx(tx: TxClient, userId: string, rows: TxRow[]): Promise<void> {
  const data = rows
    .filter((r) => r.delta !== 0)
    .map((r) => ({
      userId,
      delta: r.delta,
      bucket: r.bucket,
      reason: r.reason,
      refType: r.refType ?? null,
      refId: r.refId ?? null,
      note: r.note ?? null,
    }));
  if (data.length) await tx.creditTransaction.createMany({ data });
}

/** Write off whatever has expired. Must run with the user lock held. */
async function settleLocked(
  tx: TxClient,
  userId: string,
  now: Date,
): Promise<{ sub: Sub | null; bal: BalanceState }> {
  const state = await loadState(tx, userId);
  const s = settlement(state.sub, state.bal, now);
  if (!s.expireSubscription && !s.expirePlan && !s.expireCarry) return state;

  const bal: BalanceState = {
    ...state.bal,
    planCredits: state.bal.planCredits - s.expirePlan,
    carryCredits: state.bal.carryCredits - s.expireCarry,
    carryExpiresAt: s.expireCarry ? null : state.bal.carryExpiresAt,
  };
  await saveBalance(tx, userId, bal);
  await writeTx(tx, userId, [
    { delta: -s.expirePlan, bucket: 'PLAN', reason: 'EXPIRE' },
    { delta: -s.expireCarry, bucket: 'CARRY', reason: 'EXPIRE' },
  ]);
  let sub = state.sub;
  if (s.expireSubscription && sub) {
    await tx.subscription.update({ where: { userId }, data: { status: 'EXPIRED' } });
    sub = { ...sub, status: 'EXPIRED' };
  }
  return { sub, bal };
}

function toSummary(sub: Sub | null, bal: BalanceState): CreditSummary {
  const active = sub && sub.status === 'ACTIVE' && isPlanId(sub.planId) ? sub : null;
  const effectivePlanId: PlanId = active ? (active.planId as PlanId) : 'mini';
  return {
    plan: active
      ? {
          id: active.planId as PlanId,
          periodStart: active.currentPeriodStart.toISOString(),
          periodEnd: active.currentPeriodEnd.toISOString(),
        }
      : null,
    effectivePlanId,
    rules: PLAN_RULES[effectivePlanId],
    credits: {
      total: totalCredits(bal),
      plan: bal.planCredits,
      carry: bal.carryCredits,
      carryExpiresAt: bal.carryExpiresAt?.toISOString() ?? null,
      recharge: bal.rechargeCredits,
    },
  };
}

export async function getCreditSummary(
  prisma: PrismaClient,
  userId: string,
  now: Date = new Date(),
): Promise<CreditSummary> {
  // Fast path: read without locking; only take the lock if something expired.
  const state = await loadState(prisma, userId);
  const s = settlement(state.sub, state.bal, now);
  if (!s.expireSubscription && !s.expirePlan && !s.expireCarry) {
    return toSummary(state.sub, state.bal);
  }
  return inTx(prisma, async (tx) => {
    await lockUserTx(tx, userId);
    const settled = await settleLocked(tx, userId, now);
    return toSummary(settled.sub, settled.bal);
  });
}

export type SpendResult =
  | { ok: true; spent: Record<Bucket, number>; summary: CreditSummary }
  | { ok: false; code: 'INSUFFICIENT_CREDITS'; summary: CreditSummary };

/**
 * Take `cost` credits for a generation. `refType`/`refId` identify what was
 * paid for (e.g. "video", videoId) so refundCredits can reverse it exactly.
 */
export async function spendCredits(
  prisma: PrismaClient,
  input: { userId: string; cost: number; refType: string; refId: string; note?: string },
  now: Date = new Date(),
): Promise<SpendResult> {
  return inTx(prisma, async (tx) => {
    await lockUserTx(tx, input.userId);
    const { sub, bal } = await settleLocked(tx, input.userId, now);
    const alloc = allocateSpend(bal, input.cost);
    if (!alloc)
      return {
        ok: false as const,
        code: 'INSUFFICIENT_CREDITS' as const,
        summary: toSummary(sub, bal),
      };

    const next: BalanceState = {
      ...bal,
      carryCredits: bal.carryCredits - alloc.CARRY,
      planCredits: bal.planCredits - alloc.PLAN,
      rechargeCredits: bal.rechargeCredits - alloc.RECHARGE,
    };
    await saveBalance(tx, input.userId, next);
    await writeTx(
      tx,
      input.userId,
      (['CARRY', 'PLAN', 'RECHARGE'] as const).map((bucket) => ({
        delta: -alloc[bucket],
        bucket,
        reason: 'SPEND',
        refType: input.refType,
        refId: input.refId,
        note: input.note ?? null,
      })),
    );
    return { ok: true as const, spent: alloc, summary: toSummary(sub, next) };
  });
}

/**
 * Give back exactly what a spend took (e.g. the video failed). Idempotent:
 * a second call for the same ref is a no-op. Credits return to their
 * original bucket; if that bucket has since expired, the next settlement
 * writes them off again.
 */
export async function refundCredits(
  prisma: PrismaClient,
  input: { userId: string; refType: string; refId: string },
  now: Date = new Date(),
): Promise<{ refunded: number }> {
  return inTx(prisma, async (tx) => {
    await lockUserTx(tx, input.userId);
    const rows = await tx.creditTransaction.findMany({
      where: { userId: input.userId, refType: input.refType, refId: input.refId },
      select: { delta: true, bucket: true, reason: true },
    });
    if (rows.some((r) => r.reason === 'REFUND')) return { refunded: 0 };
    const spent = rows.filter((r) => r.reason === 'SPEND');
    if (!spent.length) return { refunded: 0 };

    const { bal } = await loadState(tx, input.userId);
    const back = { CARRY: 0, PLAN: 0, RECHARGE: 0 } as Record<Bucket, number>;
    for (const r of spent) back[r.bucket as Bucket] += -r.delta;
    await saveBalance(tx, input.userId, {
      ...bal,
      carryCredits: bal.carryCredits + back.CARRY,
      planCredits: bal.planCredits + back.PLAN,
      rechargeCredits: bal.rechargeCredits + back.RECHARGE,
    });
    await writeTx(
      tx,
      input.userId,
      (['CARRY', 'PLAN', 'RECHARGE'] as const).map((bucket) => ({
        delta: back[bucket],
        bucket,
        reason: 'REFUND',
        refType: input.refType,
        refId: input.refId,
      })),
    );
    await settleLocked(tx, input.userId, now);
    return { refunded: back.CARRY + back.PLAN + back.RECHARGE };
  });
}

/**
 * Start / renew a 30-day pass. Takes a transaction so the payment webhook
 * can activate inside its own tx (it must not have taken another lock order).
 */
export async function activatePlanTx(
  tx: TxClient,
  input: { userId: string; planId: PlanId; refType: string; refId: string },
  now: Date = new Date(),
): Promise<void> {
  await lockUserTx(tx, input.userId);
  const { sub, bal } = await settleLocked(tx, input.userId, now);
  const a = planActivation(sub, bal, input.planId, now);

  await tx.subscription.upsert({
    where: { userId: input.userId },
    create: {
      userId: input.userId,
      planId: input.planId,
      status: 'ACTIVE',
      currentPeriodStart: a.periodStart,
      currentPeriodEnd: a.periodEnd,
    },
    update: {
      planId: input.planId,
      status: 'ACTIVE',
      currentPeriodStart: a.periodStart,
      currentPeriodEnd: a.periodEnd,
    },
  });
  await saveBalance(tx, input.userId, {
    planCredits: a.grant,
    carryCredits: a.carry,
    carryExpiresAt: a.carryExpiresAt,
    rechargeCredits: bal.rechargeCredits,
  });
  const ref = { refType: input.refType, refId: input.refId };
  await writeTx(tx, input.userId, [
    { delta: -a.expirePlan, bucket: 'PLAN', reason: 'EXPIRE', ...ref },
    { delta: -a.expireCarry, bucket: 'CARRY', reason: 'EXPIRE', ...ref },
    { delta: a.carry, bucket: 'CARRY', reason: 'CARRYOVER', ...ref },
    { delta: a.grant, bucket: 'PLAN', reason: 'PLAN_GRANT', note: input.planId, ...ref },
  ]);
}

export async function activatePlan(
  prisma: PrismaClient,
  input: { userId: string; planId: PlanId; refType: string; refId: string },
  now: Date = new Date(),
): Promise<CreditSummary> {
  return inTx(prisma, async (tx) => {
    await activatePlanTx(tx, input, now);
    const { sub, bal } = await loadState(tx, input.userId);
    return toSummary(sub, bal);
  });
}

/**
 * Add (or, with a negative amount, remove) never-expiring recharge credits.
 * Removal can't take the bucket below zero.
 */
export async function adjustRechargeTx(
  tx: TxClient,
  input: {
    userId: string;
    delta: number;
    reason: 'RECHARGE' | 'ADMIN_ADJUST';
    refType: string;
    refId: string;
    note?: string;
  },
  now: Date = new Date(),
): Promise<{ applied: number }> {
  await lockUserTx(tx, input.userId);
  const { bal } = await settleLocked(tx, input.userId, now);
  const applied = Math.max(input.delta, -bal.rechargeCredits);
  if (applied === 0) return { applied: 0 };
  await saveBalance(tx, input.userId, { ...bal, rechargeCredits: bal.rechargeCredits + applied });
  await writeTx(tx, input.userId, [
    {
      delta: applied,
      bucket: 'RECHARGE',
      reason: input.reason,
      refType: input.refType,
      refId: input.refId,
      note: input.note ?? null,
    },
  ]);
  return { applied };
}
