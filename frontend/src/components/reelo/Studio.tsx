'use client';

// Page 4 — Studio : créer une vidéo (design 4.1 → 4.9).
// Generation is simulated until the video pipeline ships. Preview states:
// Plan limits (models, max duration) and the credit count are real
// (GET /api/credits); the generation itself is still simulated and does not
// spend credits yet. Preview the failure screen with ?etat=echec (4.9).
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/contexts/ToastContext';
import { Steps } from './Steps';
import { Thumb } from './Thumb';
import { FlowFooter, FlowFrame, Lock, Segmented, Sheet, btnGhost, btnPrimary, h1Flow } from './ui';
import { PayPanel } from './Pay';
import {
  RECHARGE_PACKS,
  fcfa,
  rechargePrice,
  rechargeSaving,
  type RechargePack,
  type VideoModel,
} from '@/lib/reelo/offers';
import type { PayFrom } from '@/lib/reelo/pay';
import { useCredits } from '@/lib/reelo/useCredits';
import { writeScript } from '@/lib/reelo/scripts';
import { fetchVideo, orderVideo, VideoError, type VideoView } from '@/lib/reelo/videos';
import { doubleError, uploadPrivate } from '@/lib/reelo/double';

type Stage = 'model' | 'text' | 'preview' | 'generating' | 'ready' | 'failed';
type TextMode = 'write' | 'ai' | 'audio';

const MODELS: { id: VideoModel; name: string; tone: number }[] = [
  { id: 'pub', name: 'Pub produit', tone: 1 },
  { id: 'astuce', name: 'Astuce', tone: 3 },
  { id: 'annonce', name: 'Annonce', tone: 4 },
  { id: 'presentation', name: 'Présentation', tone: 2 },
  { id: 'temoignage', name: 'Témoignage', tone: 5 },
];

const MUSIC = ['Afro chill', 'Coupé-décalé', 'Calme', 'Sans musique'];

const MINI_WAVE = [
  6, 10, 16, 12, 18, 8, 14, 20, 10, 6, 12, 18, 16, 8, 10, 14, 20, 12, 6, 10, 16, 8, 12, 18, 10, 6,
  14, 8, 10, 6,
];

/** ~2.6 words per second of French speech. */
function estimateSeconds(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.round(words / 2.6);
}

function ProgressRing({ value }: { value: number }) {
  return (
    <div
      className="flex h-[150px] w-[150px] items-center justify-center rounded-full"
      style={{
        background: `conic-gradient(#FF5A1F 0 ${value}%, rgba(255,244,234,.12) ${value}% 100%)`,
      }}
    >
      <div className="bg-ink font-display flex h-[122px] w-[122px] items-center justify-center rounded-full text-[38px] font-extrabold">
        {Math.round(value)} %
      </div>
    </div>
  );
}

