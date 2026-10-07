'use client';

// Page 1 — Landing (design: "1 Landing.dc.html", mobile 390 + desktop 1440).
import { useState } from 'react';
import Link from 'next/link';
import { Logo } from './Logo';
import { Thumb } from './Thumb';
import { AuthSheet, type AuthMode } from './AuthSheet';
import { COMPARISON_ROWS, PLANS, fcfa } from '@/lib/reelo/offers';
import { useAuth } from '@/contexts/AuthContext';

const STEPS = [
  { n: '1', t: 'Ta photo + ta voix', d: 'Une photo de face et 30 s de ta voix. Une seule fois.' },
  { n: '2', t: 'Ton texte', d: 'Tu écris ton message, ou l’IA l’écrit pour toi.' },
  {
    n: '3',
    t: 'Ta vidéo prête',
    d: 'En quelques minutes, en vertical, prête pour TikTok, Insta et WhatsApp.',
  },
];

const EXAMPLES = [
  { type: 'Pub produit', who: 'vendeuse · wax', caption: '-20 % ce week-end !', tone: 1 },
  { type: 'Astuce', who: 'coiffeuse · Dakar', caption: '3 astuces pour tes tresses', tone: 3 },
  { type: 'Annonce', who: 'commerçant · Yopougon', caption: 'On ouvre samedi !', tone: 4 },
  { type: 'Présentation', who: 'créateur · Cocody', caption: 'Moi c’est Koffi', tone: 2 },
  { type: 'Témoignage', who: 'cliente · Thiès', caption: 'Livrée en 24 h, merci !', tone: 5 },
];

const TRUST = [
  {
    t: 'Ton identité vérifiée',
    d: 'Une phrase lue à voix haute et un court selfie vidéo. Personne ne peut se faire passer pour toi.',
  },
  {
    t: 'Ton double est à toi seul',
    d: 'Il ne sert qu’à tes vidéos. On ne le partage avec personne.',
  },
  {
    t: 'Tu le supprimes quand tu veux',
    d: 'Un bouton dans ton compte, et ton double est effacé.',
  },
];

const FAQS = [
  [
    'C’est quoi, mon « double » ?',
    'C’est une version vidéo de toi, créée à partir de ta photo et de ta voix. Il dit le texte que tu écris, avec ton visage et ta voix.',
  ],
  [
    'Combien de temps pour avoir ma vidéo ?',
    'Quelques minutes. On te prévient dès qu’elle est prête.',
  ],
  [
    'Comment je paie ?',
    'Avec Wave, Orange Money ou MTN Mobile Money. Pas besoin de carte bancaire.',
  ],
  [
    'Je peux utiliser ma vraie voix enregistrée ?',
    'Oui. Dans le Studio, choisis « Mon audio » pour enregistrer ou importer ton audio.',
  ],
  [
    'Et si je n’utilise pas tous mes crédits ?',
    'Sur Mini et Créateur, ils sont perdus à la fin du mois. Sur Pro, ils sont reportés.',
  ],
  [
    'Quelqu’un peut créer un double avec ma photo ?',
    'Non. On vérifie ton identité avec une phrase lue à voix haute et un court selfie vidéo.',
  ],
] as const;

const NAV = [
  { href: '#comment', label: 'Comment ça marche' },
  { href: '#exemples', label: 'Exemples' },
  { href: '#tarifs', label: 'Tarifs' },
  { href: '#faq', label: 'FAQ' },
];

const h2 =
  'font-display text-[34px] leading-none font-extrabold tracking-[-0.03em] lg:text-[60px] lg:tracking-[-0.035em]';

function PayBadges() {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      <span className="rounded-xl bg-[#DDF6FD] px-3.5 py-2.5 text-sm font-extrabold text-[#07657F]">
        Wave
      </span>
      <span className="bg-ink rounded-xl px-3.5 py-2.5 text-sm font-extrabold text-[#FF7900]">
        Orange Money
      </span>
      <span className="text-ink rounded-xl bg-[#FFCC00] px-3.5 py-2.5 text-sm font-extrabold">
        MTN MoMo
      </span>
    </div>
  );
}

