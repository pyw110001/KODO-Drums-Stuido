import React, { useMemo } from 'react';
import { Marker, type CalculateMetadataFunction } from 'remotion';
import { z } from 'zod';
import { getThemeById, getVerificationCameraOptions, LODOSS, type DrumScoreJSON } from '@kodo/shared';
import { DEFAULT_FPS } from './exports';
import { ThreeScoreStage } from './three/ThreeScoreStage';
import { LODOSS_SECONDS } from './three/LodossPass';

// The original 28-second study remains a silent reference alongside LodossAdesso16x9.
const emptyScore: DrumScoreJSON = {
  version: '1.0',
  meta: { title: '云海终幕', animeOrGame: '罗德岛战记', artist: '', bpm: 60,
    timeSignature: [4, 4], totalMeasures: LODOSS_SECONDS / 4 },
  audio: { durationSec: LODOSS_SECONDS, startOffsetSec: 0, warpMarkers: [],
    mix: { originalGain: 0, synthDrumGain: 0, clickGain: 0 } },
  sections: [], hits: [],
};
const preset = getThemeById(LODOSS);
const views = getVerificationCameraOptions('lodoss_clouds');
export const lodossSchema = z.object({
  camera: z.enum(views.map(v => v.labelZh) as [string, ...string[]]),
  orbitSpeed: z.number().min(0).max(2).step(.05),
  exposure: z.number().min(.25).max(1.8).step(.05),
  clipStartSec: z.number().min(0).max(LODOSS_SECONDS - 1).step(.05),
});
type StudioProps = z.infer<typeof lodossSchema>;
export const lodossMetadata: CalculateMetadataFunction<StudioProps> = ({props}) => ({
  durationInFrames: Math.max(1, Math.round((LODOSS_SECONDS - props.clipStartSec) * DEFAULT_FPS)),
});
export const LodossStudio: React.FC<StudioProps> = ({ camera, orbitSpeed, exposure, clipStartSec }) => {
  const theme = useMemo(() => {
    const scene = preset.scene3d!;
    return {
      ...preset,
      scene3d: {
        ...scene,
        environmentPreviewMode: true,
        verificationCamera: views.find(v => v.labelZh === camera)?.id ?? scene.verificationCamera,
        camera3d: { ...scene.camera3d, orbitSpeed, gymExposure: exposure },
      },
    };
  }, [camera, orbitSpeed, exposure]);
  const at = (seconds: number) => Math.round((seconds - clipStartSec) * DEFAULT_FPS);
  return <>
    <ThreeScoreStage score={emptyScore} theme={theme} qualityMode="production" clipStartSec={clipStartSec} />
    {at(4) >= 0 && <Marker from={at(4)} name="龙眼初现" color="#dba761" />}
    {at(12) >= 0 && <Marker from={at(12)} name="原画构图" color="#ffdc93" />}
    {at(17.5) >= 0 && <Marker from={at(17.5)} name="昂首" color="#f69b7d" />}
    {at(26) >= 0 && <Marker from={at(26)} name="隐入云海" color="#afbbdc" />}
  </>;
};
