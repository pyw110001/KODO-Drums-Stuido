import { DRUM_PIECE_MAP, type DrumPiece } from '../types.js';

export const AEON_SHEET = '/sprites/ff10-aeons.png';
export const FF10_CAST_SHEET = '/sprites/ff10.png';
export const FF10_CAST = [
  { name: '提达', en: 'Tidus' }, { name: '尤娜', en: 'Yuna' }, { name: '奥隆', en: 'Auron' },
  { name: '琉克', en: 'Rikku' }, { name: '露露', en: 'Lulu' }, { name: '瓦卡', en: 'Wakka' },
] as const;
export const AEONS = [
  { name: '巴哈姆特', en: 'Bahamut', part: '底鼓 · 落地通鼓', partEn: 'Kick · Floor tom', tint: '#BE95FF', column: 0 },
  { name: '伊弗利特', en: 'Ifrit', part: '军鼓 · 中音通鼓', partEn: 'Snare · Mid tom', tint: '#FF7938', column: 1 },
  { name: '希瓦', en: 'Shiva', part: '高音通鼓', partEn: 'High tom', tint: '#78E9FF', column: 2 },
] as const;
export const aeonForPiece = (p: DrumPiece) => isAeonCymbal(p) ? undefined : AEONS[
  p === 'kick' || p === 'tom_floor' ? 0 : p === 'snare' || p === 'tom_mid' ? 1 : 2
];
export function isAeonCymbal(p: DrumPiece) {
  const group = DRUM_PIECE_MAP[p].group;
  return group === 'hihat' || group === 'ride' || group === 'crash';
}
