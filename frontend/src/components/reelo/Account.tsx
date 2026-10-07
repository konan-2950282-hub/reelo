'use client';

// Page 7 — Mon compte (design 7.1 double, 7.2/7.3 marque, 7.4 crédits,
// 7.5 paramètres). Tab via ?onglet=double|marque|credits|parametres.
// Logout, password change, double, credits and payments are real; the rest is demo data.
import { useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import { Thumb } from './Thumb';
import { RechargeChoices } from './Studio';
import { frMessage } from './AuthSheet';
import { Sheet, btnOutline, btnPrimary } from './ui';
import { firstNameFromEmail } from '@/lib/reelo/demo';
import { frDate, useCredits, type CreditSummary } from '@/lib/reelo/useCredits';
import { PLANS, fcfa, type PaymentRow, type PlanId, type PurchaseItemId } from '@/lib/reelo/offers';
import { useApi } from '@/lib/useApi';
import { PaySheet } from './Pay';
import { deleteDouble, doubleError, type DoubleView } from '@/lib/reelo/double';

type Tab = 'double' | 'marque' | 'credits' | 'parametres';
const TABS: { k: Tab; l: string }[] = [
  { k: 'double', l: 'Mon double' },
  { k: 'marque', l: 'Ma marque' },
  { k: 'credits', l: 'Crédits et offre' },
  { k: 'parametres', l: 'Paramètres' },
];

const MINI_WAVE = [
  6, 10, 16, 12, 18, 8, 14, 18, 10, 6, 12, 18, 16, 8, 10, 14, 18, 12, 6, 10, 16, 8, 12, 18, 10, 6,
  14, 8, 10, 6,
];

const PAY_STATUS: Record<PaymentRow['status'], { l: string; c: string }> = {
  PAID: { l: 'Réussi', c: 'text-ready' },
  PENDING: { l: 'En attente', c: 'text-[#B87A00]' },
  FAILED: { l: 'Échoué', c: 'text-[#C42A1F]' },
};

const inputCls =
  'h-[54px] w-full rounded-[14px] border-[1.5px] border-line-2 bg-white px-4 text-base outline-none focus:border-2 focus:border-brand';

function Locked() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-2 py-12 text-center">
      <div className="bg-ink flex h-[88px] w-[88px] items-center justify-center rounded-full">
        <span className="flex flex-col items-center">
          <span className="border-mango h-[13px] w-[18px] rounded-t-xl border-4 border-b-0" />
          <span className="bg-mango h-6 w-[30px] rounded-md" />
        </span>
      </div>
      <h2 className="font-display text-[28px] leading-[1.05] font-extrabold tracking-[-0.02em]">
        Mets ta marque sur tes vidéos
      </h2>
      <p className="text-ink-soft max-w-[360px] text-base leading-[1.45]">
        Ton logo et tes couleurs, sans le petit logo « Fait avec Reelo ». Dès l’offre Créateur.
      </p>
      <Link href="/compte?onglet=credits" className={`${btnPrimary} mt-2 max-w-[360px]`}>
        Passer à Créateur
      </Link>
    </div>
  );
}

const DOUBLE_BADGE: Record<
  Exclude<DoubleView['status'], 'NONE'>,
  { l: string; cls: string; sub: (d: DoubleView) => string }
> = {
  READY: {
    l: 'Double actif',
    cls: 'bg-[#E3F5EA] text-[#14703C]',
    sub: (d) => `Prêt depuis le ${frDate(d.readyAt ?? '', true)} · identité vérifiée`,
  },
  SUBMITTED: {
    l: 'En préparation',
    cls: 'bg-[#FFF3D6] text-[#8A5A00]',
    sub: (d) =>
      `Envoyé le ${frDate(d.submittedAt ?? '', true)} · on te prévient dès qu’il est prêt`,
  },
  DRAFT: {
    l: 'Pas terminé',
    cls: 'bg-sand text-ink-soft',
    sub: () => 'Il manque encore une étape pour créer ton double.',
  },
  FAILED: {
    l: 'À refaire',
    cls: 'bg-fail-soft text-fail-ink',
    sub: () => 'On n’a pas pu créer ton double. Refais-le avec une photo plus nette.',
  },
};

function mmssSec(s: number) {
  const r = Math.round(s);
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
}

