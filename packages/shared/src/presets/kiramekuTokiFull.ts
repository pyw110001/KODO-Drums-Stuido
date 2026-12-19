import type { DrumHit, DrumPiece, DrumScoreJSON, WarpMarker } from '../types.js';

export const KIRAMEKU_TOKI_PROJECT_ID = 'slam-dunk-kamakura-kirameku';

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
    id: `ktf-${hitCounter}`,
    measure,
    beat,
    piece,
    velocity,
    articulation,
    durationBeats,
  };
}

/**
 * Calibrated WarpMarkers measured directly from the uploaded full MANISH studio recording
 * of 《捕捉闪耀的瞬间 (煌めく瞬間に捕われて)》 (263.82s, 44.1kHz stereo AAC, avg 127.92 BPM,
 * global beat-grid residual std 3.71 ms). Shifted -11.6 ms from librosa beat centers onto
 * the exact acoustic kick transient attacks.
 *
 * Measure 1 Beat 1 locks onto the first full downbeat crash at t = 0.7303s (PDF measure 2),
 * while the 4-hit anacrusis drum pickup at 0.144s–0.496s (PDF measure 1) sits at beats
 * -0.25, 0.0, 0.25, 0.5 of Measure 1.
 */
const KIRAMEKU_TOKI_WARP_MARKERS: WarpMarker[] = [
  { id: 'kt-wm-001', measure: 1, beat: 1, audioTimeSec: 0.7303 },
  { id: 'kt-wm-009', measure: 9, beat: 1, audioTimeSec: 15.7414 },
  { id: 'kt-wm-017', measure: 17, beat: 1, audioTimeSec: 30.7508 },
  { id: 'kt-wm-025', measure: 25, beat: 1, audioTimeSec: 45.7613 },
  { id: 'kt-wm-033', measure: 33, beat: 1, audioTimeSec: 60.7690 },
  { id: 'kt-wm-041', measure: 41, beat: 1, audioTimeSec: 75.7789 },
  { id: 'kt-wm-049', measure: 49, beat: 1, audioTimeSec: 90.7918 },
  { id: 'kt-wm-057', measure: 57, beat: 1, audioTimeSec: 105.8006 },
  { id: 'kt-wm-065', measure: 65, beat: 1, audioTimeSec: 120.8059 },
  { id: 'kt-wm-073', measure: 73, beat: 1, audioTimeSec: 135.8153 },
  { id: 'kt-wm-081', measure: 81, beat: 1, audioTimeSec: 150.8246 },
  { id: 'kt-wm-089', measure: 89, beat: 1, audioTimeSec: 165.8375 },
  { id: 'kt-wm-097', measure: 97, beat: 1, audioTimeSec: 180.8439 },
  { id: 'kt-wm-105', measure: 105, beat: 1, audioTimeSec: 195.8487 },
  { id: 'kt-wm-113', measure: 113, beat: 1, audioTimeSec: 210.8621 },
  { id: 'kt-wm-121', measure: 121, beat: 1, audioTimeSec: 225.8727 },
  { id: 'kt-wm-129', measure: 129, beat: 1, audioTimeSec: 240.8774 },
  { id: 'kt-wm-136', measure: 136, beat: 1, audioTimeSec: 254.0074 },
];

/**
 * Odd bar of the signature 2-bar A-section / Intro / Interlude / Outro groove:
 * Steady 8th-note closed hi-hat with optional beat-1 or beat-2 crash accent,
 * kick on beats 1 & 3, snare backbeat on beats 2 & 4.
 */
