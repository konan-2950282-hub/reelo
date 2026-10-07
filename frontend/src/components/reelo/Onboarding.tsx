'use client';

// Page 2 — Création du double (design 2.1 → 2.9).
// Payment and double creation are simulated until Bictorys + the avatar
// pipeline are wired. Preview states: ?etat=paiement-echec (2.4).
// Photo brightness (2.6) and voice recording (2.7) are real, in-browser.
import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Steps } from './Steps';
import { Thumb } from './Thumb';
import { FlowFooter, FlowFrame, btnGhost, btnOutline, btnPrimary, h1Flow } from './ui';
import { PLANS, fcfa, type PlanId } from '@/lib/reelo/offers';
import { firstNameFromEmail } from '@/lib/reelo/demo';

type Stage = 'plan' | 'paying' | 'paid' | 'payfail' | 'photo' | 'voice' | 'verify' | 'ready';
type Wallet = 'wave' | 'orange' | 'mtn';

const WALLETS: { id: Wallet; label: React.ReactNode; name: string; cls: string }[] = [
  { id: 'wave', label: 'Wave', name: 'Wave', cls: 'bg-[#DDF6FD] text-[#07657F]' },
  {
    id: 'orange',
    label: (
      <>
        Orange
        <br />
        Money
      </>
    ),
    name: 'Orange Money',
    cls: 'bg-ink text-[#FF7900] text-sm leading-[1.1]',
  },
  { id: 'mtn', label: 'MTN MoMo', name: 'MTN MoMo', cls: 'bg-[#FFCC00] text-ink text-sm' },
];

const PLAN_SUB: Record<PlanId, string> = {
  mini: '3 vidéos · 30 s max',
  createur: '6 vidéos · 60 s · ton logo',
  pro: '12 vidéos · 90 s · priorité',
};

const TIPS = [
  {
    l: 'Bonne lumière',
    ph: 'visage éclairé',
    ok: true,
    bg: 'repeating-linear-gradient(135deg,#FFD27A 0 8px,#FFC960 8px 16px)',
  },
  {
    l: 'Visage centré',
    ph: 'face caméra',
    ok: true,
    bg: 'repeating-linear-gradient(135deg,#E2B08A 0 8px,#DAA47C 8px 16px)',
  },
  {
    l: 'Pas de lunettes de soleil',
    ph: 'lunettes',
    ok: false,
    bg: 'repeating-linear-gradient(135deg,#D9D2CA 0 8px,#CFC7BE 8px 16px)',
  },
];

const WAVE_H = [
  14, 22, 36, 50, 30, 60, 72, 44, 28, 56, 68, 40, 24, 48, 64, 52, 34, 20, 42, 58, 70, 46, 30, 18,
  26, 38, 54, 66, 48, 32, 22, 44, 62, 50, 36, 24, 40, 56, 34, 20,
];

const VOICE_MIN_S = 30;
const VOICE_MAX_S = 60;
const PAY_TIMEOUT_S = 120;

function mmss(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Average luminance (0–255) of an image file, sampled on a 64px canvas. */
async function brightness(file: File): Promise<number> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (!ctx) return 128;
    ctx.drawImage(img, 0, 0, 64, 64);
    const d = ctx.getImageData(0, 0, 64, 64).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4)
      sum += 0.299 * (d[i] ?? 0) + 0.587 * (d[i + 1] ?? 0) + 0.114 * (d[i + 2] ?? 0);
    return sum / (d.length / 4);
  } catch {
    return 128;
  } finally {
    URL.revokeObjectURL(url);
  }
}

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

