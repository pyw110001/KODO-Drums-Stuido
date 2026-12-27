import type { TimedDrumHit } from '@kodo/shared';

type Cue = TimedDrumHit | { hit: TimedDrumHit };
interface BeatIndex {
  starts: Float64Array;
  ends: Float64Array;
}

// The renderer replaces the hit and cue arrays on every score revision.
// Weak keys release the index with the corresponding scene or old edit.
const indices = new WeakMap<readonly Cue[], BeatIndex | null>();

function indexBeats(cues: readonly Cue[]): BeatIndex | null {
  const starts = new Float64Array(cues.length);
  const ends = new Float64Array(cues.length);
  let latestTail = -Infinity;
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    const hit = 'hit' in cue ? cue.hit : cue;
    const beat = hit.globalBeat;
    const tail = beat + (hit.durationBeats ?? 0.5);
    // A user can drag a warp marker past its neighbor. Time order then differs
    // from beat order, so the layer's original comparisons must do all filtering.
    if (!Number.isFinite(tail) || (i > 0 && beat < starts[i - 1])) return null;
    starts[i] = beat;
    ends[i] = latestTail = Math.max(latestTail, tail);
  }
  return { starts, ends };
}

function lowerBound(values: Float64Array, beat: number): number {
  let lo = 0;
  let hi = values.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (values[mid] < beat) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Half-open candidate interval, retaining the absolute indices used by the art.
 * Individual layers still test their exact boundaries to avoid rounding drift. */
export function beatWindow(cues: readonly Cue[], from: number, to: number, includeHolds = false) {
  let index = indices.get(cues);
  if (index === undefined) {
    index = indexBeats(cues);
    indices.set(cues, index);
  }
  if (!index) return { first: 0, end: cues.length };
  return {
    first: lowerBound(includeHolds ? index.ends : index.starts, from - 1e-7),
    end: lowerBound(index.starts, to + 1e-7),
  };
}