function addGrooveOddBar(
  hits: DrumHit[],
  m: number,
  options: { crashOnOne?: boolean; crashOnTwo?: boolean } = {}
): void {
  for (let step = 0; step < 8; step++) {
    const b = 1 + step * 0.5;
    if (options.crashOnOne && step === 0) {
      hits.push(h(m, b, 'crash_1', 0.96, 'accent', 0.5));
    } else if (options.crashOnTwo && step === 2) {
      hits.push(h(m, b, 'crash_1', 0.94, 'accent', 0.5));
    } else {
      hits.push(h(m, b, 'hihat_closed', step % 2 === 0 ? 0.78 : 0.62, 'closed', 0.5));
    }
  }
  hits.push(h(m, 1, 'kick', 0.92, options.crashOnOne ? 'accent' : 'normal', 0.5));
  hits.push(h(m, 2, 'snare', 0.92, options.crashOnTwo ? 'accent' : 'normal', 0.5));
  hits.push(h(m, 3, 'kick', 0.9, 'normal', 0.5));
  hits.push(h(m, 4, 'snare', 0.92, 'accent', 0.5));
}

/**
 * Even bar of the signature 2-bar A-section / Intro / Interlude / Outro groove:
 * Syncopated 16th-note hi-hat burst on beats 2.5–3.75 with an open hi-hat lift on 3.75
 * closed cleanly on beat 4 snare. Kick on beats 1 & 3, snare on beats 2 & 4.
 */
function addGrooveEvenBar(
  hits: DrumHit[],
  m: number,
  options: { crashOnOne?: boolean } = {}
): void {
  // Beat 1: 8th + 8th
  hits.push(
    h(
      m,
      1,
      options.crashOnOne ? 'crash_1' : 'hihat_closed',
      options.crashOnOne ? 0.96 : 0.78,
      options.crashOnOne ? 'accent' : 'closed',
      0.5
    )
  );
  hits.push(h(m, 1.5, 'hihat_closed', 0.64, 'closed', 0.5));

  // Beat 2: 8th + two 16ths
  hits.push(h(m, 2, 'hihat_closed', 0.76, 'closed', 0.5));
  hits.push(h(m, 2.5, 'hihat_closed', 0.66, 'closed', 0.25));
  hits.push(h(m, 2.75, 'hihat_closed', 0.62, 'closed', 0.25));

  // Beat 3: three closed 16ths + open hi-hat on 3.75 ("a" of 3)
  hits.push(h(m, 3, 'hihat_closed', 0.78, 'closed', 0.25));
  hits.push(h(m, 3.25, 'hihat_closed', 0.64, 'closed', 0.25));
  hits.push(h(m, 3.5, 'hihat_closed', 0.72, 'closed', 0.25));
  hits.push(h(m, 3.75, 'hihat_open', 0.86, 'open', 0.25));

  // Beat 4: closed hi-hat chick on snare + 8th pickup
  hits.push(h(m, 4, 'hihat_closed', 0.78, 'closed', 0.5));
  hits.push(h(m, 4.5, 'hihat_closed', 0.64, 'closed', 0.5));

  hits.push(h(m, 1, 'kick', 0.92, options.crashOnOne ? 'accent' : 'normal', 0.5));
  hits.push(h(m, 2, 'snare', 0.92, 'accent', 0.5));
  hits.push(h(m, 3, 'kick', 0.9, 'normal', 0.5));
  hits.push(h(m, 4, 'snare', 0.93, 'accent', 0.5));
}

/**
 * 2-bar A-style pair (odd + even bar).
 */
function addGroovePair(
  hits: DrumHit[],
  mStart: number,
  options: { crashOnOne?: boolean; crashOnTwo?: boolean } = {}
): void {
  addGrooveOddBar(hits, mStart, options);
  addGrooveEvenBar(hits, mStart + 1);
}

/**
 * Pre-chorus dramatic unison break bar (PDF m41 / m86 / m114):
 * Four accented 8th-note snare + floor-tom unison hits on beats 1–2.5,
 * followed by two dramatic quarter rests on beats 3 & 4 launching into Chorus B1!
 */
function addPreChorusBreakBar(hits: DrumHit[], m: number): void {
  for (const [idx, b] of [1, 1.5, 2, 2.5].entries()) {
    const vel = 0.9 + idx * 0.025;
    hits.push(h(m, b, 'snare', vel, 'accent', 0.5));
    hits.push(h(m, b, 'tom_floor', vel - 0.02, 'accent', 0.5));
  }
}

