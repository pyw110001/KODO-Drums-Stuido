import React from 'react';
import { Composition, type CalculateMetadataFunction } from 'remotion';
import {
  PRESET_THEMES,
  createSlamDunkDemoScore,
  getScoreDurationSec,
  type DrumCompositionProps,
} from '@kodo/shared';
import { DrumVideoComposition } from './DrumVideoComposition';
import {
  DEFAULT_FPS,
  DEFAULT_HEIGHT,
  DEFAULT_WIDTH,
  KODO_COMPOSITION_ID,
} from './exports';

type RootCompositionProps = DrumCompositionProps & Record<string, unknown>;

const defaultScore = createSlamDunkDemoScore();
const defaultTheme = PRESET_THEMES[0];

const calculateDrumMetadata: CalculateMetadataFunction<RootCompositionProps> = ({ props }) => {
  const score = props.score ?? defaultScore;
  const clipStartSec = Math.max(0, props.clipStartSec ?? 0);
  const fullDurationSec = getScoreDurationSec(score);
  const remainingSec = Math.max(2, fullDurationSec - clipStartSec);

  return {
    durationInFrames: Math.max(60, Math.ceil(remainingSec * DEFAULT_FPS)),
    fps: DEFAULT_FPS,
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
  };
};

const RootCompositionComponent: React.FC<RootCompositionProps> = (props) => {
  return <DrumVideoComposition {...props} />;
};

export const RemotionRoot: React.FC = () => {
  const defaultDurationFrames = Math.max(
    60,
    Math.ceil(getScoreDurationSec(defaultScore) * DEFAULT_FPS)
  );

  return (
    <Composition
      id={KODO_COMPOSITION_ID}
      component={RootCompositionComponent}
      durationInFrames={defaultDurationFrames}
      fps={DEFAULT_FPS}
      width={DEFAULT_WIDTH}
      height={DEFAULT_HEIGHT}
      calculateMetadata={calculateDrumMetadata}
      defaultProps={{
        score: defaultScore,
        theme: defaultTheme,
        qualityMode: 'production',
        clipStartSec: 0,
      }}
    />
  );
};
