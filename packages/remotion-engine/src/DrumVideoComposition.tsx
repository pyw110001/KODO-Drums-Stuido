import React, { useMemo } from 'react';
import { AbsoluteFill, Audio, useCurrentFrame, useVideoConfig } from 'remotion';
import {
  createLionClickTrack,
  studioUrl,
  getBeatsPerMeasure,
  getResolvedScene3D,
  getSectionAtMeasure,
  usesLionField,
  type DrumCompositionProps,
} from '@kodo/shared';
import { AnimeHud } from './layers/AnimeHud';
import { BackdropWorld } from './layers/BackdropWorld';
import { ClimaxOverlay } from './layers/ClimaxOverlay';
import { ScoreLightStaff } from './layers/ScoreLightStaff';
import { VfxField } from './layers/VfxField';
import { ThreeScoreStage } from './three/ThreeScoreStage';
import { computeCameraRig } from './utils/cameraRig';
import { renderTiming } from './utils/renderTiming';
import { clamp } from './utils/deterministic';

export const DrumVideoComposition: React.FC<DrumCompositionProps> = ({
  score,
  theme,
  showSceneName,
  qualityMode = 'production',
  clipStartSec = 0,
  animeStyleOverride,
  renderScale = 1,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const { hits: timedHits, clock } = renderTiming(score);
  const practiceTrack = useMemo(() => (
    score.audio.metronomeExercise && !score.audio.originalAudioUrl && score.audio.mix.clickGain > .01
      ? createLionClickTrack(score) : undefined
  ), [score]);
  const beatsPerMeasure = getBeatsPerMeasure(score);

  // Absolute song playback clock accounting for partial clip start offsets
  const safeClipStart = Math.max(0, clipStartSec || 0);
  const songTimeSec = safeClipStart + frame / fps;
  const effectiveFrame = Math.round(songTimeSec * fps);

  const currentBeat = clock.toBeat(songTimeSec);
  const currentMeasure = Math.max(1, Math.floor(currentBeat / beatsPerMeasure) + 1);
  const currentSection = getSectionAtMeasure(currentMeasure, score.sections);
  const sectionEnergy = currentSection?.energy ?? 0.65;

  const scene3d = useMemo(() => getResolvedScene3D(theme), [theme]);
  const camera = scene3d.enabled !== false ? null : computeCameraRig({
    timeSec: songTimeSec,
    timedHits,
    camera: theme.camera,
    sectionEnergy,
  });

  const hasOriginalAudio = Boolean(
    score.audio?.originalAudioUrl &&
      score.audio.originalAudioUrl.trim().length > 0 &&
      (score.audio.mix?.originalGain ?? 1) > 0.001
  );

  const isEnvPreview = !camera && Boolean(scene3d.environmentPreviewMode);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: theme.palette.bgBase,
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      {!camera ? (
        <ThreeScoreStage
          score={score}
          theme={theme}
          qualityMode={qualityMode}
          clipStartSec={safeClipStart}
          animeStyleOverride={animeStyleOverride}
          renderScale={renderScale}
        />
      ) : (
        <>
          {/* Legacy 2D Layers fallback */}
          <BackdropWorld
            theme={theme}
            timeSec={songTimeSec}
            sectionEnergy={sectionEnergy}
            camera={camera}
            qualityMode={qualityMode}
          />
          <VfxField
            theme={theme}
            timedHits={timedHits}
            timeSec={songTimeSec}
            sectionEnergy={sectionEnergy}
            camera={camera}
            qualityMode={qualityMode}
          />
          <ScoreLightStaff
            score={score}
            theme={theme}
            timedHits={timedHits}
            currentBeat={currentBeat}
            timeSec={songTimeSec}
            sectionEnergy={sectionEnergy}
            camera={camera}
            qualityMode={qualityMode}
          />
          <ClimaxOverlay
            theme={theme}
            frame={effectiveFrame}
            sectionEnergy={sectionEnergy}
            camera={camera}
            qualityMode={qualityMode}
          />
        </>
      )}

      {/* Layer 6: Minimalist Cinema HUD (cleanly hidden in Pure Environment Preview Mode) */}
      {!isEnvPreview && !usesLionField(scene3d, score) && (
        <AnimeHud
          score={score}
          sceneTitle={showSceneName ? theme.name : undefined}
          theme={theme}
          timeSec={songTimeSec}
          currentBeat={currentBeat}
          currentMeasure={currentMeasure}
          currentSection={currentSection}
          sectionEnergy={sectionEnergy}
          timedHits={timedHits}
          headerOnly={scene3d.sceneId === 'dmc_office' || scene3d.sceneId === 'champloo_sunset'
            || scene3d.sceneId === 'konoha_village' || scene3d.sceneId === 'lion_charge'
            || scene3d.sceneId === 'zoe2_cockpit' || scene3d.sceneId === 'lodoss_clouds' || scene3d.sceneId === 'zanarkand'}
        />
      )}

      {/* Original Song Audio Track (when provided) */}
      {practiceTrack && <Audio src={practiceTrack} startFrom={Math.round(safeClipStart * fps)} />}
      {hasOriginalAudio && (
        <Audio
          src={studioUrl(score.audio.originalAudioUrl!)}
          startFrom={Math.round(safeClipStart * fps)}
          volume={clamp(score.audio.mix?.originalGain ?? 0.9, 0, 1)}
        />
      )}
    </AbsoluteFill>
  );
};
