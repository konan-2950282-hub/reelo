'use client';

// /essai — free trial before the paywall (spec: « Essai gratuit »).
// Photo → voice (fixed sentence) + consent → account (e-mail + code, inline)
// → upload + HeyGen render (~1 min 30, polled) → the user's double speaking
// with their own voice, watermarked, then « Fais ta vraie pub → ».
// Photo and voice stay in the browser until the account is verified: nothing
// is uploaded and nothing costs money before that.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { AuthSheet } from './AuthSheet';
import { Logo } from './Logo';
import { Steps } from './Steps';
import { FlowFooter, FlowFrame, btnGhost, btnPrimary, h1Flow } from './ui';
import {
  TRIAL_SENTENCE,
  VOICE_MAX_S,
  VOICE_MIN_S,
  getTrial,
  startTrial,
  trialError,
  trialErrorCode,
  type TrialView,
} from '@/lib/reelo/trial';

type Stage =
  | 'loading'
  | 'intro'
  | 'photo'
  | 'voice'
  | 'sending'
  | 'waiting'
  | 'ready'
  | 'failed'
  | 'full';

const POLL_MS = 4_000;
const EXPECTED_S = 90;
const DARK_LUMA = 70;

/**
 * Average luminance (0–255) of the CENTER of a photo, where the face is.
 * null when this browser can't open the file (then it can't show it either).
 */
async function faceBrightness(file: File): Promise<number | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      return null;
    }
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = 48;
    const ctx = c.getContext('2d');
    if (!ctx) return 128;
    // Middle half of the frame: a bright wall behind a dark face must not pass.
    const sw = img.naturalWidth / 2;
    const sh = img.naturalHeight / 2;
    ctx.drawImage(img, sw / 2, sh / 2, sw, sh, 0, 0, 48, 48);
    const d = ctx.getImageData(0, 0, 48, 48).data;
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

