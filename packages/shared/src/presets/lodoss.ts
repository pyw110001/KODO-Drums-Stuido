import type { DrumHit, DrumPiece, DrumScoreJSON, ProjectRecord, SectionMarker } from '../types.js';
import { LODOSS_PROJECT_ID } from './projectIds.js';
import { getThemeById, LODOSS } from './themes.js';
import attacks from './adessoAttacks.json';

export { LODOSS_PROJECT_ID };
export const LODOSS_PROJECT_NAME = '炎と永遠 · 罗德岛战记 · 132 BPM';
export const LODOSS_AUDIO_FILE = 'adesso-e-fortuna-132.mp3';
export const LODOSS_DURATION = 223.33214583333333;
export const LODOSS_BPM = 132;
export const LODOSS_OFFSET = 1.945;
export const LODOSS_TITLE = 'Adesso e fortuna · 炎と永遠';
const totalMeasures = 121;

// This edition uses the original recording's clock, including the quiet lead-in,
// the opening pickup and the last chord after the timekeeping percussion ends.
const cues: [number, string, number, SectionMarker['moodTag']][] = [
  [1, '序奏 · 云端', .24, 'calm_build'],
  [3, '金鳞初现', .46, 'calm_build'],
  [5, '底鼓进入', .65, 'groove'],
  [11, '主歌一', .32, 'calm_build'],
  [19, '主歌一 · 回应', .38, 'calm_build'],
  [27, '过门', .52, 'groove'],
  [28, '节奏渐强', .64, 'groove'],
  [36, '主歌二', .69, 'groove'],
  [42, '通鼓过门', .84, 'groove'],
  [43, '副歌一', .96, 'explosive_chorus'],
  [51, '副歌一 · 昂首', .91, 'explosive_chorus'],
  [57, '弦乐留白', .25, 'calm_build'],
  [60, '架子鼓独奏', 1, 'groove'],
  [64, '间奏 · 再起', .84, 'groove'],
  [72, '间奏 · 弦乐', .67, 'groove'],
  [76, '主歌三', .59, 'groove'],
  [84, '主歌三 · 回应', .68, 'groove'],
  [90, '通鼓再现', .86, 'groove'],
  [91, '终副歌', 1, 'explosive_chorus'],
  [99, '终副歌 · 昂首', .97, 'explosive_chorus'],
  [105, '回声', .28, 'outro'],
  [108, '尾奏 · 归途', .47, 'outro'],
  [117, '余音', .1, 'outro'],
];

export function createLodossScore(): DrumScoreJSON {
  return {
    version: '1.0',
    meta: { title: LODOSS_TITLE, artist: '', animeOrGame: '罗德岛战记 · 架子鼓展示版',
      bpm: LODOSS_BPM, timeSignature: [4, 4], totalMeasures },
    audio: { durationSec: LODOSS_DURATION, startOffsetSec: LODOSS_OFFSET, warpMarkers: [],
      originalAudioUrl: '/api/assets/' + LODOSS_AUDIO_FILE,
      mix: { originalGain: 1, synthDrumGain: 0, clickGain: 0 } },
    sections: cues.map(([startMeasure, label, energy, moodTag], i) => ({
      id: 'adesso-' + startMeasure, startMeasure, label, energy, moodTag,
      endMeasure: (cues[i + 1]?.[0] ?? totalMeasures + 1) - 1,
    })),
    hits: attacks.map(([time, piece, strength], i): DrumHit => {
      // Remove only decimal round-off at whole beats, preserving measured offbeats.
      const raw = Math.max(0, (Number(time) - LODOSS_OFFSET) * LODOSS_BPM / 60);
      const at = Math.abs(raw - Math.round(raw)) < .000002 ? Math.round(raw) : raw;
      const velocity = Number(strength);
      return {
        id: 'adesso-hit-' + i, measure: 1 + Math.floor(at / 4), beat: 1 + at % 4,
        piece: piece as DrumPiece, velocity, durationBeats: .125,
        articulation: piece === 'hihat_closed' ? 'closed' : piece === 'hihat_open' ? 'open'
          : velocity < .4 ? 'ghost' : velocity >= .9 ? 'accent' : 'normal',
      };
    }),
  };
}

export function createLodossProject(now: string, originalAudioPath?: string): ProjectRecord {
  const score = createLodossScore();
  if (originalAudioPath) score.audio.originalAudioPath = originalAudioPath;
  else score.audio.originalAudioUrl = '';
  return {
    id: LODOSS_PROJECT_ID, name: LODOSS_PROJECT_NAME, animeOrGame: score.meta.animeOrGame,
    themeId: LODOSS, score, createdAt: now, updatedAt: now, sourceType: 'audio',
    thumbnailAccent: getThemeById(LODOSS).palette.accentPrimary,
  };
}
