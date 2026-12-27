import type { DrumHit, DrumScoreJSON, Scene3DConfig, SectionMarker, WarpMarker } from './types.js';

export interface TimedDrumHit extends DrumHit {
  /** Absolute beat index from 0.0 (Measure 1, Beat 1 = 0.0) */
  globalBeat: number;
  /** Exact timestamp in seconds accounting for startOffsetSec & warpMarkers */
  timeSec: number;
}

export function getBeatsPerMeasure(score: DrumScoreJSON): number {
  const [numerator, denominator] = score.meta.timeSignature;
  return numerator * (4 / denominator);
}

export function measureBeatToGlobalBeat(
  measure: number,
  beat: number,
  beatsPerMeasure: number
): number {
  return (measure - 1) * beatsPerMeasure + (beat - 1);
}

interface AnchorPoint {
  globalBeat: number;
  timeSec: number;
}

function buildAnchorPoints(score: DrumScoreJSON): AnchorPoint[] {
  const bpm = Math.max(20, score.meta.bpm || 120);
  const secPerBeat = 60 / bpm;
  const beatsPerMeasure = getBeatsPerMeasure(score);
  const baseOffset = score.audio.startOffsetSec || 0;

  const anchors: AnchorPoint[] = [{ globalBeat: 0, timeSec: baseOffset }];

  const sortedMarkers = [...(score.audio.warpMarkers || [])]
    .map((m: WarpMarker) => ({
      globalBeat: measureBeatToGlobalBeat(m.measure, m.beat, beatsPerMeasure),
      timeSec: m.audioTimeSec,
    }))
    .filter((a) => Number.isFinite(a.globalBeat) && Number.isFinite(a.timeSec))
    .sort((a, b) => a.globalBeat - b.globalBeat);

  for (const m of sortedMarkers) {
    if (m.globalBeat <= 0.0001) {
      anchors[0] = { globalBeat: 0, timeSec: m.timeSec };
    } else if (m.globalBeat > anchors[anchors.length - 1].globalBeat + 0.0001) {
      anchors.push(m);
    }
  }

  // Add trailing anchor if needed for clean extrapolation
  const totalBeats = score.meta.totalMeasures * beatsPerMeasure;
  const last = anchors[anchors.length - 1];
  if (last.globalBeat < totalBeats) {
    anchors.push({
      globalBeat: totalBeats,
      timeSec: last.timeSec + (totalBeats - last.globalBeat) * secPerBeat,
    });
  }

  return anchors;
}

export function globalBeatToTimeSec(globalBeat: number, score: DrumScoreJSON): number {
  return interpolateBeat(globalBeat, score.meta.bpm, buildAnchorPoints(score));
}

function interpolateBeat(globalBeat: number, tempo: number, anchors: AnchorPoint[]): number {
  const bpm = Math.max(20, tempo || 120);
  const secPerBeat = 60 / bpm;

  if (globalBeat <= anchors[0].globalBeat) {
    return anchors[0].timeSec + (globalBeat - anchors[0].globalBeat) * secPerBeat;
  }

  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    if (globalBeat >= a.globalBeat && globalBeat <= b.globalBeat) {
      const t = (globalBeat - a.globalBeat) / Math.max(0.0001, b.globalBeat - a.globalBeat);
      return a.timeSec + t * (b.timeSec - a.timeSec);
    }
  }

  const last = anchors[anchors.length - 1];
  return last.timeSec + (globalBeat - last.globalBeat) * secPerBeat;
}

export function timeSecToGlobalBeat(timeSec: number, score: DrumScoreJSON): number {
  return interpolateTime(timeSec, score.meta.bpm, buildAnchorPoints(score));
}

function interpolateTime(timeSec: number, tempo: number, anchors: AnchorPoint[]): number {
  const bpm = Math.max(20, tempo || 120);
  const beatsPerSec = bpm / 60;

  if (timeSec <= anchors[0].timeSec) {
    return anchors[0].globalBeat + (timeSec - anchors[0].timeSec) * beatsPerSec;
  }

  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    if (timeSec >= a.timeSec && timeSec <= b.timeSec) {
      const t = (timeSec - a.timeSec) / Math.max(0.0001, b.timeSec - a.timeSec);
      return a.globalBeat + t * (b.globalBeat - a.globalBeat);
    }
  }

  const last = anchors[anchors.length - 1];
  return last.globalBeat + (timeSec - last.timeSec) * beatsPerSec;
}

