// One component per scene type. Content stays above SAFE_BOTTOM (captions zone).
import { Fragment, type ReactNode } from 'react';
import { AbsoluteFill, Img, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { AvatarClip, Chip, useEnter } from './components';
import { displayFont, sansFont } from './fonts';
import type { Scene, TemplateId } from './plan';
import { COLORS, SAFE_BOTTOM, type Look } from './theme';

type SceneOf<T extends Scene['type']> = Extract<Scene, { type: T }>;

function Frame({ look, children }: { look: Look; children: ReactNode }) {
  return (
    <AbsoluteFill
      style={{
        background: look.bg,
        color: look.fg,
        padding: `220px 84px ${SAFE_BOTTOM}px`,
        justifyContent: 'center',
        gap: 48,
        fontFamily: sansFont,
      }}
    >
      <Blob look={look} />
      {children}
    </AbsoluteFill>
  );
}

/** Slow-drifting accent shape so text-only scenes never look static. */
function Blob({ look }: { look: Look }) {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        position: 'absolute',
        width: 900,
        height: 900,
        right: -380 + 30 * Math.sin(frame / 40),
        top: -260 + 30 * Math.cos(frame / 50),
        borderRadius: '42% 58% 55% 45%',
        background: look.accent,
        opacity: 0.22,
        transform: `rotate(${frame / 3}deg)`,
      }}
    />
  );
}

function Rise({ delay = 0, children }: { delay?: number; children: ReactNode }) {
  const p = useEnter(delay, 16);
  return (
    <div style={{ opacity: p, transform: `translateY(${interpolate(p, [0, 1], [60, 0])}px)` }}>
      {children}
    </div>
  );
}

const bigText = (size: number) =>
  ({
    fontFamily: displayFont,
    fontWeight: 800,
    fontSize: size,
    lineHeight: 1.02,
    letterSpacing: '-0.02em',
  }) as const;

function TitleScene({ scene, look }: { scene: SceneOf<'title'>; look: Look }) {
  const words = scene.text.split(/\s+/);
  return (
    <Frame look={look}>
      <Chip label={scene.kicker ?? look.kicker} look={look} />
      <div style={{ ...bigText(scene.text.length > 40 ? 104 : 132) }}>
        {words.map((w, i) => (
          // The space must sit outside the inline-block, or it collapses ("samedià").
          <Fragment key={i}>
            <WordPop delay={6 + i * 3}>{w}</WordPop>{' '}
          </Fragment>
        ))}
      </div>
    </Frame>
  );
}

function WordPop({ delay, children }: { delay: number; children: ReactNode }) {
  const p = useEnter(delay, 13);
  return (
    <span
      style={{
        display: 'inline-block',
        opacity: p,
        transform: `translateY(${interpolate(p, [0, 1], [40, 0])}px)`,
      }}
    >
      {children}
    </span>
  );
}

function BulletsScene({
  scene,
  look,
  numbered,
}: {
  scene: SceneOf<'bullets'>;
  look: Look;
  numbered: boolean;
}) {
  const { fps } = useVideoConfig();
  // Reveal items across the first 60 % of the scene so the voice can follow.
  const step = Math.max(6, Math.round((scene.durationSec * fps * 0.6) / scene.items.length));
  return (
    <Frame look={look}>
      <Rise>
        <div style={bigText(84)}>{scene.title}</div>
      </Rise>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 30 }}>
        {scene.items.map((item, i) => (
          <Rise key={i} delay={10 + i * step}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
              <div
                style={{
                  flex: 'none',
                  width: 84,
                  height: 84,
                  borderRadius: 999,
                  background: look.accent,
                  color: look.accentFg,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  ...bigText(48),
                }}
              >
                {numbered ? i + 1 : '✓'}
              </div>
              <div style={{ fontSize: 54, fontWeight: 700, lineHeight: 1.15 }}>{item}</div>
            </div>
          </Rise>
        ))}
      </div>
    </Frame>
  );
}

