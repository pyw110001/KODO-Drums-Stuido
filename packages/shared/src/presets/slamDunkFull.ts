import type { DrumHit, DrumPiece, DrumScoreJSON, WarpMarker } from '../types.js';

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
    id: `sdf-${hitCounter}`,
    measure,
    beat,
    piece,
    velocity,
    articulation,
    durationBeats,
  };
}

/**
 * Calibrated WarpMarkers measured directly from the uploaded full BAAD studio recording
 * of 《好想大声说爱你》 (228.35s, 48kHz stereo AAC, avg 141.97 BPM, std residual 7.2 ms).
 * Shifted -25ms from librosa beat centers onto the exact acoustic drum transient attacks.
 */
const SLAM_DUNK_FULL_WARP_MARKERS: WarpMarker[] = [
  { id: 'wm-001', measure: 1, beat: 1, audioTimeSec: 0.5207 },
  { id: 'wm-009', measure: 9, beat: 1, audioTimeSec: 14.0373 },
  { id: 'wm-017', measure: 17, beat: 1, audioTimeSec: 27.5551 },
  { id: 'wm-025', measure: 25, beat: 1, audioTimeSec: 41.0795 },
  { id: 'wm-033', measure: 33, beat: 1, audioTimeSec: 54.6064 },
  { id: 'wm-041', measure: 41, beat: 1, audioTimeSec: 68.1372 },
  { id: 'wm-049', measure: 49, beat: 1, audioTimeSec: 81.6602 },
  { id: 'wm-057', measure: 57, beat: 1, audioTimeSec: 95.1768 },
  { id: 'wm-065', measure: 65, beat: 1, audioTimeSec: 108.7024 },
  { id: 'wm-073', measure: 73, beat: 1, audioTimeSec: 122.2332 },
  { id: 'wm-081', measure: 81, beat: 1, audioTimeSec: 135.7550 },
  { id: 'wm-089', measure: 89, beat: 1, audioTimeSec: 149.2793 },
  { id: 'wm-097', measure: 97, beat: 1, audioTimeSec: 162.8049 },
  { id: 'wm-105', measure: 105, beat: 1, audioTimeSec: 176.3344 },
  { id: 'wm-113', measure: 113, beat: 1, audioTimeSec: 189.8510 },
  { id: 'wm-121', measure: 121, beat: 1, audioTimeSec: 203.3702 },
  { id: 'wm-129', measure: 129, beat: 1, audioTimeSec: 216.8984 },
  { id: 'wm-133', measure: 133, beat: 1, audioTimeSec: 223.6595 },
];

function addSyncopatedCrashBar(hits: DrumHit[], m: number): void {
  hits.push(h(m, 1, 'kick', 0.94, 'accent', 0.5));
  hits.push(h(m, 1.5, 'crash_1', 0.96, 'accent', 0.5));
  hits.push(h(m, 2, 'kick', 0.88, 'normal', 0.5));
  hits.push(h(m, 2.5, 'kick', 0.88, 'normal', 0.5));
  hits.push(h(m, 3, 'crash_2', 0.95, 'accent', 0.5));
  hits.push(h(m, 3.5, 'kick', 0.88, 'normal', 0.5));
  hits.push(h(m, 4, 'crash_1', 0.96, 'accent', 0.5));
  hits.push(h(m, 4.5, 'kick', 0.9, 'normal', 0.5));
}

