import type { DrumHit, DrumPiece, DrumScoreJSON } from '../types.js';

let hitCounter = 0;
function h(
  measure: number,
  beat: number,
  piece: DrumPiece,
  velocity = 0.85,
  articulation: DrumHit['articulation'] = 'normal',
  durationBeats = 0.5
): DrumHit {
  hitCounter += 1;
  return {
    id: `sd-${hitCounter}`,
    measure,
    beat,
    piece,
    velocity,
    articulation,
    durationBeats,
  };
}

/**
 * Faithful 32-measure arrangement of 《好想大声说爱你》 (BAAD — Slam Dunk OP, BPM=142, 4/4)
 * modeled directly from workspace reference score `2.pdf` (measures 1–32).
 */
export function createSlamDunkDemoScore(): DrumScoreJSON {
  hitCounter = 0;
  const hits: DrumHit[] = [];

  // --- Measures 1-4: Iconic Intro Crashes + Snare/Tom accent hits ---
  for (const m of [1, 3]) {
    hits.push(h(m, 1, 'crash_1', 0.95, 'accent', 1));
    hits.push(h(m, 1, 'kick', 0.95, 'accent', 1));
    hits.push(h(m, 4, 'crash_2', 0.9, 'accent', 1));
    hits.push(h(m, 4, 'kick', 0.9, 'accent', 1));
  }
  for (const m of [2, 4]) {
    hits.push(h(m, 1, 'crash_1', 0.9, 'accent', 1));
    hits.push(h(m, 1, 'kick', 0.92, 'accent', 1));
    hits.push(h(m, 2, 'hihat_open', 0.8, 'open', 1));
    hits.push(h(m, 3, 'hihat_open', 0.8, 'open', 1));
    hits.push(h(m, 4, 'snare', 0.95, 'accent', 1));
    hits.push(h(m, 4, 'tom_floor', 0.9, 'accent', 1));
    hits.push(h(m, 4, 'kick', 0.9, 'accent', 1));
  }

  // --- Measures 5-8: Intro Power Drive + 16th Snare Fill ---
  // Measure 5
  hits.push(h(5, 1, 'crash_1', 0.95, 'accent', 0.5));
  hits.push(h(5, 1, 'kick', 0.95, 'accent', 0.5));
  hits.push(h(5, 1.5, 'crash_2', 0.88, 'normal', 0.5));
  hits.push(h(5, 2, 'snare', 0.92, 'accent', 1));
  hits.push(h(5, 3, 'hihat_open', 0.82, 'open', 0.5));
  hits.push(h(5, 3, 'kick', 0.88, 'normal', 0.5));
  hits.push(h(5, 3.5, 'kick', 0.86, 'normal', 0.5));
  hits.push(h(5, 4, 'hihat_open', 0.85, 'open', 1));
  hits.push(h(5, 4, 'snare', 0.92, 'accent', 1));

  // Measures 6-7: Heavy unison punches
  for (const m of [6, 7]) {
    for (const b of [1, 1.5, 2, 2.5]) {
      hits.push(h(m, b, 'snare', 0.9, 'accent', 0.5));
      hits.push(h(m, b, 'tom_floor', 0.88, 'accent', 0.5));
      hits.push(h(m, b, 'kick', 0.9, 'accent', 0.5));
    }
    hits.push(h(m, 3.5, 'snare', 0.88, 'accent', 0.5));
    hits.push(h(m, 4, 'crash_1', 0.92, 'accent', 0.5));
    hits.push(h(m, 4, 'kick', 0.9, 'accent', 0.5));
  }

  // Measure 8: 16th-note explosive buildup into Verse Groove!
  for (const b of [1, 1.5, 2, 2.5]) {
    hits.push(h(8, b, 'snare', 0.88, 'accent', 0.5));
    hits.push(h(8, b, 'tom_floor', 0.85, 'normal', 0.5));
    hits.push(h(8, b, 'kick', 0.9, 'normal', 0.5));
  }
  for (const [idx, b] of [3, 3.25, 3.5, 3.75, 4, 4.25, 4.5, 4.75].entries()) {
    const piece: DrumPiece = idx < 4 ? 'snare' : idx < 6 ? 'tom_high' : 'tom_floor';
    hits.push(h(8, b, piece, 0.78 + idx * 0.03, idx === 7 ? 'accent' : 'normal', 0.25));
  }

  // --- Measures 9-15: Main Riff / Open Hat Rock Groove ---
  for (let m = 9; m <= 15; m++) {
    if (m === 9 || m === 13) {
      hits.push(h(m, 1, 'crash_1', 0.96, 'accent', 0.5));
    } else {
      hits.push(h(m, 1, 'hihat_open', 0.8, 'open', 0.5));
    }
    hits.push(h(m, 1, 'kick', 0.92, 'normal', 0.5));
    hits.push(h(m, 1.5, 'hihat_open', 0.72, 'open', 0.5));

    hits.push(h(m, 2, 'hihat_open', 0.8, 'open', 0.5));
    hits.push(h(m, 2, 'snare', 0.92, 'accent', 0.5));
    hits.push(h(m, 2.5, 'hihat_open', 0.72, 'open', 0.5));
    hits.push(h(m, 2.5, 'kick', 0.82, 'normal', 0.5));

    hits.push(h(m, 3, 'hihat_open', 0.78, 'open', 0.5));
    hits.push(h(m, 3, 'kick', 0.88, 'normal', 0.5));
    hits.push(h(m, 3.5, 'hihat_open', 0.74, 'open', 0.5));

    if (m === 15) {
      // Pre-verse fill into tight hi-hat groove
      hits.push(h(m, 3.5, 'snare', 0.85, 'normal', 0.25));
      hits.push(h(m, 3.75, 'snare', 0.85, 'normal', 0.25));
      hits.push(h(m, 4, 'tom_high', 0.9, 'accent', 0.25));
      hits.push(h(m, 4.25, 'tom_mid', 0.9, 'normal', 0.25));
      hits.push(h(m, 4.5, 'tom_floor', 0.92, 'accent', 0.5));
      hits.push(h(m, 4.5, 'kick', 0.9, 'normal', 0.5));
    } else {
      hits.push(h(m, 4, 'hihat_open', 0.8, 'open', 0.5));
      hits.push(h(m, 4, 'snare', 0.92, 'accent', 0.5));
      hits.push(h(m, 4.5, 'hihat_open', 0.74, 'open', 0.5));
      if (m % 2 === 0) {
        hits.push(h(m, 4.5, 'kick', 0.84, 'normal', 0.5));
      }
    }
  }

  // --- Measures 16-23: Verse A1 (Crisp Driving 8th-Note Closed Hi-Hat Groove) ---
  for (let m = 16; m <= 23; m++) {
    for (let step = 0; step < 8; step++) {
      const b = 1 + step * 0.5;
      if (m === 16 && step === 0) {
        hits.push(h(m, b, 'crash_1', 0.95, 'accent', 0.5));
      } else if (m === 23 && step >= 6) {
        // Fill at end of A1
        continue;
      } else {
        const isOpen = m === 19 && step === 7;
        hits.push(h(m, b, isOpen ? 'hihat_open' : 'hihat_closed', step % 2 === 0 ? 0.78 : 0.62, isOpen ? 'open' : 'closed', 0.5));
      }
    }
    hits.push(h(m, 1, 'kick', 0.9, 'normal', 0.5));
    hits.push(h(m, 2, 'snare', 0.9, 'accent', 0.5));
    hits.push(h(m, 2.5, 'kick', 0.84, 'normal', 0.5));
    hits.push(h(m, 3, 'kick', 0.86, 'normal', 0.5));

    if (m === 23) {
      hits.push(h(m, 4, 'snare', 0.92, 'accent', 0.25));
      hits.push(h(m, 4.25, 'tom_high', 0.88, 'normal', 0.25));
      hits.push(h(m, 4.5, 'tom_mid', 0.9, 'normal', 0.25));
      hits.push(h(m, 4.75, 'tom_floor', 0.95, 'accent', 0.25));
    } else {
      hits.push(h(m, 4, 'snare', 0.9, 'accent', 0.5));
      if (m % 2 === 1) {
        hits.push(h(m, 3.5, 'kick', 0.8, 'normal', 0.5));
      }
    }
  }

  // --- Measures 24-32: High-Energy Chorus Explosion (Crash + Ride + Tom Fills!) ---
  for (let m = 24; m <= 32; m++) {
    const isPhraseStart = m === 24 || m === 28 || m === 32;
    if (m === 31) {
      // Massive Slam Dunk climax drum fill!
      hits.push(h(m, 1, 'crash_1', 0.95, 'accent', 0.5));
      hits.push(h(m, 1, 'kick', 0.95, 'accent', 0.5));
      hits.push(h(m, 1.5, 'snare', 0.9, 'normal', 0.5));
      hits.push(h(m, 2, 'snare', 0.92, 'accent', 0.25));
      hits.push(h(m, 2.25, 'snare', 0.86, 'normal', 0.25));
      hits.push(h(m, 2.5, 'tom_high', 0.9, 'normal', 0.25));
      hits.push(h(m, 2.75, 'tom_high', 0.88, 'normal', 0.25));
      hits.push(h(m, 3, 'tom_mid', 0.92, 'accent', 0.25));
      hits.push(h(m, 3.25, 'tom_mid', 0.88, 'normal', 0.25));
      hits.push(h(m, 3.5, 'tom_floor', 0.94, 'accent', 0.25));
      hits.push(h(m, 3.75, 'tom_floor', 0.94, 'accent', 0.25));
      hits.push(h(m, 4, 'snare', 0.98, 'accent', 0.5));
      hits.push(h(m, 4, 'tom_floor', 0.95, 'accent', 0.5));
      hits.push(h(m, 4.5, 'crash_2', 0.95, 'accent', 0.5));
      hits.push(h(m, 4.5, 'kick', 0.95, 'accent', 0.5));
      continue;
    }

    if (m === 32) {
      // Grand finale punch
      hits.push(h(m, 1, 'crash_1', 1.0, 'accent', 1));
      hits.push(h(m, 1, 'crash_2', 1.0, 'accent', 1));
      hits.push(h(m, 1, 'kick', 1.0, 'accent', 1));
      hits.push(h(m, 2.5, 'snare', 0.95, 'accent', 0.5));
      hits.push(h(m, 3, 'crash_1', 1.0, 'accent', 1));
      hits.push(h(m, 3, 'kick', 1.0, 'accent', 1));
      continue;
    }

    for (let step = 0; step < 8; step++) {
      const b = 1 + step * 0.5;
      if (isPhraseStart && step === 0) {
        hits.push(h(m, b, 'crash_1', 1.0, 'accent', 0.5));
      } else if (step === 4 && m % 2 === 1) {
        hits.push(h(m, b, 'crash_2', 0.92, 'accent', 0.5));
      } else {
        hits.push(h(m, b, step % 2 === 0 ? 'ride_bell' : 'ride', step % 2 === 0 ? 0.85 : 0.72, 'normal', 0.5));
      }
    }

    hits.push(h(m, 1, 'kick', 0.96, 'accent', 0.5));
    hits.push(h(m, 1.5, 'kick', 0.84, 'normal', 0.5));
    hits.push(h(m, 2, 'snare', 0.96, 'accent', 0.5));
    hits.push(h(m, 2.5, 'kick', 0.86, 'normal', 0.5));
    hits.push(h(m, 3, 'kick', 0.92, 'normal', 0.5));
    hits.push(h(m, 3.5, 'kick', 0.85, 'normal', 0.5));
    hits.push(h(m, 4, 'snare', 0.98, 'accent', 0.5));
    if (m === 27) {
      hits.push(h(m, 4.5, 'snare', 0.9, 'accent', 0.25));
      hits.push(h(m, 4.75, 'tom_floor', 0.92, 'accent', 0.25));
    }
  }

  return {
    version: '1.0',
    meta: {
      title: '好想大声说爱你',
      artist: 'BAAD',
      animeOrGame: '灌篮高手 / SLAM DUNK',
      bpm: 142,
      timeSignature: [4, 4],
      totalMeasures: 32,
    },
    audio: {
      startOffsetSec: 0.4,
      warpMarkers: [],
      mix: {
        originalGain: 0.9,
        synthDrumGain: 0.95,
        clickGain: 0.0,
      },
    },
    sections: [
      { id: 'sec-intro', label: '前奏 INTRO', startMeasure: 1, endMeasure: 8, energy: 0.82, moodTag: 'calm_build' },
      { id: 'sec-riff', label: '主吉他 RIFF', startMeasure: 9, endMeasure: 15, energy: 0.78, moodTag: 'groove' },
      { id: 'sec-a1', label: '主歌 A1', startMeasure: 16, endMeasure: 23, energy: 0.65, moodTag: 'groove' },
      { id: 'sec-chorus', label: '副歌 CHORUS', startMeasure: 24, endMeasure: 32, energy: 1.0, moodTag: 'explosive_chorus' },
    ],
    hits,
  };
}
