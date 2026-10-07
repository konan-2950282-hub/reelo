'use client';

// The signed-in user's pass + credits, from GET /api/credits.
import { useApi } from '@/lib/useApi';
import type { CreditSummary } from '@/lib/server/credits/service';
import { planById } from './offers';

export type { CreditSummary };

export function useCredits() {
  const res = useApi<CreditSummary>('/api/credits', { staleTime: 15_000 });
  const s = res.data;
  return {
    ...res,
    summary: s,
    plan: s?.plan ? planById(s.plan.id) : null,
    total: s?.credits.total ?? 0,
  };
}

/** "7 nov." / "7 nov. 2026" */
export function frDate(iso: string, withYear = false): string {
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  });
}

/** Whole days left before `iso` (0 once passed). */
export function daysLeft(iso: string): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
}