function addUnisonPreChorus4(hits: DrumHit[], mStart: number): void {
  // Bar 1 (2.pdf m6 / m32 / m73): 4 unison punches + beat 4.5 pickup punch
  const m1 = mStart;
  for (const b of [1, 1.5, 2, 2.5]) {
    hits.push(h(m1, b, 'snare', 0.92, 'accent', 0.5));
    hits.push(h(m1, b, 'tom_floor', 0.9, 'accent', 0.5));
    hits.push(h(m1, b, 'kick', 0.94, 'accent', 0.5));
  }
  hits.push(h(m1, 4.5, 'snare', 0.94, 'accent', 0.5));
  hits.push(h(m1, 4.5, 'tom_floor', 0.9, 'accent', 0.5));
  hits.push(h(m1, 4.5, 'kick', 0.94, 'accent', 0.5));

  // Bar 2 (2.pdf m7 / m33 / m74): 3 unison punches + snare/kick + crash pickup
  const m2 = mStart + 1;
  for (const b of [1, 1.5, 2]) {
    hits.push(h(m2, b, 'snare', 0.92, 'accent', 0.5));
    hits.push(h(m2, b, 'tom_floor', 0.9, 'accent', 0.5));
    hits.push(h(m2, b, 'kick', 0.94, 'accent', 0.5));
  }
  hits.push(h(m2, 3, 'hihat_open', 0.84, 'open', 0.5));
  hits.push(h(m2, 3, 'snare', 0.9, 'accent', 0.5));
  hits.push(h(m2, 3.5, 'kick', 0.9, 'normal', 0.5));
  hits.push(h(m2, 4, 'kick', 0.9, 'normal', 0.5));
  hits.push(h(m2, 4.5, 'crash_1', 0.96, 'accent', 0.5));
  hits.push(h(m2, 4.5, 'kick', 0.92, 'accent', 0.5));

  // Bar 3 (2.pdf m8 / m34 / m75): 4 unison punches + explosive 16th snare/tom fill
  const m3 = mStart + 2;
  for (const b of [1, 1.5, 2, 2.5]) {
    hits.push(h(m3, b, 'snare', 0.92, 'accent', 0.5));
    hits.push(h(m3, b, 'tom_floor', 0.88, 'normal', 0.5));
    hits.push(h(m3, b, 'kick', 0.92, 'normal', 0.5));
  }
  const fillSteps: Array<[number, DrumPiece, number]> = [
    [3.5, 'snare', 0.82],
    [3.75, 'snare', 0.85],
    [4.0, 'snare', 0.88],
    [4.25, 'tom_high', 0.9],
    [4.5, 'tom_mid', 0.92],
    [4.75, 'tom_floor', 0.96],
  ];
  for (const [b, piece, vel] of fillSteps) {
    hits.push(h(m3, b, piece, vel, b >= 4.5 ? 'accent' : 'normal', 0.25));
  }

  // Bar 4 (2.pdf m9 / m35 / m76): Syncopated crash/kick burst
  addSyncopatedCrashBar(hits, mStart + 3);
}

function addDrivingQuarterGrooveBar(
  hits: DrumHit[],
  m: number,
  options: { crashOnOne?: boolean; useRide?: boolean } = {}
): void {
  const topPiece: DrumPiece = options.useRide ? 'ride_bell' : 'hihat_open';
  const topArt: DrumHit['articulation'] = options.useRide ? 'normal' : 'open';

  hits.push(h(m, 1, options.crashOnOne ? 'crash_1' : topPiece, options.crashOnOne ? 0.98 : 0.82, options.crashOnOne ? 'accent' : topArt, 1));
  hits.push(h(m, 1, 'kick', 0.94, 'accent', 0.5));

  hits.push(h(m, 2, topPiece, 0.82, topArt, 1));
  hits.push(h(m, 2, 'snare', 0.94, 'accent', 0.5));

  hits.push(h(m, 2.5, 'kick', 0.86, 'normal', 0.5));

  hits.push(h(m, 3, topPiece, 0.8, topArt, 1));
  hits.push(h(m, 3.5, 'kick', 0.88, 'normal', 0.5));

  hits.push(h(m, 4, topPiece, 0.84, topArt, 1));
  hits.push(h(m, 4, 'snare', 0.95, 'accent', 0.5));
}

function addPreChorusBridge4(hits: DrumHit[], mStart: number): void {
  addDrivingQuarterGrooveBar(hits, mStart, { crashOnOne: true });
  addDrivingQuarterGrooveBar(hits, mStart + 1);
  addDrivingQuarterGrooveBar(hits, mStart + 2);

  // Bar 4 (2.pdf m39 / m80): Dramatic snare/tom + syncopated crash fill into Chorus
  const m4 = mStart + 3;
  hits.push(h(m4, 1, 'snare', 0.94, 'accent', 0.5));
  hits.push(h(m4, 1, 'kick', 0.92, 'accent', 0.5));
  hits.push(h(m4, 1.5, 'tom_high', 0.88, 'normal', 0.25));
  hits.push(h(m4, 1.75, 'tom_high', 0.88, 'normal', 0.25));
  hits.push(h(m4, 2, 'snare', 0.94, 'accent', 0.5));
  hits.push(h(m4, 3, 'hihat_open', 0.84, 'open', 0.5));
  hits.push(h(m4, 3, 'kick', 0.9, 'normal', 0.5));
  hits.push(h(m4, 3.5, 'kick', 0.9, 'normal', 0.5));
  hits.push(h(m4, 4, 'kick', 0.92, 'normal', 0.5));
  hits.push(h(m4, 4.5, 'crash_2', 0.98, 'accent', 0.5));
  hits.push(h(m4, 4.5, 'kick', 0.95, 'accent', 0.5));
}