export function Trial() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { toast } = useToast();

  const [stage, setStage] = useState<Stage>('loading');
  const [trial, setTrial] = useState<TrialView | null>(null);
  const [authOpen, setAuthOpen] = useState(false);

  const [photo, setPhoto] = useState<{ url: string; dark: boolean; file: File } | null>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);

  const [recording, setRecording] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  const [voice, setVoice] = useState<{ blob: Blob; url: string } | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const [consent, setConsent] = useState(false);

  const [waitedS, setWaitedS] = useState(0);
  const close = () => router.push('/');

  // Returning visitor: resume where their trial is.
  useEffect(() => {
    if (loading) return;
    if (!user) {
      setStage((s) => (s === 'loading' ? 'intro' : s));
      return;
    }
    let cancelled = false;
    getTrial()
      .then((t) => {
        if (cancelled) return;
        setTrial(t);
        setStage((s) => {
          if (s !== 'loading' && s !== 'intro') return s;
          if (t.status === 'PENDING') return 'waiting';
          if (t.status === 'READY') return 'ready';
          if (t.status === 'FAILED') return 'failed';
          return 'intro';
        });
      })
      .catch(() => !cancelled && setStage('intro'));
    return () => {
      cancelled = true;
    };
  }, [user, loading]);

  // Poll the render while waiting.
  useEffect(() => {
    if (stage !== 'waiting') return;
    const tick = setInterval(() => setWaitedS((s) => s + 1), 1000);
    const poll = setInterval(() => {
      getTrial()
        .then((t) => {
          setTrial(t);
          if (t.status === 'READY') setStage('ready');
          if (t.status === 'FAILED') setStage('failed');
        })
        .catch(() => {});
    }, POLL_MS);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [stage]);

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
    const lum = await faceBrightness(f);
    if (lum === null) {
      // e.g. HEIC from an iPhone opened in Chrome: no preview, no light check.
      toast(
        'Cette photo ne s’ouvre pas ici. Prends une photo avec l’appareil, ou choisis une photo JPG ou PNG.',
        'error',
      );
      return;
    }
    setPhoto({ url: URL.createObjectURL(f), dark: lum < DARK_LUMA, file: f });
  }

  function micError(err: unknown): string {
    const name = err instanceof DOMException ? err.name : '';
    if (!navigator.mediaDevices?.getUserMedia || window.self !== window.top) {
      return 'Ce navigateur ne permet pas d’enregistrer ici. Ouvre la page dans Chrome ou Safari.';
    }
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return 'Le micro est bloqué. Touche l’icône à gauche de l’adresse du site, autorise le micro, puis recharge la page.';
    }
    if (name === 'NotFoundError') return 'Aucun micro trouvé sur cet appareil.';
    if (name === 'NotReadableError') return 'Le micro est utilisé par une autre application.';
    return 'Impossible d’ouvrir le micro. Réessaie.';
  }

  async function toggleRecord() {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const startedAt = Date.now();
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        if ((Date.now() - startedAt) / 1000 < VOICE_MIN_S) {
          toast('Trop court : lis toute la phrase.', 'error');
          setRecSecs(0);
          return;
        }
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        setVoice({ blob, url: URL.createObjectURL(blob) });
      };
      recorder.current = rec;
      setVoice(null);
      setRecSecs(0);
      rec.start();
      setRecording(true);
    } catch (err) {
      toast(micError(err), 'error');
    }
  }

  const send = useCallback(async () => {
    if (!photo || !voice) return;
    setStage('sending');
    try {
      const t = await startTrial(photo.file, voice.blob);
      setTrial(t);
      setWaitedS(0);
      setStage('waiting');
    } catch (e) {
      const code = trialErrorCode(e);
      if (code === 'TRIAL_DAILY_LIMIT') return setStage('full');
      if (code === 'TRIAL_USED') {
        const t = await getTrial().catch(() => null);
        setTrial(t);
        return setStage(
          t?.status === 'READY' ? 'ready' : t?.status === 'PENDING' ? 'waiting' : 'intro',
        );
      }
      toast(trialError(e), 'error');
      setStage('voice');
    }
  }, [photo, voice, toast]);

  // After the voice step: sign up / in first (inline), then send.
  function next() {
    if (user) void send();
    else setAuthOpen(true);
  }

  const pct = Math.min(95, Math.round((waitedS / EXPECTED_S) * 100));

  return (
    <FlowFrame dark={stage === 'ready' || stage === 'waiting' || stage === 'sending'}>
      {stage === 'loading' && <div className="flex-1" />}

      {stage === 'intro' && (
        <>
          <div className="flex items-center justify-between px-5 pt-1.5 pb-2">
            <Logo size={28} />
            <button type="button" onClick={close} aria-label="Fermer" className="text-xl">
              ✕
            </button>
          </div>
          <div className="flex flex-1 flex-col gap-5 px-5 pt-4">
            <span className="bg-peach text-brand-deep self-start rounded-full px-3 py-1.5 text-[13px] font-bold">
              Gratuit · 1 minute
            </span>
            <h1 className="font-display text-[44px] leading-[.95] font-extrabold tracking-[-0.03em]">
              Vois ton <span className="text-brand">double</span> parler.
            </h1>
            <p className="text-ink-soft text-[17px] leading-[1.45]">
              Une photo de toi, une phrase avec ta vraie voix, et Reelo te montre ton double en
              vidéo. Sans payer.
            </p>
            <ol className="flex flex-col gap-3 text-[16px] font-semibold">
              {['Une photo de face', 'Tu lis une phrase (4 secondes)', 'Ton double te parle'].map(
                (t, i) => (
                  <li key={t} className="flex items-center gap-3">
                    <span className="bg-ink flex h-8 w-8 flex-none items-center justify-center rounded-full text-sm font-extrabold text-white">
                      {i + 1}
                    </span>
                    {t}
                  </li>
                ),
              )}
            </ol>
          </div>
          <FlowFooter>
            <button type="button" className={btnPrimary} onClick={() => setStage('photo')}>
              Commencer
            </button>
          </FlowFooter>
        </>
      )}

      {stage === 'photo' && (
        <>
          <Steps
            step={1}
            total={3}
            title="Ta photo"
            onBack={() => setStage('intro')}
            onClose={close}
          />
          <div className="flex flex-1 flex-col gap-3.5 px-5 pt-1">
            <h1 className={h1Flow}>
              {photo?.dark ? 'On ne voit pas bien ton visage' : 'Une photo de face'}
            </h1>
            <div
              className="relative flex h-[340px] items-center justify-center overflow-hidden rounded-3xl"
              style={{
                background: photo
                  ? `center / cover url(${photo.url})`
                  : 'repeating-linear-gradient(135deg,#F6D3B5 0 12px,#F0C6A2 12px 24px)',
                boxShadow: photo?.dark ? 'inset 0 0 0 3px #E5372B' : undefined,
              }}
            >
              {!photo && (
                <>
                  <div className="h-[200px] w-[150px] rounded-[50%] border-[3px] border-dashed border-white" />
                  <div className="absolute bottom-3.5 font-mono text-[11px] tracking-[.06em] text-[rgba(26,23,20,.55)] uppercase">
                    place ton visage dans l’ovale
                  </div>
                </>
              )}
            </div>
            {photo?.dark ? (
              <div className="bg-fail-soft text-fail-ink rounded-[14px] px-4 py-3.5 text-[15px] leading-[1.4] font-semibold">
                Photo trop sombre. Mets-toi face à une fenêtre ou une lampe, et réessaie.
              </div>
            ) : (
              <p className="text-ink-soft text-[15px] leading-[1.45]">
                Bien éclairé, de face, sans lunettes de soleil. C’est cette photo qui va parler.
              </p>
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
            ) : (
              <>
                <button
                  type="button"
                  className={btnPrimary}
                  onClick={() => camRef.current?.click()}
                >
                  {photo ? 'Reprendre ma photo' : 'Prendre une photo'}
                </button>
                <button type="button" className={btnGhost} onClick={() => galRef.current?.click()}>
                  Choisir dans ma galerie
                </button>
              </>
            )}
          </FlowFooter>
        </>
      )}

      {stage === 'voice' && (
        <>
          <Steps
            step={2}
            total={3}
            title="Ta voix"
            onBack={() => setStage('photo')}
            onClose={close}
          />
          <div className="flex flex-1 flex-col gap-4 px-5 pt-1">
            <h1 className={h1Flow}>Lis cette phrase à voix haute</h1>
            <div className="font-display rounded-3xl bg-white px-5 py-6 text-center text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] shadow-[inset_0_0_0_1.5px_#F0E4D7]">
              « {TRIAL_SENTENCE} »
            </div>
            <button
              type="button"
              onClick={() => void toggleRecord()}
              aria-label={recording ? 'Arrêter' : 'Enregistrer'}
              className={`mx-auto mt-2 flex h-24 w-24 items-center justify-center rounded-full text-white shadow-lg ${
                recording ? 'bg-fail animate-pulse' : 'bg-brand'
              }`}
            >
              {recording ? (
                <span className="h-7 w-7 rounded-md bg-white" />
              ) : (
                <span className="h-9 w-9 rounded-full bg-white" />
              )}
            </button>
            <p className="text-muted text-center text-sm font-semibold">
              {recording
                ? `Enregistrement… ${recSecs} s (touche pour arrêter)`
                : voice
                  ? 'Écoute-toi, puis continue (ou recommence).'
                  : 'Touche le bouton, lis la phrase, touche à nouveau.'}
            </p>
            {voice && !recording && <audio src={voice.url} controls className="w-full" />}
            {voice && !recording && (
              <label className="flex items-start gap-3 rounded-2xl bg-white px-4 py-3.5 text-[15px] leading-[1.4] font-semibold">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="accent-brand mt-0.5 h-5 w-5 flex-none"
                />
                Je confirme que c’est mon visage et ma voix.
              </label>
            )}
          </div>
          <FlowFooter>
            <button
              type="button"
              className={btnPrimary}
              disabled={!voice || recording || !consent}
              onClick={next}
            >
              {user ? 'Voir mon double' : 'Continuer'}
            </button>
            {!user && voice && (
              <p className="text-muted text-center text-[13px]">
                Dernière étape : ton e-mail, pour t’envoyer ta vidéo.
              </p>
            )}
          </FlowFooter>
        </>
      )}

      {(stage === 'sending' || stage === 'waiting') && (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 px-8 text-center">
          <div className="relative h-[220px] w-[160px] overflow-hidden rounded-[28px] bg-[#2A2622]">
            {photo && (
              <div
                className="absolute inset-0 animate-pulse bg-cover bg-center opacity-80"
                style={{ backgroundImage: `url(${photo.url})` }}
              />
            )}
          </div>
          <h1 className="font-display text-[30px] leading-[1.05] font-extrabold">
            {stage === 'sending' ? 'Envoi…' : 'Ton double se prépare'}
          </h1>
          <p className="text-[16px] leading-[1.45] opacity-80">
            Environ 1 minute 30. Tu peux garder cette page ouverte : la vidéo s’affiche toute seule.
          </p>
          <div className="h-2 w-full max-w-[280px] overflow-hidden rounded-full bg-white/15">
            <div
              className="bg-brand h-full rounded-full transition-all duration-1000"
              style={{ width: `${stage === 'sending' ? 5 : pct}%` }}
            />
          </div>
        </div>
      )}

      {stage === 'ready' && (
        <>
          <div className="flex flex-1 flex-col items-center gap-5 px-5 pt-4">
            <h1 className="font-display text-center text-[30px] leading-[1.05] font-extrabold">
              Voici ton double !
            </h1>
            <div className="relative aspect-[9/16] w-full max-w-[300px] overflow-hidden rounded-[28px] bg-black">
              {trial?.videoUrl ? (
                <video
                  src={trial.videoUrl}
                  controls
                  autoPlay
                  playsInline
                  controlsList="nodownload noplaybackrate"
                  disablePictureInPicture
                  onContextMenu={(e) => e.preventDefault()}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center p-6 text-center text-sm opacity-80">
                  La vidéo n’a pas pu être chargée. Recharge la page.
                </div>
              )}
              {/* Watermark: the trial is a preview, not a usable video. */}
              <div className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/45 px-3 py-1.5">
                <Logo size={18} dark />
              </div>
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="font-display -rotate-[24deg] text-[44px] font-extrabold text-white/25">
                  ESSAI REELO
                </span>
              </div>
            </div>
            <p className="max-w-[320px] text-center text-[16px] leading-[1.45] opacity-85">
              Imagine ce double qui présente tes produits, tes promos et tes astuces, tous les
              jours.
            </p>
          </div>
          <FlowFooter>
            <button
              type="button"
              className={btnPrimary}
              onClick={() => router.push('/double?offre=createur')}
            >
              Fais ta vraie pub →
            </button>
            <button
              type="button"
              className={`${btnGhost} text-cream-2`}
              onClick={() => router.push('/#tarifs')}
            >
              Voir les offres
            </button>
          </FlowFooter>
        </>
      )}

      {stage === 'failed' && (
        <>
          <div className="flex flex-1 flex-col justify-center gap-4 px-6 text-center">
            <h1 className={h1Flow}>Ton double n’a pas pu être fabriqué</h1>
            <p className="text-ink-soft text-[16px] leading-[1.45]">
              Ça arrive parfois avec certaines photos. Ton essai n’est pas perdu : réessaie avec une
              photo bien éclairée, de face.
            </p>
          </div>
          <FlowFooter>
            <button
              type="button"
              className={btnPrimary}
              onClick={() => {
                setPhoto(null);
                setVoice(null);
                setConsent(false);
                setStage('photo');
              }}
            >
              Réessayer
            </button>
          </FlowFooter>
        </>
      )}

      {stage === 'full' && (
        <>
          <div className="flex flex-1 flex-col justify-center gap-4 px-6 text-center">
            <h1 className={h1Flow}>Les essais du jour sont partis</h1>
            <p className="text-ink-soft text-[16px] leading-[1.45]">
              Beaucoup de monde a essayé aujourd’hui. Reviens demain pour ton essai gratuit, ou crée
              directement ton double.
            </p>
          </div>
          <FlowFooter>
            <button
              type="button"
              className={btnPrimary}
              onClick={() => router.push('/double?offre=createur')}
            >
              Créer mon double
            </button>
            <button type="button" className={btnGhost} onClick={close}>
              Revenir demain
            </button>
          </FlowFooter>
        </>
      )}

      <AuthSheet
        open={authOpen}
        initialMode="signup"
        onClose={() => setAuthOpen(false)}
        onSignedIn={() => void send()}
      />
    </FlowFrame>
  );
}
