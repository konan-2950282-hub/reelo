// Demo plans for Remotion Studio previews and tests. No media URLs: avatar,
// product photo and client video fall back to placeholders.
import { spreadWords } from './captions';
import type { Brand, MontagePlan, Scene, SubtitlesPlan, TemplateId, Word } from './plan';
import { DEFAULT_BRAND } from './theme';

/** A client brand (Créateur / Pro): their colors instead of Reelo's. */
const CLIENT_BRAND: Brand = { primary: '#2E7D4F', accent: '#F2B33D' };

interface Beat {
  scene: Scene;
  /** What the voice says during this scene (drives the demo captions). */
  say: string;
}

function build(template: TemplateId, brand: Brand, watermark: boolean, beats: Beat[]): MontagePlan {
  const captions: Word[] = [];
  let t = 0;
  for (const { scene, say } of beats) {
    const end = t + scene.durationSec * 1000;
    captions.push(...spreadWords(say, t + 150, end - 250));
    t = end;
  }
  return { template, brand, watermark, captions, scenes: beats.map((b) => b.scene) };
}

export const DEMO_PLANS: Record<TemplateId, MontagePlan> = {
  // Mini: 30 s max, Reelo colors + badge.
  pub: build('pub', DEFAULT_BRAND, true, [
    {
      scene: { type: 'avatar', durationSec: 5 },
      say: 'Ta peau est sèche avec l’harmattan ? J’ai ce qu’il te faut.',
    },
    {
      scene: { type: 'product', durationSec: 6, name: 'Beurre de karité pur', price: '3 500 F' },
      say: 'Mon beurre de karité pur, fait main à Bouaké.',
    },
    {
      scene: {
        type: 'bullets',
        durationSec: 6,
        title: 'Pourquoi tu vas l’adorer',
        items: ['100 % naturel', 'Peau douce toute la journée', 'Pot de 250 g'],
      },
      say: 'Cent pour cent naturel, ta peau reste douce toute la journée.',
    },
    {
      scene: { type: 'avatar', durationSec: 4 },
      say: 'Écris-moi vite sur WhatsApp !',
    },
    {
      scene: {
        type: 'cta',
        durationSec: 3,
        text: 'Commande maintenant',
        contact: '07 00 00 00 00',
      },
      say: 'Livraison partout à Abidjan.',
    },
  ]),
  annonce: build('annonce', DEFAULT_BRAND, true, [
    {
      scene: { type: 'avatar', durationSec: 5 },
      say: 'Grande nouvelle pour tous mes clients !',
    },
    {
      scene: { type: 'title', durationSec: 5, text: 'Ouverture samedi à Cocody' },
      say: 'Ma boutique ouvre ce samedi à Cocody.',
    },
    {
      scene: {
        type: 'bullets',
        durationSec: 5,
        title: 'Ce qui t’attend',
        items: ['-20 % sur tout', 'Cadeau aux 50 premiers'],
      },
      say: 'Moins vingt pour cent sur tout et un cadeau pour les cinquante premiers.',
    },
    {
      scene: { type: 'avatar', durationSec: 5 },
      say: 'Je t’attends, viens avec tes amis !',
    },
  ]),
  // Créateur / Pro: the client's own colors, no badge.
  astuce: build('astuce', CLIENT_BRAND, false, [
    {
      scene: { type: 'avatar', durationSec: 5 },
      say: 'Trois astuces pour vendre plus sur WhatsApp.',
    },
    {
      scene: { type: 'title', durationSec: 4, text: '3 astuces pour vendre plus' },
      say: 'Note bien, ça marche vraiment.',
    },
    {
      scene: {
        type: 'bullets',
        durationSec: 10,
        title: 'Sur WhatsApp',
        items: ['Poste un statut chaque jour', 'Montre le prix', 'Réponds en moins d’une heure'],
      },
      say: 'Poste un statut chaque jour. Montre toujours le prix. Et réponds en moins d’une heure.',
    },
    {
      scene: { type: 'avatar', durationSec: 5 },
      say: 'Abonne-toi pour d’autres astuces !',
    },
    {
      scene: { type: 'cta', durationSec: 3, text: 'Abonne-toi' },
      say: 'À demain !',
    },
  ]),
  presentation: build('presentation', CLIENT_BRAND, false, [
    {
      scene: { type: 'avatar', durationSec: 6 },
      say: 'Bonjour, moi c’est Awa, couturière à Dakar depuis dix ans.',
    },
    {
      scene: {
        type: 'title',
        durationSec: 5,
        kicker: 'MON ATELIER',
        text: 'Des tenues sur mesure',
      },
      say: 'Je crée des tenues sur mesure pour toutes les occasions.',
    },
    {
      scene: {
        type: 'bullets',
        durationSec: 8,
        title: 'Ce que je fais',
        items: ['Mariages et baptêmes', 'Tenues de bureau', 'Retouches rapides'],
      },
      say: 'Mariages, baptêmes, tenues de bureau, et même les retouches rapides.',
    },
    {
      scene: { type: 'avatar', durationSec: 5 },
      say: 'Passe me voir ou écris-moi.',
    },
    {
      scene: { type: 'cta', durationSec: 4, text: 'Prends rendez-vous', contact: '77 000 00 00' },
      say: 'Je réponds vite.',
    },
  ]),
  temoignage: build('temoignage', CLIENT_BRAND, false, [
    {
      scene: { type: 'avatar', durationSec: 5 },
      say: 'Regardez ce que mes clientes disent de moi.',
    },
    {
      scene: {
        type: 'quote',
        durationSec: 7,
        quote: 'Ma robe était prête en 3 jours et elle tombe parfaitement !',
        author: 'Fatou, Dakar',
        stars: 5,
      },
      say: 'Ma robe était prête en trois jours et elle tombe parfaitement.',
    },
    {
      scene: {
        type: 'quote',
        durationSec: 6,
        quote: 'Travail propre, prix honnête.',
        author: 'Mariam, Thiès',
        stars: 5,
      },
      say: 'Travail propre, prix honnête.',
    },
    {
      scene: { type: 'avatar', durationSec: 4 },
      say: 'À toi maintenant !',
    },
    {
      scene: { type: 'cta', durationSec: 3, text: 'Commande ta tenue', contact: '77 000 00 00' },
      say: 'Écris-moi.',
    },
  ]),
};

const SUB_TEXT =
  'Salut tout le monde ! Aujourd’hui je vous montre comment je prépare mon attiéké maison. ' +
  'C’est simple, rapide, et tellement bon.';

export const DEMO_SUBTITLES: SubtitlesPlan = {
  durationSec: 10,
  brand: DEFAULT_BRAND,
  watermark: false,
  captions: spreadWords(SUB_TEXT, 300, 9500),
};
