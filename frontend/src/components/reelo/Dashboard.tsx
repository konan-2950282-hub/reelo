'use client';

// Page 3 — Tableau de bord (design: 3.1 mobile, 3.2 crédits épuisés,
// 3.3 chargement, 3.4 ordinateur). Credits come from GET /api/credits;
// videos and notifications are still demo data until generation ships.
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { Logo } from './Logo';
import { Thumb } from './Thumb';
import { DEMO_NOTIFS, DEMO_VIDEOS, firstNameFromEmail } from '@/lib/reelo/demo';
import { PLANS, RECHARGE_PRICE_FCFA, fcfa, type Plan } from '@/lib/reelo/offers';
import { daysLeft, frDate, useCredits, type CreditSummary } from '@/lib/reelo/useCredits';

function Avatar() {
  return (
    <Link
      href="/compte"
      aria-label="Mon compte"
      className="h-10 w-10 rounded-full"
      style={{ background: 'repeating-linear-gradient(135deg,#C88A63 0 6px,#BE7E57 6px 12px)' }}
    />
  );
}

function Bell() {
  return (
    <Link
      href="/videos"
      aria-label="Notifications"
      className="relative flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-[inset_0_0_0_1.5px_#F0E4D7]"
    >
      <span className="border-ink box-border h-4 w-3.5 rounded-[7px_7px_3px_3px] border-[2.5px]" />
      <span className="bg-brand absolute top-1.5 right-[7px] h-2.5 w-2.5 rounded-full shadow-[0_0_0_2px_#fff]" />
    </Link>
  );
}

function CreditsCard({
  big = false,
  summary,
  plan,
}: {
  big?: boolean;
  summary: CreditSummary;
  plan: Plan | null;
}) {
  return (
    <div
      className={`bg-ink text-cream-2 flex items-end justify-between rounded-3xl ${big ? 'p-6' : 'p-5'}`}
    >
      <div className="flex flex-col gap-1">
        <div className="text-cream-2/70 text-sm font-semibold">Crédits restants</div>
        <div className="flex items-baseline gap-1.5">
          <span
            className={`font-display leading-[.9] font-extrabold tracking-[-0.04em] ${big ? 'text-[72px]' : 'text-[64px]'}`}
          >
            {summary.credits.total}
          </span>
          {plan && (
            <span className={`text-cream-2/60 font-bold ${big ? 'text-xl' : 'text-lg'}`}>
              / {plan.credits}
            </span>
          )}
        </div>
        <div className={`text-cream-2/70 ${big ? 'text-sm' : 'text-[13px]'}`}>
          {plan && summary.plan
            ? `${plan.name} · renouvelle le ${frDate(summary.plan.periodEnd)}`
            : 'Crédits rechargés · sans offre'}
        </div>
      </div>
      <Link
        href="/compte?onglet=credits"
        className="bg-mango text-ink flex h-11 items-center rounded-full px-[18px] text-[15px] font-extrabold"
      >
        Recharger
      </Link>
    </div>
  );
}

function ShortcutCards({ big = false, summary }: { big?: boolean; summary: CreditSummary }) {
  const quota = summary.rules.subtitlesPerMonth;
  const card = `flex flex-col rounded-[20px] bg-white ${big ? 'gap-2.5 rounded-3xl p-6' : 'gap-2 p-4'}`;
  return (
    <>
      <Link href="/sous-titres" className={card}>
        <span
          className={`border-ink box-border self-start rounded-[5px] border-[2.5px] font-extrabold ${
            big
              ? 'h-6 px-1.5 text-xs leading-[19px]'
              : 'h-[22px] px-[5px] text-[11px] leading-[17px]'
          }`}
        >
          CC
        </span>
        <span className={`font-bold ${big ? 'text-lg' : 'text-[15px]'}`}>Sous-titres auto</span>
        <span className={`text-muted ${big ? 'text-sm' : 'text-[13px]'}`}>
          {quota === 0
            ? 'Dès l’offre Créateur'
            : quota === null
              ? 'Illimités'
              : `${quota} par mois`}
        </span>
      </Link>
      <Link href="/compte?onglet=double" className={card}>
        <span className={`bg-brand rounded-full ${big ? 'h-6 w-6' : 'h-[22px] w-[22px]'}`} />
        <span className={`font-bold ${big ? 'text-lg' : 'text-[15px]'}`}>Mon double</span>
        <span className={`text-ready font-semibold ${big ? 'text-sm' : 'text-[13px]'}`}>Actif</span>
      </Link>
    </>
  );
}

