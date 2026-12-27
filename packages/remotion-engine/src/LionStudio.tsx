import React, { useMemo } from 'react';
import type { CalculateMetadataFunction } from 'remotion';
import { z } from 'zod';
import {
  LION, createLionScore, getScoreDurationSec, getThemeById, getVerificationCameraOptions,
  type DrumCompositionProps,
} from '@kodo/shared';
import { DrumVideoComposition } from './DrumVideoComposition';
import { DEFAULT_FPS } from './exports';

const preset = getThemeById(LION);
const views = getVerificationCameraOptions('lion_charge');
export const lionSchema = z.object({
  camera: z.enum(views.map(v => v.labelZh) as [string, ...string[]]),
  environmentOnly: z.boolean(),
  bpm: z.number().min(40).max(260).step(1),
  metronome: z.boolean(),
  orbitSpeed: z.number().min(0).max(2).step(.05),
  exposure: z.number().min(.25).max(1.8).step(.05),
  clipStartSec: z.number().min(0),
});
type StudioProps = z.infer<typeof lionSchema> & Partial<DrumCompositionProps>;

export const lionMetadata: CalculateMetadataFunction<StudioProps> = ({ props }) => {
  const duration = getScoreDurationSec(props.score ?? createLionScore(props.bpm));
  const start = Math.max(0, Math.min(props.clipStartSec, duration - 1 / DEFAULT_FPS));
  return {
    durationInFrames: Math.max(1, Math.ceil((duration - start) * DEFAULT_FPS)),
    props: { ...props, clipStartSec: start },
  };
};

export const LionStudio: React.FC<StudioProps> = ({
  camera, environmentOnly, bpm, metronome, orbitSpeed, exposure, clipStartSec,
  score: inputScore, theme: inputTheme, ...options
}) => {
  const score = useMemo(() => {
    if (inputScore) return inputScore;
    const practice = createLionScore(bpm);
    if (!metronome) practice.audio.mix.clickGain = 0;
    return practice;
  }, [inputScore, bpm, metronome]);
  const theme = useMemo(() => {
    if (inputTheme) return inputTheme;
    const scene = preset.scene3d!;
    return {
      ...preset,
      scene3d: {
        ...scene,
        environmentPreviewMode: environmentOnly,
        verificationCamera: views.find(v => v.labelZh === camera)?.id ?? scene.verificationCamera,
        camera3d: { ...scene.camera3d, orbitSpeed, gymExposure: exposure },
      },
    };
  }, [inputTheme, camera, environmentOnly, orbitSpeed, exposure]);
  return <DrumVideoComposition {...options} score={score} theme={theme} clipStartSec={clipStartSec} />;
};
