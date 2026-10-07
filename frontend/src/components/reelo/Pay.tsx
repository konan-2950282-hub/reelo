'use client';

// Chariow payment UI: payer fields, the "Payer" sheet, and the return page
// (/paiement/retour) that polls /api/payments/verify until Chariow confirms.
import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { CountryCode } from 'libphonenumber-js';
import { api } from '@/lib/api';
import { invalidateCache } from '@/lib/useApi';
import { FlowFooter, FlowFrame, Sheet, btnGhost, btnOutline, btnPrimary, h1Flow } from './ui';
import { fcfa, planById, purchaseItem, type PurchaseItemId } from '@/lib/reelo/offers';
import {
  PAY_COUNTRIES,
  loadPayFrom,
  loadPayer,
  payerReady,
  phoneProblem,
  startPayment,
  type PayFrom,
  type Payer,
} from '@/lib/reelo/pay';
import { frDate, useCredits } from '@/lib/reelo/useCredits';

const inputCls =
  'h-[54px] w-full min-w-0 rounded-[14px] border-[1.5px] border-line-2 bg-white px-4 text-base outline-none focus:border-2 focus:border-brand';

export function usePayer() {
  const [payer, setPayer] = useState<Payer>({
    country: 'CI',
    local: '',
    firstName: '',
    lastName: '',
  });
  // Remembered from the last payment (this browser only).
  useEffect(() => setPayer(loadPayer()), []);
  return [payer, setPayer] as const;
}

export function PayerFields({
  payer,
  onChange,
  phoneLabel = 'Ton numéro mobile money',
}: {
  payer: Payer;
  onChange: (p: Payer) => void;
  phoneLabel?: string;
}) {
  const [touched, setTouched] = useState(false);
  const problem = touched && payer.local.trim() ? phoneProblem(payer) : null;
  const dial = PAY_COUNTRIES.find((c) => c.iso === payer.country)?.dial ?? '';
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex min-w-0 flex-col gap-1.5">
          <span className="text-sm font-bold">Prénom</span>
          <input
            className={inputCls}
            autoComplete="given-name"
            value={payer.firstName}
            onChange={(e) => onChange({ ...payer, firstName: e.target.value })}
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1.5">
          <span className="text-sm font-bold">Nom</span>
          <input
            className={inputCls}
            autoComplete="family-name"
            value={payer.lastName}
            onChange={(e) => onChange({ ...payer, lastName: e.target.value })}
          />
        </label>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-bold">{phoneLabel}</span>
        <span
          className={`flex h-[54px] items-center gap-2 rounded-[14px] border-[1.5px] bg-white pr-4 text-base focus-within:border-2 ${
            problem ? 'border-fail' : 'border-line-2 focus-within:border-brand'
          }`}
        >
          <span className="relative flex h-full flex-none items-center pl-4 font-bold">
            +{dial} ▾
            <select
              aria-label="Pays"
              value={payer.country}
              onChange={(e) => onChange({ ...payer, country: e.target.value as CountryCode })}
              className="absolute inset-0 cursor-pointer opacity-0"
            >
              {PAY_COUNTRIES.map((c) => (
                <option key={c.iso} value={c.iso}>
                  {c.name} (+{c.dial})
                </option>
              ))}
            </select>
          </span>
          <input
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="07 12 34 56 78"
            value={payer.local}
            onBlur={() => setTouched(true)}
            onChange={(e) => onChange({ ...payer, local: e.target.value })}
            className="min-w-0 flex-1 outline-none"
          />
        </span>
        {problem && <span className="text-[13px] font-bold text-[#C42A1F]">{problem}</span>}
      </label>
      <p className="text-muted text-[13px] leading-[1.4]">
        Tu choisis Wave, Orange Money, MTN, Moov ou la carte sur la page de paiement sécurisée.
      </p>
    </>
  );
}