export function Onboarding() {
  const router = useRouter();
  const params = useSearchParams();
  const { user } = useAuth();
  const { toast } = useToast();
  const name = user ? firstNameFromEmail(user.email) : '';
  const payWillFail = params.get('etat') === 'paiement-echec';

  const [stage, setStage] = useState<Stage>('plan');
  const [planId, setPlanId] = useState<PlanId>((params.get('offre') as PlanId) ?? 'createur');
  const [wallet, setWallet] = useState<Wallet>('wave');
  const [phone, setPhone] = useState('');
  const [payLeft, setPayLeft] = useState(PAY_TIMEOUT_S);

  const [photo, setPhoto] = useState<{ url: string; dark: boolean } | null>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);

  const [recSecs, setRecSecs] = useState(0);
  const [recording, setRecording] = useState(false);
  const [voiceDone, setVoiceDone] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);

  const [selfie, setSelfie] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const selfieRef = useRef<HTMLInputElement>(null);

  const plan = PLANS.find((p) => p.id === planId) ?? PLANS[1]!;
  const walletName = WALLETS.find((w) => w.id === wallet)?.name ?? 'Wave';
  const close = () => router.push('/app');

  // Simulated payment confirmation.
  useEffect(() => {
    if (stage !== 'paying') return;
    setPayLeft(PAY_TIMEOUT_S);
    const tick = setInterval(() => setPayLeft((s) => Math.max(0, s - 1)), 1000);
    const done = setTimeout(() => setStage(payWillFail ? 'payfail' : 'paid'), 4000);
    return () => {
      clearInterval(tick);
      clearTimeout(done);
    };
  }, [stage, payWillFail]);

  // Recording timer + auto-stop at the max.
  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setRecSecs((s) => s + 1), 1000);
    const stop = setTimeout(() => recorder.current?.stop(), VOICE_MAX_S * 1000);
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
  }, [recording]);

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const lum = await brightness(f);
    setPhoto({ url: URL.createObjectURL(f), dark: lum < 60 });
  }

  async function toggleRecord() {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        const secs = Math.round((Date.now() - startedAt) / 1000);
        if (secs < VOICE_MIN_S) {
          toast(`Encore un peu : il faut au moins ${VOICE_MIN_S} secondes.`, 'error');
          setVoiceDone(false);
          setRecSecs(0);
          return;
        }
        setVoiceDone(true);
        setRecSecs(Math.min(secs, VOICE_MAX_S));
      };
      const startedAt = Date.now();
      recorder.current = rec;
      setRecSecs(0);
      setVoiceDone(false);
      rec.start();
      setRecording(true);
    } catch {
      toast('Autorise le micro pour enregistrer ta voix.', 'error');
    }
  }

  const readText = [
    `Bonjour ! Je m’appelle ${name || 'Aminata'}. Aujourd’hui, je te présente `,
    'ma nouvelle collection',
    ' de pagnes. Il y a des couleurs pour tous les goûts, et la livraison est rapide partout à Abidjan.',
  ];
  const litBars = Math.round((recSecs / VOICE_MAX_S) * WAVE_H.length);

  return (
    <FlowFrame dark={stage === 'ready'}>
      {/* 2.1 Offre et paiement */}
      {stage === 'plan' && (
        <>
          <Steps step={1} total={5} title="Ton offre" onClose={close} />
          <div className="flex flex-1 flex-col gap-3 px-5 pt-1">
            <h1 className={h1Flow}>Choisis ton offre</h1>
            {PLANS.map((p) => {
              const on = p.id === planId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlanId(p.id)}
                  className="flex items-center gap-3.5 rounded-[18px] bg-white px-4 py-3.5 text-left"
                  style={{
                    boxShadow: on ? 'inset 0 0 0 2.5px #FF5A1F' : 'inset 0 0 0 1.5px #F0E4D7',
                  }}
                >
                  <span
                    className="h-[22px] w-[22px] flex-none rounded-full"
                    style={{
                      boxShadow: on ? 'inset 0 0 0 7px #FF5A1F' : 'inset 0 0 0 2px #D5CBC0',
                    }}
                  />
                  <span className="flex flex-1 flex-col gap-0.5">
                    <span className="flex items-center gap-2">
                      <span className="text-[17px] font-bold">{p.name}</span>
                      {p.hot && (
                        <span className="bg-mango rounded-full px-2 py-[3px] text-[11px] font-extrabold">
                          Le plus choisi
                        </span>
                      )}
                    </span>
                    <span className="text-muted text-[13px]">{PLAN_SUB[p.id]}</span>
                  </span>
                  <span className="text-right">
                    <span className="block text-base font-extrabold">{fcfa(p.priceFcfa)}</span>
                    <span className="text-muted block text-[11px]">FCFA / mois</span>
                  </span>
                </button>
              );
            })}
            <div className="mt-2 text-base font-bold">Paie avec</div>
            <div className="grid grid-cols-3 gap-2">
              {WALLETS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setWallet(w.id)}
                  className={`flex h-16 items-center justify-center rounded-2xl text-center font-extrabold ${w.cls}`}
                  style={{ boxShadow: wallet === w.id ? 'inset 0 0 0 2.5px #FF5A1F' : 'none' }}
                >
                  {w.label}
                </button>
              ))}
            </div>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-bold">Ton numéro {walletName}</span>
              <span className="border-line-2 focus-within:border-brand flex h-[54px] items-center gap-2.5 rounded-[14px] border-[1.5px] bg-white px-4 text-base">
                <span className="font-bold">+225</span>
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  placeholder="07 12 34 56 78"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="min-w-0 flex-1 outline-none"
                />
              </span>
            </label>
          </div>
          <FlowFooter bordered>
            <button
              type="button"
              className={btnPrimary}
              disabled={phone.replace(/\D/g, '').length < 8}
              onClick={() => setStage('paying')}
            >
              Payer {fcfa(plan.priceFcfa)} FCFA
            </button>
          </FlowFooter>
        </>
      )}

      {/* 2.2 Paiement en attente */}
      {stage === 'paying' && (
        <>
          <Steps step={1} total={5} title="Paiement" onClose={close} />
          <div className="flex flex-1 flex-col items-center justify-center gap-5 px-7 text-center">
            <div
              className="flex h-[120px] w-[120px] animate-spin items-center justify-center rounded-full [animation-duration:2.5s]"
              style={{ background: 'conic-gradient(#FF5A1F 0 70%, #F0E4D7 70% 100%)' }}
            >
              <div className="bg-cream flex h-24 w-24 animate-[spin_2.5s_linear_infinite_reverse] items-center justify-center rounded-full text-center text-sm font-extrabold text-[#07657F]">
                {walletName}
              </div>
            </div>
            <h1 className={h1Flow}>Confirme sur ton téléphone</h1>
            <p className="text-ink-soft text-base leading-[1.45]">
              Ouvre {walletName} et valide le paiement de{' '}
              <b className="text-ink">{fcfa(plan.priceFcfa)} FCFA</b> pour Reelo.
            </p>
            <p className="text-muted font-mono text-[13px]">En attente… {mmss(payLeft)}</p>
          </div>
          <FlowFooter>
            <button
              type="button"
              className={`${btnGhost} text-muted`}
              onClick={() => setStage('plan')}
            >
              Annuler
            </button>
          </FlowFooter>
        </>
      )}

      {/* 2.3 Paiement réussi */}
      {stage === 'paid' && (
        <>
          <Steps step={1} total={5} title="Paiement" onClose={close} />
          <div className="flex flex-1 flex-col items-center justify-center gap-5 px-7 text-center">
            <Circle tone="ok">✓</Circle>
            <h1 className="font-display text-[34px] leading-none font-extrabold tracking-[-0.02em]">
              Paiement réussi !
            </h1>
            <p className="text-ink-soft text-base">Bienvenue dans l’offre {plan.name}.</p>
            <div className="flex w-full flex-col gap-2.5 rounded-[18px] bg-white p-[18px] text-left text-[15px]">
              {[
                ['Offre', plan.name],
                ['Crédits', `${plan.credits} vidéos`],
                ['Payé avec', `${walletName} · ${fcfa(plan.priceFcfa)} FCFA`],
                [
                  'Renouvellement',
                  new Date(Date.now() + 30 * 864e5).toLocaleDateString('fr-FR', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  }),
                ],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between">
                  <span className="text-muted">{k}</span>
                  <b>{v}</b>
                </div>
              ))}
            </div>
          </div>
          <FlowFooter>
            <button type="button" className={btnPrimary} onClick={() => setStage('photo')}>
              Continuer : ta photo
            </button>
          </FlowFooter>
        </>
      )}

      {/* 2.4 Paiement échoué */}
      {stage === 'payfail' && (
        <>
          <Steps step={1} total={5} title="Paiement" onClose={close} />
          <div className="flex flex-1 flex-col items-center justify-center gap-5 px-7 text-center">
            <Circle tone="ko">!</Circle>
            <h1 className="font-display text-[34px] leading-none font-extrabold tracking-[-0.02em]">
              Le paiement n’est pas passé
            </h1>
            <p className="text-ink-soft text-base leading-[1.45] text-pretty">
              Solde insuffisant ou délai dépassé. Rien n’a été débité.
            </p>
          </div>
          <FlowFooter>
            <button
              type="button"
              className={btnPrimary}
              onClick={() => {
                router.replace('/double');
                setStage('paying');
              }}
            >
              Réessayer
            </button>
            <button type="button" className={btnOutline} onClick={() => setStage('plan')}>
              Changer de moyen de paiement
            </button>
          </FlowFooter>
        </>
      )}

      {/* 2.5 / 2.6 Ta photo */}
      {stage === 'photo' && (
        <>
          <Steps
            step={2}
            total={5}
            title="Ta photo"
            onBack={() => setStage('paid')}
            onClose={close}
          />
          <div className="flex flex-1 flex-col gap-3.5 px-5 pt-1">
            {photo?.dark ? (
              <>
                <h1 className={h1Flow}>On ne voit pas bien ton visage</h1>
                <div
                  className="relative h-[380px] overflow-hidden rounded-3xl bg-cover bg-center shadow-[inset_0_0_0_3px_#E5372B]"
                  style={{ backgroundImage: `url(${photo.url})` }}
                />
                <div className="bg-fail-soft text-fail-ink rounded-[14px] px-4 py-3.5 text-[15px] leading-[1.4] font-semibold">
                  Photo trop sombre. Mets-toi face à une fenêtre et réessaie.
                </div>
              </>
            ) : (
              <>
                <h1 className={h1Flow}>Une photo de face</h1>
                <div
                  className="relative flex h-[300px] items-center justify-center overflow-hidden rounded-3xl bg-cover bg-center"
                  style={{
                    background: photo
                      ? `center / cover url(${photo.url})`
                      : 'repeating-linear-gradient(135deg,#F6D3B5 0 12px,#F0C6A2 12px 24px)',
                  }}
                >
                  <div className="h-[200px] w-[150px] rounded-[50%] border-[3px] border-dashed border-white" />
                  {!photo && (
                    <div className="absolute bottom-3.5 font-mono text-[11px] tracking-[.06em] text-[rgba(26,23,20,.55)] uppercase">
                      place ton visage dans l’ovale
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {TIPS.map((t) => (
                    <div key={t.l} className="flex flex-col gap-1.5">
                      <div
                        className="relative flex aspect-square items-center justify-center rounded-[14px] p-1.5 text-center font-mono text-[9px] text-[rgba(26,23,20,.55)] uppercase"
                        style={{ background: t.bg }}
                      >
                        {t.ph}
                        <span
                          className={`absolute -top-1.5 -right-1.5 flex h-6 w-6 items-center justify-center rounded-full text-[13px] font-extrabold text-white ${
                            t.ok ? 'bg-ready' : 'bg-fail'
                          }`}
                        >
                          {t.ok ? '✓' : '✕'}
                        </span>
                      </div>
                      <div className="text-center text-xs leading-[1.2] font-bold">{t.l}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
            <input
              ref={camRef}
              type="file"
              accept="image/*"
              capture="user"
              className="hidden"
              onChange={onPhoto}
            />
            <input
              ref={galRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={onPhoto}
            />
          </div>
          <FlowFooter>
            {photo && !photo.dark ? (
              <>
                <button type="button" className={btnPrimary} onClick={() => setStage('voice')}>
                  Continuer : ta voix
                </button>
                <button type="button" className={btnGhost} onClick={() => camRef.current?.click()}>
                  Reprendre ma photo
                </button>
              </>
            ) : photo?.dark ? (
              <button type="button" className={btnPrimary} onClick={() => camRef.current?.click()}>
                Reprendre ma photo
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={btnPrimary}
                  onClick={() => camRef.current?.click()}
                >
                  Prendre ma photo
                </button>
                <button type="button" className={btnGhost} onClick={() => galRef.current?.click()}>
                  Choisir dans ma galerie
                </button>
              </>
            )}
          </FlowFooter>
        </>
      )}

      {/* 2.7 Ta voix */}
      {stage === 'voice' && (
        <>
          <Steps
            step={3}
            total={5}
            title="Ta voix"
            onBack={() => setStage('photo')}
            onClose={close}
          />
          <div className="flex flex-1 flex-col gap-4 px-5 pt-1">
            <h1 className={h1Flow}>Lis ce texte à voix haute</h1>
            <p className="rounded-[20px] bg-white p-5 text-[19px] leading-normal font-medium">
              <span>{readText[0]}</span>
              <span className="bg-peach text-brand-deep rounded px-0.5">{readText[1]}</span>
              <span className={recording || voiceDone ? 'text-ink' : 'text-[#B5ACA2]'}>
                {readText[2]}
              </span>
            </p>
            <div className="flex h-[84px] items-center justify-center gap-[3px]" aria-hidden>
              {WAVE_H.map((h, i) => (
                <span
                  key={i}
                  className="w-1 rounded-full transition-[height]"
                  style={{
                    height: i < litBars ? h : 8,
                    background: i < litBars ? '#FF5A1F' : '#E5DCD2',
                  }}
                />
              ))}
            </div>
            <div className="text-muted flex justify-between font-mono text-[13px]">
              <span className={recording ? 'text-fail' : voiceDone ? 'text-ready' : ''}>
                {recording ? `● REC ${mmss(recSecs)}` : voiceDone ? `✓ ${mmss(recSecs)}` : '0:00'}
              </span>
              <span>
                min. {mmss(VOICE_MIN_S)} · max. {mmss(VOICE_MAX_S)}
              </span>
            </div>
          </div>
          <div className="flex flex-none flex-col items-center gap-3 px-5 pt-2 pb-[34px]">
            {voiceDone && !recording ? (
              <div className="flex w-full flex-col gap-2">
                <button type="button" className={btnPrimary} onClick={() => setStage('verify')}>
                  Continuer : vérification
                </button>
                <button type="button" className={btnGhost} onClick={() => void toggleRecord()}>
                  Recommencer
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  aria-label={recording ? 'Arrêter' : 'Enregistrer'}
                  onClick={() => void toggleRecord()}
                  className="bg-fail flex h-[88px] w-[88px] items-center justify-center rounded-full shadow-[0_0_0_10px_#FDE8E6]"
                >
                  <span
                    className={`h-7 w-7 bg-white ${recording ? 'rounded-md' : 'rounded-full'}`}
                  />
                </button>
                <span className="text-muted text-sm">
                  {recording ? 'Touche pour arrêter' : 'Touche pour enregistrer'}
                </span>
              </>
            )}
          </div>
        </>
      )}

      {/* 2.8 Vérification */}
      {stage === 'verify' && (
        <>
          <Steps
            step={4}
            total={5}
            title="Vérification"
            onBack={() => setStage('voice')}
            onClose={close}
          />
          <div className="flex flex-1 flex-col gap-4 px-5 pt-1">
            <h1 className={h1Flow}>On vérifie que c’est bien toi</h1>
            <p className="text-ink-soft text-[15px] leading-[1.4]">
              Filme-toi 5 secondes en lisant cette phrase :
            </p>
            <p className="bg-ink text-cream-2 font-display rounded-[18px] px-[18px] py-4 text-xl leading-[1.3] font-bold">
              « Je suis {name || 'Aminata'} et je crée mon double Reelo aujourd’hui. »
            </p>
            <button
              type="button"
              onClick={() => selfieRef.current?.click()}
              className="relative flex h-[210px] w-[210px] items-center justify-center self-center rounded-full shadow-[0_0_0_5px_#FF5A1F]"
              style={{
                background: 'repeating-linear-gradient(135deg,#E2B08A 0 12px,#DAA47C 12px 24px)',
              }}
            >
              {selfie ? (
                <video
                  src={selfie}
                  muted
                  autoPlay
                  loop
                  playsInline
                  className="h-full w-full rounded-full object-cover"
                />
              ) : (
                <span className="font-mono text-[10px] text-[rgba(26,23,20,.55)] uppercase">
                  selfie vidéo
                </span>
              )}
              <span
                className={`absolute -bottom-3.5 rounded-full px-3 py-[5px] text-xs font-extrabold text-white ${
                  selfie ? 'bg-ready' : 'bg-fail'
                }`}
              >
                {selfie ? '✓ Enregistré' : '● Filmer'}
              </span>
            </button>
            <input
              ref={selfieRef}
              type="file"
              accept="video/*"
              capture="user"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setSelfie(URL.createObjectURL(f));
              }}
            />
            <button
              type="button"
              onClick={() => setConsent((c) => !c)}
              aria-pressed={consent}
              className="mt-3 flex items-start gap-3 rounded-2xl bg-white px-4 py-3.5 text-left"
            >
              <span
                className={`flex h-[26px] w-[26px] flex-none items-center justify-center rounded-lg font-extrabold text-white ${
                  consent ? 'bg-brand' : 'shadow-[inset_0_0_0_2px_#D5CBC0]'
                }`}
              >
                {consent ? '✓' : ''}
              </span>
              <span className="text-[15px] leading-[1.35] font-semibold">
                Je confirme que c’est mon visage et ma voix.
              </span>
            </button>
          </div>
          <FlowFooter>
            <button
              type="button"
              className={btnPrimary}
              disabled={!consent || !selfie}
              onClick={() => setStage('ready')}
            >
              Valider et créer mon double
            </button>
          </FlowFooter>
        </>
      )}

      {/* 2.9 Ton double est prêt */}
      {stage === 'ready' && (
        <>
          <div className="flex flex-1 flex-col items-center gap-4 px-6 pt-4 text-center">
            <span className="bg-mango text-ink rounded-full px-3 py-1.5 text-[13px] font-extrabold">
              Étape 5 sur 5
            </span>
            <h1 className="font-display text-[40px] leading-[.95] font-extrabold tracking-[-0.03em]">
              Ton double
              <br />
              est prêt !
            </h1>
            <div className="w-[250px]">
              <Thumb
                tone={1}
                who="démo · ton double"
                caption="Salut, c’est mon double !"
                dur="0:08"
                src={photo?.url ?? null}
              />
            </div>
          </div>
          <FlowFooter>
            <button type="button" className={btnPrimary} onClick={() => router.push('/studio')}>
              Créer ma première vidéo
            </button>
          </FlowFooter>
        </>
      )}
    </FlowFrame>
  );
}