export function Studio() {
  const router = useRouter();
  const { toast } = useToast();
  const { summary, total: credits, refresh: refreshCredits } = useCredits();
  const allowed: readonly VideoModel[] = summary?.rules.models ?? ['pub', 'astuce'];
  const maxS = summary?.rules.maxSeconds ?? 30;

  const [stage, setStage] = useState<Stage>('model');
  const [model, setModel] = useState(0);
  const [mode, setMode] = useState<TextMode>('write');
  const [text, setText] = useState('');
  const [topic, setTopic] = useState('');
  // Every version Claude wrote (edits are saved in place); aiIdx = the one shown.
  const [aiVersions, setAiVersions] = useState<string[]>([]);
  const [aiIdx, setAiIdx] = useState<number | null>(null);
  const [aiEditing, setAiEditing] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [audio, setAudio] = useState<{
    name: string;
    url: string;
    dur: string;
    blob: Blob;
  } | null>(null);
  const [recording, setRecording] = useState(false);
  const [music, setMusic] = useState(0);
  const [noCredits, setNoCredits] = useState(false);
  const [progress, setProgress] = useState(0);
  const [videoId, setVideoId] = useState<string | null>(null);
  const [video, setVideo] = useState<VideoView | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const limitedModels = allowed.length < MODELS.length;
  const chosen = MODELS[model] ?? MODELS[0]!;
  const aiScript = aiIdx === null ? '' : (aiVersions[aiIdx] ?? '');

  async function askAI(another: boolean) {
    setAiLoading(true);
    setAiError(null);
    setAiEditing(false);
    try {
      const script = await writeScript({
        model: chosen.id,
        topic,
        ...(another ? { previous: aiVersions } : {}),
      });
      setAiVersions((v) => [...v, script]);
      setAiIdx(aiVersions.length);
    } catch (e) {
      setAiError((e as Error).message);
    } finally {
      setAiLoading(false);
    }
  }

  function editAI(value: string) {
    if (aiIdx === null) return;
    setAiVersions((v) => v.map((s, i) => (i === aiIdx ? value : s)));
  }
  const scriptText = mode === 'ai' ? aiScript : text;
  const seconds = estimateSeconds(scriptText);

  // Follow the real generation: poll the video, animate the ring meanwhile.
  useEffect(() => {
    if (stage !== 'generating' || !videoId) return;
    let stop = false;
    const started = Date.now();
    let faceAt: number | null = null;
    const tick = setInterval(() => {
      const t = (Date.now() - started) / 1000;
      setProgress((p) =>
        Math.max(
          p,
          faceAt === null
            ? Math.min(30, 5 + t * 2)
            : Math.min(92, 35 + (Date.now() - faceAt) / 2000),
        ),
      );
    }, 500);
    async function poll() {
      while (!stop) {
        try {
          const v = await fetchVideo(videoId as string);
          setVideo(v);
          if (v.step === 'face' && faceAt === null) faceAt = Date.now();
          if (v.status === 'READY') {
            setProgress(100);
            setStage('ready');
            return;
          }
          if (v.status === 'FAILED') {
            setGenError(null);
            setStage('failed');
            void refreshCredits();
            return;
          }
        } catch {
          // network hiccup: keep polling
        }
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
    void poll();
    return () => {
      stop = true;
      clearInterval(tick);
    };
  }, [stage, videoId, refreshCredits]);

  const close = () => router.push('/app');

  async function toggleRecord() {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const started = Date.now();
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const s = Math.round((Date.now() - started) / 1000);
        const blob = new Blob(chunks, { type: rec.mimeType });
        setAudio({
          name: 'mon-audio.webm',
          blob,
          url: URL.createObjectURL(blob),
          dur: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`,
        });
        setRecording(false);
      };
      recorder.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      toast('Autorise le micro pour enregistrer ta voix.', 'error');
    }
  }

  function onImport(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    const el = new Audio(url);
    el.onloadedmetadata = () => {
      const s = Math.round(el.duration || 0);
      setAudio({
        name: f.name,
        blob: f,
        url,
        dur: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`,
      });
    };
  }

  const canPreview =
    mode === 'audio' ? !!audio : mode === 'ai' ? !!aiScript : text.trim().length > 0;
  const tooLong = mode !== 'audio' && seconds > maxS;

  async function generate() {
    if (credits <= 0) {
      setNoCredits(true);
      return;
    }
    setVideo(null);
    setVideoId(null);
    setGenError(null);
    setProgress(0);
    setStage('generating');
    try {
      const id =
        mode === 'audio' && audio
          ? await orderVideo({
              template: chosen.id,
              clipId: await uploadPrivate('clip', audio.blob),
            })
          : await orderVideo({ template: chosen.id, script: scriptText });
      void refreshCredits();
      setVideoId(id);
    } catch (e) {
      if (e instanceof VideoError && e.code === 'INSUFFICIENT_CREDITS') {
        setStage('preview');
        setNoCredits(true);
        return;
      }
      // Nothing was ordered, so no credit was spent.
      setGenError(e instanceof VideoError ? e.message : doubleError(e));
      setStage('failed');
    }
  }

  async function share(target: 'whatsapp' | 'tiktok' | 'instagram') {
    if (target === 'whatsapp') {
      window.open(`https://wa.me/?text=${encodeURIComponent('Ma nouvelle vidéo Reelo')}`);
      return;
    }
    toast('Télécharge la vidéo puis publie-la depuis l’app ' + target + '.', 'info');
  }

  // ───────── Generating (4.6) ─────────
  if (stage === 'generating') {
    const steps = [
      { l: 'Ta voix', done: video?.step === 'face', active: video?.step !== 'face' },
      { l: 'Ton visage qui parle', done: false, active: video?.step === 'face' },
      { l: 'Finitions', done: false, active: false },
    ];
    return (
      <FlowFrame dark>
        <div className="flex flex-1 flex-col items-center justify-center gap-6 px-7 text-center">
          <ProgressRing value={progress} />
          <h1 className="font-display text-[32px] leading-[1.05] font-extrabold tracking-[-0.02em]">
            Ton double prépare ta vidéo
          </h1>
          <div className="flex w-full flex-col gap-2.5 text-left">
            {steps.map((g) => (
              <div
                key={g.l}
                className="flex items-center gap-3 rounded-[14px] bg-[rgba(255,244,234,.06)] px-3.5 py-3"
              >
                <span
                  className="text-ink flex h-6 w-6 items-center justify-center rounded-full text-[13px] font-extrabold"
                  style={{
                    background: g.done ? '#1F9D55' : g.active ? '#FFC23D' : 'rgba(255,244,234,.2)',
                  }}
                >
                  {g.done ? '✓' : g.active ? '…' : ''}
                </span>
                <span
                  className={`text-[15px] font-semibold ${g.done || g.active ? 'text-cream-2' : 'text-cream-2/60'}`}
                >
                  {g.l}
                </span>
              </div>
            ))}
          </div>
          <p className="text-cream-2/75 text-[15px]">
            On te prévient dès que c’est prêt. Tu peux fermer l’app.
          </p>
        </div>
        <FlowFooter>
          <button
            type="button"
            onClick={close}
            className="flex h-[54px] items-center justify-center rounded-full text-base font-bold shadow-[inset_0_0_0_2px_#FFF4EA]"
          >
            Retour à l’accueil
          </button>
        </FlowFooter>
      </FlowFrame>
    );
  }

  // ───────── Failed (4.9) ─────────
  if (stage === 'failed') {
    return (
      <FlowFrame>
        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-7 text-center">
          <div className="bg-fail flex h-28 w-28 items-center justify-center rounded-full text-[60px] font-extrabold text-white">
            !
          </div>
          <h1 className="font-display text-[32px] leading-[1.05] font-extrabold tracking-[-0.02em]">
            Oups, ta vidéo n’a pas marché
          </h1>
          <p className="text-ink-soft text-base leading-[1.45]">
            {genError ?? 'Ton crédit t’a été rendu. Ton texte est gardé, tu peux relancer.'}
          </p>
        </div>
        <FlowFooter>
          <button type="button" className={btnPrimary} onClick={() => setStage('preview')}>
            Réessayer
          </button>
          <a href="https://wa.me/" className={btnGhost}>
            Contacter le support
          </a>
        </FlowFooter>
      </FlowFrame>
    );
  }

  return (
    <FlowFrame>
      {stage === 'model' && (
        <>
          <Steps step={1} total={5} title="Modèle" onClose={close} />
          <div className="flex flex-1 flex-col gap-3.5 px-5 pt-1">
            <h1 className={h1Flow}>Quel type de vidéo ?</h1>
            <div className="grid grid-cols-3 gap-2.5">
              {MODELS.map((m, i) => {
                const locked = !allowed.includes(m.id);
                return (
                  <button
                    key={m.name}
                    type="button"
                    disabled={locked}
                    onClick={() => setModel(i)}
                    className="flex flex-col gap-1.5 text-left"
                  >
                    <span
                      className="relative block rounded-[14px]"
                      style={{ boxShadow: model === i ? '0 0 0 3px #FF5A1F' : 'none' }}
                    >
                      <Thumb size="sm" tone={m.tone} who={m.name} />
                      {locked && (
                        <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-[14px] bg-[rgba(26,23,20,.62)] p-2 text-center">
                          <Lock />
                          <span className="text-[11px] leading-[1.2] font-bold text-white">
                            Passe à Créateur
                          </span>
                        </span>
                      )}
                    </span>
                    <span className="text-center text-[13px] font-bold">{m.name}</span>
                  </button>
                );
              })}
            </div>
            {limitedModels && (
              <div className="bg-ink text-cream-2 flex items-center gap-3 rounded-2xl px-4 py-3.5">
                <span className="flex-1 text-sm leading-[1.35]">
                  Débloque les 5 modèles avec l’offre Créateur.
                </span>
                <button
                  type="button"
                  onClick={() => router.push('/compte?onglet=credits')}
                  className="bg-mango text-ink flex h-10 items-center rounded-full px-3.5 text-sm font-extrabold"
                >
                  Voir
                </button>
              </div>
            )}
          </div>
          <FlowFooter>
            <button type="button" className={btnPrimary} onClick={() => setStage('text')}>
              Continuer avec {chosen.name}
            </button>
          </FlowFooter>
        </>
      )}

      {stage === 'text' && (
        <>
          <Steps
            step={2}
            total={5}
            title="Ton texte"
            onBack={() => setStage('model')}
            onClose={close}
          />
          <div className="flex flex-1 flex-col gap-3.5 px-5 pt-1">
            <Segmented
              value={mode}
              onChange={setMode}
              options={[
                { value: 'write', label: 'J’écris' },
                { value: 'ai', label: 'L’IA écrit' },
                { value: 'audio', label: 'Mon audio' },
              ]}
            />

            {mode === 'write' && (
              <>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Écris ce que ton double va dire…"
                  className="h-[380px] resize-none rounded-[20px] bg-white p-[18px] text-lg leading-normal shadow-[inset_0_0_0_2px_#FF5A1F] outline-none"
                />
                <div className="flex flex-col gap-2">
                  <div className="flex justify-between text-sm">
                    <span className={`font-bold ${tooLong ? 'text-fail' : ''}`}>
                      ≈ {seconds} s de vidéo
                    </span>
                    <span className="text-muted">max. {maxS} s</span>
                  </div>
                  <div className="bg-line h-2 rounded-full">
                    <div
                      className={`h-full rounded-full ${tooLong ? 'bg-fail' : 'bg-brand'}`}
                      style={{ width: `${Math.min(100, (seconds / maxS) * 100)}%` }}
                    />
                  </div>
                </div>
              </>
            )}

            {mode === 'ai' && (
              <>
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-bold">De quoi tu veux parler ?</span>
                  <textarea
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Ex. : promo -20 % sur mes sacs en wax ce week-end"
                    className="min-h-[72px] resize-none rounded-2xl bg-white px-4 py-3.5 text-base leading-[1.4] shadow-[inset_0_0_0_1.5px_#E5DCD2] outline-none"
                  />
                </label>
                {aiError && (
                  <p className="bg-fail-soft text-fail-ink rounded-[14px] px-4 py-3 text-[15px] leading-[1.4] font-semibold">
                    {aiError}
                  </p>
                )}
                {aiIdx === null ? (
                  <button
                    type="button"
                    disabled={topic.trim().length < 3 || aiLoading}
                    onClick={() => void askAI(false)}
                    className="bg-ink text-cream-2 flex h-12 items-center justify-center rounded-full font-bold disabled:opacity-40"
                  >
                    {aiLoading ? 'L’IA écrit ton script…' : 'Écrire mon script'}
                  </button>
                ) : (
                  <div className="flex flex-col gap-3 rounded-[20px] bg-white p-[18px] shadow-[inset_0_0_0_2px_#FF5A1F]">
                    <div className="flex items-center justify-between">
                      <span className="bg-peach text-brand-deep rounded-full px-2.5 py-1 text-xs font-extrabold">
                        Script proposé
                      </span>
                      <span
                        className={`text-[13px] ${estimateSeconds(aiScript) > maxS ? 'text-fail font-bold' : 'text-muted'}`}
                      >
                        ≈ {estimateSeconds(aiScript)} s · max. {maxS} s
                      </span>
                    </div>
                    {aiEditing ? (
                      <textarea
                        value={aiScript}
                        onChange={(e) => editAI(e.target.value)}
                        className="min-h-[140px] resize-none text-[17px] leading-normal outline-none"
                      />
                    ) : (
                      <p className="text-[17px] leading-normal">{aiScript}</p>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setAiEditing((e) => !e)}
                        className="flex h-10 items-center rounded-full px-3.5 text-sm font-bold shadow-[inset_0_0_0_1.5px_#1A1714]"
                      >
                        {aiEditing ? 'Terminé' : 'Modifier'}
                      </button>
                      <button
                        type="button"
                        disabled={aiLoading || topic.trim().length < 3}
                        onClick={() => void askAI(true)}
                        className="flex h-10 items-center rounded-full px-3.5 text-sm font-bold shadow-[inset_0_0_0_1.5px_#1A1714] disabled:opacity-40"
                      >
                        {aiLoading ? 'Ça arrive…' : 'Autre version'}
                      </button>
                      {aiVersions.length > 1 && (
                        <span className="text-muted ml-auto flex items-center gap-1 text-[13px] font-bold">
                          <button
                            type="button"
                            aria-label="Version précédente"
                            disabled={aiIdx === 0}
                            onClick={() => setAiIdx((i) => Math.max(0, (i ?? 0) - 1))}
                            className="h-8 w-8 rounded-full disabled:opacity-30"
                          >
                            ‹
                          </button>
                          {aiIdx + 1}/{aiVersions.length}
                          <button
                            type="button"
                            aria-label="Version suivante"
                            disabled={aiIdx === aiVersions.length - 1}
                            onClick={() =>
                              setAiIdx((i) => Math.min(aiVersions.length - 1, (i ?? 0) + 1))
                            }
                            className="h-8 w-8 rounded-full disabled:opacity-30"
                          >
                            ›
                          </button>
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            {mode === 'audio' && (
              <>
                <p className="text-ink-soft text-[15px] leading-[1.4]">
                  Ta vraie voix, ton double fait le reste.
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={toggleRecord}
                    className="flex h-[140px] flex-col items-center justify-center gap-3 rounded-[20px] bg-white shadow-[inset_0_0_0_1.5px_#F0E4D7]"
                  >
                    <span className="bg-fail flex h-14 w-14 items-center justify-center rounded-full">
                      <span
                        className={`h-4 w-4 bg-white ${recording ? 'rounded-[3px]' : 'rounded-full'}`}
                      />
                    </span>
                    <span className="text-[15px] font-bold">
                      {recording ? 'Arrêter' : 'Enregistrer'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="flex h-[140px] flex-col items-center justify-center gap-3 rounded-[20px] bg-white shadow-[inset_0_0_0_1.5px_#F0E4D7]"
                  >
                    <span className="bg-ink flex h-14 w-14 items-center justify-center rounded-full text-[26px] text-white">
                      ↑
                    </span>
                    <span className="text-[15px] font-bold">Importer</span>
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={onImport}
                  />
                </div>
                {audio && (
                  <div className="flex items-center gap-3 rounded-[18px] bg-white px-4 py-3.5 shadow-[inset_0_0_0_2px_#FF5A1F]">
                    <button
                      type="button"
                      aria-label="Écouter"
                      onClick={() => void new Audio(audio.url).play()}
                      className="bg-brand flex h-10 w-10 flex-none items-center justify-center rounded-full"
                    >
                      <span className="ml-[3px] h-0 w-0 border-y-8 border-l-12 border-y-transparent border-l-white" />
                    </button>
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <span className="truncate text-sm font-bold">{audio.name}</span>
                      <span className="flex h-5 items-center gap-0.5">
                        {MINI_WAVE.map((h, i) => (
                          <span
                            key={i}
                            className="w-[3px] rounded-full bg-[#FFB08F]"
                            style={{ height: h }}
                          />
                        ))}
                      </span>
                    </div>
                    <span className="font-mono text-[13px]">{audio.dur}</span>
                  </div>
                )}
              </>
            )}
          </div>
          <FlowFooter>
            <button
              type="button"
              className={btnPrimary}
              disabled={!canPreview || tooLong}
              onClick={() => {
                if (mode === 'ai' && aiEditing) setAiEditing(false);
                setStage('preview');
              }}
            >
              {mode === 'ai' && aiScript ? 'Utiliser ce script' : 'Voir l’aperçu gratuit'}
            </button>
          </FlowFooter>
        </>
      )}

      {stage === 'preview' && (
        <>
          <Steps
            step={3}
            total={5}
            title="Aperçu"
            onBack={() => setStage('text')}
            onClose={close}
          />
          <div className="flex flex-1 flex-col gap-3.5 px-5">
            <div className="relative w-[240px] self-center">
              <Thumb
                tone={4}
                who="ton visage animé apparaîtra ici"
                caption={(scriptText || 'Ton message').split(/[.!?]/)[0]?.slice(0, 40) ?? ''}
                dur={`0:${String(mode === 'audio' ? 26 : seconds).padStart(2, '0')}`}
              />
              <span className="bg-ink text-cream-2 absolute top-2.5 left-2.5 rounded-full px-[9px] py-1 text-[11px] font-extrabold">
                Aperçu
              </span>
            </div>
            <div className="text-[15px] font-bold">Musique</div>
            <div className="flex flex-wrap gap-2">
              {MUSIC.map((m, i) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMusic(i)}
                  className={`flex h-10 items-center rounded-full px-3.5 text-sm font-bold ${
                    music === i
                      ? 'bg-ink text-white'
                      : 'text-ink bg-white shadow-[inset_0_0_0_1.5px_#E5DCD2]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <FlowFooter bordered>
            <button type="button" className={btnPrimary} onClick={() => void generate()}>
              Générer — 1 crédit
            </button>
            <p className="text-muted text-center text-[13px]">
              Il te reste {credits} crédit{credits > 1 ? 's' : ''}
            </p>
          </FlowFooter>
        </>
      )}

      {stage === 'ready' && (
        <>
          <Steps step={5} total={5} title="Prête !" onClose={close} />
          <div className="flex flex-1 flex-col gap-3 px-5">
            {video?.videoUrl ? (
              <video
                src={video.videoUrl}
                poster={video.posterUrl ?? undefined}
                controls
                playsInline
                className="bg-ink aspect-[9/16] w-[220px] self-center rounded-[22px] object-cover"
              />
            ) : (
              <div className="w-[220px] self-center">
                <Thumb tone={4} who="ta vidéo · avec ton double" caption="Ta vidéo" />
              </div>
            )}
            <div className="rounded-[14px] bg-[#FFF0C7] px-3.5 py-2.5 text-[13px] leading-[1.35] font-semibold">
              Active l’étiquette « contenu IA » quand tu publies.
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => void share('whatsapp')}
                className="flex h-12 items-center justify-center rounded-[14px] bg-[#25D366] text-sm font-extrabold text-white"
              >
                WhatsApp
              </button>
              <button
                type="button"
                onClick={() => void share('tiktok')}
                className="flex h-12 items-center justify-center rounded-[14px] bg-[#111] text-sm font-extrabold text-white"
              >
                TikTok
              </button>
              <button
                type="button"
                onClick={() => void share('instagram')}
                className="flex h-12 items-center justify-center rounded-[14px] bg-[#C13584] text-sm font-extrabold text-white"
              >
                Instagram
              </button>
            </div>
          </div>
          <FlowFooter>
            {video?.videoUrl && (
              <a href={video.videoUrl} download className={btnPrimary}>
                Télécharger
              </a>
            )}
            <button type="button" className={btnGhost} onClick={() => router.push('/videos')}>
              Voir mes vidéos
            </button>
          </FlowFooter>
        </>
      )}

      {/* 4.8 — Plus de crédits */}
      <Sheet open={noCredits} onClose={() => setNoCredits(false)}>
        <h2 className="font-display text-[28px] leading-[1.05] font-extrabold tracking-[-0.02em]">
          Plus de crédits
        </h2>
        <p className="text-ink-soft text-[15px] leading-[1.4]">
          Ton aperçu est gardé. Recharge pour générer ta vidéo.
        </p>
        <RechargeChoices from="studio" />
        <button
          type="button"
          className={btnGhost}
          onClick={() => router.push('/compte?onglet=credits')}
        >
          Changer d’offre
        </button>
      </Sheet>
    </FlowFrame>
  );
}

export function RechargeChoices({ from }: { from: PayFrom }) {
  const [qty, setQty] = useState<RechargePack>(1);
  const [paying, setPaying] = useState(false);
  if (paying)
    return <PayPanel item={`recharge-${qty}`} from={from} onBack={() => setPaying(false)} />;
  return (
    <>
      {RECHARGE_PACKS.map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => setQty(n)}
          className={`flex items-center justify-between rounded-2xl px-4 py-3.5 text-left ${
            qty === n ? 'shadow-[inset_0_0_0_2.5px_#FF5A1F]' : 'shadow-[inset_0_0_0_1.5px_#F0E4D7]'
          }`}
        >
          <span className="flex flex-col gap-0.5">
            <span className="text-base font-bold">
              {n} crédit{n > 1 ? 's' : ''}
            </span>
            <span className="text-muted text-[13px]">
              {n} vidéo{n > 1 ? 's' : ''}
            </span>
          </span>
          <span className="flex flex-col items-end gap-1">
            {rechargeSaving(n) > 0 && (
              <span className="bg-mango rounded-full px-2 py-[3px] text-[11px] font-extrabold">
                −{fcfa(rechargeSaving(n))} FCFA
              </span>
            )}
            <span className="text-base font-extrabold">{fcfa(rechargePrice(n))} FCFA</span>
          </span>
        </button>
      ))}
      <button type="button" className={btnPrimary} onClick={() => setPaying(true)}>
        Recharger {fcfa(rechargePrice(qty))} FCFA
      </button>
    </>
  );
}