function ProductScene({ scene, look }: { scene: SceneOf<'product'>; look: Look }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const zoom = interpolate(frame, [0, scene.durationSec * fps], [1, 1.12], {
    extrapolateRight: 'clamp',
  });
  const card = useEnter(0, 15);
  const tag = useEnter(14, 9);
  return (
    <Frame look={look}>
      <div
        style={{
          position: 'relative',
          alignSelf: 'center',
          width: 820,
          height: 820,
          borderRadius: 56,
          overflow: 'hidden',
          background: COLORS.cream,
          boxShadow: '0 40px 80px rgba(26,23,20,.28)',
          transform: `scale(${interpolate(card, [0, 1], [0.85, 1])})`,
          opacity: card,
        }}
      >
        {scene.imageSrc ? (
          <Img
            src={scene.imageSrc}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: `scale(${zoom})`,
            }}
          />
        ) : (
          <AbsoluteFill
            style={{
              alignItems: 'center',
              justifyContent: 'center',
              color: COLORS.ink,
              opacity: 0.45,
              fontSize: 44,
              fontWeight: 700,
              transform: `scale(${zoom})`,
            }}
          >
            Photo du produit
          </AbsoluteFill>
        )}
      </div>
      <Rise delay={8}>
        <div style={{ ...bigText(88), textAlign: 'center' }}>{scene.name}</div>
      </Rise>
      {scene.price ? (
        <div
          style={{
            position: 'absolute',
            top: 190,
            right: 70,
            background: look.accent,
            color: look.accentFg,
            padding: '22px 36px',
            borderRadius: 28,
            ...bigText(64),
            transform: `scale(${tag}) rotate(${interpolate(tag, [0, 1], [-20, 6])}deg)`,
            boxShadow: '0 16px 40px rgba(26,23,20,.25)',
          }}
        >
          {scene.price}
        </div>
      ) : null}
    </Frame>
  );
}

function QuoteScene({ scene, look }: { scene: SceneOf<'quote'>; look: Look }) {
  return (
    <Frame look={look}>
      <Rise>
        <div style={{ ...bigText(260), color: look.accent, height: 150, lineHeight: 0.9 }}>“</div>
      </Rise>
      <Rise delay={6}>
        <div style={{ ...bigText(76), lineHeight: 1.12 }}>{scene.quote}</div>
      </Rise>
      <div style={{ display: 'flex', gap: 12 }}>
        {Array.from({ length: scene.stars }, (_, i) => (
          <Star key={i} delay={18 + i * 4} color={look.accent} />
        ))}
      </div>
      <Rise delay={22}>
        <div style={{ fontSize: 48, fontWeight: 700, opacity: 0.85 }}>— {scene.author}</div>
      </Rise>
    </Frame>
  );
}

function Star({ delay, color }: { delay: number; color: string }) {
  const p = useEnter(delay, 8);
  return (
    <span style={{ fontSize: 80, color, display: 'inline-block', transform: `scale(${p})` }}>
      ★
    </span>
  );
}

function CtaScene({ scene, look }: { scene: SceneOf<'cta'>; look: Look }) {
  const frame = useCurrentFrame();
  const pulse = 1 + 0.04 * Math.sin(frame / 4);
  const pill = useEnter(12, 10);
  return (
    <Frame look={look}>
      <Rise>
        <div style={{ ...bigText(124), textAlign: 'center' }}>{scene.text}</div>
      </Rise>
      {scene.contact ? (
        <div
          style={{
            alignSelf: 'center',
            background: look.accent,
            color: look.accentFg,
            padding: '30px 56px',
            borderRadius: 999,
            ...bigText(64),
            transform: `scale(${pill * pulse})`,
            boxShadow: '0 20px 50px rgba(26,23,20,.25)',
          }}
        >
          {scene.contact}
        </div>
      ) : null}
    </Frame>
  );
}

export function SceneView({
  scene,
  look,
  template,
}: {
  scene: Scene;
  look: Look;
  template: TemplateId;
}) {
  switch (scene.type) {
    case 'avatar':
      return <AvatarClip src={scene.src} look={look} />;
    case 'title':
      return <TitleScene scene={scene} look={look} />;
    case 'bullets':
      return <BulletsScene scene={scene} look={look} numbered={template === 'astuce'} />;
    case 'product':
      return <ProductScene scene={scene} look={look} />;
    case 'quote':
      return <QuoteScene scene={scene} look={look} />;
    case 'cta':
      return <CtaScene scene={scene} look={look} />;
  }
}
