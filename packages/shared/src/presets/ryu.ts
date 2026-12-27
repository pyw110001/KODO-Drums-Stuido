import type { DrumHit, DrumPiece, DrumScoreJSON, ProjectRecord } from '../types.js';
import { RYU_PROJECT_ID } from './projectIds.js';
import { RYU_SHRINE, getThemeById } from './themes.js';
import transcript from './ryuStageTheme.json';

export const RYU_AUDIO_FILE = 'ryu-stage-theme.m4a';
export { RYU_PROJECT_ID };

/** Observed attacks from the supplied recording, quantized to sixteenths.
 * Keep the original duration, including the silent tail after the fade. */
export function createRyuScore(): DrumScoreJSON {
  const { attacks, ...metadata } = transcript;
  const score = structuredClone(metadata) as Omit<DrumScoreJSON, 'hits'>;
  score.audio.originalAudioUrl = '/api/assets/' + RYU_AUDIO_FILE;
  const hits = attacks.map(([bar, position, piece, velocity, articulation]): DrumHit => {
    const measure = Number(bar);
    const beat = Number(position);
    const tick = (measure - 1) * 16 + (beat - 1) * 4;
    return {
      id: `ryu-${tick}-${piece}`,
      measure,
      beat,
      piece: piece as DrumPiece,
      velocity: Number(velocity),
      articulation: articulation as DrumHit['articulation'],
      durationBeats: 0.25,
    };
  });
  return { ...score, hits };
}

export function createRyuProject(now: string, originalAudioPath?: string): ProjectRecord {
  const score = createRyuScore();
  if (originalAudioPath) score.audio.originalAudioPath = originalAudioPath;
  else score.audio.originalAudioUrl = '';
  return {
    id: RYU_PROJECT_ID,
    name: 'Ryu Stage Theme · 隆',
    animeOrGame: score.meta.animeOrGame,
    themeId: RYU_SHRINE,
    score,
    createdAt: now,
    updatedAt: now,
    sourceType: 'audio',
    thumbnailAccent: getThemeById(RYU_SHRINE).palette.accentPrimary,
  };
}
