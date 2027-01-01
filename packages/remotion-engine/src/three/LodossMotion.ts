import type { DrumScoreJSON } from '@kodo/shared';

// Times are expressed in quarter notes. The ordinate is an *unwrapped* clock
// into the existing 28 s animation. Eye, broadside and crest are at 4, 12
// and 17.5 s. A continuous clock avoids snapping back to the first pose.
const ascent: readonly [number, number][] = [
  [-8, -2.9], [-4.26, -2], [0, 0], [8, 4], [24, 12], [40, 17.5],
  [56, 20.6], [72, 23.1], [88, 26.15], [98, 28.6], [108, 32],
  [140, 36.4], [168, 40], [184, 45.5], [200, 47.25], [216, 49.4],
  // Four bars of exposed drums at 236..252. The eye first clears the mist
  // on the crash and the full profile follows the last roll into the bridge.
  [224, 52.25], [229, 55], [236, 60], [244, 64.5], [252, 68],
  [268, 73.5], [284, 76.9], [300, 79.5], [316, 82], [328, 84],
  [340, 88], [360, 96], [376, 101.5], [392, 103.25], [408, 104.75],
  [416, 106.6], [428, 109.55], [436, 112], [444, 116], [460, 121.3],
  [468, 123.15], [484, 124], [496, 124.6],
];
function slope(i: number) {
  return (ascent[i+1][1]-ascent[i][1]) / (ascent[i+1][0]-ascent[i][0]);
}
const tangents = ascent.map((_, i) => {
  if (!i) return slope(0);
  if (i === ascent.length - 1) return slope(i - 1);
  // Harmonic tangents preserve the direction of time at each cue.
  return 2 / (1/slope(i-1) + 1/slope(i));
});

export function dragonTime(beat: number): number {
  if (beat < ascent[0][0]) return ascent[0][1] + (beat - ascent[0][0]) * tangents[0];
  for (let i = 1; i < ascent.length; i++) {
    const [b,y] = ascent[i];
    if (beat > b) continue;
    const [a,x] = ascent[i-1];
    const f = (beat-a)/(b-a);
    return x + (y-x)*f*f*(3-2*f) + (b-a)*f*(1-f)*((1-f)*tangents[i-1] - f*tangents[i]);
  }
  const [last,phase] = ascent[ascent.length - 1];
  return phase + (beat-last)*tangents[tangents.length-1];
}

// The 28 s clip contains 42 complete strides. Two strides per three
// quarter notes keep the lead hoof on the downbeat of both refrains
// without forcing all four legs through an entire cycle on every beat.
export const LODOSS_GAIT = {
  stridesPerSecond: 1.5, initialStride: .30, leadContact: .455, strideLengthPx: 440,
} as const;
export const STRIDES_PER_BEAT = 2 / 3;
const leadIn = LODOSS_GAIT.leadContact - LODOSS_GAIT.initialStride;
export const horseTime = (beat: number) =>
  (beat * STRIDES_PER_BEAT + leadIn) / LODOSS_GAIT.stridesPerSecond;

// Keep the sky, reflections and distant mist on the established timeline.
export const atmosphereTime = (beat: number) => .5 * (beat + leadIn);

export function adessoLight(beat: number) {
  // Long washes of reflected gold, deliberately independent of drum density.
  const light = (b: number, width: number) => Math.exp(-(((beat-b)/width)**2));
  return .36*light(24, 8) + .44*light(108, 6) + .83*light(168, 10)
    + .40*light(200, 7) + .62*light(236, 6) + .73*light(252, 7)
    + light(360, 13) + .65*light(392, 10) + .52*light(467, 12);
}

// Stage selection is independent of song identity. The original silent loop
// and other KODŌ projects keep their ordinary clock even if this scene is selected.
export function adessoBeat(score: DrumScoreJSON, beat: number): number | undefined {
  return score.sections.some(section => section.id === 'adesso-1') ? beat : undefined;
}
