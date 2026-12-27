import React, { useMemo } from 'react';
import { getStaticFiles, type CalculateMetadataFunction } from 'remotion';
import { z } from 'zod';
import {
  LANGRESSIA_AUDIO_FILE, createLangressiaScore, getScoreDurationSec,
  type DrumCompositionProps,
} from '@kodo/shared';
import { LionStudio, lionSchema } from './LionStudio';
import { DEFAULT_FPS } from './exports';

// The original recording sets the tempo. Keep the same camera and battle HUD
// controls as the drill without exposing the drill's BPM or metronome.
const source = createLangressiaScore();
export const langressiaSchema = lionSchema.omit({ bpm: true, metronome: true }).extend({
  originalAudio: z.boolean(),
});
type StudioProps = z.infer<typeof langressiaSchema> & Partial<DrumCompositionProps>;

export const langressiaMetadata: CalculateMetadataFunction<StudioProps> = ({ props }) => {
  const duration = getScoreDurationSec(props.score ?? source);
  const start = Math.max(0, Math.min(props.clipStartSec, duration - 1 / DEFAULT_FPS));
  return {
    durationInFrames: Math.max(1, Math.ceil((duration - start) * DEFAULT_FPS)),
    props: { ...props, clipStartSec: start },
  };
};

export const LangressiaStudio: React.FC<StudioProps> = ({
  score: inputScore, originalAudio, ...options
}) => {
  const score = useMemo(() => {
    const base = inputScore ?? source;
    const local = getStaticFiles().find(file => file.name === 'local-audio/' + LANGRESSIA_AUDIO_FILE);
    // Scores from the web editor have a relative Fastify URL. Studio serves
    // the same recording from its own public directory on a different port.
    const inputUrl = inputScore?.audio.originalAudioUrl;
    const url = inputUrl === undefined || inputUrl === '/api/assets/' + LANGRESSIA_AUDIO_FILE
      ? local?.src ?? '' : inputUrl;
    return { ...base, audio: { ...base.audio, originalAudioUrl: originalAudio ? url : '' } };
  }, [inputScore, originalAudio]);
  return <LionStudio {...options} score={score} bpm={score.meta.bpm} metronome={false} />;
};
