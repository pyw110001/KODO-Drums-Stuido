import type { DrumScoreJSON, DrumHit, DrumPiece, ProjectRecord, SectionMarker } from '../types.js';
import { LANGRESSIA_PROJECT_ID } from './projectIds.js';
import { timeSecToGlobalBeat } from '../timing.js';
import { LION, getThemeById } from './themes.js';
import attacks from './langressiaAttacks.json';
import grid from './langressiaGrid.json';

export { LANGRESSIA_PROJECT_ID };
export const LANGRESSIA_PROJECT_NAME = 'Knights Errant · 林间冲锋';
export const LANGRESSIA_AUDIO_FILE = 'knights-errant.m4a';
export const LANGRESSIA_DURATION = 266.325;

// The recording runs for 178 full measures plus a short, quiet AAC tail.
// Keep the beat clock steady to the end. audio.durationSec retains that tail.
const totalMeasures = 178;
type Section = [number, string, number, SectionMarker['moodTag']];
const sections: Section[] = [
  [1, '吉他引子', .55, 'calm_build'],
  [4, '鼓组过门', .78, 'drum_solo'],
];
// The main theme returns every 40 measures. The percussion alternates
// between two versions, so each pass has its own transcribed attacks.
for (let pass = 0; pass < 4; pass++) {
  const start = 6 + 40 * pass;
  const suffix = ' ' + (pass + 1);
  sections.push(
    [start, '冲锋' + suffix, 1, 'explosive_chorus'],
    [start + 7, '切分推进' + suffix, .91, 'groove'],
    [start + 14, '通鼓过门' + suffix, .84, 'drum_solo'],
    [start + 16, '错拍交替' + suffix, .72, 'groove'],
    [start + 23, '重拍齐奏' + suffix, .9, 'explosive_chorus'],
    [start + 27, '军鼓变奏' + suffix, .86, 'drum_solo'],
    [start + 31, '吉他短句' + suffix, .37, 'calm_build'],
    [start + 32, '主题再现' + suffix, .82, 'groove'],
    [start + 38, '过门' + suffix, .79, 'drum_solo'],
  );
}
sections.push(
  [166, '最后冲锋', .98, 'explosive_chorus'],
  [168, '渐弱', .64, 'outro'],
  [171, '收势', .33, 'outro'],
  [176, '余响', .06, 'outro'],
);

export function createLangressiaScore(): DrumScoreJSON {
  const score: DrumScoreJSON = {
    version: '1.0',
    meta: {
      title: 'Knights Errant', artist: '', animeOrGame: '狮骑 · 林间冲锋',
      bpm: 161, timeSignature: [4, 4], totalMeasures,
    },
    audio: {
      durationSec: LANGRESSIA_DURATION, startOffsetSec: grid[0][1],
      warpMarkers: grid.slice(1).map(([measure, audioTimeSec]) => ({
        id: 'langressia-warp-' + measure, measure, beat: 1, audioTimeSec,
      })),
      originalAudioUrl: '/api/assets/' + LANGRESSIA_AUDIO_FILE,
      mix: { originalGain: 1, synthDrumGain: 0, clickGain: 0 },
    },
    sections: sections.map(([startMeasure, label, energy, moodTag], i) => ({
      id: 'langressia-section-' + startMeasure, label, energy, moodTag, startMeasure,
      endMeasure: (sections[i + 1]?.[0] ?? totalMeasures + 1) - 1,
    })),
    hits: [],
  };
  // Invert the same piecewise clock that drives playback. Preserve off-grid fills.
  score.hits = attacks.map(([seconds, piece, strength], index): DrumHit => {
    const beat = timeSecToGlobalBeat(Number(seconds), score);
    const velocity = Number(strength);
    return {
      id: 'langressia-' + index, measure: 1 + Math.floor(beat / 4), beat: 1 + beat % 4,
      piece: piece as DrumPiece, velocity, durationBeats: .125,
      articulation: piece === 'hihat_closed' ? 'closed' : piece === 'hihat_open' ? 'open'
        : velocity >= .9 ? 'accent' : 'normal',
    };
  });
  return score;
}

export function createLangressiaProject(now: string, originalAudioPath?: string): ProjectRecord {
  const score = createLangressiaScore();
  if (originalAudioPath) score.audio.originalAudioPath = originalAudioPath;
  else score.audio.originalAudioUrl = '';
  return {
    id: LANGRESSIA_PROJECT_ID, name: LANGRESSIA_PROJECT_NAME, animeOrGame: score.meta.animeOrGame,
    themeId: LION, score, createdAt: now, updatedAt: now, sourceType: 'audio',
    thumbnailAccent: getThemeById(LION).palette.accentPrimary,
  };
}