function NewVideoButton({ disabled = false }: { disabled?: boolean }) {
  if (disabled)
    return (
      <div className="flex h-16 items-center justify-center gap-3 rounded-3xl bg-[#EDE5DC] text-lg font-extrabold text-[#A39A90]">
        <span className="text-[28px] font-medium">+</span>Nouvelle vidéo
      </div>
    );
  return (
    <Link
      href="/studio"
      className="bg-brand flex h-[72px] items-center justify-center gap-3 rounded-3xl text-xl font-extrabold text-white shadow-[0_14px_24px_-12px_rgba(255,90,31,.8)]"
    >
      <span className="text-[30px] font-medium">+</span>Nouvelle vidéo
    </Link>
  );
}

function NoPlan() {
  return (
    <div className="flex flex-col gap-3.5 rounded-3xl bg-white px-5 py-6 shadow-[inset_0_0_0_2px_#FF5A1F]">
      <div className="font-display text-2xl leading-[1.1] font-extrabold tracking-[-0.02em]">
        Choisis ton offre pour créer tes vidéos
      </div>
      <div className="text-ink-soft text-[15px] leading-[1.4]">
        Dès {fcfa(PLANS[0]?.priceFcfa ?? 5500)} FCFA / mois. Paiement Wave, Orange Money ou MTN.
      </div>
      <Link
        href="/double"
        className="bg-brand flex h-14 items-center justify-center rounded-full text-[17px] font-bold text-white"
      >
        Voir les offres
      </Link>
    </div>
  );
}

function ExpiryBanner({ summary }: { summary: CreditSummary }) {
  if (!summary.plan) return null;
  const left = daysLeft(summary.plan.periodEnd);
  if (left > 3) return null;
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-[#FFF0C7] px-4 py-3.5">
      <span className="h-2.5 w-2.5 flex-none rounded-full bg-[#E59A00]" />
      <span className="flex-1 text-sm font-semibold">
        {left <= 0
          ? 'Ton offre expire aujourd’hui.'
          : `Ton offre expire dans ${left} jour${left > 1 ? 's' : ''}.`}
      </span>
      <Link href="/compte?onglet=credits" className="text-sm font-extrabold">
        Renouveler
      </Link>
    </div>
  );
}

function EmptyCredits({ plan }: { plan: Plan }) {
  const next = PLANS[PLANS.findIndex((p) => p.id === plan.id) + 1];
  return (
    <div className="flex flex-col gap-3.5 rounded-3xl bg-white px-5 py-6 shadow-[inset_0_0_0_2px_#FF5A1F]">
      <div className="flex items-baseline gap-1.5">
        <span className="font-display text-brand text-[64px] leading-[.9] font-extrabold tracking-[-0.04em]">
          0
        </span>
        <span className="text-muted-2 text-lg font-bold">/ {plan.credits} crédits</span>
      </div>
      <div className="font-display text-2xl leading-[1.1] font-extrabold tracking-[-0.02em]">
        Tu as utilisé toutes tes vidéos du mois
      </div>
      <div className="text-ink-soft text-[15px] leading-[1.4]">
        Recharge pour continuer, ou passe à une offre plus grande.
      </div>
      <Link
        href="/compte?onglet=credits"
        className="bg-brand flex h-14 items-center justify-center rounded-full text-[17px] font-bold text-white"
      >
        Recharger · {fcfa(RECHARGE_PRICE_FCFA)} FCFA / vidéo
      </Link>
      {next && (
        <Link
          href="/compte?onglet=credits"
          className="flex h-[52px] items-center justify-center rounded-full text-base font-bold shadow-[inset_0_0_0_2px_#1A1714]"
        >
          Passer à {next.name}
        </Link>
      )}
    </div>
  );
}

function Skeleton() {
  const b = 'bg-[#EFE6DC]';
  return (
    <div className="flex flex-col gap-4 px-5 pt-1 pb-5" aria-busy>
      <div className="flex items-center justify-between">
        <Logo size={28} />
        <div className={`h-10 w-10 rounded-full ${b}`} />
      </div>
      <div className={`h-[30px] w-[180px] rounded-[10px] ${b}`} />
      <div className={`h-[136px] rounded-3xl ${b}`} />
      <div className="h-[72px] rounded-3xl bg-[#F6D9C9]" />
      <div className={`h-[46px] rounded-2xl ${b}`} />
      <div className={`h-5 w-[140px] rounded-lg ${b}`} />
      <div className="grid grid-cols-3 gap-2.5">
        {[0, 1, 2].map((i) => (
          <div key={i} className={`aspect-[9/16] rounded-[14px] ${b}`} />
        ))}
      </div>
    </div>
  );
}

