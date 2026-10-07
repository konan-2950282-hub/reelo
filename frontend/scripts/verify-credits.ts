// Manual integration check of the credit ledger against the real database.
// Creates a throwaway user, exercises the rules, then deletes everything.
//   pnpm --filter frontend exec tsx --conditions=react-server --env-file=.env scripts/verify-credits.ts
import { PrismaClient } from '@prisma/client';
import {
  activatePlan,
  adjustRechargeTx,
  getCreditSummary,
  refundCredits,
  spendCredits,
} from '../src/lib/server/credits/service';

const prisma = new PrismaClient();
let failures = 0;
function check(label: string, ok: boolean, detail = '') {
  if (!ok) failures++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`);
}

async function main() {
  const user = await prisma.user.create({
    data: { email: `credits-${Date.now()}@example.test`, emailVerifiedAt: new Date() },
  });
  const userId = user.id;
  try {
    const t0 = new Date('2026-10-07T12:00:00Z');

    // 1. Créateur pass → 6 credits
    let s = await activatePlan(
      prisma,
      { userId, planId: 'createur', refType: 'test', refId: 'p1' },
      t0,
    );
    check('Créateur donne 6 crédits', s.credits.total === 6 && s.plan?.id === 'createur');

    // 2. 10 concurrent spends of 1 → exactly 6 succeed
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) =>
        spendCredits(prisma, { userId, cost: 1, refType: 'video', refId: `v${i}` }, t0),
      ),
    );
    const ok = results.filter((r) => r.status === 'fulfilled' && r.value.ok).length;
    const errors = results.filter((r) => r.status === 'rejected').length;
    const firstErr = results.find((r) => r.status === 'rejected') as
      | PromiseRejectedResult
      | undefined;
    if (firstErr)
      console.log(
        '    erreur:',
        String((firstErr.reason as Error)?.message ?? firstErr.reason)
          .split('\n')
          .slice(-3)
          .join(' | ')
          .slice(0, 300),
        (firstErr.reason as { code?: string })?.code,
      );
    s = await getCreditSummary(prisma, userId, t0);
    check(
      '10 clics simultanés : 6 acceptés, jamais plus',
      ok === 6 && s.credits.total === 0,
      `ok=${ok} erreurs=${errors} reste=${s.credits.total}`,
    );

    // 3. Refund a failed video, twice → only once
    const okIdx = results.findIndex((r) => r.status === 'fulfilled' && r.value.ok);
    await refundCredits(prisma, { userId, refType: 'video', refId: `v${okIdx}` }, t0);
    await refundCredits(prisma, { userId, refType: 'video', refId: `v${okIdx}` }, t0);
    s = await getCreditSummary(prisma, userId, t0);
    check('Échec : crédit rendu une seule fois', s.credits.total === 1);

    // 4. Recharge 2 → plan credits spent first
    await prisma.$transaction((tx) =>
      adjustRechargeTx(
        tx,
        { userId, delta: 2, reason: 'RECHARGE', refType: 'test', refId: 'r1' },
        t0,
      ),
    );
    const spent = await spendCredits(
      prisma,
      { userId, cost: 2, refType: 'video', refId: 'prod1' },
      t0,
    );
    check(
      'Vidéo produit (2) : crédit d’offre d’abord, puis recharge',
      spent.ok && spent.spent.PLAN === 1 && spent.spent.RECHARGE === 1,
    );

    // 5. Pass expires after 30 days, recharge stays, rules fall back to Mini
    const t31 = new Date('2026-11-07T13:00:00Z');
    s = await getCreditSummary(prisma, userId, t31);
    check(
      'Après 30 jours : offre expirée, recharge gardée, règles Mini',
      s.plan === null && s.credits.recharge === 1 && s.effectivePlanId === 'mini',
    );

    // 6. Pro → Pro renewal carries max 12
    await activatePlan(prisma, { userId, planId: 'pro', refType: 'test', refId: 'p2' }, t31);
    const t32 = new Date('2026-11-08T13:00:00Z');
    s = await activatePlan(prisma, { userId, planId: 'pro', refType: 'test', refId: 'p3' }, t32);
    check(
      'Renouvellement Pro : 12 reportés + 12 nouveaux',
      s.credits.carry === 12 && s.credits.plan === 12,
    );

    const ledger = await prisma.creditTransaction.count({ where: { userId } });
    check('Historique enregistré', ledger > 10, `${ledger} lignes`);
  } finally {
    await prisma.user.delete({ where: { id: userId } }); // cascades to credits
    await prisma.$disconnect();
  }
  console.log(failures ? `\n✗ ${failures} échec(s)` : '\n✓ Tout est bon');
  process.exit(failures ? 1 : 0);
}

void main();
