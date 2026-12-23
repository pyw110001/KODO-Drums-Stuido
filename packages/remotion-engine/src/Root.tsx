import React from 'react';
import { Composition, type CalculateMetadataFunction } from 'remotion';
import {
  PRESET_THEMES,
  createKiramekuTokiFullScore,
  createSlamDunkDemoScore,
  createSlamDunkFullScore,
  SUMMER_GYM,
  SUMMER_COAST,
  getScoreDurationSec,
  getThemeById,
  type DrumCompositionProps,
} from '@kodo/shared';
import { DrumVideoComposition } from './DrumVideoComposition';
import {
  DEFAULT_FPS,
  DEFAULT_HEIGHT,
  DEFAULT_WIDTH,
  KAMAKURA_COMPOSITION_ID,
  KODO_COMPOSITION_ID,
} from './exports';

type RootCompositionProps = DrumCompositionProps & Record<string, unknown>;

const defaultScore = createSlamDunkDemoScore();
const defaultTheme = PRESET_THEMES[0];
const kamakuraBaseScore = createKiramekuTokiFullScore();
// Clear relative /api/assets URL in standalone Remotion defaultProps so offline `remotion still` never 404s
// when the Express server isn't running; pass `--props` with an explicit audio URL for muxed video renders.
const kamakuraDefaultScore = {
  ...kamakuraBaseScore,
  audio: {
    ...kamakuraBaseScore.audio,
    originalAudioUrl: '',
  },
};
const kamakuraTheme = getThemeById(SUMMER_COAST);
const gymFull = createSlamDunkFullScore();
const gymDefaultScore = { ...gymFull, audio: { ...gymFull.audio, originalAudioUrl: '' } };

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
  const kamakuraDurationFrames = Math.max(
    60,
    Math.ceil(getScoreDurationSec(kamakuraDefaultScore) * DEFAULT_FPS)
  );

  return (
    <>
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
      <Composition
        id={KAMAKURA_COMPOSITION_ID}
        component={RootCompositionComponent}
        durationInFrames={kamakuraDurationFrames}
        fps={DEFAULT_FPS}
        width={DEFAULT_WIDTH}
        height={DEFAULT_HEIGHT}
        calculateMetadata={calculateDrumMetadata}
        defaultProps={{
          score: kamakuraDefaultScore,
          theme: kamakuraTheme,
          qualityMode: 'production',
          clipStartSec: 0,
        }}
      />
      <Composition
        id="ShohokuGym16x9"
        component={RootCompositionComponent}
        durationInFrames={Math.ceil(getScoreDurationSec(gymDefaultScore) * DEFAULT_FPS)}
        fps={DEFAULT_FPS}
        width={DEFAULT_WIDTH}
        height={DEFAULT_HEIGHT}
        calculateMetadata={calculateDrumMetadata}
        defaultProps={{
          score: gymDefaultScore,
          theme: getThemeById(SUMMER_GYM),
          qualityMode: 'production',
          clipStartSec: 0,
        }}
      />
    </>
  );
};
