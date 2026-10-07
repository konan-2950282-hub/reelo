'use client';

// Page 6 — Sous-titres auto (design 6.1 envoi, 6.2 style, 6.3 résultat,
// 6.4 verrouillé). Transcription is simulated until the backend ships.
// Preview the locked state with ?offre=mini.
import { useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useToast } from '@/contexts/ToastContext';
import { Thumb } from './Thumb';
import { btnGhost, btnPrimary } from './ui';
import { DEMO_ACCOUNT } from '@/lib/reelo/demo';
import { PLANS, fcfa, type PlanId } from '@/lib/reelo/offers';

type Stage = 'upload' | 'style' | 'working' | 'done';

const STYLES = [
  {
    name: 'Jaune',
    bg: '#FFC23D',
    fg: '#1A1714',
    hi: '#1A1714',
    sh: 'none',
    pad: '4px 8px',
    up: false,
  },
  {
    name: 'Contour',
    bg: 'transparent',
    fg: '#fff',
    hi: '#FFC23D',
    sh: '0 2px 0 #000, 0 -2px 0 #000, 2px 0 0 #000, -2px 0 0 #000',
    pad: '0',
    up: true,
  },
  {
    name: 'Mot surligné',
    bg: 'transparent',
    fg: '#fff',
    hi: '#FF5A1F',
    sh: '0 2px 6px rgba(0,0,0,.6)',
    pad: '0',
    up: false,
  },
  {
    name: 'Bulle',
    bg: '#fff',
    fg: '#1A1714',
    hi: '#FF5A1F',
    sh: 'none',
    pad: '4px 10px',
    up: false,
  },
];

const MAX_S = 90;

function Caption({
  s,
  size,
  children,
}: {
  s: (typeof STYLES)[number];
  size: number;
  children: [string, string];
}) {
  return (
    <span
      className="font-display rounded-lg text-center leading-[1.1] font-extrabold"
      style={{
        fontSize: size,
        padding: s.pad,
        background: s.bg,
        color: s.fg,
        textShadow: s.sh,
        textTransform: s.up ? 'uppercase' : 'none',
      }}
    >
      {children[0]} <span style={{ color: s.hi }}>{children[1]}</span>
    </span>
  );
}

function VideoBox({
  url,
  tone,
  who,
  dur,
  size,
}: {
  url: string | null;
  tone: number;
  who: string;
  dur: string;
  size?: 'lg';
}) {
  if (!url) return <Thumb tone={tone} who={who} dur={dur} size={size ?? 'md'} />;
  return (
    <video
      src={url}
      muted
      autoPlay
      loop
      playsInline
      className={`aspect-[9/16] w-full bg-black object-cover ${size === 'lg' ? 'rounded-3xl' : 'rounded-[14px]'}`}
    />
  );
}

