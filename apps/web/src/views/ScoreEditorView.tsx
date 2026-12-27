import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Film,
  Flag,
  Pause,
  Play,
  Plus,
  Save,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  computeTimedHits,
  DRUM_PIECE_MAP,
  getBeatsPerMeasure,
  getScoreDurationSec,
  getSectionAtMeasure,
  globalBeatToTimeSec,
  type DrumHit,
  type DrumPiece,
  type DrumScoreJSON,
  type ProjectRecord,
  type WarpMarker,
} from '@kodo/shared';
import { drumSynth } from '../lib/drumSynth';
import { kodoApi } from '../lib/api';
import { cn, formatTimecode } from '../lib/cn';
import { useI18n } from '../lib/i18n';
import { ElasticSlider, RollingCounter, SpecularButton } from '../components/ui';

interface ScoreEditorViewProps {
  project: ProjectRecord;
  onUpdateProject: (project: ProjectRecord) => void;
  onSaveProject: (project: ProjectRecord) => Promise<void>;
  onOpenStudio: () => void;
}

const GRID_PIECES: DrumPiece[] = [
  'crash_2',
  'crash_1',
  'hihat_open',
  'hihat_closed',
  'ride',
  'tom_high',
  'tom_mid',
  'snare',
  'tom_floor',
  'kick',
];

const STEPS_PER_BEAT = 4; // 16th notes

