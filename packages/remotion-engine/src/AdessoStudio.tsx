import React, { useMemo } from 'react';
import { getStaticFiles, Marker, type CalculateMetadataFunction } from 'remotion';
import { z } from 'zod';
import {
  createLodossScore, getScoreDurationSec, getThemeById, getVerificationCameraOptions,
  globalBeatToTimeSec, LODOSS, LODOSS_AUDIO_FILE, type DrumCompositionProps,
} from '@kodo/shared';
import { DEFAULT_FPS } from './exports';
import { DrumVideoComposition } from './DrumVideoComposition';

const recording = createLodossScore();
const preset = getThemeById(LODOSS);
const views = getVerificationCameraOptions('lodoss_clouds');
const duration = getScoreDurationSec(recording);
export const adessoSchema = z.object({
  camera: z.enum(views.map(v => v.labelZh) as [string, ...string[]]),
  environmentOnly: z.boolean(),
  originalAudio: z.boolean(),
  exposure: z.number().min(.25).max(1.8).step(.05),
  orbitSpeed: z.number().min(0).max(2).step(.05),
  clipStartSec: z.number().min(0).max(duration - 1).step(.05),
});
type Props = z.infer<typeof adessoSchema> & Partial<DrumCompositionProps>;
export const adessoMetadata: CalculateMetadataFunction<Props> = ({ props }) => ({
  durationInFrames: Math.max(1, Math.ceil((getScoreDurationSec(props.score ?? recording)
    - Math.max(0, props.clipStartSec)) * DEFAULT_FPS)),
});

export const AdessoStudio: React.FC<Props> = ({
  camera, environmentOnly, originalAudio, exposure, orbitSpeed, clipStartSec,
  score: suppliedScore, theme: suppliedTheme, ...options
}) => {
  const score = useMemo(() => {
    const base = suppliedScore ?? recording;
    const local = getStaticFiles().find(f => f.name === 'local-audio/' + LODOSS_AUDIO_FILE);
    const url = suppliedScore?.audio.originalAudioUrl ?? local?.src ?? '';
    return { ...base, audio: { ...base.audio, originalAudioUrl: originalAudio ? url : '' } };
  }, [suppliedScore, originalAudio]);
  const theme = useMemo(() => {
    if (suppliedTheme) return suppliedTheme;
    const scene = preset.scene3d!;
    return {
      ...preset,
      scene3d: { ...scene,
        environmentPreviewMode: environmentOnly,
        rhythmTheme: { ...scene.rhythmTheme!, laneCurvature: 1.8 },
        verificationCamera: views.find(v => v.labelZh === camera)?.id ?? scene.verificationCamera,
        camera3d: { ...scene.camera3d, orbitSpeed, gymExposure: exposure },
      },
    };
  }, [suppliedTheme, environmentOnly, camera, orbitSpeed, exposure]);
  const markers = useMemo(() => score.sections.map(cue => {
    const at = globalBeatToTimeSec((cue.startMeasure - 1) * 4, score);
    return { id: cue.id, from: Math.round((at - clipStartSec) * DEFAULT_FPS),
      label: cue.label, gold: cue.moodTag === 'explosive_chorus' };
  }).filter(cue => cue.from >= 0), [score, clipStartSec]);
  return <>
    <DrumVideoComposition {...options} score={score} theme={theme} clipStartSec={clipStartSec} />
    {markers.map(m => <Marker key={m.id} name={m.label} from={m.from} color={m.gold ? '#ffcf83' : '#bbabce'} />)}
  </>;
};