/**
 * Single bar of the driving 4-on-the-floor Chorus (B1 / B2) gallop groove:
 * Hi-hat gallop (8th + two 16ths) on every beat, four-on-the-floor kick with
 * bar-dependent 8th double-kicks, and optional floor-tom 16th pickup on bar 4.
 */
function addChorusBar(
  hits: DrumHit[],
  m: number,
  barType: 1 | 2 | 3 | 4,
  options: { crashOnOne?: boolean; crashOnTwo?: boolean } = {}
): void {
  // Beat 1 top voice
  if (options.crashOnTwo && !options.crashOnOne) {
    // PDF m46 / m50 / m54 / m91 / m99 / m119 / m127: straight two 8ths on beat 1 leading into beat-2 crash
    hits.push(h(m, 1, 'hihat_closed', 0.8, 'closed', 0.5));
    hits.push(h(m, 1.5, 'hihat_closed', 0.72, 'closed', 0.5));
  } else if (options.crashOnOne && options.crashOnTwo) {
    // PDF m87 / m95 / m115 / m123: beat 1 crash + 8th hi-hat into beat-2 crash
    hits.push(h(m, 1, 'crash_1', 0.98, 'accent', 0.5));
    hits.push(h(m, 1.5, 'hihat_closed', 0.74, 'closed', 0.5));
  } else {
    // Standard gallop beat 1 (optional crash on 1.0 as in PDF m42 / m57)
    hits.push(
      h(
        m,
        1,
        options.crashOnOne ? 'crash_1' : 'hihat_closed',
        options.crashOnOne ? 0.98 : 0.8,
        options.crashOnOne ? 'accent' : 'closed',
        0.5
      )
    );
    hits.push(h(m, 1.5, 'hihat_closed', 0.68, 'closed', 0.25));
    hits.push(h(m, 1.75, 'hihat_closed', 0.64, 'closed', 0.25));
  }

  // Beat 2: Snare (+ optional crash_1/crash_2) + two 16th hi-hats
  if (options.crashOnTwo) {
    hits.push(h(m, 2, options.crashOnOne ? 'crash_2' : 'crash_1', 0.96, 'accent', 0.5));
  }
  hits.push(h(m, 2, 'snare', 0.95, 'accent', 0.5));
  hits.push(h(m, 2.5, 'hihat_closed', 0.68, 'closed', 0.25));
  hits.push(h(m, 2.75, 'hihat_closed', 0.64, 'closed', 0.25));

  // Beat 3: Gallop hi-hats
  hits.push(h(m, 3, 'hihat_closed', 0.8, 'closed', 0.5));
  hits.push(h(m, 3.5, 'hihat_closed', 0.68, 'closed', 0.25));
  hits.push(h(m, 3.75, 'hihat_closed', 0.64, 'closed', 0.25));

  // Beat 4: Snare + gallop hi-hats OR bar-4 floor-tom 16th pickup
  hits.push(h(m, 4, 'snare', 0.96, 'accent', 0.5));
  if (barType === 4) {
    hits.push(h(m, 4.5, 'tom_floor', 0.9, 'accent', 0.25));
    hits.push(h(m, 4.75, 'tom_floor', 0.94, 'accent', 0.25));
  } else {
    hits.push(h(m, 4.5, 'hihat_closed', 0.7, 'closed', 0.25));
    hits.push(h(m, 4.75, 'hihat_closed', 0.66, 'closed', 0.25));
  }

  // Four-on-the-floor kick pattern + bar 2/4 syncopated double-kicks
  hits.push(h(m, 1, 'kick', 0.96, 'accent', 0.5));
  hits.push(h(m, 2, 'kick', 0.9, 'normal', 0.5));
  if (barType === 4) {
    hits.push(h(m, 2.5, 'kick', 0.86, 'normal', 0.5));
  }
  hits.push(h(m, 3, 'kick', 0.94, 'accent', 0.5));
  if (barType === 2 || barType === 4) {
    hits.push(h(m, 3.5, 'kick', 0.88, 'normal', 0.5));
  }
  hits.push(h(m, 4, 'kick', 0.92, 'normal', 0.5));
}

