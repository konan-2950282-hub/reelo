// Overlays shared by every composition: captions, client logo, Reelo badge, avatar.
import { useMemo } from 'react';
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { paginateCaptions } from './captions';
import { displayFont, sansFont } from './fonts';
import type { Word } from './plan';
import { COLORS, type Look } from './theme';

/** 0 → 1 spring starting `delay` frames into the current sequence. */
export function useEnter(delay = 0, damping = 14): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping, mass: 0.6 } });
}

export function Chip({ label, look, delay = 0 }: { label: string; look: Look; delay?: number }) {
  const p = useEnter(delay);
  return (
    <div
      style={{
        alignSelf: 'flex-start',
        background: look.accent,
        color: look.accentFg,
        fontFamily: sansFont,
        fontWeight: 700,
        fontSize: 40,
        letterSpacing: 4,
        padding: '14px 32px',
        borderRadius: 999,
        transform: `scale(${p}) rotate(${interpolate(p, [0, 1], [-8, -2])}deg)`,
      }}
    >
      {label}
    </div>
  );
}

// Ink outline from 16 offset shadows: -webkit-text-stroke + paint-order renders
// inconsistently in headless Chrome, and captions must stay legible on any video.
const OUTLINE = [
  ...Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * 2 * Math.PI;
    return `${(7 * Math.cos(a)).toFixed(1)}px ${(7 * Math.sin(a)).toFixed(1)}px 0 ${COLORS.ink}`;
  }),
  `0 10px 24px rgba(0,0,0,.45)`,
].join(', ');

export function Captions({ words, look }: { words: readonly Word[]; look: Look }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pages = useMemo(() => paginateCaptions(words), [words]);
  const ms = (frame / fps) * 1000;
  const page = pages.find((p) => ms >= p.startMs && ms < p.endMs);
  if (!page) return null;

  const pop = spring({
    frame: frame - Math.round((page.startMs / 1000) * fps),
    fps,
    config: { damping: 12, mass: 0.5 },
    durationInFrames: 8,
  });
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 330 }}>
      <div
        style={{
          maxWidth: 940,
          textAlign: 'center',
          fontFamily: displayFont,
          fontWeight: 800,
          fontSize: 92,
          lineHeight: 1.05,
          textTransform: 'uppercase',
          textWrap: 'balance',
          textShadow: OUTLINE,
          transform: `scale(${interpolate(pop, [0, 1], [0.8, 1])})`,
        }}
      >
        {page.words.map((w, i) => {
          const active = ms >= w.startMs && ms < w.endMs;
          return (
            <span key={i} style={{ color: active ? look.accent : COLORS.white }}>
              {w.text}
              {i < page.words.length - 1 ? ' ' : ''}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
}

export function BrandLogo({ src }: { src: string }) {
  return (
    <AbsoluteFill style={{ padding: 64, alignItems: 'flex-start', justifyContent: 'flex-start' }}>
      <Img
        src={src}
        style={{ height: 110, maxWidth: 360, objectFit: 'contain', borderRadius: 20 }}
      />
    </AbsoluteFill>
  );
}

/** "reel" + play-button "o" — same proportions as frontend/src/components/reelo/Logo.tsx. */
export function ReeloMark({ size, color }: { size: number; color: string }) {
  const dot = size * 0.73;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        fontFamily: displayFont,
        fontWeight: 800,
        fontSize: size,
        letterSpacing: '-0.04em',
        lineHeight: 1,
        color,
      }}
    >
      reel
      <span
        style={{
          width: dot,
          height: dot,
          marginLeft: size * 0.04,
          marginTop: size * 0.135,
          borderRadius: 999,
          background: COLORS.brand,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <span
          style={{
            width: 0,
            height: 0,
            marginLeft: size * 0.077,
            borderLeft: `${size * 0.25}px solid #fff`,
            borderTop: `${size * 0.154}px solid transparent`,
            borderBottom: `${size * 0.154}px solid transparent`,
          }}
        />
      </span>
    </span>
  );
}

export function Watermark() {
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'flex-end', padding: 56 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          background: 'rgba(26,23,20,0.55)',
          color: COLORS.cream,
          fontFamily: sansFont,
          fontWeight: 500,
          fontSize: 30,
          padding: '12px 24px',
          borderRadius: 999,
        }}
      >
        Fait avec <ReeloMark size={38} color={COLORS.cream} />
      </div>
    </AbsoluteFill>
  );
}

/** The client's "double". Muted: the global voice track carries the audio. */
export function AvatarClip({ src, look }: { src?: string | undefined; look: Look }) {
  if (src) {
    return (
      <AbsoluteFill>
        <OffthreadVideo
          src={src}
          muted
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      </AbsoluteFill>
    );
  }
  return <AvatarPlaceholder look={look} />;
}

/** Stand-in shown in previews until the avatar engine has produced a clip. */
function AvatarPlaceholder({ look }: { look: Look }) {
  const frame = useCurrentFrame();
  const talk = 0.35 + 0.65 * Math.abs(Math.sin(frame / 2.6));
  const breathe = 1 + 0.012 * Math.sin(frame / 18);
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% 38%, ${look.accent} 0%, ${look.bg} 62%)`,
        alignItems: 'center',
        justifyContent: 'flex-end',
      }}
    >
      <div
        style={{
          transform: `scale(${breathe})`,
          transformOrigin: 'bottom center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        <div
          style={{
            width: 380,
            height: 460,
            borderRadius: '48% 48% 46% 46%',
            background: '#8A5A3C',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            flexDirection: 'column',
            paddingBottom: 110,
            gap: 70,
          }}
        >
          <div style={{ display: 'flex', gap: 110 }}>
            <Eye />
            <Eye />
          </div>
          <div
            style={{
              width: 120,
              height: 18 + 46 * talk,
              borderRadius: 60,
              background: '#3B1F14',
            }}
          />
        </div>
        <div
          style={{
            width: 820,
            height: 560,
            marginTop: -40,
            borderRadius: '420px 420px 0 0',
            background: COLORS.ink,
          }}
        />
      </div>
      <AbsoluteFill style={{ alignItems: 'center', paddingTop: 210 }}>
        <div
          style={{
            fontFamily: sansFont,
            fontWeight: 700,
            fontSize: 38,
            color: COLORS.ink,
            background: COLORS.cream,
            padding: '12px 28px',
            borderRadius: 999,
            opacity: 0.9,
          }}
        >
          Ton double ici
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

function Eye() {
  return <div style={{ width: 44, height: 50, borderRadius: 999, background: '#1A1714' }} />;
}
