'use client';

// Page 8 — Admin (design 8.1 stats, 8.2 clients, 8.3 vidéos, 8.4 paiements).
// Access is gated by the real /api/admin/me probe. Clients + credits are
// real; stats, videos and payments are demo data until those features ship.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';
import { Logo } from './Logo';
import { Thumb } from './Thumb';
import { PLANS, type PlanId } from '@/lib/reelo/offers';
import { frDate, type CreditSummary } from '@/lib/reelo/useCredits';

type Tab = 'stats' | 'clients' | 'videos' | 'paiements';
const NAV: { k: Tab; l: string }[] = [
  { k: 'stats', l: 'Statistiques' },
  { k: 'clients', l: 'Clients' },
  { k: 'videos', l: 'Vidéos' },
  { k: 'paiements', l: 'Paiements' },
];

const ST = {
  ok: ['Actif', '#E3F5EA', '#14703C'],
  sus: ['Suspendu', '#FDE8E6', '#C42A1F'],
  exp: ['Expiré', '#F5EEE6', '#6B645C'],
} as const;
const PS = {
  ok: ['Réussi', '#E3F5EA', '#14703C'],
  ko: ['Échoué', '#FDE8E6', '#C42A1F'],
  wait: ['En attente', '#FFF0C7', '#8A5A00'],
} as const;

const REV = [38, 44, 41, 52, 58, 55, 63, 70, 66, 78, 84, 92];
const COST = [14, 16, 15, 19, 21, 20, 22, 25, 24, 27, 29, 31];
const MONTHS = [
  'nov',
  'déc',
  'jan',
  'fév',
  'mar',
  'avr',
  'mai',
  'juin',
  'juil',
  'août',
  'sept',
  'oct',
];

const KPIS = [
  {
    l: 'Revenus',
    v: '6,4 M FCFA',
    d: '+12 % vs mois dernier',
    cls: 'bg-ink text-cream-2',
    dc: '#7FE0A6',
  },
  { l: 'Coûts API', v: '2,1 M FCFA', d: '+9 %', cls: 'bg-white text-ink', dc: '#C42A1F' },
  { l: 'Bénéfice', v: '4,3 M FCFA', d: '+14 %', cls: 'bg-brand text-white', dc: '#fff' },
  { l: 'Vidéos créées', v: '3 942', d: '+18 %', cls: 'bg-white text-ink', dc: '#14703C' },
  { l: 'Clients actifs', v: '412', d: '+31 ce mois', cls: 'bg-white text-ink', dc: '#14703C' },
];

const VIDEO_FILTERS = [
  { l: 'Toutes', n: '3 942' },
  { l: 'Prêtes', n: '3 790' },
  { l: 'En cours', n: '24' },
  { l: 'Échec', n: '128' },
];

const FAILS: [string, string, string, string, string, number][] = [
  ['Ouverture samedi', 'Aminata Koné', 'Annonce', 'face_not_detected', '7 oct. 10:12', 4],
  ['Promo pagnes', 'Fatou Sow', 'Pub produit', 'tts_timeout', '7 oct. 09:48', 1],
  ['Mes services', 'Koffi Yao', 'Présentation', 'render_error', '6 oct. 22:03', 2],
  ['Astuce cheveux', 'Mariam Bamba', 'Astuce', 'tts_timeout', '6 oct. 18:40', 3],
  ['Avis client', 'Cheikh Fall', 'Témoignage', 'lipsync_failed', '6 oct. 14:15', 5],
  ['Soldes', 'Adjoua Kouassi', 'Pub produit', 'render_error', '5 oct. 20:31', 0],
  ['Nouveau menu', 'Ibrahim Traoré', 'Annonce', 'face_not_detected', '5 oct. 11:02', 2],
];

const TXS: [string, string, string, string, string, keyof typeof PS][] = [
  ['WV-88213', 'Aminata Koné', 'Offre Créateur', 'Wave', '10 000 FCFA', 'ok'],
  ['OM-55102', 'Moussa Diop', 'Offre Pro', 'Orange Money', '18 000 FCFA', 'ok'],
  ['MT-20981', 'Fatou Sow', 'Recharge 1 crédit', 'MTN MoMo', '2 000 FCFA', 'ko'],
  ['WV-88207', 'Koffi Yao', 'Recharge 3 crédits', 'Wave', '5 300 FCFA', 'wait'],
  ['OM-55099', 'Awa Ndiaye', 'Offre Mini', 'Orange Money', '5 500 FCFA', 'ok'],
  ['WV-88199', 'Ibrahim Traoré', 'Offre Pro', 'Wave', '18 000 FCFA', 'ok'],
  ['MT-20977', 'Cheikh Fall', 'Offre Mini', 'MTN MoMo', '5 500 FCFA', 'ko'],
  ['WV-88190', 'Adjoua Kouassi', 'Recharge 1 crédit', 'Wave', '2 000 FCFA', 'ok'],
  ['OM-55090', 'Mariam Bamba', 'Offre Créateur', 'Orange Money', '10 000 FCFA', 'ok'],
  ['WV-88185', 'Fatou Sow', 'Offre Mini', 'Wave', '5 500 FCFA', 'ok'],
];

