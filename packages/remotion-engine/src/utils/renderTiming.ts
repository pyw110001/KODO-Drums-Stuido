import {
  computeTimedHits, createScoreClock, getScoreDurationSec, type DrumScoreJSON,
} from '@kodo/shared';

function prepare(score: DrumScoreJSON) {
  return {
    clock: createScoreClock(score),
    hits: computeTimedHits(score),
    duration: getScoreDurationSec(score),
  };
}

// The compositor, HUD and WebGL engine all receive the same immutable React
// score. A new edit creates a new key, even for a change in the middle of a song.
const revisions = new WeakMap<DrumScoreJSON, ReturnType<typeof prepare>>();

export function renderTiming(score: DrumScoreJSON) {
  let timing = revisions.get(score);
  if (!timing) {
    timing = prepare(score);
    revisions.set(score, timing);
  }
  return timing;
}