function addChorusPhrase4(
  hits: DrumHit[],
  mStart: number,
  options: { crashOnOne?: boolean; crashOnTwo?: boolean } = {}
): void {
  addChorusBar(hits, mStart, 1, options);
  addChorusBar(hits, mStart + 1, 2);
  addChorusBar(hits, mStart + 2, 3);
  addChorusBar(hits, mStart + 3, 4);
}

/**
 * Chorus B2 melodic tom turnaround bar (PDF m56 / m101):
 * Gallop beats 1–2, then 8th-note tom cascade on beats 3–4.5.
 */
function addChorusTomTurnaroundBar(hits: DrumHit[], m: number): void {
  // Beat 1
  hits.push(h(m, 1, 'hihat_closed', 0.8, 'closed', 0.5));
  hits.push(h(m, 1.5, 'hihat_closed', 0.68, 'closed', 0.25));
  hits.push(h(m, 1.75, 'hihat_closed', 0.64, 'closed', 0.25));
  hits.push(h(m, 1, 'kick', 0.94, 'accent', 0.5));

  // Beat 2
  hits.push(h(m, 2, 'snare', 0.95, 'accent', 0.5));
  hits.push(h(m, 2.5, 'hihat_closed', 0.68, 'closed', 0.25));
  hits.push(h(m, 2.75, 'hihat_closed', 0.64, 'closed', 0.25));
  hits.push(h(m, 2, 'kick', 0.9, 'normal', 0.5));

  // Beats 3–4: 8th-note hihat -> high tom -> snare -> mid tom
  hits.push(h(m, 3, 'hihat_closed', 0.82, 'closed', 0.5));
  hits.push(h(m, 3, 'kick', 0.92, 'normal', 0.5));
  hits.push(h(m, 3.5, 'tom_high', 0.9, 'accent', 0.5));
  hits.push(h(m, 4, 'snare', 0.94, 'accent', 0.5));
  hits.push(h(m, 4, 'kick', 0.92, 'normal', 0.5));
  hits.push(h(m, 4.5, 'tom_mid', 0.92, 'accent', 0.5));
}

/**
 * Complete full-song arrangement of 《捕捉闪耀的瞬间 (煌めく瞬間に捕われて)》
 * (MANISH — Slam Dunk ED3, 128 BPM, 4/4) faithfully transcribed from all 4 pages of the
 * workspace drum score PDF (137 written measures -> m1..m136 + pickup + 2-bar sustain tail)
 * and transient-locked via 18 calibrated WarpMarkers to the uploaded studio audio (263.82s).
 */
