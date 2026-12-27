import type { DrumHit, DrumPiece, DrumScoreJSON, ProjectRecord } from '../types.js';
import { FORCES_PROJECT_ID } from './projectIds.js';
import { BERSERK_ECLIPSE, getThemeById } from './themes.js';
import transcript from './forcesOriginal.json';

export const FORCES_AUDIO_FILE = 'forces-original.m4a';
export { FORCES_PROJECT_ID };

/** Measured attacks from the supplied studio recording. Each entry contains the
 * bar, beat, instrument, velocity and articulation of one observed onset.
 * No pattern generation or additional drum audio is needed. */
export function createForcesScore(): DrumScoreJSON {
  const { attacks, ...metadata } = transcript;
  const score = structuredClone(metadata) as Omit<DrumScoreJSON, 'hits'>;
  const hits = attacks.map(([bar, position, piece, strength, articulation]): DrumHit => {
    const measure = Number(bar);
    const beat = Number(position);
    const tick = (measure - 1) * 16 + (beat - 1) * 4;
    return {
      id: `forces-${tick}-${piece}`,
      measure,
      beat,
      piece: piece as DrumPiece,
      velocity: Number(strength),
      articulation: articulation as DrumHit['articulation'],
      durationBeats: 0.25,
    };
  });
  return { ...score, hits };
}

export function createForcesProject(now: string, originalAudioPath?: string): ProjectRecord {
  const score = createForcesScore();
  if (originalAudioPath) score.audio.originalAudioPath = originalAudioPath;
  else score.audio.originalAudioUrl = '';
  return {
    id: FORCES_PROJECT_ID,
    name: 'Forces · 平泽进（原版）',
    animeOrGame: score.meta.animeOrGame,
    themeId: BERSERK_ECLIPSE,
    score,
    createdAt: now,
    updatedAt: now,
    sourceType: 'audio',
    thumbnailAccent: getThemeById(BERSERK_ECLIPSE).palette.accentPrimary,
  };
}