/** Payer fields + "Payer N FCFA" for one item. */
export function PayPanel({
  item: itemId,
  from,
  onBack,
}: {
  item: PurchaseItemId;
  from: PayFrom;
  onBack?: () => void;
}) {
  const item = purchaseItem(itemId);
  const [payer, setPayer] = usePayer();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!item) return null;

  async function pay() {
    setBusy(true);
    setErr(null);
    try {
      await startPayment(itemId, payer, from);
      // Navigating away — keep the button busy.
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex items-center justify-between rounded-2xl px-4 py-3.5 shadow-[inset_0_0_0_2.5px_#FF5A1F]">
        <span className="text-base font-bold">{item.label}</span>
        <span className="text-base font-extrabold">{fcfa(item.priceFcfa)} FCFA</span>
      </div>
      <PayerFields payer={payer} onChange={setPayer} />
      {err && <p className="text-[14px] font-bold text-[#C42A1F]">{err}</p>}
      <button
        type="button"
        className={btnPrimary}
        disabled={busy || !payerReady(payer)}
        onClick={() => void pay()}
      >
        {busy ? 'Ouverture du paiement…' : `Payer ${fcfa(item.priceFcfa)} FCFA`}
      </button>
      {onBack && (
        <button type="button" className={btnGhost} onClick={onBack} disabled={busy}>
          Retour
        </button>
      )}
    </>
  );
}

export function PaySheet({
  item,
  from,
  onClose,
}: {
  item: PurchaseItemId | null;
  from: PayFrom;
  onClose: () => void;
}) {
  return (
    <Sheet open={item !== null} onClose={onClose}>
      <h2 className="font-display text-[28px] leading-[1.05] font-extrabold tracking-[-0.02em]">
        Paiement
      </h2>
      {item && <PayPanel item={item} from={from} />}
    </Sheet>
  );
}

// ─── /paiement/retour ────────────────────────────────────────────────────

const POLL_MS = 3000;
const SLOW_AFTER_MS = 42_000;

type Phase = 'checking' | 'paid' | 'failed' | 'slow';

function Circle({ tone, children }: { tone: 'ok' | 'ko'; children: React.ReactNode }) {
  return (
    <div
      className={`flex h-28 w-28 items-center justify-center rounded-full text-[56px] font-extrabold text-white ${
        tone === 'ok' ? 'bg-ready' : 'bg-fail'
      }`}
    >
      {children}
    </div>
  );
}

export function PaymentReturn() {
  const router = useRouter();
  const orderId = useSearchParams().get('commande') ?? '';
  const [phase, setPhase] = useState<Phase>('checking');
  const [itemId, setItemId] = useState<string | null>(null);
  const [from, setFrom] = useState<PayFrom | null>(null);
  const credits = useCredits();

  useEffect(() => setFrom(loadPayFrom()), []);

  useEffect(() => {
    if (!orderId) {
      setPhase('failed');
      return;
    }
    let stop = false;
    const started = Date.now();
    async function poll() {
      while (!stop) {
        try {
          const r = await api<{ status: string; item: string | null }>('/api/payments/verify', {
            method: 'POST',
            body: { orderId },
          });
          setItemId(r.item);
          if (r.status === 'PAID') {
            invalidateCache('/api/credits');
            invalidateCache('/api/payments');
            setPhase('paid');
            return;
          }
          if (r.status !== 'PENDING') {
            setPhase('failed');
            return;
          }
        } catch {
          // network hiccup: keep polling until the deadline
        }
        if (Date.now() - started > SLOW_AFTER_MS) {
          setPhase('slow');
          return;
        }
        await new Promise((res) => setTimeout(res, POLL_MS));
      }
    }
    void poll();
    return () => {
      stop = true;
    };
  }, [orderId]);

  const { refresh } = credits;
  const refreshed = useRef(false);
  useEffect(() => {
    if (phase !== 'paid' || refreshed.current) return;
    refreshed.current = true;
    void refresh();
  }, [phase, refresh]);

  const item = itemId ? purchaseItem(itemId) : null;
  const plan = item?.grant.kind === 'plan' ? planById(item.grant.planId) : null;
  const periodEnd = credits.summary?.plan?.periodEnd;
  const next =
    from === 'double' && plan
      ? { label: 'Continuer : ta photo', href: '/double?etape=photo' }
      : from === 'studio'
        ? { label: 'Retour au studio', href: '/studio' }
        : { label: 'Voir mes crédits', href: '/compte?onglet=credits' };

  return (
    <FlowFrame>
      <div className="flex flex-1 flex-col items-center justify-center gap-5 px-7 text-center">
        {phase === 'checking' && (
          <>
            <div
              className="h-[120px] w-[120px] animate-spin rounded-full [animation-duration:2.5s]"
              style={{ background: 'conic-gradient(#FF5A1F 0 70%, #F0E4D7 70% 100%)' }}
            />
            <h1 className={h1Flow}>On vérifie ton paiement</h1>
            <p className="text-ink-soft text-base leading-[1.45]">
              Ça prend quelques secondes. Ne ferme pas cette page.
            </p>
          </>
        )}

        {phase === 'paid' && (
          <>
            <Circle tone="ok">✓</Circle>
            <h1 className="font-display text-[34px] leading-none font-extrabold tracking-[-0.02em]">
              Paiement réussi !
            </h1>
            <p className="text-ink-soft text-base">
              {plan
                ? `Bienvenue dans l’offre ${plan.name}.`
                : 'Tes crédits sont ajoutés. Ils n’expirent pas.'}
            </p>
            {item && (
              <div className="flex w-full flex-col gap-2.5 rounded-[18px] bg-white p-[18px] text-left text-[15px]">
                {(
                  [
                    ['Achat', item.label],
                    [
                      'Crédits',
                      plan
                        ? `${plan.credits} vidéos`
                        : `${item.grant.kind === 'recharge' ? item.grant.credits : 0} vidéo(s)`,
                    ],
                    ['Montant', `${fcfa(item.priceFcfa)} FCFA`],
                    ...(plan && periodEnd ? [['Renouvellement', frDate(periodEnd, true)]] : []),
                  ] as [string, string][]
                ).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <span className="text-muted">{k}</span>
                    <b className="text-right">{v}</b>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {phase === 'slow' && (
          <>
            <div className="bg-mango text-ink flex h-28 w-28 items-center justify-center rounded-full text-[48px] font-extrabold">
              …
            </div>
            <h1 className={h1Flow}>Paiement en cours de confirmation</h1>
            <p className="text-ink-soft text-base leading-[1.45] text-pretty">
              L’opérateur met un peu de temps. Si tu as validé le paiement, tes crédits arrivent
              automatiquement dans quelques minutes. Rien à refaire.
            </p>
          </>
        )}

        {phase === 'failed' && (
          <>
            <Circle tone="ko">!</Circle>
            <h1 className="font-display text-[34px] leading-none font-extrabold tracking-[-0.02em]">
              Le paiement n’est pas passé
            </h1>
            <p className="text-ink-soft text-base leading-[1.45] text-pretty">
              Paiement annulé, solde insuffisant ou délai dépassé. Rien n’a été débité.
            </p>
          </>
        )}
      </div>

      {phase !== 'checking' && (
        <FlowFooter>
          {phase === 'failed' ? (
            <>
              <button
                type="button"
                className={btnPrimary}
                onClick={() =>
                  router.push(from === 'double' ? '/double' : '/compte?onglet=credits')
                }
              >
                Réessayer
              </button>
              <button type="button" className={btnOutline} onClick={() => router.push('/app')}>
                Retour à l’accueil
              </button>
            </>
          ) : (
            <button
              type="button"
              className={btnPrimary}
              onClick={() => router.push(phase === 'slow' ? '/app' : next.href)}
            >
              {phase === 'slow' ? 'Retour à l’accueil' : next.label}
            </button>
          )}
        </FlowFooter>
      )}
    </FlowFrame>
  );
}