function DoubleTab({ name }: { name: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const { data: d, loading, refresh } = useApi<DoubleView>('/api/double', { staleTime: 30_000 });

  if (loading && !d) return <p className="text-muted px-1 text-sm">Chargement…</p>;

  if (!d || d.status === 'NONE')
    return (
      <div className="flex flex-col items-center gap-4 rounded-3xl bg-white p-6 text-center">
        <p className="text-ink-soft">Tu n’as pas encore de double.</p>
        <Link href="/double" className={btnPrimary}>
          Créer mon double
        </Link>
      </div>
    );

  const badge = DOUBLE_BADGE[d.status];

  async function remove() {
    setDeleting(true);
    try {
      await deleteDouble();
      setConfirm(false);
      await refresh();
      toast('Ton double a été supprimé.');
    } catch (e) {
      toast(doubleError(e), 'error');
    } finally {
      setDeleting(false);
    }
  }

  function togglePlay() {
    const el = audio.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => toast('Impossible de lire l’extrait.', 'error'));
    else el.pause();
  }

  return (
    <>
      <div className="flex items-center gap-4 rounded-3xl bg-white p-[18px]">
        <div className="w-24 flex-none">
          <Thumb size="sm" tone={2} who="ta photo" src={d.photoUrl} />
        </div>
        <div className="flex flex-col gap-2">
          <span
            className={`self-start rounded-full px-2.5 py-1 text-xs font-extrabold ${badge.cls}`}
          >
            {badge.l}
          </span>
          <span className="text-lg font-extrabold">{name}</span>
          <span className="text-muted text-[13px]">{badge.sub(d)}</span>
        </div>
      </div>
      {d.voiceUrl && (
        <div className="flex items-center gap-3 rounded-[18px] bg-white px-4 py-3.5">
          <button
            type="button"
            aria-label={playing ? 'Pause' : 'Écouter'}
            onClick={togglePlay}
            className="bg-brand flex h-11 w-11 flex-none items-center justify-center rounded-full"
          >
            {playing ? (
              <span className="flex gap-1">
                <span className="h-4 w-1 rounded bg-white" />
                <span className="h-4 w-1 rounded bg-white" />
              </span>
            ) : (
              <span className="ml-[3px] h-0 w-0 border-y-8 border-l-[13px] border-y-transparent border-l-white" />
            )}
          </button>
          <div className="flex flex-1 flex-col gap-1.5">
            <span className="text-sm font-bold">Ta voix enregistrée</span>
            <span className="flex h-[18px] items-center gap-0.5">
              {MINI_WAVE.map((h, i) => (
                <span key={i} className="w-[3px] rounded-full bg-[#FFB08F]" style={{ height: h }} />
              ))}
            </span>
          </div>
          {d.voiceSeconds !== null && (
            <span className="font-mono text-[13px]">{mmssSec(d.voiceSeconds)}</span>
          )}
          <audio
            ref={audio}
            src={d.voiceUrl}
            preload="none"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
          />
        </div>
      )}
      <button
        type="button"
        className={`${btnOutline} mt-2 h-14`}
        onClick={() => router.push(d.status === 'DRAFT' ? '/double?etape=photo' : '/double')}
      >
        {d.status === 'DRAFT' ? 'Terminer mon double' : 'Refaire mon double'}
      </button>
      <button
        type="button"
        onClick={() => setConfirm(true)}
        className="flex h-12 items-center justify-center text-[15px] font-bold text-[#C42A1F]"
      >
        Supprimer mon double
      </button>
      <p className="text-muted text-center text-[13px] leading-[1.4]">
        Ton visage et ta voix ne servent qu’à toi. Si tu supprimes ton double, tout est effacé.
      </p>

      {confirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-6"
          role="alertdialog"
        >
          <div
            className="absolute inset-0 bg-[rgba(26,23,20,.55)]"
            onClick={() => !deleting && setConfirm(false)}
          />
          <div className="relative flex w-full max-w-[360px] flex-col gap-3 rounded-[28px] bg-white px-6 pt-7 pb-5 text-center">
            <h2 className="font-display text-2xl font-extrabold tracking-[-0.02em]">
              Supprimer ton double ?
            </h2>
            <p className="text-ink-soft text-[15px] leading-[1.4]">
              Ta photo, ta voix et ton double seront effacés pour de bon. Tes vidéos déjà faites
              restent.
            </p>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void remove()}
              className="bg-fail mt-2 flex h-[54px] items-center justify-center rounded-full text-[17px] font-bold text-white disabled:opacity-60"
            >
              {deleting ? 'Suppression…' : 'Supprimer'}
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirm(false)}
              className="flex h-[46px] items-center justify-center text-base font-bold"
            >
              Annuler
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function BrandTab({ summary }: { summary: CreditSummary }) {
  const [logo, setLogo] = useState<{ name: string; url: string } | null>(null);
  const [colors, setColors] = useState(['#7A1F4B', '#F4C542', '#1F6F5C']);
  const [brandName, setBrandName] = useState('AMI WAX');
  const fileRef = useRef<HTMLInputElement>(null);
  if (!summary.rules.branding) return <Locked />;

  return (
    <>
      <div className="text-base font-bold">Ton logo</div>
      <div className="flex items-center gap-3.5 rounded-[20px] bg-white p-4">
        <div
          className="text-muted flex h-16 w-16 flex-none items-center justify-center overflow-hidden rounded-2xl font-mono text-[9px]"
          style={{
            background: logo
              ? `center / contain no-repeat url(${logo.url}), #fff`
              : 'repeating-linear-gradient(135deg,#F0E4D7 0 6px,#E9DBCB 6px 12px)',
          }}
        >
          {!logo && 'LOGO'}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[15px] font-bold">{logo?.name ?? 'Aucun logo'}</span>
          <span className="text-muted text-[13px]">Affiché en bas de tes vidéos</span>
        </div>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="text-brand-dark text-sm font-bold"
        >
          {logo ? 'Changer' : 'Ajouter'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/svg+xml,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) setLogo({ name: f.name, url: URL.createObjectURL(f) });
          }}
        />
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="text-base font-bold">Nom affiché</span>
        <input
          value={brandName}
          onChange={(e) => setBrandName(e.target.value.slice(0, 24))}
          className={inputCls}
        />
      </label>
      <div className="mt-1 text-base font-bold">Tes couleurs</div>
      <div className="flex gap-3">
        {colors.map((c, i) => (
          <label key={i} className="flex cursor-pointer flex-col items-center gap-1.5">
            <span
              className="h-14 w-14 rounded-full shadow-[0_0_0_3px_#fff,0_0_0_4.5px_#E5DCD2]"
              style={{ background: c }}
            />
            <span className="text-muted font-mono text-[11px] uppercase">{c}</span>
            <input
              type="color"
              value={c}
              onChange={(e) => setColors((cs) => cs.map((x, j) => (j === i ? e.target.value : x)))}
              className="sr-only"
            />
          </label>
        ))}
        {colors.length < 4 && (
          <button
            type="button"
            aria-label="Ajouter une couleur"
            onClick={() => setColors((cs) => [...cs, '#FF5A1F'])}
            className="text-muted-2 flex h-14 w-14 items-center justify-center rounded-full border-2 border-dashed border-[#D5CBC0] text-2xl"
          >
            +
          </button>
        )}
      </div>
      <div className="mt-1 text-base font-bold">Aperçu</div>
      <div className="relative w-[150px]">
        <Thumb size="sm" tone={0} who="aperçu" caption="Nouveauté !" />
        <div
          className="absolute inset-x-0 bottom-0 flex h-7 items-center justify-center gap-1.5 rounded-b-[14px] text-[10px] font-extrabold"
          style={{ background: colors[0], color: colors[1] }}
        >
          {logo && <img src={logo.url} alt="" className="h-4 w-4 object-contain" />}
          {brandName}
        </div>
      </div>
    </>
  );
}