export function Subtitles() {
  const params = useSearchParams();
  const { toast } = useToast();
  const planId = (params.get('offre') as PlanId | null) ?? DEMO_ACCOUNT.planId;
  const quota = planId === 'pro' ? null : DEMO_ACCOUNT.subtitlesQuota;
  const [used, setUsed] = useState(DEMO_ACCOUNT.subtitlesUsed);
  const [stage, setStage] = useState<Stage>('upload');
  const [style, setStyle] = useState(0);
  const [video, setVideo] = useState<{ url: string; dur: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cur = STYLES[style] ?? STYLES[0]!;

  if (planId === 'mini') {
    const createur = PLANS.find((p) => p.id === 'createur');
    return (
      <div className="flex min-h-[calc(100dvh-100px)] flex-col lg:min-h-screen">
        <div className="flex flex-1 flex-col items-center justify-center gap-[18px] px-7 text-center">
          <div className="bg-ink flex h-24 w-24 items-center justify-center rounded-full">
            <span className="flex flex-col items-center">
              <span className="border-mango h-3.5 w-5 rounded-t-xl border-4 border-b-0" />
              <span className="bg-mango h-[26px] w-[34px] rounded-md" />
            </span>
          </div>
          <h1 className="font-display max-w-[360px] text-[30px] leading-[1.05] font-extrabold tracking-[-0.02em]">
            Les sous-titres auto arrivent avec Créateur
          </h1>
          <p className="text-ink-soft max-w-[360px] text-base leading-[1.45]">
            10 vidéos sous-titrées par mois, ton logo, tes couleurs et 1 correction par vidéo.
          </p>
          <p className="font-display text-[22px] font-extrabold">
            {fcfa(createur?.priceFcfa ?? 10000)} FCFA / mois
          </p>
        </div>
        <div className="mx-auto w-full max-w-[480px] px-5 pb-4">
          <Link href="/compte?onglet=credits" className={btnPrimary}>
            Passer à Créateur
          </Link>
        </div>
      </div>
    );
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!/^video\/(mp4|quicktime|webm)$/.test(f.type)) {
      toast('Envoie une vidéo MP4 ou MOV.', 'error');
      return;
    }
    const url = URL.createObjectURL(f);
    const el = document.createElement('video');
    el.preload = 'metadata';
    el.onloadedmetadata = () => {
      const s = Math.round(el.duration || 0);
      if (s > MAX_S) {
        toast(`Ta vidéo dure ${s} s : 90 s maximum.`, 'error');
        return;
      }
      setVideo({ url, dur: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` });
      setStage('style');
    };
    el.src = url;
  }

  function apply() {
    if (quota !== null && used >= quota) {
      toast('Tu as utilisé tous tes sous-titres du mois.', 'error');
      return;
    }
    setStage('working');
    setTimeout(() => {
      setUsed((u) => u + 1);
      setStage('done');
    }, 2500);
  }

  const pct = quota ? Math.min(100, (used / quota) * 100) : 100;

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-100px)] w-full max-w-[560px] flex-col gap-4 px-5 pt-4 pb-5 lg:min-h-screen lg:py-9">
      {stage === 'upload' && (
        <>
          <h1 className="font-display text-[32px] font-extrabold tracking-[-0.02em]">
            Sous-titres auto
          </h1>
          <div className="bg-ink text-cream-2 flex flex-col gap-2.5 rounded-[20px] p-4">
            <div className="flex items-baseline justify-between">
              <span className="text-cream-2/70 text-sm font-semibold">Ce mois-ci</span>
              <span>
                <span className="font-display text-[28px] font-extrabold">{used}</span>
                <span className="text-cream-2/60 font-bold"> / {quota ?? 'illimité'}</span>
              </span>
            </div>
            <div className="h-2 rounded-full bg-[rgba(255,244,234,.15)]">
              <div className="bg-mango h-full rounded-full" style={{ width: `${pct}%` }} />
            </div>
          </div>
          <p className="text-ink-soft text-base leading-[1.4]">
            Envoie une vidéo que tu as filmée. On ajoute des sous-titres animés, façon TikTok.
          </p>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex min-h-[280px] flex-1 flex-col items-center justify-center gap-3.5 rounded-3xl border-[2.5px] border-dashed border-[#FFB08F] bg-[#FFF1E8] p-5 text-center lg:max-h-[360px]"
          >
            <span className="bg-brand flex h-16 w-16 items-center justify-center rounded-full text-[30px] text-white">
              ↑
            </span>
            <span className="text-lg font-extrabold">Choisir une vidéo</span>
            <span className="text-muted text-sm">Format vertical · 90 s max · MP4 ou MOV</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="video/mp4,video/quicktime,video/webm"
            className="hidden"
            onChange={onFile}
          />
        </>
      )}

      {(stage === 'style' || stage === 'working') && (
        <>
          <h1 className="font-display text-[28px] font-extrabold tracking-[-0.02em]">
            Choisis ton style
          </h1>
          <div className="relative w-[200px] self-center">
            <VideoBox
              url={video?.url ?? null}
              tone={2}
              who="ta vidéo · vendeur, Treichville"
              dur={video?.dur ?? '0:42'}
            />
            <div className="absolute right-2.5 bottom-[70px] left-2.5 flex justify-center">
              <Caption s={cur} size={20}>
                {['La livraison est', 'gratuite']}
              </Caption>
            </div>
            {stage === 'working' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-[14px] bg-[rgba(26,23,20,.55)]">
                <span className="bg-mango text-ink rounded-full px-2 py-[3px] text-[11px] font-bold">
                  On écoute ta vidéo…
                </span>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {STYLES.map((s, i) => (
              <button
                key={s.name}
                type="button"
                onClick={() => setStyle(i)}
                className="flex h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl bg-[#3A2E26]"
                style={{ boxShadow: i === style ? '0 0 0 3px #FF5A1F' : 'none' }}
              >
                <Caption s={s} size={15}>
                  {['Ton', 'style']}
                </Caption>
                <span className="text-cream-2 text-xs font-bold">{s.name}</span>
              </button>
            ))}
          </div>
          <div className="mt-auto pt-2">
            <button
              type="button"
              className={btnPrimary}
              disabled={stage === 'working'}
              onClick={apply}
            >
              {stage === 'working' ? 'Sous-titrage…' : 'Ajouter les sous-titres'}
            </button>
          </div>
        </>
      )}

      {stage === 'done' && (
        <>
          <div className="flex items-center gap-2.5">
            <span className="bg-ready flex h-[30px] w-[30px] items-center justify-center rounded-full font-extrabold text-white">
              ✓
            </span>
            <h1 className="font-display text-[28px] font-extrabold tracking-[-0.02em]">
              C’est prêt !
            </h1>
          </div>
          <div className="relative w-[260px] self-center">
            <VideoBox
              url={video?.url ?? null}
              tone={2}
              who="ta vidéo sous-titrée"
              dur={video?.dur ?? '0:42'}
              size="lg"
            />
            <div className="absolute right-2.5 bottom-[90px] left-2.5 flex justify-center">
              <Caption s={cur} size={24}>
                {['La livraison est', 'gratuite']}
              </Caption>
            </div>
          </div>
          <p className="text-muted text-center text-sm">
            {quota
              ? `${used} / ${quota} sous-titres utilisés ce mois-ci`
              : `${used} sous-titres ce mois-ci`}
          </p>
          <div className="mt-auto flex flex-col gap-1.5 pt-2">
            <button
              type="button"
              className={btnPrimary}
              onClick={() => toast('Le téléchargement arrive avec la vraie transcription.', 'info')}
            >
              Télécharger
            </button>
            <button
              type="button"
              className={btnGhost}
              onClick={() => {
                setVideo(null);
                setStage('upload');
              }}
            >
              Sous-titrer une autre vidéo
            </button>
          </div>
        </>
      )}
    </div>
  );
}