function addVerse16(hits: DrumHit[], mStart: number): void {
  for (let i = 0; i < 16; i++) {
    const m = mStart + i;
    const isPhraseCrash = i === 0 || i === 8;
    const isTurnaround = i === 7 || i === 15;

    for (let step = 0; step < 8; step++) {
      const b = 1 + step * 0.5;
      if (isPhraseCrash && step === 0) {
        hits.push(h(m, b, 'crash_1', 0.96, 'accent', 0.5));
      } else if (isTurnaround && step >= 6) {
        continue;
      } else {
        const isOpenPickup = (i === 3 || i === 11) && step === 7;
        hits.push(
          h(
            m,
            b,
            isOpenPickup ? 'hihat_open' : 'hihat_closed',
            step % 2 === 0 ? 0.78 : 0.62,
            isOpenPickup ? 'open' : 'closed',
            0.5
          )
        );
      }
    }

    hits.push(h(m, 1, 'kick', 0.9, 'normal', 0.5));
    hits.push(h(m, 2, 'snare', 0.9, 'accent', 0.5));
    if (i % 2 === 1) {
      hits.push(h(m, 2.5, 'kick', 0.84, 'normal', 0.5));
    }
    hits.push(h(m, 3, 'kick', 0.88, 'normal', 0.5));

    if (isTurnaround) {
      hits.push(h(m, 4, 'snare', 0.92, 'accent', 0.25));
      hits.push(h(m, 4.25, 'tom_high', 0.88, 'normal', 0.25));
      hits.push(h(m, 4.5, 'tom_mid', 0.9, 'normal', 0.25));
      hits.push(h(m, 4.75, 'tom_floor', 0.95, 'accent', 0.25));
    } else {
      hits.push(h(m, 4, 'snare', 0.91, 'accent', 0.5));
    }
  }
}

function addMidChorusTurnaroundBar(hits: DrumHit[], m: number): void {
  // 2.pdf m47 / m88 / m105 / m117: signature syncopated tom/snare fill
  hits.push(h(m, 1, 'kick', 0.92, 'normal', 0.5));
  hits.push(h(m, 1.5, 'tom_high', 0.88, 'accent', 0.5));
  hits.push(h(m, 2, 'snare', 0.94, 'accent', 0.5));
  hits.push(h(m, 2.5, 'tom_mid', 0.9, 'normal', 0.5));
  hits.push(h(m, 3, 'kick', 0.9, 'normal', 0.5));
  hits.push(h(m, 3.5, 'tom_floor', 0.92, 'accent', 0.5));
  hits.push(h(m, 4, 'tom_high', 0.92, 'accent', 0.5));
  hits.push(h(m, 4.5, 'snare', 0.96, 'accent', 0.5));
}

