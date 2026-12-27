import type { DrumHit, DrumScoreJSON, ProjectRecord } from '../types.js';
import { LION_PROJECT_ID } from './projectIds.js';
import { getBeatsPerMeasure, getScoreDurationSec, globalBeatToTimeSec } from '../timing.js';
import { LION, getThemeById } from './themes.js';

export { LION_PROJECT_ID };
export const LION_BPM = 120;
export const LION_BEATS_PER_CYCLE = 16;
const cycles = 8;
export const LION_DURATION = cycles * LION_BEATS_PER_CYCLE * 60 / LION_BPM;

/** Metronome exercise. Each pass across the field spans four bars of 4/4. */
export function createLionScore(bpm = LION_BPM): DrumScoreJSON {
  const totalMeasures = cycles * 4;
  const hits: DrumHit[] = [];
  for (let measure = 1; measure <= totalMeasures; measure++) {
    for (let beat = 1; beat <= 4; beat++) {
      const id = `lion-${measure}-${beat}`;
      hits.push({
        id, measure, beat, piece: beat % 2 ? 'kick' : 'snare',
        velocity: beat === 1 ? .95 : .76, durationBeats: .125,
        articulation: beat === 1 ? 'accent' : 'normal',
      });
      for (const offset of [0, .5]) {
        hits.push({
          id: id + '-hat-' + offset, measure, beat: beat + offset, piece: 'hihat_closed',
          velocity: offset ? .38 : .58, durationBeats: .125, articulation: 'closed',
        });
      }
    }
  }
  return {
    version: '1.0',
    meta: {
      title: '林间冲锋', artist: 'KODŌ · 节拍练习', animeOrGame: '狮骑',
      bpm, timeSignature: [4, 4], totalMeasures,
    },
    audio: {
      metronomeExercise: true, startOffsetSec: 0, warpMarkers: [],
      mix: { originalGain: 1, synthDrumGain: 0, clickGain: .65 },
    },
    sections: Array.from({ length: cycles }, (_, i) => ({
      id: 'lion-cycle-' + (i + 1), label: '第 ' + (i + 1) + ' 轮',
      startMeasure: i * 4 + 1, endMeasure: i * 4 + 4, moodTag: 'groove', energy: .78,
    })),
    hits,
  };
}

export function createLionProject(now: string): ProjectRecord {
  const score = createLionScore();
  return {
    id: LION_PROJECT_ID, name: '狮骑 · 林间冲锋', animeOrGame: score.meta.animeOrGame,
    themeId: LION, score, createdAt: now, updatedAt: now, sourceType: 'demo',
    thumbnailAccent: getThemeById(LION).palette.accentPrimary,
  };
}

/** A short mono PCM metronome for the offline viewer and Remotion Player.
 * Its downbeats use the same envelope and pitch as KODŌ's WAV exporter.
 * Encoding the grid once lets the media clock handle scrubbing and looping. */
export function createLionClickTrack(score: DrumScoreJSON): string {
  const rate = 12000;
  const samples = Math.ceil(getScoreDurationSec(score) * rate);
  const bytes = new Uint8Array(44 + samples * 2);
  const wav = new DataView(bytes.buffer);
  const tag = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) bytes[offset + i] = str.charCodeAt(i);
  };
  tag(0, 'RIFF');
  wav.setUint32(4, bytes.length - 8, true);
  tag(8, 'WAVEfmt ');
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true);
  wav.setUint16(22, 1, true);
  wav.setUint32(24, rate, true);
  wav.setUint32(28, rate * 2, true);
  wav.setUint16(32, 2, true);
  wav.setUint16(34, 16, true);
  tag(36, 'data');
  wav.setUint32(40, samples * 2, true);
  const beats = getBeatsPerMeasure(score);
  const gain = score.audio.mix.clickGain * Math.SQRT1_2 * .88;
  for (let b = 0; b < beats * score.meta.totalMeasures; b++) {
    const accent = b % Math.max(1, Math.round(beats)) === 0;
    const start = Math.round(globalBeatToTimeSec(b, score) * rate);
    for (let i = Math.max(0, -start); i < rate * .045 && start + i < samples; i++) {
      const t = i / rate;
      const wave = Math.sin(2 * Math.PI * (accent ? 1680 : 1120) * t) * Math.exp(-95 * t);
      const value = Math.tanh(gain * wave * (accent ? .65 : .42));
      wav.setInt16(44 + (start + i) * 2, Math.round(32767 * value), true);
    }
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return 'data:audio/wav;base64,' + btoa(binary);
}
