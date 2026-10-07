'use client';

// Page 5 — Mes vidéos (design 5.1 grille, 5.2 actions, 5.3 supprimer, 5.4 vide).
// Real videos from GET /api/videos; refreshes while some are being made.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useToast } from '@/contexts/ToastContext';
import { useApi } from '@/lib/useApi';
import { frDate } from '@/lib/reelo/useCredits';
import { removeVideo, type VideoView } from '@/lib/reelo/videos';
import { Thumb } from './Thumb';
import { Sheet, btnPrimary } from './ui';

type Filter = 'all' | 'processing' | 'ready';

const TEMPLATE: Record<VideoView['template'], { l: string; tone: number }> = {
  pub: { l: 'Pub produit', tone: 1 },
  astuce: { l: 'Astuce', tone: 3 },
  annonce: { l: 'Annonce', tone: 4 },
  presentation: { l: 'Présentation', tone: 2 },
  temoignage: { l: 'Témoignage', tone: 5 },
};

const STATUS = { PROCESSING: 'processing', READY: 'ready', FAILED: 'failed' } as const;

function dur(s: number | null): string {
  if (!s) return '';
  const r = Math.round(s);
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
}

function Empty() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-[18px] px-9 py-16 text-center">
      <div className="relative h-[200px] w-[150px]">
        <div className="bg-line absolute top-5 left-0 h-[170px] w-24 -rotate-[8deg] rounded-2xl" />
        <div className="bg-brand absolute top-0 right-0 flex h-[170px] w-24 rotate-6 items-center justify-center rounded-2xl text-[44px] font-medium text-white">
          +
        </div>
      </div>
      <h2 className="font-display text-[28px] leading-[1.05] font-extrabold tracking-[-0.02em]">
        Crée ta première vidéo
      </h2>
      <p className="text-ink-soft max-w-[340px] text-base leading-[1.4]">
        Écris un texte, ton double s’occupe du reste. Prête en quelques minutes.
      </p>
      <Link href="/studio" className={`${btnPrimary} max-w-[340px]`}>
        Nouvelle vidéo
      </Link>
    </div>
  );
}