function CreditsTab({ summary }: { summary: CreditSummary }) {
  const [recharge, setRecharge] = useState(false);
  const [change, setChange] = useState(false);
  const [payItem, setPayItem] = useState<PurchaseItemId | null>(null);
  const history = useApi<{ items: PaymentRow[] }>('/api/payments', { staleTime: 15_000 });
  const payments = history.data?.items ?? [];
  const planId: PlanId | null = summary.plan?.id ?? null;
  const plan = planId ? (PLANS.find((p) => p.id === planId) ?? null) : null;
  const c = summary.credits;
  return (
    <>
      <div className="bg-ink text-cream-2 flex flex-col gap-3 rounded-3xl p-5">
        <div className="flex items-center justify-between">
          <span className="text-lg font-extrabold">{plan ? plan.name : 'Aucune offre active'}</span>
          {plan && (
            <span className="text-cream-2/70 text-sm">{fcfa(plan.priceFcfa)} FCFA / mois</span>
          )}
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="font-display text-[52px] leading-[.9] font-extrabold">{c.total}</span>
          <span className="text-cream-2/60 font-bold">
            {plan ? `/ ${plan.credits} crédits` : `crédit${c.total > 1 ? 's' : ''}`}
          </span>
        </div>
        <div className="text-cream-2/70 text-[13px] leading-[1.45]">
          {plan && summary.plan
            ? `Renouvellement le ${frDate(summary.plan.periodEnd, true)} · ${
                plan.id === 'pro' ? 'crédits reportés (max 12)' : 'crédits non reportés'
              }`
            : 'Tes crédits rechargés restent utilisables, avec les règles du Mini.'}
          {(c.carry > 0 || c.recharge > 0) && (
            <>
              <br />
              {[
                c.plan > 0 && `${c.plan} de l’offre`,
                c.carry > 0 && `${c.carry} reporté${c.carry > 1 ? 's' : ''}`,
                c.recharge > 0 &&
                  `${c.recharge} rechargé${c.recharge > 1 ? 's' : ''} (sans limite)`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setRecharge(true)}
            className="bg-mango text-ink flex h-[46px] items-center justify-center rounded-full text-[15px] font-extrabold"
          >
            Recharger
          </button>
          <button
            type="button"
            onClick={() => (planId ? setPayItem(planId) : setChange(true))}
            className="flex h-[46px] items-center justify-center rounded-full text-[15px] font-bold shadow-[inset_0_0_0_1.5px_rgba(255,244,234,.5)]"
          >
            {plan ? 'Renouveler' : 'Choisir une offre'}
          </button>
        </div>
      </div>
      <button
        type="button"
        onClick={() => setChange(true)}
        className="flex h-[52px] items-center justify-between rounded-2xl bg-white px-4 text-[15px] font-bold"
      >
        <span>Changer d’offre</span>
        <span className="text-muted-2">›</span>
      </button>
      <div className="mt-1.5 text-base font-extrabold">Historique des paiements</div>
      <div className="overflow-hidden rounded-[18px] bg-white">
        {payments.length === 0 && (
          <p className="text-muted px-4 py-4 text-sm">
            {history.loading ? 'Chargement…' : 'Aucun paiement pour l’instant.'}
          </p>
        )}
        {payments.map((p, i) => (
          <div
            key={p.id}
            className={`flex items-center gap-3 px-4 py-3 ${i ? 'border-sand border-t' : ''}`}
          >
            <div className="flex flex-1 flex-col gap-0.5">
              <span className="text-sm font-bold">{p.label}</span>
              <span className="text-muted-2 text-xs">{frDate(p.createdAt)}</span>
            </div>
            <div className="flex flex-col items-end gap-0.5">
              <span className="text-sm font-extrabold">
                {fcfa(p.amount)} {p.currency === 'XOF' ? 'FCFA' : p.currency}
              </span>
              <span className={`text-[11px] font-bold ${PAY_STATUS[p.status].c}`}>
                {PAY_STATUS[p.status].l}
              </span>
            </div>
          </div>
        ))}
      </div>

      <Sheet open={recharge} onClose={() => setRecharge(false)}>
        <h2 className="font-display text-[28px] leading-[1.05] font-extrabold tracking-[-0.02em]">
          Recharger
        </h2>
        <p className="text-ink-soft text-[15px]">
          1 crédit = 1 vidéo. Tes crédits rechargés n’expirent pas.
        </p>
        <RechargeChoices from="compte" />
      </Sheet>

      <Sheet open={change} onClose={() => setChange(false)}>
        <h2 className="font-display text-[28px] leading-[1.05] font-extrabold tracking-[-0.02em]">
          Changer d’offre
        </h2>
        {PLANS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              setChange(false);
              setPayItem(p.id);
            }}
            className="flex items-center justify-between rounded-2xl px-4 py-3.5 text-left"
            style={{
              boxShadow:
                p.id === planId ? 'inset 0 0 0 2.5px #FF5A1F' : 'inset 0 0 0 1.5px #F0E4D7',
            }}
          >
            <span className="flex flex-col gap-0.5">
              <span className="text-base font-bold">
                {p.name} {p.id === planId && <span className="text-muted text-xs">· actuelle</span>}
              </span>
              <span className="text-muted text-[13px]">{p.credits} vidéos / mois</span>
            </span>
            <span className="text-base font-extrabold">{fcfa(p.priceFcfa)} FCFA</span>
          </button>
        ))}
      </Sheet>

      <PaySheet item={payItem} from="compte" onClose={() => setPayItem(null)} />
    </>
  );
}

