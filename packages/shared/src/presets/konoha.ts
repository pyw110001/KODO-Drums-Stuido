import type { DrumScoreJSON, DrumHit, DrumPiece, ProjectRecord, SectionMarker } from '../types.js';
import { KONOHA_PROJECT_ID } from './projectIds.js';
import { KONOHA, getThemeById } from './themes.js';
import attacks from './herosAttacks.json';

export { KONOHA_PROJECT_ID };
export const KONOHA_AUDIO_FILE = 'heros-come-back.m4a';
export const KONOHA_DURATION = 274.715578;
const bpm = 104;
// The first attack is at 0.730 s. The downbeats advance by 4.2 ms over the
// recording. Keep a small lead so they stay in their own bars in the editor.
const offset = .7255;
const totalMeasures = 118;
const sections: [number, string, number, SectionMarker['moodTag']][] = [
  [1, '前奏 · 鼓组', .69, 'drum_solo'],
  [5, '主歌 A', .79, 'groove'],
  [13, '副歌 A', .93, 'explosive_chorus'],
  [21, '间奏 · 吉他', .84, 'groove'],
  [29, '主歌 B', .82, 'groove'],
  [37, '过渡 · 底鼓', .51, 'calm_build'],
  [41, '主歌 C', .81, 'groove'],
  [45, '主歌 D', .86, 'groove'],
  [53, '副歌 B', .96, 'explosive_chorus'],
  [61, '间奏 · 吉他与镲', .33, 'calm_build'],
  [65, '主歌 E', .84, 'groove'],
  [73, '主歌 F', .86, 'groove'],
  [81, '说唱接力', .89, 'groove'],
  [89, '留白 · 人声', .15, 'calm_build'],
  [92, '镲片再入', .57, 'calm_build'],
  [93, '副歌 C', .98, 'explosive_chorus'],
  [97, '终副歌', 1, 'explosive_chorus'],
  [105, '尾奏 · 吉他', .89, 'outro'],
  [117, '余音', .08, 'outro'],
];

export function createKonohaScore(): DrumScoreJSON {
  return {
    version: '1.0',
    meta: {
      title: 'Hero’s Come Back!!', artist: 'nobodyknows+',
      animeOrGame: '火影忍者疾风传 OP1', bpm, timeSignature: [4, 4], totalMeasures,
    },
    audio: {
      durationSec: KONOHA_DURATION, startOffsetSec: offset, warpMarkers: [],
      originalAudioUrl: '/api/assets/' + KONOHA_AUDIO_FILE,
      mix: { originalGain: 1, synthDrumGain: 0, clickGain: 0 },
    },
    sections: sections.map(([startMeasure, label, energy, moodTag], i) => ({
      id: 'konoha-section-' + startMeasure, label, energy, moodTag, startMeasure,
      endMeasure: (sections[i + 1]?.[0] ?? totalMeasures + 1) - 1,
    })),
    hits: attacks.map(([time, piece, strength], index): DrumHit => {
      const beat = (Number(time) - offset) * bpm / 60;
      const velocity = Number(strength);
      return {
        id: 'konoha-' + index, measure: 1 + Math.floor(beat / 4), beat: 1 + beat % 4,
        piece: piece as DrumPiece, velocity, durationBeats: .125,
        articulation: piece === 'hihat_closed' ? 'closed' : piece === 'hihat_open' ? 'open'
          : velocity >= .9 ? 'accent' : 'normal',
      };
    }),
  };
}

export function createKonohaProject(now: string, originalAudioPath?: string): ProjectRecord {
  const score = createKonohaScore();
  if (originalAudioPath) score.audio.originalAudioPath = originalAudioPath;
  else score.audio.originalAudioUrl = '';
  return {
    id: KONOHA_PROJECT_ID, name: 'Hero’s Come Back!! · 木叶村', animeOrGame: score.meta.animeOrGame,
    themeId: KONOHA, score, createdAt: now, updatedAt: now, sourceType: 'audio',
    thumbnailAccent: getThemeById(KONOHA).palette.accentPrimary,
  };
}