export function createKiramekuTokiFullScore(): DrumScoreJSON {
  hitCounter = 0;
  const hits: DrumHit[] = [];

  // --- Iconic 4-hit anacrusis snare/floor-tom pickup fill (PDF m1 -> t=0.144s..0.496s) ---
  hits.push(h(1, -0.25, 'snare', 0.88, 'normal', 0.25));
  hits.push(h(1, 0.0, 'snare', 0.9, 'normal', 0.25));
  hits.push(h(1, 0.25, 'snare', 0.92, 'accent', 0.25));
  hits.push(h(1, 0.5, 'tom_floor', 0.95, 'accent', 0.5));

  // --- Measures 1-16: Intro 前奏 (PDF m2-m17, 16 bars) ---
  addGroovePair(hits, 1, { crashOnOne: true });
  addGroovePair(hits, 3);
  addGroovePair(hits, 5);
  addGroovePair(hits, 7);
  addGroovePair(hits, 9);
  addGroovePair(hits, 11);
  addGroovePair(hits, 13, { crashOnTwo: true });
  addGroovePair(hits, 15);

  // --- Measures 17-24: Verse 1 · A1 (PDF m18-m25, 8 bars) ---
  for (let m = 17; m <= 23; m += 2) {
    addGroovePair(hits, m);
  }

  // --- Measures 25-32: Verse 1 · A2 (PDF m26-m33, 8 bars) ---
  addGroovePair(hits, 25, { crashOnTwo: true });
  addGroovePair(hits, 27);
  addGroovePair(hits, 29, { crashOnTwo: true });
  addGroovePair(hits, 31);

  // --- Measures 33-40: Pre-Chorus 1 · A3 (PDF m34-m41, 8 bars) ---
  addGroovePair(hits, 33, { crashOnTwo: true });
  addGroovePair(hits, 35);
  addGroovePair(hits, 37, { crashOnTwo: true });
  addGrooveOddBar(hits, 39); // PDF m40
  addPreChorusBreakBar(hits, 40); // PDF m41: 4 unison hits + 2-beat rest

  // --- Measures 41-48: Chorus 1 · B1 (PDF m42-m49, 8 bars) ---
  addChorusPhrase4(hits, 41, { crashOnOne: true });
  addChorusPhrase4(hits, 45, { crashOnTwo: true });

  // --- Measures 49-57: Chorus 1 · B2 + Transition (PDF m50-m58, 9 bars) ---
  addChorusPhrase4(hits, 49, { crashOnTwo: true });
  addChorusBar(hits, 53, 1, { crashOnTwo: true }); // PDF m54
  addChorusBar(hits, 54, 2); // PDF m55
  addChorusTomTurnaroundBar(hits, 55); // PDF m56
  addChorusBar(hits, 56, 1, { crashOnOne: true }); // PDF m57
  // m57 (PDF m58): Chorus 1 ending stab into Interlude 1
  hits.push(h(57, 1, 'hihat_closed', 0.8, 'closed', 0.5));
  hits.push(h(57, 1.5, 'hihat_closed', 0.68, 'closed', 0.25));
  hits.push(h(57, 1.75, 'hihat_closed', 0.64, 'closed', 0.25));
  hits.push(h(57, 1, 'kick', 0.94, 'accent', 0.5));
  hits.push(h(57, 2, 'snare', 0.94, 'accent', 0.5));
  hits.push(h(57, 2.5, 'hihat_closed', 0.68, 'closed', 0.25));
  hits.push(h(57, 2.75, 'hihat_closed', 0.64, 'closed', 0.25));
  hits.push(h(57, 2, 'kick', 0.9, 'normal', 0.5));
  hits.push(h(57, 3, 'hihat_closed', 0.82, 'closed', 0.5));
  hits.push(h(57, 3, 'kick', 0.92, 'normal', 0.5));
  hits.push(h(57, 3.5, 'tom_high', 0.9, 'accent', 0.5));
  hits.push(h(57, 4, 'snare', 0.96, 'accent', 1));
  hits.push(h(57, 4, 'tom_floor', 0.94, 'accent', 1));
  hits.push(h(57, 4, 'kick', 0.96, 'accent', 1));

  // --- Measures 58-61: Interlude 1 间奏 (PDF m59-m62, 4 bars) ---
  addGroovePair(hits, 58, { crashOnOne: true });
  addGroovePair(hits, 60);

  // --- Measures 62-69: Verse 2 · A1 (PDF m63-m70, 8 bars) ---
  addGroovePair(hits, 62, { crashOnOne: true });
  addGroovePair(hits, 64);
  addGroovePair(hits, 66);
  addGroovePair(hits, 68);

  // --- Measures 70-77: Verse 2 · A2 (PDF m71-m78, 8 bars) ---
  addGroovePair(hits, 70, { crashOnTwo: true });
  addGroovePair(hits, 72);
  addGroovePair(hits, 74, { crashOnTwo: true });
  addGroovePair(hits, 76);

  // --- Measures 78-85: Pre-Chorus 2 · A3 (PDF m79-m86, 8 bars) ---
  addGroovePair(hits, 78, { crashOnTwo: true });
  addGroovePair(hits, 80);
  addGroovePair(hits, 82, { crashOnTwo: true });
  addGrooveOddBar(hits, 84); // PDF m85
  addPreChorusBreakBar(hits, 85); // PDF m86: 4 unison hits + 2-beat rest

  // --- Measures 86-93: Chorus 2 · B1 (PDF m87-m94, 8 bars) ---
  addChorusPhrase4(hits, 86, { crashOnOne: true, crashOnTwo: true });
  addChorusPhrase4(hits, 90, { crashOnTwo: true });

  // --- Measures 94-101: Chorus 2 · B2 + Syncopated Crash Break (PDF m95-m102, 8 bars) ---
  addChorusPhrase4(hits, 94, { crashOnOne: true, crashOnTwo: true });
  addChorusBar(hits, 98, 1, { crashOnTwo: true }); // PDF m99
  addChorusBar(hits, 99, 2); // PDF m100
  addChorusTomTurnaroundBar(hits, 100); // PDF m101
  // m101 (PDF m102): Signature crash stabs + beat-3 rest + beat-4 snare/floor-tom launcher!
  hits.push(h(101, 1, 'crash_1', 0.98, 'accent', 1));
  hits.push(h(101, 1, 'kick', 0.96, 'accent', 1));
  hits.push(h(101, 2, 'crash_1', 0.96, 'accent', 0.5));
  hits.push(h(101, 2, 'kick', 0.94, 'accent', 0.5));
  hits.push(h(101, 2.5, 'crash_2', 0.98, 'accent', 0.5));
  hits.push(h(101, 2.5, 'kick', 0.96, 'accent', 0.5));
  // Beat 3 is a quarter rest
  hits.push(h(101, 4, 'snare', 0.96, 'accent', 1));
  hits.push(h(101, 4, 'tom_floor', 0.94, 'accent', 1));

  // --- Measures 102-113: Guitar Solo / Interlude 2 间奏 (PDF m103-m114, 12 bars) ---
  addGroovePair(hits, 102, { crashOnOne: true });
  addGroovePair(hits, 104);
  addGroovePair(hits, 106, { crashOnTwo: true });
  addGroovePair(hits, 108);
  // PDF m111-m113: Escalating syncopated open-hat bars with crash accents on m110 & m112
  addGrooveEvenBar(hits, 110, { crashOnOne: true }); // PDF m111
  addGrooveEvenBar(hits, 111); // PDF m112
  addGrooveEvenBar(hits, 112, { crashOnOne: true }); // PDF m113
  addPreChorusBreakBar(hits, 113); // PDF m114: final 4-hit unison launch into Final Chorus!

  // --- Measures 114-121: Final Chorus · B1 (PDF m115-m122, 8 bars) ---
  addChorusPhrase4(hits, 114, { crashOnOne: true, crashOnTwo: true });
  addChorusPhrase4(hits, 118, { crashOnTwo: true });

  // --- Measures 122-128: Final Chorus · B2 (PDF m123-m129, 7 bars) ---
  addChorusPhrase4(hits, 122, { crashOnOne: true, crashOnTwo: true });
  addChorusBar(hits, 126, 1, { crashOnTwo: true }); // PDF m127
  addChorusBar(hits, 127, 2); // PDF m128
  addChorusBar(hits, 128, 3); // PDF m129

  // --- Measures 129-136: Outro 尾奏 (PDF m130-m137, 8 bars) ---
  addGroovePair(hits, 129, { crashOnOne: true });
  addGroovePair(hits, 131);
  addGroovePair(hits, 133, { crashOnTwo: true });
  addGrooveOddBar(hits, 135); // PDF m136

  // m136 (PDF m137): Grand Finale 16th-note snare build + double crash/kick stabs!
  hits.push(h(136, 1, 'hihat_closed', 0.82, 'closed', 0.5));
  hits.push(h(136, 1, 'kick', 0.94, 'accent', 0.5));
  hits.push(h(136, 1.5, 'hihat_closed', 0.72, 'closed', 0.5));
  hits.push(h(136, 2, 'hihat_closed', 0.82, 'closed', 0.5));
  hits.push(h(136, 2, 'snare', 0.94, 'accent', 0.5));
  hits.push(h(136, 2.5, 'snare', 0.84, 'normal', 0.25));
  hits.push(h(136, 2.75, 'snare', 0.86, 'normal', 0.25));
  hits.push(h(136, 3.0, 'snare', 0.88, 'accent', 0.25));
  hits.push(h(136, 3.25, 'snare', 0.9, 'normal', 0.25));
  hits.push(h(136, 3.5, 'snare', 0.94, 'accent', 0.25));
  hits.push(h(136, 3.75, 'snare', 0.97, 'accent', 0.25));
  hits.push(h(136, 4.0, 'crash_1', 1.0, 'accent', 0.5));
  hits.push(h(136, 4.0, 'kick', 0.98, 'accent', 0.5));
  hits.push(h(136, 4.5, 'crash_2', 1.0, 'accent', 0.5));
  hits.push(h(136, 4.5, 'kick', 1.0, 'accent', 0.5));

  // Measures 137-138: Final chord & cymbal sustain tail (t = 255.88s–261.14s)

  return {
    version: '1.0',
    meta: {
      title: '捕捉闪耀的瞬间 (煌めく瞬間に捕われて)',
      artist: 'MANISH',
      animeOrGame: '灌篮高手 ED3 / SLAM DUNK',
      bpm: 128,
      timeSignature: [4, 4],
      totalMeasures: 138,
    },
    audio: {
      originalAudioUrl: '/api/assets/kirameku_toki.m4a',
      originalAudioPath:
        'd:\\01_AIGC\\03_Antigravity\\Drums Note\\kodo-studio\\data\\assets\\kirameku_toki.m4a',
      startOffsetSec: 0.7303,
      warpMarkers: KIRAMEKU_TOKI_WARP_MARKERS,
      mix: {
        originalGain: 1.0,
        synthDrumGain: 0.0,
        clickGain: 0.0,
      },
    },
    sections: [
      { id: 'kt-intro', label: '前奏 INTRO', startMeasure: 1, endMeasure: 16, energy: 0.78, moodTag: 'calm_build' },
      { id: 'kt-v1-a1', label: '主歌 VERSE 1 · A1', startMeasure: 17, endMeasure: 24, energy: 0.66, moodTag: 'groove' },
      { id: 'kt-v1-a2', label: '主歌 VERSE 1 · A2', startMeasure: 25, endMeasure: 32, energy: 0.72, moodTag: 'groove' },
      { id: 'kt-pc1', label: '过渡 PRE-CHORUS 1', startMeasure: 33, endMeasure: 40, energy: 0.84, moodTag: 'calm_build' },
      { id: 'kt-c1', label: '副歌 CHORUS 1', startMeasure: 41, endMeasure: 57, energy: 0.98, moodTag: 'explosive_chorus' },
      { id: 'kt-int1', label: '间奏 INTERLUDE 1', startMeasure: 58, endMeasure: 61, energy: 0.8, moodTag: 'groove' },
      { id: 'kt-v2-a1', label: '主歌 VERSE 2 · A1', startMeasure: 62, endMeasure: 69, energy: 0.68, moodTag: 'groove' },
      { id: 'kt-v2-a2', label: '主歌 VERSE 2 · A2', startMeasure: 70, endMeasure: 77, energy: 0.74, moodTag: 'groove' },
      { id: 'kt-pc2', label: '过渡 PRE-CHORUS 2', startMeasure: 78, endMeasure: 85, energy: 0.86, moodTag: 'calm_build' },
      { id: 'kt-c2', label: '副歌 CHORUS 2', startMeasure: 86, endMeasure: 101, energy: 1.0, moodTag: 'explosive_chorus' },
      { id: 'kt-solo', label: '吉他间奏 SOLO', startMeasure: 102, endMeasure: 113, energy: 0.9, moodTag: 'drum_solo' },
      { id: 'kt-c3', label: '终极副歌 FINAL CHORUS', startMeasure: 114, endMeasure: 128, energy: 1.0, moodTag: 'explosive_chorus' },
      { id: 'kt-outro', label: '尾奏 OUTRO', startMeasure: 129, endMeasure: 138, energy: 0.88, moodTag: 'outro' },
    ],
    hits,
  };
}