export function Videos() {
  const { toast } = useToast();
  const { data, loading, refresh } = useApi<{ items: VideoView[] }>('/api/videos', {
    staleTime: 5_000,
  });
  const videos = data?.items ?? [];
  const [filter, setFilter] = useState<Filter>('all');
  const [active, setActive] = useState<VideoView | null>(null);
  const [confirm, setConfirm] = useState<VideoView | null>(null);
  const [playing, setPlaying] = useState<VideoView | null>(null);
  const [deleting, setDeleting] = useState(false);

  // While a video is being made, refresh every 10 s.
  const making = videos.some((v) => v.status === 'PROCESSING');
  useEffect(() => {
    if (!making) return;
    const t = setInterval(() => void refresh(), 10_000);
    return () => clearInterval(t);
  }, [making, refresh]);

  const filters: { k: Filter; l: string; n: number }[] = [
    { k: 'all', l: 'Toutes', n: videos.length },
    { k: 'processing', l: 'En cours', n: videos.filter((v) => v.status === 'PROCESSING').length },
    { k: 'ready', l: 'Prêtes', n: videos.filter((v) => v.status === 'READY').length },
  ];
  const shown = filter === 'all' ? videos : videos.filter((v) => STATUS[v.status] === filter);

  async function share(v: VideoView) {
    if (!v.videoUrl) return;
    // Phones can share the file itself (WhatsApp, TikTok…); else fall back to a link.
    try {
      const blob = await (await fetch(v.videoUrl)).blob();
      const file = new File([blob], 'reelo.mp4', { type: blob.type || 'video/mp4' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: v.title });
        return;
      }
    } catch {
      // fall through
    }
    toast('Télécharge la vidéo puis publie-la depuis ton application.', 'info');
  }

  const actions = [
    {
      l: 'Lire',
      i: '▶',
      bg: 'bg-peach',
      c: 'text-ink',
      on: () => {
        setPlaying(active);
        setActive(null);
      },
    },
    {
      l: 'Télécharger',
      i: '↓',
      bg: 'bg-sand',
      c: 'text-ink',
      on: () => active?.videoUrl && window.open(active.videoUrl, '_blank'),
    },
    {
      l: 'Partager',
      i: '↗',
      bg: 'bg-sand',
      c: 'text-ink',
      on: () => active && void share(active),
    },
    {
      l: 'Supprimer',
      i: '✕',
      bg: 'bg-fail-soft',
      c: 'text-[#C42A1F]',
      on: () => {
        setConfirm(active);
        setActive(null);
      },
    },
  ];

  return (
    <div className="flex min-h-[calc(100dvh-100px)] flex-col gap-4 px-5 pt-4 pb-5 lg:min-h-screen lg:px-12 lg:py-9">
      <h1 className="font-display text-[32px] font-extrabold tracking-[-0.02em] lg:text-[40px] lg:tracking-[-0.03em]">
        Mes vidéos
      </h1>
      {loading && !data ? (
        <p className="text-muted text-sm">Chargement…</p>
      ) : videos.length === 0 ? (
        <Empty />
      ) : (
        <>
          <div className="flex gap-2">
            {filters.map((f) => (
              <button
                key={f.k}
                type="button"
                onClick={() => setFilter(f.k)}
                className={`flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-bold ${
                  filter === f.k
                    ? 'bg-ink text-white'
                    : 'text-ink bg-white shadow-[inset_0_0_0_1.5px_#E5DCD2]'
                }`}
              >
                {f.l}
                <span className="opacity-60">{f.n}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 lg:gap-4">
            {shown.map((v) => (
              <div key={v.id} className="flex flex-col gap-2">
                <button type="button" onClick={() => setActive(v)} aria-label={v.title}>
                  <Thumb
                    tone={TEMPLATE[v.template].tone}
                    who={TEMPLATE[v.template].l.toLowerCase()}
                    caption={v.title}
                    status={STATUS[v.status]}
                    dur={dur(v.durationS)}
                    src={v.posterUrl}
                  />
                </button>
                <div className="flex items-center justify-between">
                  <div className="flex flex-col gap-px">
                    <span className="text-sm font-bold">{v.title}</span>
                    <span className="text-muted-2 text-xs">
                      {v.status === 'FAILED' ? 'Échec · crédit rendu' : frDate(v.createdAt)}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="Actions"
                    onClick={() => setActive(v)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white font-extrabold tracking-[1px]"
                  >
                    ···
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* 5.2 Actions */}
      <Sheet open={!!active} onClose={() => setActive(null)}>
        {active && (
          <div className="flex flex-col gap-1.5">
            <div className="border-line flex items-center gap-3.5 border-b pb-3">
              <div className="w-12">
                <Thumb
                  size="sm"
                  tone={TEMPLATE[active.template].tone}
                  who=""
                  src={active.posterUrl}
                />
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-[17px] font-extrabold">{active.title}</span>
                <span className="text-muted text-[13px]">
                  {TEMPLATE[active.template].l}
                  {active.durationS ? ` · ${dur(active.durationS)}` : ''} ·{' '}
                  {frDate(active.createdAt)}
                </span>
              </div>
            </div>
            {actions.map((a) => (
              <button
                key={a.l}
                type="button"
                onClick={a.on}
                disabled={a.l !== 'Supprimer' && active.status !== 'READY'}
                className={`flex h-14 items-center gap-3.5 text-[17px] font-bold disabled:opacity-40 ${a.c}`}
              >
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-xl text-base ${a.bg}`}
                >
                  {a.i}
                </span>
                {a.l}
              </button>
            ))}
          </div>
        )}
      </Sheet>

      {/* Lecture */}
      <Sheet open={!!playing} onClose={() => setPlaying(null)}>
        {playing?.videoUrl && (
          <video
            src={playing.videoUrl}
            poster={playing.posterUrl ?? undefined}
            controls
            autoPlay
            playsInline
            className="bg-ink aspect-[9/16] max-h-[70dvh] self-center rounded-[22px] object-contain"
          />
        )}
      </Sheet>

      {/* 5.3 Supprimer */}
      {confirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-6"
          role="alertdialog"
        >
          <div
            className="absolute inset-0 bg-[rgba(26,23,20,.55)]"
            onClick={() => setConfirm(null)}
          />
          <div className="relative flex w-full max-w-[360px] flex-col gap-3 rounded-[28px] bg-white px-6 pt-7 pb-5 text-center">
            <h2 className="font-display text-2xl font-extrabold tracking-[-0.02em]">
              Supprimer cette vidéo ?
            </h2>
            <p className="text-ink-soft text-[15px] leading-[1.4]">
              {confirm.status === 'PROCESSING'
                ? 'Elle est en cours de création. Elle sera effacée et ton crédit ne sera pas rendu.'
                : 'Elle sera effacée pour de bon. Ton crédit ne sera pas rendu.'}
            </p>
            <button
              type="button"
              disabled={deleting}
              onClick={async () => {
                setDeleting(true);
                try {
                  await removeVideo(confirm.id);
                  setConfirm(null);
                  await refresh();
                  toast('Vidéo supprimée.');
                } catch (e) {
                  toast((e as Error).message, 'error');
                } finally {
                  setDeleting(false);
                }
              }}
              className="bg-fail mt-2 flex h-[54px] items-center justify-center rounded-full text-[17px] font-bold text-white disabled:opacity-60"
            >
              {deleting ? 'Suppression…' : 'Supprimer'}
            </button>
            <button
              type="button"
              onClick={() => setConfirm(null)}
              className="flex h-[46px] items-center justify-center text-base font-bold"
            >
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
