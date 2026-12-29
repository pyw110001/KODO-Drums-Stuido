import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeTimedHits, createScoreClock, findFirstHitIndexAtOrAfter, getBeatsPerMeasure,
  getScoreDurationSec, type DrumScoreJSON,
} from '@kodo/shared/catalog';
import { formatTimecode } from './cn';
import { drumSynth } from './drumSynth';

export const STEPS_PER_BEAT = 4;

function prepare(score: DrumScoreJSON) {
  return {
    clock: createScoreClock(score),
    hits: computeTimedHits(score),
    bar: getBeatsPerMeasure(score),
    duration: getScoreDurationSec(score),
    measures: score.meta.totalMeasures,
  };
}

/** The media element is the clock whenever a recording is available. The
 * monotonic fallback is for drum-only scores, unavailable media and score tails. */
export function useScorePlayback(score: DrumScoreJSON) {
  const [selectedMeasure, setSelectedMeasure] = useState(1);
  const [isPlaying, setPlaying] = useState(false);
  const [loopMeasure, setLoopMeasure] = useState(false);
  const [playheadStep, setStep] = useState<number | null>(null);
  const [playheadMeasure, setMeasure] = useState(1);
  const audioElRef = useRef<HTMLAudioElement>(null);
  const timeLabelRef = useRef<HTMLSpanElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const frame = useRef<number | null>(null);
  const position = useRef(0);
  const resume = useRef<number | null>(null);
  // Mix sliders change gain, not note positions. Keep the index and clock during a drag.
  const { mix, startOffsetSec, warpMarkers, metronomeExercise, originalAudioUrl, durationSec } = score.audio;
  const prepared = useMemo(() => prepare(score), [
    score.hits, score.meta, startOffsetSec, warpMarkers, metronomeExercise, originalAudioUrl, durationSec,
  ]);
  const current = useRef({ prepared, mix, loopMeasure, selectedMeasure });
  current.current = { prepared, mix, loopMeasure, selectedMeasure };

  const showTime = useCallback((sec: number) => {
    position.current = sec;
    if (timeLabelRef.current) timeLabelRef.current.textContent = formatTimecode(sec);
    if (playheadRef.current) {
      playheadRef.current.style.left = Math.min(100, sec * 100 / current.current.prepared.duration) + '%';
    }
  }, []);

  const stop = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    audioElRef.current?.pause();
    setPlaying(false);
    setStep(null);
  }, []);

  useEffect(() => {
    const audio = audioElRef.current;
    resume.current = null;
    setPlaying(false);
    setStep(null);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
      audio?.pause();
    };
  }, [score.audio.originalAudioUrl]);

  useEffect(() => {
    if (audioElRef.current) {
      audioElRef.current.volume = Math.max(0, Math.min(1, score.audio.mix.originalGain));
    }
  }, [score.audio.mix.originalGain, score.audio.originalAudioUrl]);

  useEffect(() => {
    if (frame.current === null && resume.current === null) {
      showTime(Math.max(0, prepared.clock.toTime((selectedMeasure - 1) * prepared.bar)));
    }
  }, [prepared, selectedMeasure, showTime]);

  const play = useCallback((start: number, continuing = false) => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    drumSynth.unlock();
    let timeline = current.current.prepared;
    let nextHit = findFirstHitIndexAtOrAfter(timeline.hits, continuing ? start + 0.012 + 1e-7 : start - 0.015);
    const firstBeat = timeline.clock.toBeat(start);
    let lastClick = continuing ? Math.floor(firstBeat + 1e-7) : Math.ceil(firstBeat - 1e-7) - 1;
    let epoch = performance.now() - start * 1000;
    let media = audioElRef.current;
    if (media && start >= media.duration) {
      media.pause();
      media = null;
    }
    if (media) {
      media.currentTime = start;
      void media.play().catch(() => {
        // This closure belongs to this audition only. A stale play() rejection
        // cannot interrupt a later seek or replace the clock of a new session.
        media = null;
        epoch = performance.now() - start * 1000;
      });
    }
    showTime(start);
    setPlaying(true);

    const tick = () => {
      const { prepared: next, selectedMeasure: measure, loopMeasure: loop, mix } = current.current;
      const now = performance.now();
      if (media?.ended || media?.error) {
        epoch = now - (media.ended ? media.currentTime : position.current) * 1000;
        media = null;
      }
      if (media && (media.seeking || media.readyState < 2)) {
        frame.current = requestAnimationFrame(tick);
        return;
      }
      const sec = media ? media.currentTime : (now - epoch) / 1000;
      if (loop) {
        const from = Math.max(0, next.clock.toTime((measure - 1) * next.bar));
        const end = next.clock.toTime(measure * next.bar);
        if (end > from && sec >= end) {
          play(from);
          return;
        }
      }
      if (sec >= next.duration) {
        resume.current = null;
        stop();
        return;
      }

      // A warp edit, a new note or a backgrounded tab can move the cursor.
      // Never replay the entire missed interval as a burst on the next frame.
      const jumped = sec - position.current > 0.15 || sec < position.current - 0.015;
      if (next !== timeline || jumped) {
        nextHit = findFirstHitIndexAtOrAfter(next.hits, jumped ? sec - 0.015 : position.current + 0.012 + 1e-7);
        timeline = next;
      }
      while (nextHit < next.hits.length && next.hits[nextHit].timeSec <= sec + 0.012) {
        const hit = next.hits[nextHit++];
        if (mix.synthDrumGain > 0) drumSynth.trigger(hit.piece, hit.velocity, mix.synthDrumGain);
      }

      const beat = next.clock.toBeat(sec) + 1e-7;
      const whole = Math.floor(beat);
      if (whole > lastClick && whole >= 0 && mix.clickGain > 0.01) {
        drumSynth.playClick(whole % next.bar === 0, mix.clickGain);
      }
      lastClick = whole;
      const barNumber = Math.min(next.measures, Math.max(1, Math.floor(beat / next.bar) + 1));
      const step = Math.floor((beat - (barNumber - 1) * next.bar) * STEPS_PER_BEAT);
      // Only the counter and line need frame-rate updates. The grid changes on steps.
      showTime(sec);
      setMeasure(barNumber);
      setStep(step >= 0 && step < next.bar * STEPS_PER_BEAT ? step : null);
      if (!loop && barNumber !== measure) setSelectedMeasure(barNumber);
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [showTime, stop]);

  const seekMeasure = useCallback((measure: number) => {
    const { bar, clock } = current.current.prepared;
    const sec = Math.max(0, clock.toTime((measure - 1) * bar));
    resume.current = null;
    setSelectedMeasure(measure);
    if (frame.current !== null) play(sec);
    else showTime(sec);
  }, [play, showTime]);

  const getCurrentTimeSec = useCallback(() => {
    const media = audioElRef.current;
    if (
      frame.current !== null &&
      media &&
      !media.paused &&
      !media.ended &&
      !media.error &&
      !media.seeking &&
      media.readyState >= 2
    ) {
      return media.currentTime;
    }
    return position.current;
  }, []);

  const togglePlay = () => {
    if (isPlaying) {
      resume.current = position.current;
      stop();
    } else {
      const start = prepared.clock.toTime((selectedMeasure - 1) * prepared.bar);
      play(Math.max(0, resume.current ?? start), resume.current !== null);
      resume.current = null;
    }
  };

  return {
    audioElRef, timeLabelRef, playheadRef, isPlaying, togglePlay, stop,
    selectedMeasure, seekMeasure, loopMeasure, setLoopMeasure,
    playheadMeasure, playheadStep, totalDurationSec: prepared.duration, clock: prepared.clock,
    getCurrentTimeSec,
  };
}
