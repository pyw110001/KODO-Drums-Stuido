import type { DrumScoreJSON, DrumHit, DrumPiece, ProjectRecord, SectionMarker, Zoe2Motion } from '../types.js';
import { ZOE2_PROJECT_ID } from './projectIds.js';
import { ZOE2, getThemeById } from './themes.js';
import attacks from './boundsAttacks.json';

export { ZOE2_PROJECT_ID };
export const ZOE2_PROJECT_NAME = 'Beyond the Bounds · ZOE2 橙光对峙';
export const ZOE2_AUDIO_FILE = 'beyond-the-bounds.m4a';
export const ZOE2_DURATION = 338.338367;
export const ZOE2_MOTION_OPTIONS = [
  {id:'subtle', labelZh:'微动', labelEn:'Subtle'},
  {id:'ambient', labelZh:'流光', labelEn:'Ambient'},
  {id:'music', labelZh:'随乐增强', labelEn:'Music sync'},
] as const satisfies readonly {id: Zoe2Motion; labelZh:string; labelEn:string}[];
const bpm = 130;
// Allow for ~25 ms of clock drift and early cymbal attacks at the end.
// Fractional beat positions preserve the detected timestamps throughout.
const offset = .326;
const totalMeasures = 183;
const sections: [number, string, number, SectionMarker['moodTag']][] = [
  [1, '序章 · 静空', .12, 'calm_build'],
  [15, '序章 · 渐强', .30, 'calm_build'],
  [23, '鼓组进入', .78, 'groove'],
  [31, '四拍推进', .82, 'groove'],
  [39, '双人对峙', .84, 'groove'],
  [47, '变奏 A', .80, 'groove'],
  [53, '变奏 B', .85, 'groove'],
  [59, '副歌 A', .95, 'explosive_chorus'],
  [69, '副歌 A · 双击', .93, 'explosive_chorus'],
  [78, '四拍回归', .82, 'groove'],
  [87, '鼓组过门', .76, 'drum_solo'],
  [89, '短暂停顿', .15, 'calm_build'],
  [90, '再次加速', .78, 'groove'],
  [96, '副歌 B', .96, 'explosive_chorus'],
  [106, '副歌 B · 双击', .92, 'explosive_chorus'],
  [116, '间奏 · 四拍', .89, 'groove'],
  [124, '鼓组留白', .45, 'calm_build'],
  [125, '间奏 · 推进', .91, 'groove'],
  [140, '过门 · 连击', .76, 'drum_solo'],
  [143, '终副歌', 1, 'explosive_chorus'],
  [153, '终副歌 · 双击', .98, 'explosive_chorus'],
  [163, '尾奏 · 轻踩镲', .56, 'outro'],
  [169, '尾奏 · 收束', .72, 'outro'],
  [178, '余音', .12, 'outro'],
];

export function createZoe2Score(): DrumScoreJSON {
  return {
    version: '1.0',
    meta: {
      title: 'Beyond the Bounds', artist: '木村真紀',
      animeOrGame: 'ZONE OF THE ENDERS 2', bpm, timeSignature: [4, 4], totalMeasures,
    },
    audio: {
      durationSec: ZOE2_DURATION, startOffsetSec: offset, warpMarkers: [],
      originalAudioUrl: '/api/assets/' + ZOE2_AUDIO_FILE,
      mix: { originalGain: 1, synthDrumGain: 0, clickGain: 0 },
    },
    sections: sections.map(([startMeasure, label, energy, moodTag], i) => ({
      id: 'zoe2-section-' + startMeasure, label, energy, moodTag, startMeasure,
      endMeasure: (sections[i + 1]?.[0] ?? totalMeasures + 1) - 1,
    })),
    hits: attacks.map(([time, piece, strength], index): DrumHit => {
      const beat = (Number(time) - offset) * bpm / 60;
      const velocity = Number(strength);
      return {
        id: 'zoe2-' + index, measure: 1 + Math.floor(beat / 4), beat: 1 + beat % 4,
        piece: piece as DrumPiece, velocity, durationBeats: .125,
        articulation: piece === 'hihat_closed' ? 'closed' : piece === 'hihat_open' ? 'open'
          : velocity >= .9 ? 'accent' : 'normal',
      };
    }),
  };
}

export function createZoe2Project(now: string, originalAudioPath?: string): ProjectRecord {
  const score = createZoe2Score();
  if (originalAudioPath) score.audio.originalAudioPath = originalAudioPath;
  else score.audio.originalAudioUrl = '';
  return {
    id: ZOE2_PROJECT_ID, name: ZOE2_PROJECT_NAME, animeOrGame: score.meta.animeOrGame,
    themeId: ZOE2, score, createdAt: now, updatedAt: now, sourceType: 'audio',
    thumbnailAccent: getThemeById(ZOE2).palette.accentPrimary,
  };
}