function SettingsTab() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const [name, setName] = useState(user ? firstNameFromEmail(user.email) : '');
  const [pwOpen, setPwOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api('/api/auth/change-password', {
        method: 'PUT',
        body: { currentPassword: current, newPassword: next },
      });
      setPwOpen(false);
      setCurrent('');
      setNext('');
      toast('Mot de passe changé.');
    } catch (error) {
      setErr(frMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-bold">Nom</span>
        <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
      </label>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-bold">E-mail</span>
        <div className="border-line-2 text-ink-soft flex h-[54px] items-center rounded-[14px] border-[1.5px] bg-white px-4 text-base">
          {user?.email}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-bold">Mot de passe</span>
        <div className="border-line-2 flex h-[54px] items-center justify-between rounded-[14px] border-[1.5px] bg-white px-4 text-base">
          <span>••••••••</span>
          <button
            type="button"
            onClick={() => setPwOpen(true)}
            className="text-brand-dark text-sm font-bold"
          >
            Modifier
          </button>
        </div>
      </div>
      <button
        type="button"
        onClick={() => toast('Enregistré.')}
        className="bg-ink mt-2 flex h-14 items-center justify-center rounded-full text-base font-bold text-white"
      >
        Enregistrer
      </button>
      <button
        type="button"
        onClick={async () => {
          await logout();
          router.push('/');
        }}
        className="mt-auto flex h-12 items-center justify-center text-[15px] font-bold text-[#C42A1F]"
      >
        Se déconnecter
      </button>

      <Sheet open={pwOpen} onClose={() => setPwOpen(false)}>
        <form onSubmit={changePassword} className="flex flex-col gap-3.5">
          <h2 className="font-display text-[28px] leading-[1.05] font-extrabold tracking-[-0.02em]">
            Nouveau mot de passe
          </h2>
          {err && (
            <div className="bg-fail-soft text-fail-ink rounded-xl px-3.5 py-3 text-sm font-semibold">
              {err}
            </div>
          )}
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-bold">Mot de passe actuel</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              className={inputCls}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-bold">Nouveau mot de passe</span>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="8 caractères minimum"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              className={inputCls}
            />
          </label>
          <button type="submit" disabled={busy} className={btnPrimary}>
            {busy ? 'Un instant…' : 'Changer mon mot de passe'}
          </button>
        </form>
      </Sheet>
    </>
  );
}

