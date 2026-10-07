// Single source of truth for Reelo's offers (see
// docs/superpowers/specs/2026-10-07-reelo-offres-design.md). Imported by both
// the UI and the server (credits/limits enforcement) — keep it dependency-free.

export type PlanId = 'mini' | 'createur' | 'pro';

export interface Plan {
  id: PlanId;
  name: string;
  priceFcfa: number;
  credits: number;
  hot: boolean;
  feats: string[];
}

export const PLANS: Plan[] = [
  {
    id: 'mini',
    name: 'Mini',
    priceFcfa: 5500,
    credits: 3,
    hot: false,
    feats: [
      'Vidéos jusqu’à 30 s',
      '2 modèles',
      'Script IA ou ton audio',
      'Petit logo « Fait avec Reelo »',
    ],
  },
  {
    id: 'createur',
    name: 'Créateur',
    priceFcfa: 10000,
    credits: 6,
    hot: true,
    feats: [
      'Vidéos jusqu’à 60 s',
      '5 modèles',
      '10 sous-titres auto / mois',
      'Ton logo et tes couleurs',
      '1 correction gratuite par vidéo',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    priceFcfa: 18000,
    credits: 12,
    hot: false,
    feats: [
      'Vidéos jusqu’à 90 s',
      'Sous-titres auto illimités',
      'Crédits non utilisés reportés',
      'Vidéo prête en priorité',
    ],
  },
];

export const RECHARGE_PRICE_FCFA = 2000;

export const PLAN_IDS: readonly PlanId[] = ['mini', 'createur', 'pro'];
export function isPlanId(v: unknown): v is PlanId {
  return typeof v === 'string' && (PLAN_IDS as readonly string[]).includes(v);
}

/** A pass lasts 30 days; mobile money can't auto-debit, so the user re-pays. */
export const PERIOD_DAYS = 30;

export type VideoModel = 'pub' | 'astuce' | 'annonce' | 'presentation' | 'temoignage';

export interface PlanRules {
  maxSeconds: number;
  models: readonly VideoModel[];
  /** null = unlimited for the user; enforced server-side with a hidden cap. */
  subtitlesPerMonth: number | null;
  branding: boolean;
  reeloWatermark: boolean;
  freeCorrectionsPerVideo: number;
  /** Max unused pass credits carried into the next pass on renewal (0 = none). */
  carryOverMax: number;
  priority: boolean;
}

const ALL_MODELS: readonly VideoModel[] = [
  'pub',
  'astuce',
  'annonce',
  'presentation',
  'temoignage',
];

export const PLAN_RULES: Record<PlanId, PlanRules> = {
  mini: {
    maxSeconds: 30,
    models: ['pub', 'astuce'],
    subtitlesPerMonth: 0,
    branding: false,
    reeloWatermark: true,
    freeCorrectionsPerVideo: 0,
    carryOverMax: 0,
    priority: false,
  },
  createur: {
    maxSeconds: 60,
    models: ALL_MODELS,
    subtitlesPerMonth: 10,
    branding: true,
    reeloWatermark: false,
    freeCorrectionsPerVideo: 1,
    carryOverMax: 0,
    priority: false,
  },
  pro: {
    maxSeconds: 90,
    models: ALL_MODELS,
    subtitlesPerMonth: null,
    branding: true,
    reeloWatermark: false,
    freeCorrectionsPerVideo: 1,
    carryOverMax: 12,
    priority: true,
  },
};

/** Hidden fair-use cap behind Pro's "illimité" sous-titres. */
export const SUBTITLES_FAIR_USE_CAP = 100;

/** Credit cost of one generation. */
export const VIDEO_COST = { classic: 1, product: 2 } as const;

export function planById(id: PlanId): Plan {
  const p = PLANS.find((x) => x.id === id);
  if (!p) throw new Error(`unknown plan ${id}`);
  return p;
}

export const COMPARISON_ROWS: [label: string, mini: string, createur: string, pro: string][] = [
  ['Vidéos avec ton double', '3', '6', '12'],
  ['Script écrit par l’IA', 'Oui', 'Oui', 'Oui'],
  ['Ton propre audio', 'Oui', 'Oui', 'Oui'],
  ['Durée max', '30 s', '60 s', '90 s'],
  ['Modèles de vidéo', '2', '5', '5'],
  ['Sous-titres auto', '—', '10 / mois', 'Illimité'],
  ['Logo « Fait avec Reelo »', 'Oui', '—', '—'],
  ['Ton logo et tes couleurs', '—', 'Oui', 'Oui'],
  ['Corrections gratuites', '0', '1 / vidéo', '1 / vidéo'],
  ['Crédits non utilisés', 'Perdus', 'Perdus', 'Reportés'],
  ['Vidéo en priorité', '—', '—', 'Oui'],
];

/** "5 500" — French thousands separator, no currency suffix. */
export function fcfa(amount: number): string {
  return amount.toLocaleString('fr-FR').replace(/\s/g, ' ');
}
