// "Sous-titres auto": the client's own video + animated captions, no avatar.
import { AbsoluteFill, OffthreadVideo } from 'remotion';
import { BrandLogo, Captions, Watermark } from './components';
import { sansFont } from './fonts';
import type { SubtitlesPlan } from './plan';
import { COLORS, templateLook } from './theme';

export function SousTitres(plan: SubtitlesPlan) {
  const look = templateLook('pub', plan.brand);
  return (
    <AbsoluteFill style={{ background: COLORS.ink }}>
      {plan.videoSrc ? (
        <OffthreadVideo
          src={plan.videoSrc}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : (
        <AbsoluteFill
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            background: `linear-gradient(160deg, #3a332c 0%, ${COLORS.ink} 70%)`,
            color: COLORS.cream,
            fontFamily: sansFont,
            fontWeight: 700,
            fontSize: 48,
            opacity: 0.8,
          }}
        >
          Ta vidéo ici
        </AbsoluteFill>
      )}
      <Captions words={plan.captions} look={look} />
      {plan.brand.logoSrc ? <BrandLogo src={plan.brand.logoSrc} /> : null}
      {plan.watermark ? <Watermark /> : null}
    </AbsoluteFill>
  );
}