export function Dashboard() {
  const { user, loading } = useAuth();
  const { summary, plan, total } = useCredits();

  if (loading || !user || !summary) return <Skeleton />;
  const name = firstNameFromEmail(user.email);
  const exhausted = total === 0;
  const blocker = plan ? <EmptyCredits plan={plan} /> : <NoPlan />;

  return (
    <>
      {/* ───────── Mobile ───────── */}
      <div className="flex flex-col gap-4 px-5 pt-4 pb-5 lg:hidden">
        <div className="flex items-center justify-between">
          <Logo size={28} />
          <div className="flex items-center gap-2.5">
            {!exhausted && <Bell />}
            <Avatar />
          </div>
        </div>

        {exhausted ? (
          <>
            <ExpiryBanner summary={summary} />
            {blocker}
            <NewVideoButton disabled />
          </>
        ) : (
          <>
            <h1 className="font-display text-[28px] font-extrabold tracking-[-0.02em]">
              Salut {name}
            </h1>
            <ExpiryBanner summary={summary} />
            <CreditsCard summary={summary} plan={plan} />
            <NewVideoButton />
            <div className="flex flex-col gap-2">
              {DEMO_NOTIFS.slice(0, 2).map((n) => (
                <div key={n.t} className="flex items-center gap-3 rounded-2xl bg-white px-3.5 py-3">
                  <span
                    className="h-2.5 w-2.5 flex-none rounded-full"
                    style={{ background: n.c }}
                  />
                  <span className="flex-1 text-sm font-semibold">{n.t}</span>
                  <span className="text-muted-2 text-xs">{n.when}</span>
                </div>
              ))}
            </div>
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-extrabold">Dernières vidéos</h2>
              <Link href="/videos" className="text-brand-dark text-sm font-bold">
                Tout voir
              </Link>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {DEMO_VIDEOS.slice(0, 3).map((v) => (
                <Link key={v.id} href="/videos">
                  <Thumb
                    size="sm"
                    tone={v.tone}
                    who={v.type.toLowerCase()}
                    caption={v.caption}
                    status={v.status}
                    dur={v.dur}
                  />
                </Link>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <ShortcutCards summary={summary} />
            </div>
          </>
        )}
      </div>

      {/* ───────── Desktop ───────── */}
      <div className="hidden grid-cols-[1fr_340px] gap-8 px-12 py-9 lg:grid">
        <div className="flex min-w-0 flex-col gap-7">
          <div className="flex items-center justify-between">
            <h1 className="font-display text-[40px] font-extrabold tracking-[-0.03em]">
              Salut {name}
            </h1>
            {!exhausted && (
              <Link
                href="/studio"
                className="bg-brand flex h-[60px] items-center gap-2.5 rounded-full px-[30px] text-lg font-extrabold text-white shadow-[0_14px_24px_-12px_rgba(255,90,31,.8)]"
              >
                <span className="text-[28px] font-medium">+</span>Nouvelle vidéo
              </Link>
            )}
          </div>
          {exhausted ? (
            <div className="grid grid-cols-[1.4fr_1fr] gap-4">
              {blocker}
              <div className="flex flex-col gap-4">
                <ExpiryBanner summary={summary} />
                <NewVideoButton disabled />
              </div>
            </div>
          ) : (
            <>
              <ExpiryBanner summary={summary} />
              <div className="grid grid-cols-[1.4fr_1fr_1fr] gap-4">
                <CreditsCard big summary={summary} plan={plan} />
                <ShortcutCards big summary={summary} />
              </div>
            </>
          )}
          <div className="flex items-baseline justify-between">
            <h2 className="text-xl font-extrabold">Dernières vidéos</h2>
            <Link href="/videos" className="text-brand-dark text-[15px] font-bold">
              Tout voir
            </Link>
          </div>
          <div className="grid grid-cols-5 gap-4">
            {DEMO_VIDEOS.map((v) => (
              <Link key={v.id} href="/videos" className="flex flex-col gap-2">
                <Thumb
                  tone={v.tone}
                  who={v.type.toLowerCase()}
                  caption={v.caption}
                  status={v.status}
                  dur={v.dur}
                />
                <span className="text-sm font-bold">{v.title}</span>
              </Link>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-3 self-start rounded-3xl bg-white p-6">
          <h2 className="text-lg font-extrabold">Notifications</h2>
          {DEMO_NOTIFS.map((n) => (
            <div key={n.t} className="border-line flex items-start gap-3 border-t py-3">
              <span
                className="mt-[5px] h-2.5 w-2.5 flex-none rounded-full"
                style={{ background: n.c }}
              />
              <div className="flex flex-1 flex-col gap-0.5">
                <span className="text-[15px] font-semibold">{n.t}</span>
                <span className="text-muted-2 text-[13px]">{n.when}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
