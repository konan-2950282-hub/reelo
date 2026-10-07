// DEMO DATA — stands in for the credits / videos / notifications APIs that
// don't exist yet. Every page reads from here so swapping to real endpoints
// later is a single-file change per resource.
import type { ThumbStatus } from '@/components/reelo/Thumb';
import type { PlanId } from './offers';

export interface DemoVideo {
  id: string;
  title: string;
  type: string;
  tone: number;
  caption: string;
  status: Exclude<ThumbStatus, ''>;
  dur: string;
  createdAt: string;
}

export const DEMO_ACCOUNT = {
  planId: 'createur' as PlanId,
  credits: 4,
  creditsTotal: 6,
  rechargeCredits: 0,
  renewsOn: '7 nov.',
  subtitlesUsed: 7,
  subtitlesQuota: 10,
  doubleActive: true,
};

export const DEMO_VIDEOS: DemoVideo[] = [
  {
    id: 'v1',
    title: 'Sac en wax',
    type: 'Pub produit',
    tone: 1,
    caption: 'Nouveau sac en wax',
    status: 'ready',
    dur: '0:24',
    createdAt: 'aujourd’hui',
  },
  {
    id: 'v2',
    title: 'Astuce tresses',
    type: 'Astuce',
    tone: 3,
    caption: '',
    status: 'processing',
    dur: '',
    createdAt: 'aujourd’hui',
  },
  {
    id: 'v3',
    title: 'Ouverture samedi',
    type: 'Annonce',
    tone: 4,
    caption: '',
    status: 'failed',
    dur: '',
    createdAt: 'lun.',
  },
  {
    id: 'v4',
    title: 'Avis cliente',
    type: 'Témoignage',
    tone: 5,
    caption: 'Merci Fatou !',
    status: 'ready',
    dur: '0:41',
    createdAt: 'sam.',
  },
  {
    id: 'v5',
    title: 'Présentation',
    type: 'Présentation',
    tone: 2,
    caption: 'Moi c’est Aminata',
    status: 'ready',
    dur: '0:30',
    createdAt: '2 oct.',
  },
];

export const DEMO_NOTIFS = [
  { t: 'Ta vidéo « Sac en wax » est prête', when: 'il y a 5 min', c: '#1F9D55' },
  { t: 'Ton offre expire dans 3 jours', when: 'hier', c: '#E59A00' },
  { t: 'La vidéo « Ouverture samedi » a échoué. Crédit rendu.', when: 'lun.', c: '#E5372B' },
];

/** "aminata.k@gmail.com" → "Aminata" */
export function firstNameFromEmail(email: string): string {
  const raw = email.split('@')[0]?.split(/[._-]/)[0] ?? '';
  return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : '';
}
