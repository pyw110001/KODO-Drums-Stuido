import React, { useMemo } from 'react';
import { getStaticFiles, type CalculateMetadataFunction } from 'remotion';
import { z } from 'zod';
import {
  KONOHA, KONOHA_AUDIO_FILE, createKonohaScore, getScoreDurationSec,
  getThemeById, getVerificationCameraOptions, type DrumCompositionProps,
} from '@kodo/shared';
import { DrumVideoComposition } from './DrumVideoComposition';
import { DEFAULT_FPS } from './exports';

// The Studio inspector should edit a handful of controls, without trying to
// write the detected attacks and the resolved recording URL into Root.tsx.
const source = createKonohaScore();
const preset = getThemeById(KONOHA);
const views = getVerificationCameraOptions('konoha_village');
const duration = getScoreDurationSec(source);
export const konohaSchema = z.object({
  camera: z.enum(views.map(v => v.labelZh) as [string, ...string[]]),
  environmentOnly: z.boolean(),
  orbitSpeed: z.number().min(0).max(2).step(.05),
  exposure: z.number().min(.25).max(1.8).step(.05),
  clipStartSec: z.number().min(0).max(duration - 1),
  originalAudio: z.boolean(),
});
type StudioProps = z.infer<typeof konohaSchema> & Partial<DrumCompositionProps>;
export const konohaMetadata: CalculateMetadataFunction<StudioProps> = ({props}) => ({
  durationInFrames: Math.max(1, Math.ceil((getScoreDurationSec(props.score ?? source) -
    Math.max(0, props.clipStartSec)) * DEFAULT_FPS)),
});

export const KonohaStudio: React.FC<StudioProps> = ({
  camera, environmentOnly, orbitSpeed, exposure, originalAudio, clipStartSec,
  score: inputScore, theme: inputTheme, ...options
}) => {
  const score = useMemo(() => {
    const file = getStaticFiles().find(f => f.name === 'local-audio/' + KONOHA_AUDIO_FILE);
    const base = inputScore ?? source;
    const url = inputScore?.audio.originalAudioUrl ?? file?.src ?? '';
    return { ...base, audio: { ...base.audio, originalAudioUrl: originalAudio ? url : '' } };
  }, [inputScore, originalAudio]);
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
