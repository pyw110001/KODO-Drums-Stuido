import type { DrumScoreJSON, DrumHit, DrumPiece, ProjectRecord, SectionMarker } from '../types.js';
import { CHAMPLOO_PROJECT_ID } from './projectIds.js';
import { CHAMPLOO, getThemeById } from './themes.js';
import attacks from './luvSicAttacks.json';

export { CHAMPLOO_PROJECT_ID };
export const CHAMPLOO_AUDIO_FILE = 'luv-sic-part3.m4a';
const bpm = 95;
// The recording opens on a pickup. The first complete downbeat is at 1.117 s.
const offset = 1.117 - 4 * 60 / bpm;
const sections: [number, string, number, SectionMarker['moodTag']][] = [
  [1, '序 · Hook', .75, 'groove'], [9, '主歌 A', .63, 'groove'],
  [24, '过渡', .76, 'groove'], [33, '副歌 A', .94, 'explosive_chorus'],
  [41, '间奏', .51, 'calm_build'], [45, '主歌 B', .68, 'groove'],
  [61, '过渡', .77, 'groove'], [69, '副歌 B', .96, 'explosive_chorus'],
  [77, '间奏', .58, 'groove'], [81, '留白', .12, 'calm_build'],
  [85, '再入', .98, 'explosive_chorus'], [93, '器乐', .57, 'groove'],
  [97, '尾奏', .73, 'groove'], [101, '余晖', .54, 'outro'], [112, '渐隐', .20, 'outro'],
];
export function createChamplooScore(): DrumScoreJSON {
  return {
    version: '1.0',
    meta: { title: 'Luv Sic Part 3', artist: 'Nujabes feat. Shing02', animeOrGame: '混沌武士 / SAMURAI CHAMPLOO',
      bpm, timeSignature: [4, 4], totalMeasures: 119 },
    audio: {
      durationSec: 299.642, startOffsetSec: offset, warpMarkers: [],
      originalAudioUrl: '/api/assets/' + CHAMPLOO_AUDIO_FILE,
      mix: { originalGain: 1, synthDrumGain: 0, clickGain: 0 },
    },
    sections: sections.map(([startMeasure,label,energy,moodTag],i) => ({
      id: 'luv-section-' + startMeasure, label, energy, moodTag, startMeasure,
      endMeasure: (sections[i+1]?.[0] ?? 120) - 1,
    })),
    // Use detected times directly. Rounding a quick double to a sixteenth loses the swing.
    hits: attacks.map(([time,piece,strength],index): DrumHit => {
      const beat = (Number(time)-offset)*bpm/60;
      const velocity = Number(strength);
      return { id: 'luv-' + index, measure: 1 + Math.floor(beat/4), beat: 1 + beat%4,
        piece: piece as DrumPiece, velocity, durationBeats: .125,
        articulation: piece === 'hihat_closed' ? 'closed' : velocity >= .9 ? 'accent' : 'normal' };
    }),
  };
}
export function createChamplooProject(now: string, originalAudioPath?: string): ProjectRecord {
  const score = createChamplooScore();
  if (originalAudioPath) score.audio.originalAudioPath = originalAudioPath;
  else score.audio.originalAudioUrl = '';
  return { id: CHAMPLOO_PROJECT_ID, name: 'Luv Sic Part 3 · 混沌武士', animeOrGame: score.meta.animeOrGame,
    themeId: CHAMPLOO, score, createdAt: now, updatedAt: now, sourceType: 'audio',
    thumbnailAccent: getThemeById(CHAMPLOO).palette.accentPrimary };
}
