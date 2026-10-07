'use client';

// Page 5 — Mes vidéos (design 5.1 grille, 5.2 actions, 5.3 supprimer, 5.4 vide).
// Preview the empty state with ?etat=vide.
import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useToast } from '@/contexts/ToastContext';
import { Thumb } from './Thumb';
import { Sheet, btnPrimary } from './ui';
import { DEMO_VIDEOS, type DemoVideo } from '@/lib/reelo/demo';

type Filter = 'all' | 'processing' | 'ready';

const EXTRA: DemoVideo = {
  id: 'v6',
  title: 'Livraison',
  type: 'Pub produit',
  tone: 0,
  caption: 'Livraison gratuite',
  status: 'ready',
  dur: '0:19',
  createdAt: '25 sept.',
};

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
  const params = useSearchParams();
  const { toast } = useToast();
  const [videos, setVideos] = useState<DemoVideo[]>(
    params.get('etat') === 'vide' ? [] : [...DEMO_VIDEOS, EXTRA],
  );
  const [filter, setFilter] = useState<Filter>('all');
  const [active, setActive] = useState<DemoVideo | null>(null);
  const [confirm, setConfirm] = useState<DemoVideo | null>(null);

  const filters: { k: Filter; l: string; n: number }[] = [
    { k: 'all', l: 'Toutes', n: videos.length },
    { k: 'processing', l: 'En cours', n: videos.filter((v) => v.status === 'processing').length },
    { k: 'ready', l: 'Prêtes', n: videos.filter((v) => v.status === 'ready').length },
  ];
  const shown = filter === 'all' ? videos : videos.filter((v) => v.status === filter);

  const soon = () => toast('Disponible avec la vraie génération vidéo.', 'info');
  const actions = [
    { l: 'Lire', i: '▶', bg: 'bg-peach', c: 'text-ink', on: soon },
    { l: 'Télécharger', i: '↓', bg: 'bg-sand', c: 'text-ink', on: soon },
    {
      l: 'Partager',
      i: '↗',
      bg: 'bg-sand',
      c: 'text-ink',
      on: () => window.open(`https://wa.me/?text=${encodeURIComponent('Ma vidéo Reelo')}`),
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
      {videos.length === 0 ? (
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
                    tone={v.tone}
                    who={v.type.toLowerCase()}
                    caption={v.caption}
                    status={v.status}
                    dur={v.dur}
                  />
                </button>
                <div className="flex items-center justify-between">
                  <div className="flex flex-col gap-px">
                    <span className="text-sm font-bold">{v.title}</span>
                    <span className="text-muted-2 text-xs">{v.createdAt}</span>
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
                <Thumb size="sm" tone={active.tone} who="" />
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-[17px] font-extrabold">{active.title}</span>
                <span className="text-muted text-[13px]">
                  {active.type}
                  {active.dur && ` · ${active.dur}`} · {active.createdAt}
                </span>
              </div>
            </div>
            {actions.map((a) => (
              <button
                key={a.l}
                type="button"
                onClick={a.on}
                disabled={a.l !== 'Supprimer' && active.status !== 'ready'}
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
              Elle sera effacée pour de bon. Ton crédit ne sera pas rendu.
            </p>
            <button
              type="button"
              onClick={() => {
                setVideos((vs) => vs.filter((v) => v.id !== confirm.id));
                setConfirm(null);
                toast('Vidéo supprimée.');
              }}
              className="bg-fail mt-2 flex h-[54px] items-center justify-center rounded-full text-[17px] font-bold text-white"
            >
              Supprimer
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
