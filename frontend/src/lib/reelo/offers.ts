// Single source of truth for Reelo's offers (see
// docs/superpowers/specs/2026-10-07-reelo-offres-design.md). UI copy only —
// server-side enforcement will read the same ids once credits ship.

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