export const ScoreEditorView: React.FC<ScoreEditorViewProps> = ({
  project,
  onUpdateProject,
  onSaveProject,
  onOpenStudio,
}) => {
  const { locale, tx } = useI18n();
  const { score } = project;
  const beatsPerMeasure = getBeatsPerMeasure(score);
  const totalSteps = Math.max(4, Math.round(beatsPerMeasure * STEPS_PER_BEAT));
  const totalMeasures = score.meta.totalMeasures;

  const [selectedMeasure, setSelectedMeasure] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopMeasure, setLoopMeasure] = useState(false);
  const [playheadStep, setPlayheadStep] = useState<number | null>(null);
  const [playheadMeasure, setPlayheadMeasure] = useState<number>(1);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [saving, setSaving] = useState(false);
  const [draggingMarkerId, setDraggingMarkerId] = useState<string | null>(null);

  const warpTrackRef = useRef<HTMLDivElement>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUploadRef = useRef<HTMLInputElement>(null);
  const rafRef = useRef<number | null>(null);
  const playStateRef = useRef({
    playing: false,
    startPerfMs: 0,
    startScoreSec: 0,
    lastHitIdx: 0,
    lastClickBeat: -1,
  });

  const timedHits = useMemo(() => computeTimedHits(score), [score]);
  const totalDurationSec = useMemo(() => getScoreDurationSec(score), [score]);
  const activeSection = useMemo(
    () => getSectionAtMeasure(selectedMeasure, score.sections),
    [selectedMeasure, score.sections]
  );

  // Keep refs updated for smooth rAF playback loop
  const scoreRef = useRef(score);
  scoreRef.current = score;
  const timedHitsRef = useRef(timedHits);
  timedHitsRef.current = timedHits;
  const loopMeasureRef = useRef(loopMeasure);
  loopMeasureRef.current = loopMeasure;
  const selectedMeasureRef = useRef(selectedMeasure);
  selectedMeasureRef.current = selectedMeasure;

  const updateScore = (updater: (prev: DrumScoreJSON) => DrumScoreJSON) => {
    const nextScore = updater(score);
    onUpdateProject({ ...project, score: nextScore });
  };

  // Stop playback on unmount or project switch
  const stopPlayback = () => {
    playStateRef.current.playing = false;
    setIsPlaying(false);
    setPlayheadStep(null);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
    }
  };

  useEffect(() => {
    return () => stopPlayback();
  }, [project.id]);

  // Keep original audio gain live-synced
  useEffect(() => {
    if (audioElRef.current) {
      audioElRef.current.volume = Math.max(0, Math.min(1, score.audio.mix.originalGain));
    }
  }, [score.audio.mix.originalGain]);

  const startPlayback = () => {
    drumSynth.unlock();
    const s = scoreRef.current;
    const bpmBeats = getBeatsPerMeasure(s);
    const startGlobalBeat = (selectedMeasureRef.current - 1) * bpmBeats;
    const startSec = Math.max(0, globalBeatToTimeSec(startGlobalBeat, s));

    const hits = timedHitsRef.current;
    let firstIdx = 0;
    while (firstIdx < hits.length && hits[firstIdx].timeSec < startSec - 0.015) {
      firstIdx++;
    }

    playStateRef.current = {
      playing: true,
      startPerfMs: performance.now(),
      startScoreSec: startSec,
      lastHitIdx: firstIdx,
      lastClickBeat: Math.floor(startGlobalBeat) - 1,
    };

    if (audioElRef.current && s.audio.originalAudioUrl) {
      audioElRef.current.currentTime = startSec;
      audioElRef.current.volume = Math.max(0, Math.min(1, s.audio.mix.originalGain));
      void audioElRef.current.play().catch(() => {});
    }

    setIsPlaying(true);

    const tick = () => {
      if (!playStateRef.current.playing) return;
      const curScore = scoreRef.current;
      const curHits = timedHitsRef.current;
      const curBpmBeats = getBeatsPerMeasure(curScore);
      const elapsedSec = (performance.now() - playStateRef.current.startPerfMs) / 1000;
      let curSec = playStateRef.current.startScoreSec + elapsedSec;

      // Measure loop handling
      if (loopMeasureRef.current) {
        const mStartBeat = (selectedMeasureRef.current - 1) * curBpmBeats;
        const mEndBeat = selectedMeasureRef.current * curBpmBeats;
        const mStartSec = globalBeatToTimeSec(mStartBeat, curScore);
        const mEndSec = globalBeatToTimeSec(mEndBeat, curScore);
        if (curSec >= mEndSec) {
          playStateRef.current.startPerfMs = performance.now();
          playStateRef.current.startScoreSec = mStartSec;
          curSec = mStartSec;
          let idx = 0;
          while (idx < curHits.length && curHits[idx].timeSec < mStartSec - 0.015) idx++;
          playStateRef.current.lastHitIdx = idx;
          playStateRef.current.lastClickBeat = Math.floor(mStartBeat) - 1;
          if (audioElRef.current && curScore.audio.originalAudioUrl) {
            audioElRef.current.currentTime = mStartSec;
          }
        }
      } else {
        const endSec = getScoreDurationSec(curScore);
        if (curSec >= endSec) {
          stopPlayback();
          return;
        }
      }

      // Trigger due drum hits
      while (
        playStateRef.current.lastHitIdx < curHits.length &&
        curHits[playStateRef.current.lastHitIdx].timeSec <= curSec + 0.012
      ) {
        const hit = curHits[playStateRef.current.lastHitIdx];
        drumSynth.trigger(hit.piece, hit.velocity, curScore.audio.mix.synthDrumGain);
        playStateRef.current.lastHitIdx += 1;
      }

      // Compute current beat & step for UI + click track
      const approxSecPerBeat = 60 / Math.max(20, curScore.meta.bpm);
      const curGlobalBeat = Math.max(
        0,
        (curSec - (curScore.audio.startOffsetSec || 0)) / approxSecPerBeat
      );
      const beatFloor = Math.floor(curGlobalBeat);
      if (beatFloor > playStateRef.current.lastClickBeat) {
        playStateRef.current.lastClickBeat = beatFloor;
        if (curScore.audio.mix.clickGain > 0.01) {
          drumSynth.playClick(beatFloor % curBpmBeats === 0, curScore.audio.mix.clickGain);
        }
      }

      const curMeasure = Math.min(
        curScore.meta.totalMeasures,
        Math.max(1, Math.floor(curGlobalBeat / curBpmBeats) + 1)
      );
      const beatInMeasure = curGlobalBeat - (curMeasure - 1) * curBpmBeats;
      const stepInMeasure = Math.floor(beatInMeasure * STEPS_PER_BEAT) % (curBpmBeats * STEPS_PER_BEAT);

      setPlayheadSec(curSec);
      setPlayheadMeasure(curMeasure);
      setPlayheadStep(stepInMeasure);
      if (!loopMeasureRef.current && curMeasure !== selectedMeasureRef.current) {
        setSelectedMeasure(curMeasure);
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  const togglePlay = () => {
    if (isPlaying) stopPlayback();
    else startPlayback();
  };

  // Find hit in current measure at (piece, step)
  const measureHitMap = useMemo(() => {
    const map = new Map<string, DrumHit>();
    for (const hit of score.hits) {
      if (hit.measure !== selectedMeasure) continue;
      const stepIdx = Math.round((hit.beat - 1) * STEPS_PER_BEAT);
      const normalizedPiece: DrumPiece =
        hit.piece === 'ride_bell' ? 'ride' : hit.piece === 'hihat_pedal' ? 'hihat_closed' : hit.piece;
      map.set(`${normalizedPiece}:${stepIdx}`, hit);
    }
    return map;
  }, [score.hits, selectedMeasure]);

  const handleCellClick = (
    piece: DrumPiece,
    stepIdx: number,
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    drumSynth.unlock();
    const beat = 1 + stepIdx / STEPS_PER_BEAT;
    const key = `${piece}:${stepIdx}`;
    const existing = measureHitMap.get(key);
    const isModifier = e.shiftKey || e.button === 2 || e.type === 'contextmenu';

    if (existing) {
      if (isModifier) {
        // Cycle velocity: normal (0.85) -> accent (1.0) -> ghost (0.42)
        const nextVel =
          existing.velocity >= 0.94 ? 0.42 : existing.velocity <= 0.55 ? 0.85 : 1.0;
        const nextArt: DrumHit['articulation'] =
          nextVel >= 0.94 ? 'accent' : nextVel <= 0.55 ? 'ghost' : 'normal';
        drumSynth.trigger(piece, nextVel, score.audio.mix.synthDrumGain || 0.9);
        updateScore((prev) => ({
          ...prev,
          hits: prev.hits.map((h) =>
            h.id === existing.id ? { ...h, velocity: nextVel, articulation: nextArt } : h
          ),
        }));
      } else {
        // Remove hit
        updateScore((prev) => ({
          ...prev,
          hits: prev.hits.filter((h) => h.id !== existing.id),
        }));
      }
      return;
    }

    // Add hit
    const velocity = isModifier ? 1.0 : 0.86;
    const articulation: DrumHit['articulation'] = isModifier ? 'accent' : 'normal';
    drumSynth.trigger(piece, velocity, score.audio.mix.synthDrumGain || 0.9);
    const newHit: DrumHit = {
      id: `hit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      measure: selectedMeasure,
      beat,
      piece,
      velocity,
      articulation,
      durationBeats: 0.25,
    };
    updateScore((prev) => ({ ...prev, hits: [...prev.hits, newHit] }));
  };

  // Warp marker management
  const addWarpMarker = () => {
    const existing = score.audio.warpMarkers.find((m) => m.measure === selectedMeasure && m.beat === 1);
    if (existing) return;
    const globalBeat = (selectedMeasure - 1) * beatsPerMeasure;
    const defaultTime = globalBeatToTimeSec(globalBeat, score);
    const marker: WarpMarker = {
      id: `wm-${Date.now().toString(36)}`,
      measure: selectedMeasure,
      beat: 1,
      audioTimeSec: Number(defaultTime.toFixed(3)),
    };
    updateScore((prev) => ({
      ...prev,
      audio: {
        ...prev.audio,
        warpMarkers: [...prev.audio.warpMarkers, marker].sort((a, b) => a.measure - b.measure),
      },
    }));
  };

  const removeWarpMarker = (id: string) => {
    updateScore((prev) => ({
      ...prev,
      audio: {
        ...prev.audio,
        warpMarkers: prev.audio.warpMarkers.filter((m) => m.id !== id),
      },
    }));
  };

  const handleWarpPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingMarkerId || !warpTrackRef.current) return;
    const rect = warpTrackRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const nextSec = Number((ratio * totalDurationSec).toFixed(3));
    updateScore((prev) => ({
      ...prev,
      audio: {
        ...prev.audio,
        warpMarkers: prev.audio.warpMarkers.map((m) =>
          m.id === draggingMarkerId ? { ...m, audioTimeSec: nextSec } : m
        ),
      },
    }));
  };

  const handleUploadOriginalAudio = async (file: File) => {
    const res = await kodoApi.uploadAsset(file);
    updateScore((prev) => ({
      ...prev,
      audio: {
        ...prev.audio,
        originalAudioUrl: res.url,
        originalAudioPath: res.path,
        ...(prev.audio.metronomeExercise ? {
          metronomeExercise: false,
          mix: { ...prev.audio.mix, originalGain: 1, clickGain: 0 },
        } : {}),
      },
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveProject(project);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#060608]">
      {score.audio.originalAudioUrl && (
        <audio ref={audioElRef} src={score.audio.originalAudioUrl} preload="auto" />
      )}

      {/* Top Audio Sync & Mix Strip */}
      <div className="shrink-0 border-b border-white/[0.08] bg-[#0A0A0E]/95 px-6 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <SpecularButton
              variant="accent"
              size="sm"
              icon={isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              onClick={togglePlay}
            >
              {isPlaying ? tx('暂停播放', 'Pause') : tx('试听鼓谱', 'Audition')}
            </SpecularButton>

            <button
              type="button"
              onClick={() => setLoopMeasure((v) => !v)}
              className={cn(
                'rounded-xl border px-3 py-1.5 text-[11px] font-mono-num transition-colors cursor-pointer',
                loopMeasure
                  ? 'border-white/30 bg-white/[0.1] text-white'
                  : 'border-white/[0.08] bg-transparent text-[#8A8A96] hover:text-white'
              )}
            >
              LOOP M.{String(selectedMeasure).padStart(2, '0')}
            </button>

            <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#060609] px-3 py-1.5">
              <span className="text-[10px] font-mono-num uppercase text-[#747482]">BPM</span>
              <input
                type="number"
                min={40}
                max={260}
                value={score.meta.bpm}
                onChange={(e) =>
                  updateScore((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, bpm: Math.max(40, Math.min(260, Number(e.target.value) || 120)) },
                  }))
                }
                className="w-14 bg-transparent font-mono-num text-sm font-semibold text-white focus:outline-none"
              />
            </div>

            <div className="hidden sm:flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#060609] px-3 py-1.5 text-xs font-mono-num text-[#B8B8C4]">
              <span>{formatTimecode(playheadSec)}</span>
              <span className="text-[#565664]">/</span>
              <span className="text-[#747482]">{formatTimecode(totalDurationSec)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={audioUploadRef}
              type="file"
              accept=".mp3,.wav,.flac,.m4a,.ogg"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUploadOriginalAudio(f);
              }}
            />
            <SpecularButton
              variant="obsidian"
              size="sm"
              icon={<Upload className="h-3.5 w-3.5" />}
              onClick={() => audioUploadRef.current?.click()}
            >
              {score.audio.originalAudioUrl
                ? tx('更换原曲音频', 'Replace Audio')
                : tx('挂载原曲音频', 'Attach Audio')}
            </SpecularButton>

            <SpecularButton
              variant="obsidian"
              size="sm"
              disabled={saving}
              icon={<Save className="h-3.5 w-3.5" />}
              onClick={handleSave}
            >
              {saving ? tx('保存中...', 'Saving...') : tx('保存谱面', 'Save Score')}
            </SpecularButton>

            <SpecularButton
              variant="accent"
              size="sm"
              icon={<Film className="h-3.5 w-3.5" />}
              onClick={onOpenStudio}
            >
              {tx('前往光轨舞台', 'Open 16:9 Stage')}
            </SpecularButton>
          </div>
        </div>

        {/* Sliders Row: Start Offset + Mix */}
        <div className="mt-3.5 grid grid-cols-1 gap-4 border-t border-white/[0.06] pt-3 sm:grid-cols-2 lg:grid-cols-4">
          <ElasticSlider
            compact
            label={tx('起始偏移 (Start Offset)', 'Start Offset')}
            value={Math.round((score.audio.startOffsetSec || 0) * 1000)}
            min={-2000}
            max={5000}
            step={10}
            unit=" ms"
            onChange={(ms) =>
              updateScore((prev) => ({
                ...prev,
                audio: { ...prev.audio, startOffsetSec: Number((ms / 1000).toFixed(3)) },
              }))
            }
          />
          <ElasticSlider
            compact
            label={tx('原曲伴奏 (Original)', 'Original Audio')}
            value={Math.round(score.audio.mix.originalGain * 100)}
            min={0}
            max={100}
            step={1}
            unit="%"
            onChange={(v) =>
              updateScore((prev) => ({
                ...prev,
                audio: { ...prev.audio, mix: { ...prev.audio.mix, originalGain: v / 100 } },
              }))
            }
          />
          <ElasticSlider
            compact
            label={tx('合成鼓组 (Synth Drums)', 'Synth Drums')}
            value={Math.round(score.audio.mix.synthDrumGain * 100)}
            min={0}
            max={120}
            step={1}
            unit="%"
            onChange={(v) =>
              updateScore((prev) => ({
                ...prev,
                audio: { ...prev.audio, mix: { ...prev.audio.mix, synthDrumGain: v / 100 } },
              }))
            }
          />
          <ElasticSlider
            compact
            label={tx('节拍器 (Click)', 'Click Track')}
            value={Math.round(score.audio.mix.clickGain * 100)}
            min={0}
            max={100}
            step={1}
            unit="%"
            onChange={(v) =>
              updateScore((prev) => ({
                ...prev,
                audio: { ...prev.audio, mix: { ...prev.audio.mix, clickGain: v / 100 } },
              }))
            }
          />
        </div>

        {/* Interactive Warp Markers Timeline Bar */}
        <div className="mt-3 rounded-xl border border-white/[0.07] bg-[#060609] px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[10px] font-mono-num">
            <span className="flex items-center gap-1.5 uppercase tracking-[0.14em] text-[#9A9AA8]">
              <Flag className="h-3 w-3" style={{ color: 'var(--accent)' }} />
              {tx('WARP MARKERS · 弹性变速对轨锚点', 'WARP MARKERS · BEAT SYNC')} ({score.audio.warpMarkers.length})
            </span>
            <button
              type="button"
              onClick={addWarpMarker}
              className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[10px] text-[#E4E4EE] transition-colors hover:bg-white/[0.09] cursor-pointer"
            >
              <Plus className="h-2.5 w-2.5" />{' '}
              {tx(`在 M.${String(selectedMeasure).padStart(2, '0')} 添加锚点`, `Add Pin at M.${String(selectedMeasure).padStart(2, '0')}`)}
            </button>
          </div>

          <div
            ref={warpTrackRef}
            onPointerMove={handleWarpPointerMove}
            onPointerUp={() => setDraggingMarkerId(null)}
            onPointerLeave={() => setDraggingMarkerId(null)}
            className="relative mt-2 h-8 select-none rounded-lg border border-white/[0.06] bg-[#0B0B11] overflow-hidden"
          >
            {/* Subtle measure ticks */}
            <div className="pointer-events-none absolute inset-0 flex">
              {Array.from({ length: totalMeasures }, (_, i) => (
                <div
                  key={i}
                  className="flex-1 border-r border-white/[0.04] text-[8px] font-mono-num text-[#464654] pl-1 pt-0.5"
                >
                  {(i + 1) % 4 === 1 ? `M${i + 1}` : ''}
                </div>
              ))}
            </div>

            {/* Playhead indicator on warp timeline */}
            <div
              className="pointer-events-none absolute inset-y-0 w-[1.5px] bg-white/75"
              style={{
                left: `${Math.min(100, (playheadSec / Math.max(1, totalDurationSec)) * 100)}%`,
              }}
            />

            {/* Draggable Warp Marker Pins */}
            {score.audio.warpMarkers.map((wm) => {
              const leftPct = Math.max(
                1,
                Math.min(99, (wm.audioTimeSec / Math.max(1, totalDurationSec)) * 100)
              );
              const dragging = draggingMarkerId === wm.id;
              return (
                <div
                  key={wm.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    setDraggingMarkerId(wm.id);
                  }}
                  style={{ left: `${leftPct}%` }}
                  className={cn(
                    'group absolute top-1 bottom-1 -translate-x-1/2 flex items-center gap-1 rounded-md border px-1.5 text-[9px] font-mono-num cursor-ew-resize transition-colors',
                    dragging
                      ? 'border-white bg-white text-black z-20'
                      : 'border-white/25 bg-[#161622] text-white hover:border-white/50 z-10'
                  )}
                >
                  <span>M{wm.measure}</span>
                  <span className={dragging ? 'text-black/75' : 'text-[#8A8A96]'}>
                    {wm.audioTimeSec.toFixed(2)}s
                  </span>
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => removeWarpMarker(wm.id)}
                    className="ml-0.5 opacity-60 hover:opacity-100 cursor-pointer"
                    title={tx('移除锚点', 'Remove pin')}
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Drum Grid Editor Workspace */}
      <div className="flex flex-1 flex-col overflow-hidden px-6 py-4">
        {/* Measure Navigator + Section Badges */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedMeasure((m) => Math.max(1, m - 1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.09] bg-[#0D0D13] text-[#B8B8C4] hover:text-white cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 rounded-lg border border-white/[0.1] bg-[#0D0D13] px-3 py-1">
              <span className="text-[10px] font-mono-num uppercase text-[#7A7A86]">MEASURE</span>
              <RollingCounter
                value={selectedMeasure}
                padLength={2}
                className="text-sm font-bold text-white"
              />
              <span className="font-mono-num text-xs text-[#686876]">/ {totalMeasures}</span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedMeasure((m) => Math.min(totalMeasures, m + 1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.09] bg-[#0D0D13] text-[#B8B8C4] hover:text-white cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            {activeSection && (
              <span
                className="ml-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                style={{
                  borderColor: 'rgba(var(--accent-rgb), 0.45)',
                  background: 'rgba(var(--accent-rgb), 0.14)',
                  color: '#F4F4F6',
                }}
              >
                {activeSection.label}
              </span>
            )}
          </div>

          {/* Section quick jumps */}
          <div className="flex flex-wrap items-center gap-1.5">
            {score.sections.map((sec) => {
              const isCurrent =
                selectedMeasure >= sec.startMeasure && selectedMeasure <= sec.endMeasure;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setSelectedMeasure(sec.startMeasure)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-[11px] transition-colors cursor-pointer',
                    isCurrent
                      ? 'border-white/30 bg-white/[0.1] text-white'
                      : 'border-white/[0.07] bg-[#0B0B10] text-[#8A8A96] hover:text-white'
                  )}
                >
                  {sec.label}{' '}
                  <span className="font-mono-num text-[9px] text-[#686876]">
                    M{sec.startMeasure}-{sec.endMeasure}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Measure strip bar */}
        <div className="mb-3 flex gap-1 overflow-x-auto pb-1">
          {Array.from({ length: totalMeasures }, (_, idx) => {
            const m = idx + 1;
            const active = m === selectedMeasure;
            const playingHere = isPlaying && playheadMeasure === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => setSelectedMeasure(m)}
                className={cn(
                  'h-7 min-w-[34px] shrink-0 rounded-md border font-mono-num text-[11px] transition-all cursor-pointer',
                  active
                    ? 'border-white/40 bg-white/[0.12] font-semibold text-white'
                    : playingHere
                      ? 'border-white/25 bg-white/[0.06] text-white'
                      : 'border-white/[0.06] bg-[#0B0B10] text-[#7A7A86] hover:border-white/[0.16] hover:text-white'
                )}
                style={
                  active
                    ? { borderColor: 'var(--accent)', boxShadow: '0 0 12px -4px var(--accent)' }
                    : undefined
                }
              >
                {String(m).padStart(2, '0')}
              </button>
            );
          })}
        </div>

        {/* 16th-Note Drum Matrix */}
        <div className="flex-1 overflow-auto rounded-2xl border border-white/[0.08] bg-[#09090D]">
          <div className="min-w-[760px] p-3">
            {/* Step header */}
            <div className="mb-2 grid grid-cols-[124px_1fr] items-center gap-2">
              <div className="px-2 text-[10px] font-mono-num uppercase tracking-wider text-[#686876]">
                DRUM KIT · 16TH
              </div>
              <div
                className="grid gap-1"
                style={{ gridTemplateColumns: `repeat(${totalSteps}, minmax(0, 1fr))` }}
              >
                {Array.from({ length: totalSteps }, (_, stepIdx) => {
                  const beatNum = Math.floor(stepIdx / STEPS_PER_BEAT) + 1;
                  const sub = stepIdx % STEPS_PER_BEAT;
                  const label = sub === 0 ? `${beatNum}` : sub === 1 ? 'e' : sub === 2 ? '&' : 'a';
                  const isNow =
                    isPlaying && playheadMeasure === selectedMeasure && playheadStep === stepIdx;
                  return (
                    <div
                      key={stepIdx}
                      className={cn(
                        'rounded-md py-1 text-center font-mono-num text-[10px]',
                        isNow
                          ? 'bg-white text-black font-bold'
                          : sub === 0
                            ? 'bg-white/[0.05] text-[#D8D8E4] font-semibold'
                            : 'text-[#646472]'
                      )}
                    >
                      {label}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Drum Piece Rows */}
            <div className="space-y-1">
              {GRID_PIECES.map((piece) => {
                const meta = DRUM_PIECE_MAP[piece];
                return (
                  <div
                    key={piece}
                    className="grid grid-cols-[124px_1fr] items-center gap-2 rounded-lg py-0.5 hover:bg-white/[0.02]"
                  >
                    {/* Piece Label + Audition trigger */}
                    <button
                      type="button"
                      onClick={() => {
                        drumSynth.unlock();
                        drumSynth.trigger(piece, 0.9, 1.0);
                      }}
                      className="group flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#0D0D14] px-2.5 py-2 text-left transition-colors hover:border-white/[0.18] cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: meta.defaultColor }}
                        />
                        <div className="min-w-0">
                          <div className="font-mono-num text-[11px] font-semibold text-white">
                            {meta.shortLabel}
                          </div>
                          <div className="truncate text-[9px] text-[#7A7A86]">
                            {locale === 'en' ? meta.label : meta.labelZh}
                          </div>
                        </div>
                      </div>
                      <Volume2 className="h-3 w-3 shrink-0 text-[#525260] opacity-0 transition-opacity group-hover:opacity-100" />
                    </button>

                    {/* 16th note cells */}
                    <div
                      className="grid gap-1"
                      style={{ gridTemplateColumns: `repeat(${totalSteps}, minmax(0, 1fr))` }}
                    >
                      {Array.from({ length: totalSteps }, (_, stepIdx) => {
                        const hit = measureHitMap.get(`${piece}:${stepIdx}`);
                        const isBeatDown = stepIdx % STEPS_PER_BEAT === 0;
                        const isPlayhead =
                          isPlaying &&
                          playheadMeasure === selectedMeasure &&
                          playheadStep === stepIdx;
                        const isAccent = hit && (hit.articulation === 'accent' || hit.velocity >= 0.94);
                        const isGhost = hit && (hit.articulation === 'ghost' || hit.velocity <= 0.55);

                        return (
                          <button
                            key={stepIdx}
                            type="button"
                            onClick={(e) => handleCellClick(piece, stepIdx, e)}
                            onContextMenu={(e) => handleCellClick(piece, stepIdx, e)}
                            title={
                              hit
                                ? locale === 'en'
                                  ? `${meta.label} · Velocity ${Math.round(hit.velocity * 100)}% (Click remove / Right-click or Shift cycle accent & ghost)`
                                  : `${meta.labelZh} · 力度 ${Math.round(hit.velocity * 100)}% (左键删除 / 右键或Shift切换重音与鬼音)`
                                : locale === 'en'
                                  ? `Click to add ${meta.label} (Shift+Click for accent)`
                                  : `点击添加 ${meta.labelZh} (Shift+点击添加重音)`
                            }
                            className={cn(
                              'relative flex h-9 items-center justify-center rounded-md border transition-all duration-100 cursor-pointer',
                              hit
                                ? 'border-transparent'
                                : isBeatDown
                                  ? 'border-white/[0.08] bg-[#111118] hover:border-white/[0.22]'
                                  : 'border-white/[0.04] bg-[#0B0B10] hover:border-white/[0.16]',
                              isPlayhead && 'ring-1 ring-white/80'
                            )}
                            style={
                              hit
                                ? {
                                    backgroundColor: `${meta.defaultColor}${isGhost ? '33' : isAccent ? 'E6' : '99'}`,
                                    boxShadow: isAccent
                                      ? `0 0 14px -2px ${meta.defaultColor}`
                                      : undefined,
                                  }
                                : undefined
                            }
                          >
                            {hit && (
                              <span
                                className={cn(
                                  'font-mono-num text-[10px] font-bold',
                                  isGhost ? 'text-white/75' : 'text-[#060608]'
                                )}
                              >
                                {isAccent ? '>' : isGhost ? 'g' : '●'}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-[11px] text-[#747482]">
              <span>
                {tx(
                  '左键点击格点：新增 / 删除鼓点 · 右键或 Shift+左键：切换重音 (>) / 鬼音 (g)',
                  'Left-click cell: Add / Remove hit · Right-click or Shift+Click: Cycle Accent (>) / Ghost (g)'
                )}
              </span>
              <span className="font-mono-num">
                TOTAL HITS: {score.hits.length}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
