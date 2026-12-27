import {
  computeTimedHits, getBeatsPerMeasure, getScoreDurationSec, LION_BEATS_PER_CYCLE,
  type DrumScoreJSON, type TimedDrumHit,
} from '@kodo/shared';

/** Show the previous release and the next pickup across the practice loop.
 * These are visual samples only. Keep the published score and click track unchanged. */
export function exerciseWindow(score: DrumScoreJSON) {
  const hits = computeTimedHits(score);
  const { metronomeExercise, originalAudioUrl, startOffsetSec, warpMarkers } = score.audio;
  if (!metronomeExercise || originalAudioUrl || startOffsetSec !== 0 || warpMarkers.length) {
    return { hits, marginBars: 0 };
  }
  const bar = getBeatsPerMeasure(score);
  const span = bar * score.meta.totalMeasures;
  const seconds = getScoreDurationSec(score);
  const marginBars = Math.ceil(LION_BEATS_PER_CYCLE / bar);
  const shift = (direction: number) => (hit: TimedDrumHit): TimedDrumHit => ({
    ...hit, globalBeat: hit.globalBeat + direction * span, timeSec: hit.timeSec + direction * seconds,
  });
  return {
    hits: [
      ...hits.filter(h => h.globalBeat >= span - marginBars * bar).map(shift(-1)),
      ...hits,
      ...hits.filter(h => h.globalBeat < marginBars * bar).map(shift(1)),
    ],
    marginBars,
  };
}