export function Account() {
  const params = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const raw = params.get('onglet');
  const tab: Tab = TABS.some((t) => t.k === raw) ? (raw as Tab) : 'double';
  const { summary } = useCredits();
  const name = user ? firstNameFromEmail(user.email) : '';

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-100px)] w-full max-w-[640px] flex-col lg:min-h-screen lg:py-5">
      <h1 className="font-display px-5 pt-4 text-[32px] font-extrabold tracking-[-0.02em]">
        Mon compte
      </h1>
      <div className="flex flex-none gap-2 overflow-x-auto px-5 py-3.5">
        {TABS.map((t) => (
          <button
            key={t.k}
            type="button"
            onClick={() => router.replace(`/compte?onglet=${t.k}`, { scroll: false })}
            className={`flex h-10 flex-none items-center rounded-full px-3.5 text-sm font-bold ${
              tab === t.k
                ? 'bg-ink text-white'
                : 'text-ink bg-white shadow-[inset_0_0_0_1.5px_#E5DCD2]'
            }`}
          >
            {t.l}
          </button>
        ))}
      </div>
      <div className="flex flex-1 flex-col gap-3.5 px-5 pb-5">
        {tab === 'double' && <DoubleTab name={name} />}
        {tab === 'marque' && summary && <BrandTab summary={summary} />}
        {tab === 'credits' && summary && <CreditsTab summary={summary} />}
        {tab === 'parametres' && <SettingsTab />}
      </div>
    </div>
  );
}