const h1 = 'font-display text-[36px] font-extrabold tracking-[-0.02em]';
const th = 'text-muted-2 text-xs font-bold tracking-[.04em] uppercase';

function Pill({ s }: { s: readonly [string, string, string] }) {
  return (
    <span
      className="rounded-full px-2.5 py-1 text-xs font-extrabold whitespace-nowrap"
      style={{ background: s[1], color: s[2] }}
    >
      {s[0]}
    </span>
  );
}

function Stats() {
  const [range, setRange] = useState(1);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={h1}>Statistiques</h1>
        <div className="flex gap-1.5 rounded-full bg-white p-1">
          {['7 jours', '30 jours', '12 mois'].map((r, i) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(i)}
              className={`flex h-9 items-center rounded-full px-3.5 text-sm ${
                range === i ? 'bg-ink font-bold text-white' : 'text-muted font-semibold'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-5">
        {KPIS.map((k) => (
          <div key={k.l} className={`flex flex-col gap-2 rounded-[20px] p-[18px] ${k.cls}`}>
            <span className="text-[13px] font-semibold opacity-75">{k.l}</span>
            <span className="font-display text-[28px] leading-none font-extrabold tracking-[-0.02em]">
              {k.v}
            </span>
            <span className="text-xs font-bold" style={{ color: k.dc }}>
              {k.d}
            </span>
          </div>
        ))}
      </div>
      <div className="grid gap-3.5 xl:grid-cols-[1.6fr_1fr]">
        <div className="flex min-h-[340px] flex-col gap-4 rounded-[20px] bg-white p-[22px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[17px] font-extrabold">Revenus et coûts API</span>
            <span className="flex gap-3.5 text-[13px] font-semibold">
              <span className="flex items-center gap-1.5">
                <span className="bg-brand h-2.5 w-2.5 rounded-[3px]" />
                Revenus
              </span>
              <span className="flex items-center gap-1.5">
                <span className="bg-ink h-2.5 w-2.5 rounded-[3px]" />
                Coûts API
              </span>
            </span>
          </div>
          <div className="border-line flex flex-1 items-end gap-2.5 border-b pb-1">
            {REV.map((r, i) => (
              <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                <div className="flex h-full w-full items-end gap-[3px]">
                  <div
                    className="bg-brand flex-1 rounded-t-md"
                    style={{ height: `${r}%` }}
                    title={`Revenus ${MONTHS[i]}`}
                  />
                  <div
                    className="bg-ink flex-1 rounded-t-md"
                    style={{ height: `${COST[i]}%` }}
                    title={`Coûts ${MONTHS[i]}`}
                  />
                </div>
                <span className="text-muted-2 font-mono text-[10px]">{MONTHS[i]}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-3.5 rounded-[20px] bg-white p-[22px]">
            <span className="text-[17px] font-extrabold">Clients par offre</span>
            {[
              { l: 'Mini', n: '168', w: '41%', c: '#FFC23D' },
              { l: 'Créateur', n: '187', w: '45%', c: '#FF5A1F' },
              { l: 'Pro', n: '57', w: '14%', c: '#1A1714' },
            ].map((s) => (
              <div key={s.l} className="flex flex-col gap-1.5">
                <div className="flex justify-between text-sm">
                  <span className="font-bold">{s.l}</span>
                  <span className="text-muted">{s.n}</span>
                </div>
                <div className="bg-sand h-2.5 rounded-full">
                  <div className="h-full rounded-full" style={{ width: s.w, background: s.c }} />
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-2.5 rounded-[20px] bg-white p-[22px]">
            <span className="text-[17px] font-extrabold">Paiements par opérateur</span>
            {[
              ['Wave', '52 %'],
              ['Orange Money', '33 %'],
              ['MTN MoMo', '15 %'],
            ].map(([l, v]) => (
              <div key={l} className="border-sand flex justify-between border-t py-1.5 text-sm">
                <span className="font-bold">{l}</span>
                <span>{v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

interface AdminUser {
  id: string;
  email: string;
  name: string | null;
  role: string;
  status: string;
  createdAt: string;
}

interface LedgerRow {
  id: string;
  delta: number;
  bucket: string;
  reason: string;
  note: string | null;
  createdAt: string;
}

const REASON_FR: Record<string, string> = {
  PLAN_GRANT: 'Offre',
  CARRYOVER: 'Report',
  RECHARGE: 'Recharge',
  SPEND: 'Vidéo',
  REFUND: 'Crédit rendu',
  EXPIRE: 'Expiré',
  ADMIN_ADJUST: 'Ajout admin',
};

const fieldCls =
  'h-12 w-full rounded-[14px] bg-white px-4 text-[15px] shadow-[inset_0_0_0_1.5px_#E5DCD2] outline-none';

function Clients() {
  const { toast } = useToast();
  const [q, setQ] = useState('');
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ summary: CreditSummary; ledger: LedgerRow[] } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [credits, setCredits] = useState('1');
  const [planId, setPlanId] = useState<PlanId>('createur');
  const [reason, setReason] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      api<{ items: AdminUser[] }>(`/api/admin/users?limit=50&q=${encodeURIComponent(q)}`)
        .then((r) => {
          setUsers(r.items);
          setSelId((cur) => cur ?? r.items[0]?.id ?? null);
        })
        .catch(() => setUsers([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (!selId) return;
    setDetail(null);
    api<{ summary: CreditSummary; ledger: LedgerRow[] }>(`/api/admin/users/${selId}/credits`)
      .then(setDetail)
      .catch(() => toast('Impossible de charger ce client.', 'error'));
  }, [selId, toast]);

  const sel = users?.find((u) => u.id === selId) ?? null;

  async function adjust(body: Record<string, unknown>, ok: string) {
    if (!selId) return;
    if (!reason.trim()) {
      toast('Indique une raison (elle est enregistrée dans le journal).', 'error');
      return;
    }
    setBusy(true);
    try {
      await api(`/api/admin/users/${selId}/credits`, {
        method: 'POST',
        body: { ...body, reason: reason.trim() },
      });
      const d = await api<{ summary: CreditSummary; ledger: LedgerRow[] }>(
        `/api/admin/users/${selId}/credits`,
      );
      setDetail(d);
      setReason('');
      toast(ok);
    } catch {
      toast('Action refusée. Vérifie les valeurs.', 'error');
    } finally {
      setBusy(false);
    }
  }

  const s = detail?.summary;
  return (
    <div className="grid gap-6 2xl:grid-cols-[1fr_420px]">
      <div className="flex min-w-0 flex-col gap-5">
        <h1 className={h1}>
          Clients <span className="text-muted-2 text-2xl">{users?.length ?? ''}</span>
        </h1>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rechercher un nom ou un e-mail…"
          className={fieldCls}
        />
        <div className="overflow-x-auto rounded-[18px] bg-white">
          <div className="min-w-[560px]">
            <div className={`grid grid-cols-[2.2fr_1fr_1fr_1fr] px-[18px] py-3 ${th}`}>
              <div>Client</div>
              <div>Rôle</div>
              <div>Inscrit le</div>
              <div>Statut</div>
            </div>
            {users === null && <div className="text-muted px-[18px] py-6 text-sm">Chargement…</div>}
            {users?.length === 0 && (
              <div className="text-muted px-[18px] py-6 text-sm">Aucun client trouvé.</div>
            )}
            {users?.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => setSelId(u.id)}
                className={`border-sand grid w-full grid-cols-[2.2fr_1fr_1fr_1fr] items-center border-t px-[18px] py-3 text-left text-sm ${
                  selId === u.id ? 'bg-cream-2' : ''
                }`}
              >
                <span className="flex min-w-0 flex-col gap-px">
                  <span className="truncate font-bold">{u.name ?? u.email.split('@')[0]}</span>
                  <span className="text-muted-2 truncate text-xs">{u.email}</span>
                </span>
                <span className="font-semibold">{u.role}</span>
                <span>{frDate(u.createdAt, true)}</span>
                <span>
                  <Pill s={u.status === 'SUSPENDED' ? ST.sus : ST.ok} />
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <aside className="flex flex-col gap-[18px] rounded-[20px] bg-white p-7">
        {!sel ? (
          <p className="text-muted text-sm">Choisis un client.</p>
        ) : (
          <>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-xl font-extrabold">
                {sel.name ?? sel.email.split('@')[0]}
              </span>
              <span className="text-muted truncate text-[13px]">{sel.email}</span>
            </div>
            {!s ? (
              <p className="text-muted text-sm">Chargement…</p>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    ['Offre', s.plan ? (PLANS.find((p) => p.id === s.plan?.id)?.name ?? '—') : '—'],
                    ['Crédits', String(s.credits.total)],
                    ['Fin', s.plan ? frDate(s.plan.periodEnd) : '—'],
                  ].map(([k, v]) => (
                    <div key={k} className="bg-cream flex flex-col gap-1 rounded-[14px] p-3">
                      <span className="text-muted text-xs">{k}</span>
                      <span className="font-extrabold">{v}</span>
                    </div>
                  ))}
                </div>
                <p className="text-muted text-[13px]">
                  Offre {s.credits.plan} · reportés {s.credits.carry} · rechargés{' '}
                  {s.credits.recharge}
                </p>

                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-bold">Raison (obligatoire, gardée au journal)</span>
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Ex. : test, geste commercial…"
                    className={fieldCls}
                  />
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={-500}
                    max={500}
                    value={credits}
                    onChange={(e) => setCredits(e.target.value)}
                    aria-label="Nombre de crédits"
                    className={`${fieldCls} w-24 flex-none`}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      const n = Number.parseInt(credits, 10);
                      if (!Number.isInteger(n) || n === 0) {
                        toast('Entre un nombre de crédits (ex. 3 ou -1).', 'error');
                        return;
                      }
                      void adjust(
                        { action: 'recharge', credits: n },
                        n > 0 ? `${n} crédit(s) ajouté(s).` : `${-n} crédit(s) retiré(s).`,
                      );
                    }}
                    className="flex h-12 flex-1 items-center justify-center rounded-full text-[15px] font-bold shadow-[inset_0_0_0_2px_#1A1714] disabled:opacity-40"
                  >
                    Ajouter des crédits
                  </button>
                </div>
                <div className="flex gap-2">
                  <select
                    value={planId}
                    onChange={(e) => setPlanId(e.target.value as PlanId)}
                    aria-label="Offre"
                    className={`${fieldCls} w-32 flex-none`}
                  >
                    {PLANS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void adjust({ action: 'plan', planId }, 'Offre activée pour 30 jours.')
                    }
                    className="bg-ink flex h-12 flex-1 items-center justify-center rounded-full text-[15px] font-bold text-white disabled:opacity-40"
                  >
                    Donner l’offre (30 j)
                  </button>
                </div>

                <span className="text-[15px] font-extrabold">Historique des crédits</span>
                <div className="flex max-h-[260px] flex-col overflow-y-auto">
                  {detail.ledger.length === 0 && (
                    <span className="text-muted text-sm">Aucun mouvement.</span>
                  )}
                  {detail.ledger.map((l) => (
                    <div
                      key={l.id}
                      className="border-sand flex items-center justify-between border-t py-2 text-sm"
                    >
                      <span className="flex flex-col">
                        <span className="font-semibold">
                          {REASON_FR[l.reason] ?? l.reason}
                          {l.note ? ` · ${l.note}` : ''}
                        </span>
                        <span className="text-muted-2 text-xs">{frDate(l.createdAt, true)}</span>
                      </span>
                      <span
                        className={`font-extrabold ${l.delta > 0 ? 'text-ready' : 'text-[#C42A1F]'}`}
                      >
                        {l.delta > 0 ? `+${l.delta}` : l.delta}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </aside>
    </div>
  );
}

function AdminVideos() {
  const { toast } = useToast();
  const [f, setF] = useState(3);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={h1}>Vidéos</h1>
        <div className="flex flex-wrap gap-2">
          {VIDEO_FILTERS.map((v, i) => (
            <button
              key={v.l}
              type="button"
              onClick={() => setF(i)}
              className={`flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-bold ${
                f === i
                  ? i === 3
                    ? 'bg-fail text-white'
                    : 'bg-ink text-white'
                  : 'text-ink bg-white shadow-[inset_0_0_0_1.5px_#E5DCD2]'
              }`}
            >
              {v.l}
              <span className="opacity-60">{v.n}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto rounded-[18px] bg-white">
        <div className="min-w-[900px]">
          <div
            className={`grid grid-cols-[60px_2fr_1.4fr_1fr_2fr_1fr_120px] gap-3 px-[18px] py-3 ${th}`}
          >
            <div />
            <div>Vidéo</div>
            <div>Client</div>
            <div>Modèle</div>
            <div>Erreur</div>
            <div>Date</div>
            <div />
          </div>
          {FAILS.map(([t, c, m, err, d, tone]) => (
            <div
              key={t}
              className="border-sand grid grid-cols-[60px_2fr_1.4fr_1fr_2fr_1fr_120px] items-center gap-3 border-t px-[18px] py-2.5 text-sm"
            >
              <div className="w-10">
                <Thumb size="sm" tone={tone} who="" status="failed" />
              </div>
              <span className="font-bold">{t}</span>
              <span>{c}</span>
              <span>{m}</span>
              <span className="font-mono text-xs text-[#C42A1F]">{err}</span>
              <span className="text-muted">{d}</span>
              <button
                type="button"
                onClick={() => toast(`Relance de « ${t} » : bientôt.`, 'info')}
                className="flex h-9 items-center justify-center rounded-full text-[13px] font-bold shadow-[inset_0_0_0_1.5px_#1A1714]"
              >
                Relancer
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Payments() {
  return (
    <div className="flex flex-col gap-5">
      <h1 className={h1}>Paiements</h1>
      <div className="grid grid-cols-3 gap-3.5">
        {[
          ['Réussis (30 j)', '1 284', ''],
          ['En attente', '17', ''],
          ['Échoués', '96', 'text-[#C42A1F]'],
        ].map(([l, v, c]) => (
          <div key={l} className="flex flex-col gap-1.5 rounded-[18px] bg-white p-[18px]">
            <span className="text-muted text-[13px] font-semibold">{l}</span>
            <span className={`font-display text-[28px] font-extrabold ${c}`}>{v}</span>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto rounded-[18px] bg-white">
        <div className="min-w-[820px]">
          <div
            className={`grid grid-cols-[1.4fr_1.6fr_1.4fr_1.2fr_1.2fr_1fr] gap-3 px-[18px] py-3 ${th}`}
          >
            <div>Référence</div>
            <div>Client</div>
            <div>Objet</div>
            <div>Opérateur</div>
            <div>Montant</div>
            <div>Statut</div>
          </div>
          {TXS.map(([ref, c, o, op, a, s]) => (
            <div
              key={ref}
              className="border-sand grid grid-cols-[1.4fr_1.6fr_1.4fr_1.2fr_1.2fr_1fr] items-center gap-3 border-t px-[18px] py-[13px] text-sm"
            >
              <span className="text-muted font-mono text-xs">{ref}</span>
              <span className="font-bold">{c}</span>
              <span>{o}</span>
              <span>{op}</span>
              <span className="font-extrabold">{a}</span>
              <span>
                <Pill s={PS[s]} />
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Admin() {
  const params = useSearchParams();
  const router = useRouter();
  const raw = params.get('onglet');
  const tab: Tab = NAV.some((n) => n.k === raw) ? (raw as Tab) : 'stats';
  const [access, setAccess] = useState<'loading' | 'ok' | 'denied'>('loading');

  useEffect(() => {
    api('/api/admin/me')
      .then(() => setAccess('ok'))
      .catch(() => setAccess('denied'));
  }, []);

  if (access === 'loading') return <div className="bg-cream min-h-screen" />;
  if (access === 'denied')
    return (
      <div className="bg-cream flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="font-display text-[32px] font-extrabold">Accès réservé</h1>
        <p className="text-ink-soft max-w-[380px]">
          Cette page est réservée aux administrateurs de Reelo.
        </p>
        <Link href="/app" className="text-brand-dark font-bold">
          Retour à l’accueil
        </Link>
      </div>
    );

  return (
    <div className="bg-cream min-h-screen lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="bg-ink text-cream-2 flex flex-col gap-4 px-[18px] py-5 lg:sticky lg:top-0 lg:h-screen lg:gap-7 lg:py-7">
        <div className="flex items-center gap-2">
          <Logo size={30} dark />
          <span className="bg-brand rounded-md px-1.5 py-[3px] font-mono text-[10px] text-white">
            ADMIN
          </span>
        </div>
        <nav className="flex gap-1 overflow-x-auto lg:flex-col">
          {NAV.map((n) => (
            <button
              key={n.k}
              type="button"
              onClick={() => router.replace(`/admin?onglet=${n.k}`, { scroll: false })}
              className={`flex h-11 flex-none items-center rounded-xl px-3.5 text-[15px] font-bold ${
                tab === n.k ? 'bg-brand text-white' : 'text-cream-2/70 hover:text-cream-2'
              }`}
            >
              {n.l}
            </button>
          ))}
        </nav>
      </aside>
      <main className="min-w-0 px-5 py-7 lg:px-11 lg:py-9">
        {tab === 'stats' && <Stats />}
        {tab === 'clients' && <Clients />}
        {tab === 'videos' && <AdminVideos />}
        {tab === 'paiements' && <Payments />}
      </main>
    </div>
  );
}
