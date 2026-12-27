import { MathUtils } from 'three';
import type { TimedDrumHit } from '@kodo/shared';

// The vocal break and ringing final chord are unaccompanied. Derive the rests
// from the current chart so moving a hit in the editor never hides that hit.
export function konohaScoreOpacity(hits: readonly TimedDrumHit[], seconds: number): number {
  let low = 0, high = hits.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (hits[mid].timeSec <= seconds) low = mid + 1;
    else high = mid;
  }
  const last = hits[low - 1]?.timeSec;
  const next = hits[low]?.timeSec;
  if (last === undefined) return 1;
  if (next === undefined) return 1 - MathUtils.smoothstep(seconds - last, .48, 2.8);
  if (next - last < 5) return 1;
  const fadeOut = MathUtils.smoothstep(seconds - last, .32, 1.48);
  const fadeIn = MathUtils.smoothstep(next - seconds, 1.2, 2.55);
  return 1 - fadeOut * fadeIn;
}
