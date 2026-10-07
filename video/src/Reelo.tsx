// The 5 Reelo templates share this composition; `plan.template` picks the look.
import { AbsoluteFill, Audio, Series, useVideoConfig } from 'remotion';
import { BrandLogo, Captions, Watermark } from './components';
import { sansFont } from './fonts';
import { sceneFrames, type MontagePlan } from './plan';
import { SceneView } from './scenes';
import { templateLook } from './theme';

export function Reelo(plan: MontagePlan) {
  const { fps } = useVideoConfig();
  const look = templateLook(plan.template, plan.brand);
  return (
    <AbsoluteFill style={{ background: look.bg, fontFamily: sansFont }}>
      <Series>
        {plan.scenes.map((scene, i) => (
          <Series.Sequence key={i} durationInFrames={sceneFrames(scene, fps)} premountFor={fps}>
            <SceneView scene={scene} look={look} template={plan.template} />
          </Series.Sequence>
        ))}
      </Series>
      {plan.voiceSrc ? <Audio src={plan.voiceSrc} /> : null}
      <Captions words={plan.captions} look={look} />
      {plan.brand.logoSrc ? <BrandLogo src={plan.brand.logoSrc} /> : null}
      {plan.watermark ? <Watermark /> : null}
    </AbsoluteFill>
  );
}
