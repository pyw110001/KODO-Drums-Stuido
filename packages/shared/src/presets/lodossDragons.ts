import type { DrumPiece } from '../types.js';

// The original sheet has three heads on top and two below. Keep the crops in
// source pixels and fit the long edge to the same size, preserving aspect ratio.
export const LODOSS_DRAGON_SHEET = '/sprites/lodoss-dragons.png';
export const LODOSS_DRAGONS = [
  { piece: 'kick', name: '迈先', title: '金鳞龙王', en: 'Mycen',
    color: '#FFBC38', crop: [3, 9, 514, 509] },
  { piece: 'snare', name: '晨曦之星', title: '赤龙', en: 'Shooting Star',
    color: '#F94626', crop: [531, 16, 494, 503] },
  { piece: 'tom_high', name: '布拉姆德', title: '冰龙', en: 'Bramd',
    color: '#CFEAFF', crop: [1031, 12, 500, 507] },
  { piece: 'tom_mid', name: '艾勃拉', title: '水龙', en: 'Eibra',
    color: '#30CFFF', crop: [195, 524, 540, 493] },
  { piece: 'tom_floor', name: '那斯', title: '黑翼邪龙', en: 'Narse',
    color: '#C786FF', crop: [799, 520, 565, 496] },
] as const;
export type LodossDragon = (typeof LODOSS_DRAGONS)[number];
const byPiece = new Map<DrumPiece, LodossDragon>(LODOSS_DRAGONS.map(d => [d.piece, d]));
export const lodossDragon = (piece: DrumPiece) => byPiece.get(piece);