function addChorusTag5(hits: DrumHit[], mStart: number): void {
  // 2.pdf m52-m56 / m93-m97 / m122-m126
  // Bar 1
  addDrivingQuarterGrooveBar(hits, mStart, { crashOnOne: true });
  // Bar 2
  addDrivingQuarterGrooveBar(hits, mStart + 1);
  // Bar 3: tom turnaround on beat 4
  const m3 = mStart + 2;
  hits.push(h(m3, 1, 'hihat_open', 0.82, 'open', 1));
  hits.push(h(m3, 1, 'kick', 0.92, 'normal', 0.5));
  hits.push(h(m3, 2, 'hihat_open', 0.82, 'open', 1));
  hits.push(h(m3, 2, 'snare', 0.94, 'accent', 0.5));
  hits.push(h(m3, 2.5, 'kick', 0.86, 'normal', 0.5));
  hits.push(h(m3, 3, 'hihat_open', 0.82, 'open', 1));
  hits.push(h(m3, 3, 'kick', 0.88, 'normal', 0.5));
  hits.push(h(m3, 4, 'tom_high', 0.92, 'accent', 0.5));
  hits.push(h(m3, 4.5, 'tom_mid', 0.94, 'accent', 0.5));

  // Bar 4: 16th snare burst on beat 4
  const m4 = mStart + 3;
  hits.push(h(m4, 1, 'hihat_open', 0.84, 'open', 1));
  hits.push(h(m4, 1, 'kick', 0.92, 'normal', 0.5));
  hits.push(h(m4, 2, 'hihat_open', 0.84, 'open', 1));
  hits.push(h(m4, 2, 'snare', 0.94, 'accent', 0.5));
  hits.push(h(m4, 2.5, 'kick', 0.88, 'normal', 0.5));
  hits.push(h(m4, 3, 'hihat_open', 0.84, 'open', 1));
  hits.push(h(m4, 3, 'kick', 0.9, 'normal', 0.5));
  hits.push(h(m4, 4, 'snare', 0.9, 'accent', 0.25));
  hits.push(h(m4, 4.25, 'snare', 0.88, 'normal', 0.25));
  hits.push(h(m4, 4.5, 'tom_high', 0.92, 'normal', 0.25));
  hits.push(h(m4, 4.75, 'tom_floor', 0.96, 'accent', 0.25));

  // Bar 5: driving tag bar with double-kick pickup
  const m5 = mStart + 4;
  addDrivingQuarterGrooveBar(hits, m5);
  hits.push(h(m5, 4.5, 'kick', 0.9, 'normal', 0.5));
}

/**
 * Complete 133-measure full-song arrangement of 《好想大声说爱你》 (BAAD — Slam Dunk OP)
 * faithfully transcribed from all 4 pages of workspace reference sheet `2.pdf`
 * and transient-locked via 18 calibrated WarpMarkers to the uploaded studio audio (228.35s).
 */
