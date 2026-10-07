import { Composition } from 'remotion';
import { DEMO_PLANS, DEMO_SUBTITLES } from './fixtures';
import { montagePlanSchema, planDurationInFrames, subtitlesPlanSchema, TEMPLATES } from './plan';
import { Reelo } from './Reelo';
import { SousTitres } from './SousTitres';
import { FPS, HEIGHT, WIDTH } from './theme';

export function RemotionRoot() {
  return (
    <>
      {TEMPLATES.map((id) => (
        <Composition
          key={id}
          id={id}
          component={Reelo}
          schema={montagePlanSchema}
          defaultProps={DEMO_PLANS[id]}
          fps={FPS}
          width={WIDTH}
          height={HEIGHT}
          durationInFrames={FPS * 10}
          calculateMetadata={({ props }) => ({
            durationInFrames: planDurationInFrames(props, FPS),
          })}
        />
      ))}
      <Composition
        id="sous-titres"
        component={SousTitres}
        schema={subtitlesPlanSchema}
        defaultProps={DEMO_SUBTITLES}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        durationInFrames={FPS * 10}
        calculateMetadata={({ props }) => ({
          durationInFrames: Math.max(1, Math.round(props.durationSec * FPS)),
        })}
      />
    </>
  );
}