/** Snapshot a score revision for repeated playback queries. One-shot conversions
 * still read fresh data for importers which edit markers in place. */
export function createScoreClock(score: DrumScoreJSON) {
  const anchors = buildAnchorPoints(score);
  const { bpm } = score.meta;
  return {
    toBeat: (seconds: number) => interpolateTime(seconds, bpm, anchors),
    toTime: (beat: number) => interpolateBeat(beat, bpm, anchors),
  };
}

function hitBoundary(hits: readonly TimedDrumHit[], seconds: number, after: boolean): number {
  let lo = 0;
  let hi = hits.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const time = hits[mid].timeSec;
    if (time < seconds || (after && time === seconds)) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** First event at or after the requested time, including all simultaneous attacks. */
export function findFirstHitIndexAtOrAfter(hits: readonly TimedDrumHit[], seconds: number) {
  return hitBoundary(hits, seconds, false);
}

/** Count all events up to and including the playhead. */
export function countPlayedHits(hits: readonly TimedDrumHit[], seconds: number) {
  return hitBoundary(hits, seconds, true);
}

export function computeTimedHits(score: DrumScoreJSON): TimedDrumHit[] {
  const beatsPerMeasure = getBeatsPerMeasure(score);
  const anchors = buildAnchorPoints(score);
  return score.hits
    .map((hit) => {
      const globalBeat = measureBeatToGlobalBeat(hit.measure, hit.beat, beatsPerMeasure);
      const timeSec = interpolateBeat(globalBeat, score.meta.bpm, anchors);
      return { ...hit, globalBeat, timeSec };
    })
    .sort((a, b) => a.timeSec - b.timeSec || a.piece.localeCompare(b.piece));
}

export function getScoreDurationSec(score: DrumScoreJSON): number {
  const beatsPerMeasure = getBeatsPerMeasure(score);
  const totalBeats = score.meta.totalMeasures * beatsPerMeasure;
  const end = globalBeatToTimeSec(totalBeats, score);
  if (score.audio.metronomeExercise && !score.audio.originalAudioUrl) return Math.max(4, end);
  const duration = score.audio.durationSec;
  return Math.max(4, end, duration && Number.isFinite(duration) ? duration : end + 1.5);
}

export function getSectionAtMeasure(
  measure: number,
  sections: SectionMarker[]
): SectionMarker | undefined {
  return sections.find((s) => measure >= s.startMeasure && measure <= s.endMeasure);
}

export function getEnergyAtBeat(globalBeat: number, score: DrumScoreJSON): number {
  const beatsPerMeasure = getBeatsPerMeasure(score);
  const measure = Math.max(1, Math.floor(globalBeat / beatsPerMeasure) + 1);
  const section = getSectionAtMeasure(measure, score.sections);
  return section ? section.energy : 0.65;
}

/** Resolve the same preview window in the editor and the render queue. */
export function getScenePreviewRange(score: DrumScoreJSON, edition?: Scene3DConfig['edition']) {
  return getChorusPreviewRange(score, edition !== undefined);
}

export function getChorusPreviewRange(
  score: DrumScoreJSON,
  firstChorus = false
): {
  startSec: number;
  durationSec: number;
} {
  const beatsPerMeasure = getBeatsPerMeasure(score);
  const peakSection = [...score.sections].sort((a, b) => b.energy - a.energy)[0] ?? null;
  const first = firstChorus
    ? score.sections.find((s) => s.moodTag === 'explosive_chorus')
    : undefined;
  const startBeat = (((first ?? peakSection)?.startMeasure ?? 1) - 1) * beatsPerMeasure;
  const cue = globalBeatToTimeSec(startBeat, score);
  // A short lead-in shows the transition. Align the start to a 30 fps preview frame.
  const startSec = Math.max(0, first ? Math.floor((cue - 1.5) * 30 + 1e-8) / 30 : cue);
  const totalDur = getScoreDurationSec(score);
  return {
    startSec: Math.min(startSec, Math.max(0, totalDur - 10)),
    durationSec: Math.min(10, totalDur),
  };
}