export function createSlamDunkFullScore(): DrumScoreJSON {
  hitCounter = 0;
  const hits: DrumHit[] = [];

  // --- Iconic 1-beat pickup crash stab at t=0.098s (m1 beat 0 -> globalBeat -1) ---
  hits.push(h(1, 0, 'crash_1', 0.95, 'accent', 1));
  hits.push(h(1, 0, 'kick', 0.92, 'accent', 1));

  // --- Measures 1-4: Intro Crashes + Opening Groove (2.pdf m1, m2, m3, m5) ---
  for (const m of [1, 3]) {
    hits.push(h(m, 1, 'crash_1', 0.98, 'accent', 1));
    hits.push(h(m, 1, 'kick', 0.96, 'accent', 1));
    hits.push(h(m, 4, 'crash_2', 0.94, 'accent', 1));
    hits.push(h(m, 4, 'kick', 0.92, 'accent', 1));
  }
  // m2 (2.pdf m2)
  hits.push(h(2, 1, 'crash_1', 0.95, 'accent', 1));
  hits.push(h(2, 1, 'kick', 0.94, 'accent', 1));
  hits.push(h(2, 2, 'hihat_open', 0.82, 'open', 1));
  hits.push(h(2, 3, 'hihat_open', 0.82, 'open', 1));
  hits.push(h(2, 4, 'snare', 0.96, 'accent', 1));
  hits.push(h(2, 4, 'tom_floor', 0.92, 'accent', 1));
  hits.push(h(2, 4, 'kick', 0.94, 'accent', 1));

  // m4 (2.pdf m5: transition into unison punches)
  hits.push(h(4, 1, 'crash_1', 0.96, 'accent', 0.5));
  hits.push(h(4, 1, 'kick', 0.96, 'accent', 0.5));
  hits.push(h(4, 1.5, 'crash_2', 0.9, 'accent', 0.5));
  hits.push(h(4, 2, 'snare', 0.94, 'accent', 1));
  hits.push(h(4, 3, 'hihat_open', 0.82, 'open', 0.5));
  hits.push(h(4, 3, 'kick', 0.9, 'normal', 0.5));
  hits.push(h(4, 3.5, 'kick', 0.9, 'normal', 0.5));
  hits.push(h(4, 4, 'crash_1', 0.92, 'accent', 1));
  hits.push(h(4, 4, 'snare', 0.94, 'accent', 1));

  // --- Measures 5-8: Heavy Unison Punches + 16th Fill + Syncopated Crash Bar (2.pdf m6-m9) ---
  addUnisonPreChorus4(hits, 5);

  // --- Measures 9-14: Main Guitar Riff + Break + Syncopated Re-entry (2.pdf m10-m15) ---
  addDrivingQuarterGrooveBar(hits, 9, { crashOnOne: true });
  addDrivingQuarterGrooveBar(hits, 10);
  addDrivingQuarterGrooveBar(hits, 11);

  // m12 (2.pdf m13: pre-break tom/snare cascade)
  hits.push(h(12, 1, 'kick', 0.92, 'normal', 0.5));
  hits.push(h(12, 1.5, 'tom_high', 0.88, 'accent', 0.5));
  hits.push(h(12, 2, 'snare', 0.92, 'accent', 0.5));
  hits.push(h(12, 2.5, 'tom_mid', 0.88, 'normal', 0.5));
  hits.push(h(12, 3, 'snare', 0.92, 'accent', 0.5));
  hits.push(h(12, 3.5, 'kick', 0.9, 'normal', 0.5));
  hits.push(h(12, 4, 'snare', 0.9, 'accent', 0.25));
  hits.push(h(12, 4.25, 'tom_high', 0.9, 'normal', 0.25));
  hits.push(h(12, 4.5, 'tom_mid', 0.92, 'normal', 0.25));
  hits.push(h(12, 4.75, 'tom_floor', 0.95, 'accent', 0.25));

  // m13 (2.pdf m14): Full 1-bar rest (4 quarter rests — dramatic guitar solo break!)

  // m14 (2.pdf m15): Syncopated crash/kick launcher into Verse 1
  addSyncopatedCrashBar(hits, 14);

  // --- Measures 15-30: Verse 1 (2.pdf m16-m31) ---
  addVerse16(hits, 15);

  // --- Measures 31-38: Pre-Chorus 1 & Chorus Buildup (2.pdf m32-m39) ---
  addUnisonPreChorus4(hits, 31);
  addPreChorusBridge4(hits, 35);

  // --- Measures 39-55: Chorus 1 (2.pdf m40-m56) ---
  for (let i = 0; i < 7; i++) {
    addDrivingQuarterGrooveBar(hits, 39 + i, { crashOnOne: i === 0 || i === 4, useRide: i >= 4 });
  }
  addMidChorusTurnaroundBar(hits, 46); // 2.pdf m47
  for (let i = 0; i < 4; i++) {
    addDrivingQuarterGrooveBar(hits, 47 + i, { crashOnOne: i === 0, useRide: true });
  }
  addChorusTag5(hits, 51); // 2.pdf m52-m56

  // --- Measures 56-71: Verse 2 (2.pdf m57-m72) ---
  addVerse16(hits, 56);

  // --- Measures 72-79: Pre-Chorus 2 & Chorus Buildup (2.pdf m73-m80) ---
  addUnisonPreChorus4(hits, 72);
  addPreChorusBridge4(hits, 76);

  // --- Measures 80-96: Chorus 2 (2.pdf m81-m97) ---
  for (let i = 0; i < 7; i++) {
    addDrivingQuarterGrooveBar(hits, 80 + i, { crashOnOne: i === 0 || i === 4, useRide: i >= 4 });
  }
  addMidChorusTurnaroundBar(hits, 87); // 2.pdf m88
  for (let i = 0; i < 4; i++) {
    addDrivingQuarterGrooveBar(hits, 88 + i, { crashOnOne: i === 0, useRide: true });
  }
  addChorusTag5(hits, 92); // 2.pdf m93-m97

  // --- Measures 97-104: Guitar Solo (2.pdf m98-m105) ---
  addDrivingQuarterGrooveBar(hits, 97, { crashOnOne: true, useRide: true });
  addDrivingQuarterGrooveBar(hits, 98, { useRide: true });
  addDrivingQuarterGrooveBar(hits, 99, { useRide: true });
  // m100 (2.pdf m101: mid-solo 16th snare fill)
  hits.push(h(100, 1, 'ride_bell', 0.86, 'normal', 1));
  hits.push(h(100, 1, 'kick', 0.92, 'normal', 0.5));
  hits.push(h(100, 2, 'ride_bell', 0.86, 'normal', 1));
  hits.push(h(100, 2, 'snare', 0.94, 'accent', 0.5));
  hits.push(h(100, 2.5, 'kick', 0.88, 'normal', 0.5));
  hits.push(h(100, 3, 'snare', 0.88, 'normal', 0.25));
  hits.push(h(100, 3.25, 'snare', 0.88, 'normal', 0.25));
  hits.push(h(100, 3.5, 'tom_high', 0.9, 'normal', 0.25));
  hits.push(h(100, 3.75, 'tom_high', 0.9, 'normal', 0.25));
  hits.push(h(100, 4, 'tom_mid', 0.92, 'accent', 0.25));
  hits.push(h(100, 4.25, 'tom_mid', 0.92, 'normal', 0.25));
  hits.push(h(100, 4.5, 'tom_floor', 0.95, 'accent', 0.25));
  hits.push(h(100, 4.75, 'tom_floor', 0.96, 'accent', 0.25));

  addDrivingQuarterGrooveBar(hits, 101, { crashOnOne: true, useRide: true });
  addDrivingQuarterGrooveBar(hits, 102, { useRide: true });
  addDrivingQuarterGrooveBar(hits, 103, { useRide: true });
  addMidChorusTurnaroundBar(hits, 104); // 2.pdf m105

  // --- Measures 105-112: Iconic 3-Bar Break & Explosive Climax Buildup (2.pdf m106-m113) ---
  // m105 (2.pdf m106): Big crash + kick on beat 1, then rests
  hits.push(h(105, 1, 'crash_1', 1.0, 'accent', 1));
  hits.push(h(105, 1, 'crash_2', 0.96, 'accent', 1));
  hits.push(h(105, 1, 'kick', 0.98, 'accent', 1));
  // m106, m107 (2.pdf m107-m108): Full 2-bar vocal/guitar break (rests)

  // m108 (2.pdf m109): Explosive re-entry fill!
  hits.push(h(108, 1, 'crash_1', 0.98, 'accent', 0.5));
  hits.push(h(108, 1, 'kick', 0.96, 'accent', 0.5));
  hits.push(h(108, 1.5, 'crash_2', 0.96, 'accent', 0.5));
  hits.push(h(108, 1.5, 'kick', 0.96, 'accent', 0.5));
  for (const [idx, b] of [2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75].entries()) {
    const piece: DrumPiece = idx < 4 ? 'snare' : idx < 6 ? 'tom_high' : 'tom_floor';
    hits.push(h(108, b, piece, 0.86 + idx * 0.015, idx === 0 || idx === 4 ? 'accent' : 'normal', 0.25));
  }
  hits.push(h(108, 4, 'crash_1', 0.98, 'accent', 0.5));
  hits.push(h(108, 4, 'kick', 0.96, 'accent', 0.5));

  // m109 (2.pdf m110): Half-time anthem stabs
  hits.push(h(109, 1, 'crash_1', 0.96, 'accent', 1));
  hits.push(h(109, 1, 'kick', 0.96, 'accent', 1));
  hits.push(h(109, 2, 'hihat_open', 0.84, 'open', 1));
  hits.push(h(109, 3, 'hihat_open', 0.84, 'open', 1));
  hits.push(h(109, 4, 'snare', 0.96, 'accent', 1));
  hits.push(h(109, 4, 'tom_floor', 0.94, 'accent', 1));
  hits.push(h(109, 4, 'kick', 0.94, 'accent', 1));

  // m110 (2.pdf m111): Crash + 16th double-kick pickup
  hits.push(h(110, 1, 'crash_1', 0.96, 'accent', 1));
  hits.push(h(110, 1, 'kick', 0.94, 'accent', 1));
  hits.push(h(110, 2, 'hihat_open', 0.82, 'open', 1));
  hits.push(h(110, 3, 'kick', 0.9, 'normal', 0.25));
  hits.push(h(110, 3.25, 'kick', 0.9, 'normal', 0.25));
  hits.push(h(110, 3.5, 'kick', 0.92, 'accent', 0.5));
  hits.push(h(110, 4, 'crash_2', 0.95, 'accent', 1));
  hits.push(h(110, 4, 'kick', 0.94, 'accent', 1));

  // m111 (2.pdf m112): Syncopated stab lead-in
  hits.push(h(111, 1, 'crash_1', 0.95, 'accent', 0.5));
  hits.push(h(111, 1, 'kick', 0.94, 'accent', 0.5));
  hits.push(h(111, 1.5, 'crash_2', 0.92, 'accent', 0.5));
  hits.push(h(111, 2.5, 'snare', 0.94, 'accent', 0.5));
  hits.push(h(111, 3.5, 'tom_high', 0.92, 'accent', 0.5));
  hits.push(h(111, 4, 'snare', 0.96, 'accent', 1));
  hits.push(h(111, 4, 'kick', 0.94, 'accent', 1));

  // m112 (2.pdf m113): Crescendo unison punches + 16th snare launch into Final Chorus!
  for (const b of [1, 1.5, 2, 2.5, 3]) {
    hits.push(h(112, b, 'snare', 0.84 + (b - 1) * 0.06, 'accent', 0.5));
    hits.push(h(112, b, 'tom_floor', 0.82 + (b - 1) * 0.06, 'accent', 0.5));
    hits.push(h(112, b, 'kick', 0.86 + (b - 1) * 0.05, 'accent', 0.5));
  }
  for (const [idx, b] of [3.5, 3.75, 4, 4.25, 4.5, 4.75].entries()) {
    const piece: DrumPiece = idx < 3 ? 'snare' : idx < 5 ? 'tom_high' : 'tom_floor';
    hits.push(h(112, b, piece, 0.9 + idx * 0.018, 'accent', 0.25));
  }

  // --- Measures 113-125: Final Chorus (2.pdf m114-m126) ---
  addDrivingQuarterGrooveBar(hits, 113, { crashOnOne: true, useRide: true });
  addDrivingQuarterGrooveBar(hits, 114, { useRide: true });
  addDrivingQuarterGrooveBar(hits, 115, { useRide: true });
  addMidChorusTurnaroundBar(hits, 116); // 2.pdf m117
  for (let i = 0; i < 4; i++) {
    addDrivingQuarterGrooveBar(hits, 117 + i, { crashOnOne: i === 0, useRide: true });
  }
  addChorusTag5(hits, 121); // 2.pdf m122-m126

  // --- Measures 126-133: Outro Riff, Dramatic Break & Grand Finale (2.pdf m127-m134) ---
  addDrivingQuarterGrooveBar(hits, 126, { crashOnOne: true });
  addDrivingQuarterGrooveBar(hits, 127);
  addDrivingQuarterGrooveBar(hits, 128);

  // m129 (2.pdf m130): Final blazing drum fill before 1-bar rest
  hits.push(h(129, 1, 'snare', 0.95, 'accent', 0.5));
  hits.push(h(129, 1, 'kick', 0.94, 'accent', 0.5));
  hits.push(h(129, 1.5, 'tom_high', 0.92, 'normal', 0.5));
  hits.push(h(129, 2, 'tom_mid', 0.92, 'normal', 0.5));
  hits.push(h(129, 2.5, 'kick', 0.92, 'normal', 0.5));
  for (const [idx, b] of [3, 3.25, 3.5, 3.75, 4, 4.25, 4.5, 4.75].entries()) {
    const piece: DrumPiece = idx < 4 ? 'snare' : idx < 6 ? 'tom_high' : 'tom_floor';
    hits.push(h(129, b, piece, 0.88 + idx * 0.016, idx >= 6 ? 'accent' : 'normal', 0.25));
  }

  // m130 (2.pdf m131): Full 1-bar rest (4 quarter rests!)

  // m131 (2.pdf m132): Syncopated crash/kick outro part 1
  addSyncopatedCrashBar(hits, 131);

  // m132 (2.pdf m133): Syncopated crash/kick outro part 2
  hits.push(h(132, 1, 'crash_1', 0.98, 'accent', 0.5));
  hits.push(h(132, 1.5, 'kick', 0.92, 'normal', 0.5));
  hits.push(h(132, 2, 'kick', 0.92, 'normal', 0.5));
  hits.push(h(132, 2.5, 'crash_2', 0.98, 'accent', 0.5));
  hits.push(h(132, 3, 'kick', 0.92, 'normal', 0.5));
  hits.push(h(132, 3.5, 'kick', 0.92, 'normal', 0.5));
  hits.push(h(132, 4, 'crash_1', 0.98, 'accent', 0.5));
  hits.push(h(132, 4.5, 'kick', 0.94, 'normal', 0.5));

  // m133 (2.pdf m134): Grand Finale FINE!
  hits.push(h(133, 1, 'crash_1', 1.0, 'accent', 0.5));
  hits.push(h(133, 1, 'kick', 0.98, 'accent', 0.5));
  hits.push(h(133, 1.5, 'kick', 0.92, 'normal', 0.5));
  hits.push(h(133, 2, 'kick', 0.94, 'normal', 0.5));
  hits.push(h(133, 3, 'crash_1', 1.0, 'accent', 1));
  hits.push(h(133, 3, 'crash_2', 1.0, 'accent', 1));
  hits.push(h(133, 3, 'snare', 1.0, 'accent', 1));
  hits.push(h(133, 3, 'kick', 1.0, 'accent', 1));

  return {
    version: '1.0',
    meta: {
      title: '好想大声说爱你',
      artist: 'BAAD',
      animeOrGame: '灌篮高手 / SLAM DUNK',
      bpm: 142,
      timeSignature: [4, 4],
      totalMeasures: 133,
    },
    audio: {
      originalAudioUrl: '/api/assets/slamdunk_full.m4a',
      originalAudioPath: 'd:\\01_AIGC\\03_Antigravity\\Drums Note\\kodo-studio\\data\\assets\\slamdunk_full.m4a',
      startOffsetSec: 0.5207,
      warpMarkers: SLAM_DUNK_FULL_WARP_MARKERS,
      mix: {
        originalGain: 1.0,
        synthDrumGain: 0.0,
        clickGain: 0.0,
      },
    },
    sections: [
      { id: 'sec-intro', label: '前奏 INTRO', startMeasure: 1, endMeasure: 7, energy: 0.85, moodTag: 'calm_build' },
      { id: 'sec-riff', label: '主吉他 RIFF', startMeasure: 8, endMeasure: 14, energy: 0.8, moodTag: 'groove' },
      { id: 'sec-v1', label: '主歌 VERSE 1', startMeasure: 15, endMeasure: 30, energy: 0.65, moodTag: 'groove' },
      { id: 'sec-pc1', label: '过渡 PRE-CHORUS 1', startMeasure: 31, endMeasure: 38, energy: 0.86, moodTag: 'calm_build' },
      { id: 'sec-c1', label: '副歌 CHORUS 1', startMeasure: 39, endMeasure: 55, energy: 0.98, moodTag: 'explosive_chorus' },
      { id: 'sec-v2', label: '主歌 VERSE 2', startMeasure: 56, endMeasure: 71, energy: 0.68, moodTag: 'groove' },
      { id: 'sec-pc2', label: '过渡 PRE-CHORUS 2', startMeasure: 72, endMeasure: 79, energy: 0.88, moodTag: 'calm_build' },
      { id: 'sec-c2', label: '副歌 CHORUS 2', startMeasure: 80, endMeasure: 96, energy: 1.0, moodTag: 'explosive_chorus' },
      { id: 'sec-solo', label: '吉他独奏 SOLO', startMeasure: 97, endMeasure: 104, energy: 0.94, moodTag: 'drum_solo' },
      { id: 'sec-break', label: '间奏留白 BREAK', startMeasure: 105, endMeasure: 112, energy: 0.72, moodTag: 'calm_build' },
      { id: 'sec-c3', label: '终极副歌 FINAL CHORUS', startMeasure: 113, endMeasure: 125, energy: 1.0, moodTag: 'explosive_chorus' },
      { id: 'sec-outro', label: '尾奏 OUTRO', startMeasure: 126, endMeasure: 133, energy: 0.92, moodTag: 'outro' },
    ],
    hits,
  };
}