export function Landing() {
  const { user } = useAuth();
  const [auth, setAuth] = useState<{ open: boolean; mode: AuthMode }>({
    open: false,
    mode: 'signup',
  });
  const [menu, setMenu] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const [faq, setFaq] = useState(0);

  const openAuth = (mode: AuthMode) => setAuth({ open: true, mode });
  // Visitors start with the free trial (their double speaking) before any paywall.
  const startCta = () => (window.location.href = user ? '/app' : '/essai');

  return (
    <div className="bg-cream min-h-screen">
      {/* Header */}
      <header className="relative flex h-16 items-center justify-between px-5 lg:h-[84px] lg:px-[72px]">
        <Link href="/" aria-label="Reelo, accueil">
          <span className="lg:hidden">
            <Logo size={30} />
          </span>
          <span className="hidden lg:inline">
            <Logo size={36} />
          </span>
        </Link>
        <nav className="hidden gap-9 text-base font-semibold lg:flex">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className="hover:text-brand">
              {n.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-4 lg:gap-3">
          {user ? (
            <Link
              href="/app"
              className="bg-ink hidden h-12 items-center rounded-full px-6 font-bold text-white lg:flex"
            >
              Mon espace
            </Link>
          ) : (
            <>
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="text-[15px] font-bold lg:h-12 lg:px-[22px] lg:text-base"
              >
                Connexion
              </button>
              <button
                type="button"
                onClick={() => openAuth('signup')}
                className="bg-ink hidden h-12 items-center rounded-full px-6 font-bold text-white lg:flex"
              >
                Créer mon double
              </button>
            </>
          )}
          <button
            type="button"
            aria-label="Menu"
            aria-expanded={menu}
            onClick={() => setMenu((m) => !m)}
            className="flex h-[18px] w-7 flex-col justify-between lg:hidden"
          >
            <span className="bg-ink h-[3px] rounded-sm" />
            <span className="bg-ink h-[3px] rounded-sm" />
            <span className="bg-ink h-[3px] rounded-sm" />
          </button>
        </div>
        {menu && (
          <div className="border-line absolute top-16 right-5 left-5 z-20 flex flex-col rounded-[20px] border bg-white p-2 shadow-lg lg:hidden">
            {NAV.map((n) => (
              <a
                key={n.href}
                href={n.href}
                onClick={() => setMenu(false)}
                className="hover:bg-cream rounded-xl px-4 py-3 font-semibold"
              >
                {n.label}
              </a>
            ))}
          </div>
        )}
      </header>

      {/* Hero */}
      <section className="flex flex-col gap-5 px-5 pt-5 pb-10 lg:grid lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-12 lg:px-[72px] lg:pt-12 lg:pb-24">
        <div className="flex flex-col gap-5 lg:gap-7">
          <span className="bg-peach text-brand-deep self-start rounded-full px-3 py-1.5 text-[13px] font-bold lg:px-3.5 lg:py-2 lg:text-sm">
            Côte d’Ivoire · Sénégal
          </span>
          <h1 className="font-display text-[52px] leading-[.95] font-extrabold tracking-[-0.035em] lg:text-[112px] lg:leading-[.9] lg:tracking-[-0.045em]">
            Tu écris.
            <br />
            <span className="text-brand">Ton double</span>
            <br className="hidden lg:block" /> parle.
          </h1>
          <p className="text-ink-soft text-[17px] leading-[1.45] text-pretty lg:max-w-[520px] lg:text-[21px]">
            Une photo, 30 s de ta voix, et Reelo fabrique tes vidéos TikTok, Insta et WhatsApp. Sans
            caméra. Sans montage.
          </p>
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center">
            <button
              type="button"
              onClick={startCta}
              className="bg-brand flex h-[58px] items-center justify-center rounded-full text-lg font-bold text-white lg:h-16 lg:px-9 lg:text-[19px]"
            >
              {user ? 'Mon espace' : 'Vois ton double gratuitement'}
            </button>
            <p className="text-muted text-center text-[13px] lg:text-[15px]">
              Essai gratuit en 1 minute · puis dès 5 500 FCFA / mois
            </p>
          </div>
        </div>

        {/* Mobile hero video */}
        <div className="relative px-9 pt-2 lg:hidden">
          <Thumb
            size="lg"
            tone={1}
            who="vidéo exemple · vendeuse de wax, Abidjan"
            caption="-20 % sur tout le wax ce week-end !"
            dur="0:28"
          />
          <div className="bg-ink text-cream-2 absolute bottom-[60px] left-2 -rotate-[4deg] rounded-xl px-3 py-2 text-xs font-bold">
            Faite en 3 min
          </div>
        </div>

        {/* Desktop hero composition */}
        <div className="relative hidden h-[620px] lg:block">
          <div className="absolute top-[90px] left-0 w-[220px] -rotate-6">
            <Thumb tone={3} who="coiffeuse · Dakar" caption="3 astuces pour tes tresses" />
          </div>
          <div className="absolute top-[110px] right-0 w-[220px] rotate-6">
            <Thumb tone={4} who="commerçant · Yopougon" caption="On ouvre samedi !" />
          </div>
          <div className="absolute top-0 left-1/2 -ml-[170px] w-[340px] rounded-3xl shadow-[0_40px_60px_-30px_rgba(26,23,20,.5)]">
            <Thumb
              size="lg"
              tone={1}
              who="vidéo exemple · vendeuse de wax, Abidjan"
              caption="-20 % sur tout le wax ce week-end !"
              dur="0:28"
            />
          </div>
        </div>
      </section>

      {/* Comment ça marche */}
      <section
        id="comment"
        className="flex scroll-mt-4 flex-col gap-5 bg-white px-5 py-10 lg:gap-10 lg:px-[72px] lg:py-24"
      >
        <h2 className={h2}>Comment ça marche</h2>
        <div className="flex flex-col gap-5 lg:grid lg:grid-cols-3 lg:gap-6">
          {STEPS.map((s) => (
            <div
              key={s.n}
              className="bg-cream flex items-start gap-4 rounded-[20px] p-[18px] lg:flex-col lg:rounded-[28px] lg:p-8"
            >
              <div className="bg-brand font-display flex h-11 w-11 flex-none items-center justify-center rounded-full text-[22px] font-extrabold text-white lg:h-16 lg:w-16 lg:text-[32px]">
                {s.n}
              </div>
              <div className="flex flex-col gap-1 lg:gap-4">
                <div className="text-lg font-bold lg:text-2xl">{s.t}</div>
                <div className="text-ink-soft text-[15px] leading-[1.4] lg:text-[17px] lg:leading-[1.45]">
                  {s.d}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Exemples */}
      <section
        id="exemples"
        className="flex scroll-mt-4 flex-col gap-5 py-10 lg:gap-10 lg:px-[72px] lg:py-24"
      >
        <h2 className={`${h2} px-5 lg:px-0`}>Des vidéos pour tout</h2>
        <div className="flex gap-3 overflow-x-auto px-5 lg:grid lg:grid-cols-5 lg:gap-5 lg:overflow-visible lg:px-0">
          {EXAMPLES.map((e) => (
            <div
              key={e.type}
              className="flex w-[150px] flex-none flex-col gap-2 lg:w-auto lg:gap-3"
            >
              <span className="lg:hidden">
                <Thumb size="sm" tone={e.tone} who={e.who} caption={e.caption} />
              </span>
              <span className="hidden lg:block">
                <Thumb tone={e.tone} who={e.who} caption={e.caption} />
              </span>
              <div className="text-sm font-bold lg:text-lg">{e.type}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Tarifs */}
      <section
        id="tarifs"
        className="flex scroll-mt-4 flex-col gap-4 bg-white px-5 py-10 lg:gap-10 lg:px-[72px] lg:py-24"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <h2 className={h2}>Choisis ton offre</h2>
          <p className="text-ink-soft text-[15px] lg:hidden">
            Paiement mobile money. Prix par mois.
          </p>
          <div className="hidden lg:block">
            <PayBadges />
          </div>
        </div>

        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-3 lg:items-stretch lg:gap-6">
          {PLANS.map((p) => (
            <div
              key={p.id}
              className={`relative flex flex-col gap-3.5 rounded-3xl p-6 lg:gap-4 lg:rounded-[28px] lg:p-8 ${
                p.hot
                  ? 'bg-ink text-cream-2 shadow-[0_20px_40px_-20px_rgba(26,23,20,.6)]'
                  : 'text-ink bg-white shadow-[inset_0_0_0_1.5px_#F0E4D7]'
              }`}
            >
              {p.hot && (
                <span className="bg-mango text-ink absolute -top-3 right-5 rounded-full px-3 py-[5px] text-xs font-extrabold lg:-top-3.5 lg:right-7 lg:px-3.5 lg:py-1.5 lg:text-[13px]">
                  Le plus choisi
                </span>
              )}
              <div className="text-lg font-bold lg:text-xl">{p.name}</div>
              <div className="flex items-baseline gap-1.5 lg:gap-2">
                <span className="font-display text-[40px] font-extrabold tracking-[-0.03em] lg:text-[52px]">
                  {fcfa(p.priceFcfa)}
                </span>
                <span
                  className={`text-[15px] font-semibold lg:text-base ${p.hot ? 'text-cream-2/75' : 'text-ink-soft'}`}
                >
                  FCFA / mois
                </span>
              </div>
              <div
                className={`text-base font-bold lg:text-lg ${p.hot ? 'text-mango' : 'text-brand-dark'}`}
              >
                {p.credits} vidéos avec ton double
              </div>
              <div className="flex flex-col gap-3.5 lg:flex-1 lg:gap-2.5">
                {p.feats.map((f) => (
                  <div
                    key={f}
                    className={`flex items-center gap-2.5 text-[15px] lg:text-base ${p.hot ? 'text-cream-2/75' : 'text-ink-soft'}`}
                  >
                    <span className="bg-brand h-1.5 w-1.5 flex-none rounded-full" />
                    {f}
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={startCta}
                className={`mt-1.5 flex h-[52px] items-center justify-center rounded-full text-base font-bold lg:mt-0 lg:h-14 lg:text-[17px] ${
                  p.hot ? 'bg-brand text-white' : 'text-ink shadow-[inset_0_0_0_2px_#1A1714]'
                }`}
              >
                Choisir {p.name}
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[1fr_360px] lg:items-start lg:gap-6">
          {/* Comparatif */}
          <div className="flex flex-col gap-4 lg:gap-0">
            <button
              type="button"
              onClick={() => setShowTable((s) => !s)}
              aria-expanded={showTable}
              className="bg-cream flex h-[52px] items-center justify-between rounded-2xl px-[18px] text-[15px] font-bold lg:hidden"
            >
              <span>Comparer les offres en détail</span>
              <span className="text-xl">{showTable ? '−' : '+'}</span>
            </button>
            <div
              className={`border-line overflow-hidden rounded-2xl border lg:block lg:rounded-[20px] ${showTable ? '' : 'hidden'}`}
            >
              <button
                type="button"
                onClick={() => setShowTable((s) => !s)}
                className="bg-ink text-cream-2 grid w-full grid-cols-[1.6fr_1fr_1fr_1fr] text-left text-xs font-bold lg:grid-cols-[2fr_1fr_1fr_1fr] lg:text-[15px]"
              >
                <span className="p-2.5 lg:px-5 lg:py-4">
                  <span className="hidden lg:inline">
                    Comparatif détaillé {showTable ? '−' : '+'}
                  </span>
                </span>
                <span className="px-1 py-2.5 text-center lg:p-4">Mini</span>
                <span className="text-mango px-1 py-2.5 text-center lg:p-4">Créateur</span>
                <span className="px-1 py-2.5 text-center lg:p-4">Pro</span>
              </button>
              {showTable &&
                COMPARISON_ROWS.map(([l, a, b, c]) => (
                  <div
                    key={l}
                    className="border-line grid grid-cols-[1.6fr_1fr_1fr_1fr] items-center border-t text-xs lg:grid-cols-[2fr_1fr_1fr_1fr] lg:text-[15px]"
                  >
                    <div className="px-2.5 py-[9px] font-semibold lg:px-5 lg:py-[13px]">{l}</div>
                    <div className="text-ink-soft px-1 py-[9px] text-center lg:p-[13px]">{a}</div>
                    <div className="bg-cream-2 px-1 py-[9px] text-center font-bold lg:p-[13px]">
                      {b}
                    </div>
                    <div className="text-ink-soft px-1 py-[9px] text-center lg:p-[13px]">{c}</div>
                  </div>
                ))}
            </div>
          </div>

          {/* Recharge */}
          <div className="bg-mango flex flex-col gap-1.5 rounded-[20px] p-5 lg:gap-2.5 lg:rounded-3xl lg:p-7">
            <div className="text-[17px] font-extrabold lg:font-display lg:text-[28px] lg:leading-[1.05] lg:tracking-[-0.02em]">
              Besoin de plus de vidéos ?
            </div>
            <div className="text-[15px] lg:hidden">
              Recharge quand tu veux : <b>1 crédit = 1 vidéo = 2 000 FCFA</b>.
            </div>
            <div className="hidden text-[17px] leading-[1.4] lg:block">
              Recharge quand tu veux, sur toutes les offres.
            </div>
            <div className="font-display mt-1.5 hidden text-[22px] font-extrabold lg:block">
              1 crédit = 1 vidéo
              <br />= 2 000 FCFA
            </div>
          </div>
        </div>

        <div className="lg:hidden">
          <PayBadges />
        </div>
      </section>

      {/* Confiance */}
      <section className="bg-ink text-cream-2 flex flex-col gap-5 px-5 py-10 lg:grid lg:grid-cols-2 lg:items-start lg:gap-[72px] lg:px-[72px] lg:py-24">
        <h2 className={h2}>Ton visage et ta voix ne servent qu’à toi.</h2>
        <div className="flex flex-col gap-5 lg:gap-7">
          {TRUST.map((t) => (
            <div key={t.t} className="flex items-start gap-3.5 lg:gap-4">
              <span className="bg-brand mt-1.5 h-2.5 w-2.5 flex-none rounded-full lg:mt-2 lg:h-3 lg:w-3" />
              <div className="flex flex-col gap-1 lg:gap-1.5">
                <div className="text-[17px] font-bold lg:text-[21px]">{t.t}</div>
                <div className="text-cream-2/75 text-[15px] leading-[1.4] lg:text-[17px] lg:leading-[1.45]">
                  {t.d}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section
        id="faq"
        className="flex scroll-mt-4 flex-col gap-2 px-5 py-10 lg:grid lg:grid-cols-[1fr_1.4fr] lg:items-start lg:gap-[72px] lg:px-[72px] lg:py-24"
      >
        <h2 className={`${h2} mb-3 lg:mb-0`}>Questions fréquentes</h2>
        <div className="flex flex-col gap-2 lg:gap-2.5">
          {FAQS.map(([q, a], i) => {
            const open = faq === i;
            return (
              <button
                key={q}
                type="button"
                aria-expanded={open}
                onClick={() => setFaq(open ? -1 : i)}
                className="flex flex-col gap-2 rounded-2xl bg-white px-[18px] py-4 text-left lg:gap-2.5 lg:rounded-[18px] lg:px-[26px] lg:py-[22px]"
              >
                <span className="flex justify-between gap-3 text-base font-bold lg:gap-4 lg:text-[19px]">
                  <span>{q}</span>
                  <span className="text-brand text-xl leading-none lg:text-2xl">
                    {open ? '−' : '+'}
                  </span>
                </span>
                {open && (
                  <span className="text-ink-soft text-[15px] leading-[1.45] lg:text-[17px] lg:leading-[1.5]">
                    {a}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="flex flex-col gap-4 bg-white px-5 py-8 lg:flex-row lg:items-center lg:justify-between lg:px-[72px] lg:py-12">
        <div className="flex flex-col gap-4 lg:gap-2.5">
          <span className="lg:hidden">
            <Logo size={34} />
          </span>
          <span className="hidden lg:inline">
            <Logo size={36} />
          </span>
          <div className="text-ink-soft text-[15px]">Tu écris. Ton double parle.</div>
        </div>
        <div className="grid grid-cols-2 gap-2.5 text-sm font-semibold lg:flex lg:gap-8 lg:text-[15px]">
          <a href="#tarifs">Tarifs</a>
          <a href="#faq">FAQ</a>
          <span>Conditions</span>
          <span>Confidentialité</span>
          <span>Contact</span>
          <span className="lg:hidden">WhatsApp</span>
        </div>
        <div className="text-muted-2 text-xs lg:text-[13px]">© 2026 Reelo · Abidjan · Dakar</div>
      </footer>

      <AuthSheet
        open={auth.open}
        initialMode={auth.mode}
        onClose={() => setAuth((a) => ({ ...a, open: false }))}
      />
    </div>
  );
}
