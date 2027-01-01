import type { DrumHit, DrumPiece, DrumScoreJSON, ProjectRecord, SectionMarker } from '../types.js';
import { FF10_PROJECT_ID } from './projectIds.js';
import { getThemeById, ZANARKAND } from './themes.js';
import attacks from './ff10Attacks.json';

export { FF10_PROJECT_ID };
export const FF10_AUDIO_FILE = 'ff10-battle-theme.m4a';
export const FF10_AUDIO_SHA256 = '6617b17f54250b81dca9c002a3158b4bbe64d9ab8189b99cc4535dba8bf15930';
export const FF10_DURATION = 201.8985;
export const FF10_BPM = 190;
export const FF10_OFFSET = .856;
const totalMeasures = 159;
const cues: [number, string, number, SectionMarker['moodTag']][] = [
  [1, '开场 · 齐奏', .84, 'groove'],
  [7, '战鼓进入', .90, 'groove'],
  [13, '弦乐 · 第一轮', .44, 'calm_build'],
  [19, '铜管应答', .67, 'groove'],
  [27, '战斗主题', .79, 'groove'],
  [34, '过门', .89, 'groove'],
  [35, '全奏 · 第一轮', 1, 'explosive_chorus'],
  [43, '全奏 · 延展', .95, 'explosive_chorus'],
  [50, '通鼓过门', .92, 'groove'],
  [53, '吉他与弦乐', .64, 'groove'],
  [57, '通鼓应答', .81, 'groove'],
  [63, '齐奏再起', .95, 'explosive_chorus'],
  [67, '尾句 · 第一轮', .83, 'groove'],
  [75, '弦乐 · 第二轮', .44, 'calm_build'],
  [81, '铜管应答', .67, 'groove'],
  [89, '战斗主题', .79, 'groove'],
  [96, '过门', .89, 'groove'],
  [97, '全奏 · 第二轮', 1, 'explosive_chorus'],
  [105, '全奏 · 延展', .95, 'explosive_chorus'],
  [112, '通鼓过门', .92, 'groove'],
  [115, '吉他与弦乐', .64, 'groove'],
  [119, '通鼓应答', .81, 'groove'],
  [125, '齐奏再起', .95, 'explosive_chorus'],
  [129, '尾句 · 第二轮', .83, 'groove'],
  [137, '弦乐再现', .44, 'calm_build'],
  [143, '铜管再现', .68, 'groove'],
  [151, '渐隐', .33, 'outro'],
  [158, '余响', .08, 'outro'],
];

export function createFF10Score(): DrumScoreJSON {
  return {
    version: '1.0',
    meta: { title: 'Battle Theme', artist: '', animeOrGame: 'FINAL FANTASY X',
      bpm: FF10_BPM, timeSignature: [4, 4], totalMeasures },
    audio: { durationSec: FF10_DURATION, startOffsetSec: FF10_OFFSET, warpMarkers: [],
      originalAudioUrl: '/api/assets/' + FF10_AUDIO_FILE,
      mix: { originalGain: 1, synthDrumGain: 0, clickGain: 0 } },
    sections: cues.map(([startMeasure, label, energy, moodTag], i) => ({
      id: 'ffx-' + startMeasure, startMeasure, label, energy, moodTag,
      endMeasure: (cues[i + 1]?.[0] ?? totalMeasures + 1) - 1,
    })),
    hits: attacks.map(([time, piece, strength], i): DrumHit => {
      // Do not round the measured attack to a bar, beat, or video frame.
      const at = (Number(time) - FF10_OFFSET) * FF10_BPM / 60;
      const velocity = Number(strength);
      return {
        id: 'ffx-hit-' + i, measure: 1 + Math.floor(at / 4), beat: 1 + at % 4,
        piece: piece as DrumPiece, velocity, durationBeats: .125,
        articulation: piece === 'hihat_closed' ? 'closed' : piece === 'hihat_open' ? 'open'
          : velocity < .4 ? 'ghost' : velocity >= .9 ? 'accent' : 'normal',
      };
    }),
  };
}

export function createFF10Project(now: string, originalAudioPath?: string): ProjectRecord {
  const score = createFF10Score();
  if (originalAudioPath) score.audio.originalAudioPath = originalAudioPath;
  else score.audio.originalAudioUrl = '';
  return {
    id: FF10_PROJECT_ID, name: 'FF10 · Battle Theme', animeOrGame: score.meta.animeOrGame,
    themeId: ZANARKAND, score, createdAt: now, updatedAt: now, sourceType: 'audio',
    thumbnailAccent: getThemeById(ZANARKAND).palette.accentPrimary,
  };
}
