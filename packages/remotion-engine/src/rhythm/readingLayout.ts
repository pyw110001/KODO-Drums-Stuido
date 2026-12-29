import type { RhythmThemeConfig, TimedDrumHit } from '@kodo/shared';

/** Frame-local only. Never serialize a layout into a saved theme or a score. */
export type ReadingTheme = RhythmThemeConfig & { readingDelta?: (delta: number) => number };

const layouts = new WeakMap<readonly TimedDrumHit[], { spacing: number; extraAt: (beat: number) => number }>();

// Integrate a small amount of extra space only over short gaps. Work from
// distinct onsets so a chord is one column, regardless of how many drums sound.
function buildLayout(hits: readonly TimedDrumHit[], spacing: number) {
  const beats: number[] = [];
  const extra: number[] = [];
  const limit = spacing < 1 ? .08 : .125;
  let sum = 0;
  for (const { globalBeat } of hits) {
    if (beats.length) {
      const gap = globalBeat - beats[beats.length - 1];
      if (gap < 1e-6) continue;
      const pressure = Math.min(1, Math.max(0, (.5 - gap * spacing) / .25));
      sum += gap * limit * pressure;
    }
    beats.push(globalBeat);
    extra.push(sum);
  }
  const extraAt = (beat: number) => {
    if (!sum || beat <= beats[0]) return 0;
    let lo = 0, hi = beats.length - 1;
    if (beat >= beats[hi]) return sum;
    while (hi - lo > 1) {
      const mid = (hi + lo) >>> 1;
      if (beats[mid] <= beat) lo = mid;
      else hi = mid;
    }
    return extra[lo] + (extra[hi] - extra[lo]) * (beat - beats[lo]) / (beats[hi] - beats[lo]);
  };
  return { spacing, extraAt };
}

/**
 * Every layer samples the same monotone map, including measure ticks, tails
 * and the SVG fallback. Keep the final approach linear and centered. Easing
 * only the extra distance preserves the exact original speed at contact.
 */
export function readingDeltaAt(hits: readonly TimedDrumHit[], currentBeat: number, spacing = 1) {
  let layout = layouts.get(hits);
  if (!layout || layout.spacing !== spacing) {
    layout = buildLayout(hits, spacing);
    layouts.set(hits, layout);
  }
  const { extraAt } = layout;
  const origin = extraAt(currentBeat);
  return (delta: number) => {
    const distance = Math.abs(delta) * spacing;
    if (distance <= .075) return delta;
    const ease = 1 - .075 / distance;
    return delta + (extraAt(currentBeat + delta) - origin) * ease * ease;
  };
}
