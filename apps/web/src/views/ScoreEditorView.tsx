import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Crosshair,
  Eraser,
  Film,
  Flag,
  Pause,
  Play,
  Plus,
  Redo2,
  Save,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  studioUrl,
  DRUM_PIECE_MAP,
  getBeatsPerMeasure,
  getSectionAtMeasure,
  type DrumHit,
  type DrumPiece,
  type DrumScoreJSON,
  type ProjectRecord,
  type WarpMarker,
} from '@kodo/shared';
import { drumSynth } from '../lib/drumSynth';
import { STEPS_PER_BEAT, useScorePlayback } from '../lib/useScorePlayback';
import { useActiveStrip } from '../lib/useActiveStrip';
import { useAssetUpload } from '../lib/useAssetUpload';
import { cn, formatTimecode } from '../lib/cn';
import { useI18n } from '../lib/i18n';
import type { DraftStatus, ScoreDraft } from '../lib/projectDrafts';
import { ScoreRecovery } from '../components/ProjectRecovery';
import { ElasticSlider, RollingCounter, SpecularButton } from '../components/ui';

interface ScoreEditorViewProps {
  standalone: boolean;
  draftStatus?: DraftStatus;
  onReturnToHub: () => void;
  project: ProjectRecord;
  onUpdateProject: (project: ProjectRecord, recovered?: ScoreDraft) => void;
  onSaveProject: (project: ProjectRecord) => Promise<void>;
  onOpenStudio: () => void;
}

const MAX_HISTORY = 50;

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

type ClipboardHit = Omit<DrumHit, 'id' | 'measure'>;

interface HistoryState {
  past: DrumScoreJSON[];
  future: DrumScoreJSON[];
}

interface PaintSession {
  piece: DrumPiece;
  mode: 'add' | 'remove';
  visitedSteps: Set<number>;
}

function normalizeGridPiece(piece: DrumPiece): DrumPiece {
  return piece === 'ride_bell' ? 'ride' : piece === 'hihat_pedal' ? 'hihat_closed' : piece;
}

function getPinTimeBounds(
  markers: WarpMarker[],
  targetMeasure: number,
  targetBeat: number,
  startOffsetSec: number,
  totalDurationSec: number
): { min: number; max: number } {
  const firstPinned = markers.some((pin) => pin.measure === 1 && pin.beat === 1);
  let min =
    (targetMeasure === 1 && targetBeat === 1) || firstPinned
      ? 0
      : Math.max(0, startOffsetSec + 0.001);
  let max = totalDurationSec;
  for (const m of markers) {
    const diff = m.measure - targetMeasure || m.beat - targetBeat;
    if (diff < 0) min = Math.max(min, m.audioTimeSec + 0.001);
    if (diff > 0) max = Math.min(max, m.audioTimeSec - 0.001);
  }
  return { min, max };
}

const MeasureStrip = React.memo(function MeasureStrip({
  totalMeasures, selectedMeasure, isPlaying, playheadMeasure, seekMeasure,
}: {
  totalMeasures: number;
  selectedMeasure: number;
  isPlaying: boolean;
  playheadMeasure: number;
  seekMeasure: (measure: number) => void;
}) {
  const strip = useActiveStrip(selectedMeasure);

  return (
    <div ref={strip} className="mb-2.5 flex shrink-0 gap-1 overflow-x-auto pb-1">
      {Array.from({ length: totalMeasures }, (_, idx) => {
        const m = idx + 1;
        const active = m === selectedMeasure;
        const playingHere = isPlaying && playheadMeasure === m;
        return (
          <button
            key={m}
            type="button"
            aria-current={active ? 'step' : undefined}
            onClick={() => seekMeasure(m)}
            className={cn(
              'h-7 min-w-[34px] shrink-0 rounded-md border font-mono-num text-[11px] transition-all cursor-pointer',
              active
                ? 'border-white/40 bg-white/[0.12] font-semibold text-white'
                : playingHere
                  ? 'border-white/25 bg-white/[0.06] text-white'
                  : 'border-white/[0.06] bg-[#0B0B10] text-[#8E8E9E] hover:border-white/[0.16] hover:text-white'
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
  );
});

export const ScoreEditorView: React.FC<ScoreEditorViewProps> = ({
  standalone,
  draftStatus,
  onReturnToHub,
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

  const {
    selectedMeasure, seekMeasure, loopMeasure, setLoopMeasure, isPlaying, togglePlay, stop,
    playheadStep, playheadMeasure, playheadRef, timeLabelRef, audioElRef, totalDurationSec, clock,
    getCurrentTimeSec,
  } = useScorePlayback(score);

  const [saving, setSaving] = useState(false);
  const [mixPanelOpen, setMixPanelOpen] = useState(false);
  const [draggingMarkerId, setDraggingMarkerId] = useState<string | null>(null);
  const [bpmDraft, setBpmDraft] = useState(() => String(score.meta.bpm));
  const bpmDraftRef = useRef(bpmDraft);
  bpmDraftRef.current = bpmDraft;
  const [editingMeasure, setEditingMeasure] = useState(false);
  const [measureDraft, setMeasureDraft] = useState('');
  const [measureClipboard, setMeasureClipboard] = useState<ClipboardHit[] | null>(null);
  const [copiedFlash, setCopiedFlash] = useState(false);

  // Undo / Redo history & Dirty state
  const [history, setHistory] = useState<HistoryState>({ past: [], future: [] });
  const historyRef = useRef<HistoryState>(history);
  historyRef.current = history;

  const projectRef = useRef(project);
  projectRef.current = project;

  const isDirty = !!draftStatus;
  const draftLabel = draftStatus === 'stored' ? tx('草稿已存', 'Draft saved')
    : draftStatus === 'failed' ? tx('草稿存储失败', 'Draft failed')
    : draftStatus === 'temporary' ? tx('仅本页', 'Session only')
    : tx('正在存草稿', 'Saving draft');

  const savingRef = useRef(false);
  const uploadingRef = useRef(false);
  const skipBpmBlurRef = useRef(false);
  const lastSliderEditRef = useRef<{ key: string; at: number } | null>(null);
  const warpDragSnapshotRef = useRef<DrumScoreJSON | null>(null);
  const warpDragCommittedRef = useRef(false);
  const paintSessionRef = useRef<PaintSession | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  const selectedMeasureRef = useRef(selectedMeasure);
  selectedMeasureRef.current = selectedMeasure;
  const totalMeasuresRef = useRef(totalMeasures);
  totalMeasuresRef.current = totalMeasures;
  const togglePlayRef = useRef(togglePlay);
  togglePlayRef.current = togglePlay;

  const activePin = draggingMarkerId ?? score.audio.warpMarkers.find((m) => m.measure === selectedMeasure)?.id;
  const pinStrip = useActiveStrip(activePin);
  const warpTrackRef = useRef<HTMLDivElement>(null);
  const audioUploadRef = useRef<HTMLInputElement>(null);
  const measureInputRef = useRef<HTMLInputElement>(null);

  const activeSection = useMemo(
    () => getSectionAtMeasure(selectedMeasure, score.sections),
    [selectedMeasure, score.sections]
  );
  const sectionRail = useActiveStrip(activeSection?.id);
  const measureTicks = useMemo(() => {
    // Positions are in recording time, including tempo changes and the count-in.
    const stride = Math.max(4, Math.ceil(totalMeasures / 64) * 4);
    return Array.from({ length: Math.ceil(totalMeasures / stride) }, (_, i) => {
      const index = i * stride;
      return { measure: index + 1, pct: (100 * clock.toTime(index * beatsPerMeasure)) / totalDurationSec };
    });
  }, [beatsPerMeasure, clock, totalMeasures, totalDurationSec]);

  // Reset transient editor controls only. The draft lives across view changes.
  useEffect(() => {
    setHistory({ past: [], future: [] });
    lastSliderEditRef.current = null;
    paintSessionRef.current = null;
    setEditingMeasure(false);
  }, [project.id]);

  // Keep BPM input draft synced with external changes (undo/redo/project change)
  useEffect(() => {
    setBpmDraft(String(score.meta.bpm));
  }, [score.meta.bpm]);

  // Focus & select direct measure jump input when opened
  useEffect(() => {
    if (editingMeasure && measureInputRef.current) {
      measureInputRef.current.focus();
      measureInputRef.current.select();
    }
  }, [editingMeasure]);

  // Sync playhead indicator immediately when expanding the collapsible Mix & Sync panel
  useEffect(() => {
    if (mixPanelOpen && playheadRef.current) {
      const sec = getCurrentTimeSec();
      playheadRef.current.style.left = `${Math.min(100, (sec * 100) / totalDurationSec)}%`;
    }
  }, [mixPanelOpen, getCurrentTimeSec, playheadRef, totalDurationSec]);

  // End active drag-to-paint session on pointer release anywhere in window
  useEffect(() => {
    const endPaint = () => {
      paintSessionRef.current = null;
    };
    window.addEventListener('pointerup', endPaint);
    window.addEventListener('pointercancel', endPaint);
    return () => {
      window.removeEventListener('pointerup', endPaint);
      window.removeEventListener('pointercancel', endPaint);
    };
  }, []);

  // Clear paint session if active measure changes mid-drag
  useEffect(() => {
    paintSessionRef.current = null;
  }, [selectedMeasure]);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const updateScore = useCallback(
    (
      updater: (prev: DrumScoreJSON) => DrumScoreJSON,
      options?: { recordHistory?: boolean; snapshotBefore?: DrumScoreJSON; sliderKey?: string; recovered?: ScoreDraft }
    ) => {
      const currentProject = projectRef.current;
      const prevScore = currentProject.score;
      const nextScore = updater(prevScore);
      if (nextScore === prevScore) return;

      let shouldRecord = options?.recordHistory !== false;
      if (options?.sliderKey) {
        const now = Date.now();
        if (
          lastSliderEditRef.current &&
          lastSliderEditRef.current.key === options.sliderKey &&
          now - lastSliderEditRef.current.at < 500
        ) {
          shouldRecord = false;
          lastSliderEditRef.current.at = now;
        } else {
          lastSliderEditRef.current = { key: options.sliderKey, at: now };
        }
      } else {
        lastSliderEditRef.current = null;
      }

      if (shouldRecord) {
        const snapshot = options?.snapshotBefore ?? prevScore;
        const nextHistory: HistoryState = {
          past: [...historyRef.current.past.slice(-(MAX_HISTORY - 1)), snapshot],
          future: [],
        };
        historyRef.current = nextHistory;
        setHistory(nextHistory);
      }

      const nextProject: ProjectRecord = { ...currentProject, score: nextScore };
      projectRef.current = nextProject;
      onUpdateProject(nextProject, options?.recovered);
    },
    [onUpdateProject]
  );

  const handleUndo = useCallback(() => {
    const { past, future } = historyRef.current;
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    const currentProject = projectRef.current;
    lastSliderEditRef.current = null;
    paintSessionRef.current = null;
    const nextHistory: HistoryState = {
      past: past.slice(0, -1),
      future: [currentProject.score, ...future].slice(0, MAX_HISTORY),
    };
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    const nextProject: ProjectRecord = { ...currentProject, score: previous };
    projectRef.current = nextProject;
    onUpdateProject(nextProject);
  }, [onUpdateProject]);

  const handleRedo = useCallback(() => {
    const { past, future } = historyRef.current;
    if (future.length === 0) return;
    const [next, ...rest] = future;
    const currentProject = projectRef.current;
    lastSliderEditRef.current = null;
    paintSessionRef.current = null;
    const nextHistory: HistoryState = {
      past: [...past, currentProject.score].slice(-MAX_HISTORY),
      future: rest,
    };
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    const nextProject: ProjectRecord = { ...currentProject, score: next };
    projectRef.current = nextProject;
    onUpdateProject(nextProject);
  }, [onUpdateProject]);

  // Find hit in current measure at (piece, step)
  const measureHitMap = useMemo(() => {
    const map = new Map<string, DrumHit>();
    for (const hit of score.hits) {
      if (hit.measure !== selectedMeasure) continue;
      const stepIdx = Math.round((hit.beat - 1) * STEPS_PER_BEAT);
      const normalizedPiece = normalizeGridPiece(hit.piece);
      map.set(`${normalizedPiece}:${stepIdx}`, hit);
    }
    return map;
  }, [score.hits, selectedMeasure]);

  const currentMeasureHitCount = useMemo(() => {
    let count = 0;
    for (const hit of score.hits) {
      if (hit.measure === selectedMeasure) count++;
    }
    return count;
  }, [score.hits, selectedMeasure]);

  const applyPaintStep = useCallback(
    (piece: DrumPiece, stepIdx: number, mode: 'add' | 'remove', recordHistory: boolean) => {
      const currentScore = projectRef.current.score;
      const measure = selectedMeasureRef.current;
      const existing = currentScore.hits.find(
        (h) =>
          h.measure === measure &&
          normalizeGridPiece(h.piece) === piece &&
          Math.round((h.beat - 1) * STEPS_PER_BEAT) === stepIdx
      );

      if (mode === 'add') {
        if (existing) return;
        const beat = 1 + stepIdx / STEPS_PER_BEAT;
        const velocity = 0.86;
        drumSynth.unlock();
        drumSynth.trigger(piece, velocity, currentScore.audio.mix.synthDrumGain || 0.9);
        const newHit: DrumHit = {
          id: `hit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          measure,
          beat,
          piece,
          velocity,
          articulation: 'normal',
          durationBeats: 0.25,
        };
        updateScore((prev) => ({ ...prev, hits: [...prev.hits, newHit] }), { recordHistory });
      } else {
        if (!existing) return;
        updateScore(
          (prev) => ({ ...prev, hits: prev.hits.filter((h) => h.id !== existing.id) }),
          { recordHistory }
        );
      }
    },
    [updateScore]
  );

  const handleCellPointerDown = (
    piece: DrumPiece,
    stepIdx: number,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (e.button !== 0 || e.shiftKey) return;
    e.preventDefault();
    const existing = measureHitMap.get(`${piece}:${stepIdx}`);
    const mode: 'add' | 'remove' = existing ? 'remove' : 'add';
    paintSessionRef.current = {
      piece,
      mode,
      visitedSteps: new Set([stepIdx]),
    };
    applyPaintStep(piece, stepIdx, mode, true);
  };

  const handleCellPointerEnter = (piece: DrumPiece, stepIdx: number) => {
    const session = paintSessionRef.current;
    if (!session || session.piece !== piece || session.visitedSteps.has(stepIdx)) return;
    session.visitedSteps.add(stepIdx);
    applyPaintStep(piece, stepIdx, session.mode, false);
  };

  const handleCellClick = (
    piece: DrumPiece,
    stepIdx: number,
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    const isModifier = e.shiftKey || e.button === 2 || e.type === 'contextmenu';
    // Plain pointer left-clicks are already handled on pointerDown (for drag-to-paint).
    // Still allow keyboard activation (e.detail === 0), Shift+Click, and right-click here.
    if (!isModifier && e.detail > 0) return;

    e.preventDefault();
    drumSynth.unlock();
    const beat = 1 + stepIdx / STEPS_PER_BEAT;
    const key = `${piece}:${stepIdx}`;
    const existing = measureHitMap.get(key);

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
        // Remove hit (keyboard activation)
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

  // Measure quick actions
  const handleCopyMeasure = () => {
    const copied: ClipboardHit[] = score.hits
      .filter((h) => h.measure === selectedMeasure)
      .map(({ beat, piece, velocity, articulation, durationBeats }) => ({
        beat,
        piece,
        velocity,
        articulation,
        durationBeats,
      }));
    setMeasureClipboard(copied);
    setCopiedFlash(true);
    if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = window.setTimeout(() => setCopiedFlash(false), 1200);
  };

  const handlePasteMeasure = () => {
    if (!measureClipboard || measureClipboard.length === 0) return;
    const stamp = Date.now().toString(36);
    const pastedHits: DrumHit[] = measureClipboard.map((h, idx) => ({
      ...h,
      id: `hit-${stamp}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      measure: selectedMeasure,
    }));
    updateScore((prev) => ({
      ...prev,
      hits: [...prev.hits.filter((h) => h.measure !== selectedMeasure), ...pastedHits],
    }));
  };

  const handleClearMeasure = () => {
    if (currentMeasureHitCount === 0) return;
    updateScore((prev) => ({
      ...prev,
      hits: prev.hits.filter((h) => h.measure !== selectedMeasure),
    }));
  };

  // BPM draft commit
  const commitBpmDraft = useCallback(() => {
    const currentBpm = projectRef.current.score.meta.bpm;
    const trimmed = bpmDraftRef.current.trim();
    const parsed = Number(trimmed);
    if (trimmed === '' || !Number.isFinite(parsed)) {
      const fallback = String(currentBpm);
      bpmDraftRef.current = fallback;
      setBpmDraft(fallback);
      return;
    }
    const clamped = Number(Math.max(40, Math.min(260, parsed)).toFixed(2));
    const formatted = String(clamped);
    bpmDraftRef.current = formatted;
    setBpmDraft(formatted);
    if (clamped !== currentBpm) {
      updateScore((prev) => ({
        ...prev,
        meta: { ...prev.meta, bpm: clamped },
      }));
    }
  }, [updateScore]);

  // Direct measure jump commit
  const openMeasureJump = () => {
    setMeasureDraft(String(selectedMeasure));
    setEditingMeasure(true);
  };

  const commitMeasureJump = () => {
    const parsed = Number.parseInt(measureDraft.trim(), 10);
    setEditingMeasure(false);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(1, Math.min(totalMeasures, parsed));
      if (clamped !== selectedMeasure) {
        seekMeasure(clamped);
      }
    }
  };

  // Warp marker management
  const addWarpMarker = () => {
    const existing = score.audio.warpMarkers.find((m) => m.measure === selectedMeasure && m.beat === 1);
    if (existing) return;
    const globalBeat = (selectedMeasure - 1) * beatsPerMeasure;
    const defaultTime = clock.toTime(globalBeat);
    const { min, max } = getPinTimeBounds(
      score.audio.warpMarkers,
      selectedMeasure,
      1,
      score.audio.startOffsetSec,
      totalDurationSec
    );
    if (min > max) return;
    const marker: WarpMarker = {
      id: `wm-${Date.now().toString(36)}`,
      measure: selectedMeasure,
      beat: 1,
      audioTimeSec: Number(Math.max(min, Math.min(max, defaultTime)).toFixed(3)),
    };
    updateScore((prev) => ({
      ...prev,
      audio: {
        ...prev.audio,
        warpMarkers: [...prev.audio.warpMarkers, marker].sort(
          (a, b) => a.measure - b.measure || a.beat - b.beat
        ),
      },
    }));
  };

  const pinAtPlayhead = () => {
    const playheadSec = getCurrentTimeSec();
    const { min, max } = getPinTimeBounds(
      score.audio.warpMarkers,
      selectedMeasure,
      1,
      score.audio.startOffsetSec,
      totalDurationSec
    );
    if (min > max) return;
    const clampedSec = Number(Math.max(min, Math.min(max, playheadSec)).toFixed(3));
    const existing = score.audio.warpMarkers.find(
      (m) => m.measure === selectedMeasure && m.beat === 1
    );

    if (existing) {
      if (existing.audioTimeSec === clampedSec) return;
      updateScore((prev) => ({
        ...prev,
        audio: {
          ...prev.audio,
          warpMarkers: prev.audio.warpMarkers.map((m) =>
            m.id === existing.id ? { ...m, audioTimeSec: clampedSec } : m
          ),
        },
      }));
      return;
    }

    const marker: WarpMarker = {
      id: `wm-${Date.now().toString(36)}`,
      measure: selectedMeasure,
      beat: 1,
      audioTimeSec: clampedSec,
    };
    updateScore((prev) => ({
      ...prev,
      audio: {
        ...prev.audio,
        warpMarkers: [...prev.audio.warpMarkers, marker].sort(
          (a, b) => a.measure - b.measure || a.beat - b.beat
        ),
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

  const finishWarpDrag = () => {
    setDraggingMarkerId(null);
    warpDragSnapshotRef.current = null;
    warpDragCommittedRef.current = false;
  };

  const movePin = (marker: WarpMarker, seconds: number, isDragging = false) => {
    // Keep beat and recording order consistent even when a pin is dragged across its neighbours.
    const { min, max } = getPinTimeBounds(
      score.audio.warpMarkers,
      marker.measure,
      marker.beat,
      score.audio.startOffsetSec,
      totalDurationSec
    );
    if (min > max) return;
    const nextSec = Number(Math.max(min, Math.min(max, seconds)).toFixed(3));
    if (marker.audioTimeSec === nextSec) return;

    const recordHistory = isDragging ? !warpDragCommittedRef.current : true;
    const snapshotBefore = isDragging ? (warpDragSnapshotRef.current ?? undefined) : undefined;
    if (isDragging && recordHistory) {
      warpDragCommittedRef.current = true;
    }

    updateScore(
      (prev) => ({
        ...prev,
        audio: {
          ...prev.audio,
          warpMarkers: prev.audio.warpMarkers.map((m) =>
            m.id === marker.id ? { ...m, audioTimeSec: nextSec } : m
          ),
        },
      }),
      { recordHistory, snapshotBefore }
    );
  };

  const handleWarpPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingMarkerId || !warpTrackRef.current) return;
    const rect = warpTrackRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const marker = score.audio.warpMarkers.find((m) => m.id === draggingMarkerId);
    if (marker) movePin(marker, ratio * totalDurationSec, true);
  };

  const nudgePin = (e: React.KeyboardEvent, marker: WarpMarker) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    const direction = e.key === 'ArrowRight' ? 1 : -1;
    movePin(marker, marker.audioTimeSec + direction * (e.shiftKey ? 0.1 : 0.01));
  };

  const { upload, uploading, failed } = useAssetUpload(project.id, (res) => {
    stop();
    updateScore((prev) => ({
      ...prev,
      audio: {
        ...prev.audio,
        originalAudioUrl: res.url,
        originalAudioPath: res.path,
        ...(prev.audio.metronomeExercise
          ? {
              metronomeExercise: false,
              mix: { ...prev.audio.mix, originalGain: 1, clickGain: 0 },
            }
          : {}),
      },
    }));
  });
  uploadingRef.current = uploading;

  const handleSave = useCallback(async () => {
    if (savingRef.current || uploadingRef.current) return;
    commitBpmDraft();
    const snapshotToSave = projectRef.current;
    savingRef.current = true;
    setSaving(true);
    try {
      await onSaveProject(snapshotToSave);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [commitBpmDraft, onSaveProject]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      // Never intercept keyboard input while any modal dialog/drawer is open
      if (
        document.querySelector('[role="dialog"][aria-modal="true"]') ||
        target?.closest('[role="dialog"]')
      ) {
        return;
      }

      const isMod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      // Ctrl+S / Cmd+S always saves, even inside inputs (committing any pending BPM draft first)
      if (isMod && !e.altKey && key === 's') {
        e.preventDefault();
        void handleSave();
        return;
      }

      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      // Undo / Redo
      if (isMod && !e.altKey) {
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
          return;
        }
        if ((key === 'z' && e.shiftKey) || key === 'y') {
          e.preventDefault();
          handleRedo();
          return;
        }
        return;
      }

      if (e.altKey) return;

      // Space: Toggle play/pause
      if ((e.code === 'Space' || e.key === ' ') && !e.shiftKey) {
        e.preventDefault();
        if (!e.repeat) togglePlayRef.current();
        return;
      }

      // L: Toggle measure loop
      if (key === 'l' && !e.shiftKey) {
        e.preventDefault();
        if (!e.repeat) setLoopMeasure((v) => !v);
        return;
      }

      // ArrowLeft / ArrowRight: Previous / Next measure (skip warp marker pin buttons)
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (target?.closest('[data-warp-pin="true"]')) return;
        e.preventDefault();
        const cur = selectedMeasureRef.current;
        const maxM = totalMeasuresRef.current;
        const nextM = e.key === 'ArrowLeft' ? Math.max(1, cur - 1) : Math.min(maxM, cur + 1);
        if (nextM !== cur) seekMeasure(nextM);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRedo, handleSave, handleUndo, seekMeasure, setLoopMeasure]);

  const startOffsetMs = Math.round((score.audio.startOffsetSec || 0) * 1000);
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;
  const canPaste = Boolean(measureClipboard && measureClipboard.length > 0);

  return (
    <div className="flex h-full flex-col overflow-x-hidden overflow-y-auto bg-[#060608]">
      {score.audio.originalAudioUrl && (
        <audio ref={audioElRef} src={studioUrl(score.audio.originalAudioUrl)} preload="auto" />
      )}

      {/* Top Audio Sync & Mix Strip */}
      <div className="shrink-0 border-b border-white/[0.08] bg-[#0A0A0E]/95 px-3 py-2 sm:px-6 sm:py-3">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          <div className="flex max-w-full flex-wrap items-center gap-1.5 sm:gap-2.5">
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
              aria-pressed={loopMeasure}
              title={tx('循环当前小节 (L)', 'Loop current measure (L)')}
              className={cn(
                'rounded-xl border px-3 py-1.5 text-[11px] font-mono-num transition-colors cursor-pointer',
                loopMeasure
                  ? 'border-white/30 bg-white/[0.1] text-white'
                  : 'border-white/[0.08] bg-transparent text-[#8E8E9E] hover:text-white'
              )}
            >
              LOOP M.{String(selectedMeasure).padStart(2, '0')}
            </button>

            <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#060609] px-3 py-1.5 transition-colors focus-within:border-white/30 focus-within:ring-1 focus-within:ring-white/15">
              <span className="text-[10.5px] font-mono-num uppercase text-[#8E8E9E]">BPM</span>
              <input
                type="text"
                inputMode="decimal"
                aria-label={tx('速度 BPM', 'Tempo BPM')}
                value={bpmDraft}
                onChange={(e) => setBpmDraft(e.target.value)}
                onBlur={() => {
                  if (skipBpmBlurRef.current) {
                    skipBpmBlurRef.current = false;
                    return;
                  }
                  commitBpmDraft();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    skipBpmBlurRef.current = true;
                    commitBpmDraft();
                    e.currentTarget.blur();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    skipBpmBlurRef.current = true;
                    setBpmDraft(String(score.meta.bpm));
                    e.currentTarget.blur();
                  }
                }}
                className="w-12 sm:w-14 bg-transparent font-mono-num text-sm font-semibold text-white focus:outline-none"
              />
            </div>

            <div className="hidden sm:flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#060609] px-3 py-1.5 text-xs font-mono-num text-[#B8B8C4]">
              <span ref={timeLabelRef}>00:00.00</span>
              <span className="text-[#8E8E9E]">/</span>
              <span className="text-[#8E8E9E]">{formatTimecode(totalDurationSec)}</span>
            </div>
          </div>

          <div className="flex max-w-full flex-wrap items-center gap-1.5 sm:gap-2 max-sm:[&>button]:px-2">
            {/* Undo / Redo */}
            <div className="flex items-center rounded-xl border border-white/[0.09] bg-[#0D0D13] p-0.5">
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo}
                title={tx('撤销 Ctrl+Z', 'Undo (Ctrl+Z)')}
                aria-label={tx('撤销 Ctrl+Z', 'Undo (Ctrl+Z)')}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#C4C4D0] transition-colors hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={!canRedo}
                title={tx('重做 Ctrl+Y', 'Redo (Ctrl+Y)')}
                aria-label={tx('重做 Ctrl+Y', 'Redo (Ctrl+Y)')}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#C4C4D0] transition-colors hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <ScoreRecovery
              project={project}
              status={draftStatus}
              standalone={standalone}
              disabled={saving || uploading}
              apply={(restored, recovered) => {
                stop();
                updateScore(() => restored, { recovered });
                seekMeasure(Math.min(selectedMeasure, restored.meta.totalMeasures));
              }}
              leave={onReturnToHub}
            />
            <input
              ref={audioUploadRef}
              type="file"
              accept=".mp3,.wav,.flac,.m4a,.ogg"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void upload(f);
              }}
            />
            <SpecularButton
              variant="obsidian"
              size="sm"
              icon={<Upload className="h-3.5 w-3.5" />}
              disabled={uploading}
              aria-busy={uploading}
              onClick={() => audioUploadRef.current?.click()}
            >
              {uploading ? tx('上传中…', 'Uploading…') : (
                <>
                  <span className="hidden sm:inline">
                    {score.audio.originalAudioUrl ? tx('更换原曲音频', 'Replace Audio') : tx('挂载原曲音频', 'Attach Audio')}
                  </span>
                  <span className="sm:hidden">
                    {score.audio.originalAudioUrl ? tx('换原曲', 'Replace') : tx('加原曲', 'Attach')}
                  </span>
                </>
              )}
            </SpecularButton>

            <SpecularButton
              variant="obsidian"
              size="sm"
              disabled={saving || uploading}
              icon={<Save className="h-3.5 w-3.5" />}
              onClick={() => void handleSave()}
              title={tx('保存谱面 (Ctrl+S)', 'Save Score (Ctrl+S)')}
              className={
                isDirty
                  ? 'border-amber-400/45 bg-amber-500/[0.08] text-amber-50 hover:border-amber-300/65 hover:bg-amber-500/[0.14]'
                  : undefined
              }
            >
              {isDirty ? (
                <span className="inline-flex items-center gap-1.5">
                  <span>{saving ? tx('保存中…', 'Saving…') : tx('保存谱面', 'Save Score')}</span>
                  <span
                    className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-1.5 py-0.5 text-[10.5px] font-medium text-amber-300"
                    data-draft-status={draftStatus}
                    aria-label={draftLabel}
                    title={draftStatus === 'failed' || draftStatus === 'temporary'
                      ? tx('此更改仅保留在当前页面，关闭前请手动保存。', 'This change is only on the current page. Save before closing.')
                      : tx('草稿保存在当前浏览器，点击保存谱面可更新正式版本', 'Drafts stay in this browser. Save Score to update the project.')}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)]" />
                    <span>{draftLabel}</span>
                  </span>
                </span>
              ) : (
                saving ? tx('保存中…', 'Saving…') : tx('保存谱面', 'Save Score')
              )}
            </SpecularButton>

            <SpecularButton
              variant="accent"
              size="sm"
              icon={<Film className="h-3.5 w-3.5" />}
              disabled={uploading}
              onClick={onOpenStudio}
            >
              <span className="hidden sm:inline">{tx('前往光轨舞台', 'Open 16:9 Stage')}</span>
              <span className="sm:hidden">{tx('进舞台', 'Stage')}</span>
            </SpecularButton>
          </div>
        </div>

        {failed && (
          <p role="alert" className="mt-2 text-xs text-amber-200">
            {tx(
              '上传失败，已保留原有音频。请检查连接后重试。',
              'Upload failed. The existing recording is unchanged. Check the connection and try again.'
            )}
          </p>
        )}

        {/* Collapsible Mix & Warp Sync Toggle Bar */}
        <button
          type="button"
          aria-expanded={mixPanelOpen}
          aria-controls="mix-sync-panel"
          onClick={() => setMixPanelOpen((v) => !v)}
          className="mt-2 flex w-full items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#060609]/90 px-3 py-1.5 text-left transition-colors hover:border-white/[0.16] hover:bg-white/[0.03] cursor-pointer"
        >
          <span className="flex min-w-0 items-center gap-2 text-[11px] font-medium text-[#D4D4E0]">
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="truncate">{tx('混音与对轨 · Mix & Sync', 'Mix & Sync · Audio Alignment')}</span>
          </span>

          <span className="flex shrink-0 items-center gap-2 sm:gap-3 font-mono-num text-[11px]">
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px]',
                score.audio.originalAudioUrl
                  ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300'
                  : 'border-white/[0.08] bg-white/[0.03] text-[#8E8E9E]'
              )}
            >
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  score.audio.originalAudioUrl ? 'bg-emerald-400' : 'bg-[#8E8E9E]'
                )}
              />
              {score.audio.originalAudioUrl
                ? tx('已挂载原曲', 'Original Audio')
                : tx('内置合成鼓', 'Synth Drums')}
            </span>

            <span className="hidden sm:inline text-[#8E8E9E]">
              {tx('偏移', 'Offset')}{' '}
              <span className="text-[#D4D4E0]">
                {startOffsetMs >= 0 ? `+${startOffsetMs}ms` : `${startOffsetMs}ms`}
              </span>
            </span>

            <span className="inline-flex items-center gap-1 text-[#8E8E9E]">
              <Flag className="h-3 w-3" style={{ color: 'var(--accent)' }} />
              <span className="text-[#D4D4E0]">{score.audio.warpMarkers.length}</span>
              <span className="hidden sm:inline">{tx('锚点', 'Pins')}</span>
            </span>

            <ChevronDown
              className={cn(
                'h-4 w-4 text-[#8E8E9E] transition-transform duration-200',
                mixPanelOpen && 'rotate-180 text-white'
              )}
            />
          </span>
        </button>

        {/* Expanded Mix & Warp Sync Panel */}
        {mixPanelOpen && (
          <div id="mix-sync-panel" className="mt-2.5 border-t border-white/[0.06] pt-2.5">
            {/* Sliders Row: Start Offset + Mix */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:gap-y-3 lg:grid-cols-4">
              <ElasticSlider
                compact
                label={tx('起始偏移', 'Start Offset')}
                value={startOffsetMs}
                min={-2000}
                max={5000}
                step={10}
                unit=" ms"
                onChange={(ms) =>
                  updateScore(
                    (prev) => ({
                      ...prev,
                      audio: { ...prev.audio, startOffsetSec: Number((ms / 1000).toFixed(3)) },
                    }),
                    { sliderKey: 'startOffsetSec' }
                  )
                }
              />
              <ElasticSlider
                compact
                label={tx('原曲伴奏', 'Original Audio')}
                value={Math.round(score.audio.mix.originalGain * 100)}
                min={0}
                max={100}
                step={1}
                unit="%"
                onChange={(v) =>
                  updateScore(
                    (prev) => ({
                      ...prev,
                      audio: { ...prev.audio, mix: { ...prev.audio.mix, originalGain: v / 100 } },
                    }),
                    { sliderKey: 'originalGain' }
                  )
                }
              />
              <ElasticSlider
                compact
                label={tx('合成鼓组', 'Synth Drums')}
                value={Math.round(score.audio.mix.synthDrumGain * 100)}
                min={0}
                max={120}
                step={1}
                unit="%"
                onChange={(v) =>
                  updateScore(
                    (prev) => ({
                      ...prev,
                      audio: { ...prev.audio, mix: { ...prev.audio.mix, synthDrumGain: v / 100 } },
                    }),
                    { sliderKey: 'synthDrumGain' }
                  )
                }
              />
              <ElasticSlider
                compact
                label={tx('节拍器', 'Click Track')}
                value={Math.round(score.audio.mix.clickGain * 100)}
                min={0}
                max={100}
                step={1}
                unit="%"
                onChange={(v) =>
                  updateScore(
                    (prev) => ({
                      ...prev,
                      audio: { ...prev.audio, mix: { ...prev.audio.mix, clickGain: v / 100 } },
                    }),
                    { sliderKey: 'clickGain' }
                  )
                }
              />
            </div>

            {/* Interactive Warp Markers Timeline Bar */}
            <div className="mt-2.5 rounded-xl border border-white/[0.07] bg-[#060609] px-2.5 py-2 sm:px-3.5 sm:py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono-num">
                <span className="flex items-center gap-1.5 uppercase tracking-[0.14em] text-[#9A9AA8]">
                  <Flag className="h-3 w-3" style={{ color: 'var(--accent)' }} />
                  <span className="hidden sm:inline">
                    {tx('WARP MARKERS · 弹性变速对轨锚点', 'WARP MARKERS · BEAT SYNC')}
                  </span>
                  <span className="sm:hidden">{tx('对轨锚点', 'SYNC PINS')}</span> (
                  {score.audio.warpMarkers.length})
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={pinAtPlayhead}
                    title={tx(
                      '将当前小节第 1 拍锚定到当前播放头时间',
                      'Pin current measure beat 1 to the active playhead timestamp'
                    )}
                    className="inline-flex items-center gap-1 rounded-md border border-white/[0.14] bg-white/[0.07] px-2 py-0.5 text-[11px] text-white transition-colors hover:bg-white/[0.13] cursor-pointer"
                  >
                    <Crosshair className="h-3 w-3" style={{ color: 'var(--accent)' }} />
                    {tx('当前位置打点', 'Pin at Playhead')}
                  </button>
                  <button
                    type="button"
                    onClick={addWarpMarker}
                    className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[11px] text-[#E4E4EE] transition-colors hover:bg-white/[0.09] cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />{' '}
                    {tx(
                      `在 M.${String(selectedMeasure).padStart(2, '0')} 添加锚点`,
                      `Add Pin at M.${String(selectedMeasure).padStart(2, '0')}`
                    )}
                  </button>
                </div>
              </div>

              <div
                ref={warpTrackRef}
                onPointerMove={handleWarpPointerMove}
                onPointerUp={finishWarpDrag}
                onPointerCancel={finishWarpDrag}
                className="relative mt-2 h-8 select-none rounded-lg border border-white/[0.06] bg-[#0B0B11] overflow-hidden"
              >
                {/* Subtle measure ticks */}
                <div className="pointer-events-none absolute inset-0">
                  {measureTicks.map(
                    ({ measure, pct }, index) =>
                      pct >= 0 &&
                      pct < 97 && (
                        <div
                          key={measure}
                          style={{ left: `${pct}%` }}
                          className="absolute inset-y-0 border-l border-white/[0.07] pl-1 pt-0.5 text-[10.5px] font-mono-num text-[#8E8E9E]"
                        >
                          <span className={index % 2 ? 'hidden sm:inline' : undefined}>M{measure}</span>
                        </div>
                      )
                  )}
                </div>

                {/* Frame-level position updates do not re-render the entire grid. */}
                <div
                  ref={playheadRef}
                  className="pointer-events-none absolute inset-y-0 left-0 w-[1.5px] bg-white/75"
                />
                {/* Pin positions stay on the time axis. Labels are separate so adjacent pins remain usable. */}
                {score.audio.warpMarkers.map((pin) => (
                  <button
                    key={pin.id}
                    type="button"
                    data-warp-pin="true"
                    aria-label={tx(`移动锚点 M${pin.measure}`, `Move pin M${pin.measure}`)}
                    title={`M${pin.measure} · ${pin.audioTimeSec.toFixed(3)}s`}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      warpDragSnapshotRef.current = projectRef.current.score;
                      warpDragCommittedRef.current = false;
                      setDraggingMarkerId(pin.id);
                    }}
                    onLostPointerCapture={finishWarpDrag}
                    onKeyDown={(e) => nudgePin(e, pin)}
                    onClick={() => seekMeasure(pin.measure)}
                    style={{
                      left: `${Math.max(0, Math.min(100, (pin.audioTimeSec / totalDurationSec) * 100))}%`,
                    }}
                    className={cn(
                      'absolute inset-y-0 flex w-4 -translate-x-1/2 touch-none items-end justify-center cursor-ew-resize hover:z-20 hover:text-white',
                      activePin === pin.id ? 'z-10 text-[var(--accent)]' : 'text-white/60'
                    )}
                  >
                    <span className="h-5 w-0.5 bg-current" />
                    <span className="absolute bottom-0 size-2 rotate-45 bg-current" />
                  </button>
                ))}
              </div>

              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#8E8E9E]">
                <span>
                  {tx(
                    '拖动锚点或选中后用 ←/→ 微调 10ms，Shift+←/→ 微调 100ms',
                    'Drag pins or select and press ←/→ to nudge 10ms, Shift+←/→ for 100ms'
                  )}
                </span>
              </div>

              {score.audio.warpMarkers.length > 0 && (
                <div ref={pinStrip} className="mt-1.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {score.audio.warpMarkers.map((pin) => (
                    <div
                      key={pin.id}
                      className="flex shrink-0 items-center rounded-md border border-white/10 bg-[#101016]"
                    >
                      <button
                        type="button"
                        data-warp-pin="true"
                        aria-pressed={pin.id === activePin}
                        onClick={() => seekMeasure(pin.measure)}
                        onKeyDown={(e) => nudgePin(e, pin)}
                        title={tx(
                          '左右键微调 10 ms，按住 Shift 微调 100 ms',
                          'Arrow keys adjust by 10 ms, Shift by 100 ms'
                        )}
                        className="px-2 py-1 text-[11px] font-mono-num text-white/80 aria-pressed:text-[var(--accent)] cursor-pointer"
                      >
                        M{pin.measure} · {pin.audioTimeSec.toFixed(3)}s
                      </button>
                      <button
                        type="button"
                        onClick={() => removeWarpMarker(pin.id)}
                        className="p-1.5 text-white/55 hover:text-white cursor-pointer"
                        aria-label={tx(`移除锚点 M${pin.measure}`, `Remove pin M${pin.measure}`)}
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Main Drum Grid Editor Workspace */}
      <div className="flex min-h-[350px] flex-1 flex-col overflow-hidden px-3 py-2.5 sm:px-6 sm:py-3.5">
        {/* Measure Navigator + Quick Actions + Section Badges */}
        <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              aria-label={tx('上一小节', 'Previous measure')}
              onClick={() => seekMeasure(Math.max(1, selectedMeasure - 1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.09] bg-[#0D0D13] text-[#B8B8C4] hover:text-white cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            {editingMeasure ? (
              <div className="flex h-8 items-center gap-1.5 rounded-lg border border-white/30 bg-[#0D0D13] px-2.5 ring-1 ring-white/15">
                <span className="text-[10.5px] font-mono-num uppercase text-[#8E8E9E]">MEASURE</span>
                <input
                  ref={measureInputRef}
                  type="number"
                  min={1}
                  max={totalMeasures}
                  aria-label={tx('跳转到指定小节', 'Jump to measure number')}
                  value={measureDraft}
                  onChange={(e) => setMeasureDraft(e.target.value)}
                  onBlur={() => setEditingMeasure(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitMeasureJump();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setEditingMeasure(false);
                    }
                  }}
                  className="w-11 bg-transparent font-mono-num text-sm font-bold text-white focus:outline-none"
                />
                <span className="font-mono-num text-xs text-[#8E8E9E]">/ {totalMeasures}</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={openMeasureJump}
                title={tx('点击输入小节号快速跳转', 'Click to jump directly to a measure')}
                aria-label={tx(
                  `当前第 ${selectedMeasure} 小节，共 ${totalMeasures} 小节，点击跳转`,
                  `Measure ${selectedMeasure} of ${totalMeasures}, click to jump`
                )}
                className="flex h-8 items-center gap-2 rounded-lg border border-white/[0.1] bg-[#0D0D13] px-3 py-1 transition-colors hover:border-white/25 hover:bg-white/[0.04] cursor-pointer"
              >
                <span className="text-[10.5px] font-mono-num uppercase text-[#8E8E9E]">MEASURE</span>
                <RollingCounter
                  value={selectedMeasure}
                  padLength={2}
                  className="text-sm font-bold text-white"
                />
                <span className="font-mono-num text-xs text-[#8E8E9E]">/ {totalMeasures}</span>
              </button>
            )}

            <button
              type="button"
              aria-label={tx('下一小节', 'Next measure')}
              onClick={() => seekMeasure(Math.min(totalMeasures, selectedMeasure + 1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.09] bg-[#0D0D13] text-[#B8B8C4] hover:text-white cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            {/* Measure Quick Actions: Copy / Paste / Clear */}
            <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0B0B10] p-0.5">
              <button
                type="button"
                onClick={handleCopyMeasure}
                disabled={currentMeasureHitCount === 0}
                title={tx('复制当前小节鼓点', 'Copy hits in current measure')}
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-[#C4C4D0] transition-colors hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
              >
                {copiedFlash ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span className="hidden md:inline">
                  {copiedFlash ? tx('已复制', 'Copied') : tx('复制小节', 'Copy')}
                </span>
              </button>
              <button
                type="button"
                onClick={handlePasteMeasure}
                disabled={!canPaste}
                title={tx('粘贴鼓点到当前小节', 'Paste copied hits into current measure')}
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-[#C4C4D0] transition-colors hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
              >
                <ClipboardPaste className="h-3 w-3" />
                <span className="hidden md:inline">{tx('粘贴', 'Paste')}</span>
              </button>
              <button
                type="button"
                onClick={handleClearMeasure}
                disabled={currentMeasureHitCount === 0}
                title={tx('清空当前小节全部鼓点', 'Clear all hits in current measure')}
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-[#C4C4D0] transition-colors hover:bg-rose-500/15 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
              >
                <Eraser className="h-3 w-3" />
                <span className="hidden md:inline">{tx('清空', 'Clear')}</span>
              </button>
            </div>

            {activeSection && (
              <span
                className="ml-0.5 hidden max-w-[180px] truncate rounded-full sm:inline border px-2.5 py-0.5 text-[11px] font-medium"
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
          <div
            ref={sectionRail}
            className="flex min-w-0 max-w-full flex-[1_1_280px] items-center gap-1.5 overflow-x-auto pb-1"
          >
            {score.sections.map((sec) => {
              const isCurrent =
                selectedMeasure >= sec.startMeasure && selectedMeasure <= sec.endMeasure;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => seekMeasure(sec.startMeasure)}
                  aria-pressed={isCurrent}
                  className={cn(
                    'shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] transition-colors cursor-pointer',
                    isCurrent
                      ? 'border-white/30 bg-white/[0.1] text-white'
                      : 'border-white/[0.07] bg-[#0B0B10] text-[#8E8E9E] hover:text-white'
                  )}
                >
                  {sec.label}{' '}
                  <span className="font-mono-num text-[10.5px] text-[#8E8E9E]">
                    M{sec.startMeasure}-{sec.endMeasure}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <MeasureStrip
          totalMeasures={totalMeasures}
          selectedMeasure={selectedMeasure}
          isPlaying={isPlaying}
          playheadMeasure={playheadMeasure}
          seekMeasure={seekMeasure}
        />

        {/* 16th-Note Drum Matrix */}
        <div className="relative isolate flex-1 overflow-auto rounded-2xl border border-white/[0.08] bg-[#09090D]">
          <div className="min-w-[760px] select-none p-2 sm:p-3">
            {/* Step header */}
            <div className="sticky top-0 z-20 mb-1 grid grid-cols-[96px_1fr] bg-[#09090D] py-1 sm:grid-cols-[124px_1fr] items-center gap-2">
              <div className="sticky left-0 z-10 bg-[#09090D] px-2 text-[10.5px] font-mono-num uppercase tracking-wider text-[#8E8E9E]">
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
                        'rounded-md py-1 text-center font-mono-num text-[11px]',
                        isNow
                          ? 'bg-white text-black font-bold'
                          : sub === 0
                            ? 'bg-white/[0.05] text-[#D8D8E4] font-semibold'
                            : 'text-[#8E8E9E]'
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
                    className="grid grid-cols-[96px_1fr] sm:grid-cols-[124px_1fr] items-center gap-2 rounded-lg py-0.5 hover:bg-white/[0.02]"
                  >
                    {/* Piece Label + Audition trigger */}
                    <button
                      type="button"
                      onClick={() => {
                        drumSynth.unlock();
                        drumSynth.trigger(piece, 0.9, 1.0);
                      }}
                      className="group sticky left-0 z-10 flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#0D0D14] px-1.5 py-1.5 sm:px-2.5 sm:py-2 text-left transition-colors hover:border-white/[0.18] cursor-pointer"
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
                          <div className="truncate text-[10.5px] text-[#8E8E9E]">
                            {locale === 'en' ? meta.label : meta.labelZh}
                          </div>
                        </div>
                      </div>
                      <Volume2 className="h-3 w-3 shrink-0 text-[#8E8E9E] opacity-0 transition-opacity group-hover:opacity-100" />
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
                            aria-pressed={Boolean(hit)}
                            aria-label={`${locale === 'en' ? meta.label : meta.labelZh} · ${tx('格', 'Step')} ${stepIdx + 1}`}
                            onPointerDown={(e) => handleCellPointerDown(piece, stepIdx, e)}
                            onPointerEnter={() => handleCellPointerEnter(piece, stepIdx)}
                            onClick={(e) => handleCellClick(piece, stepIdx, e)}
                            onContextMenu={(e) => handleCellClick(piece, stepIdx, e)}
                            title={
                              hit
                                ? locale === 'en'
                                  ? `${meta.label} · Velocity ${Math.round(hit.velocity * 100)}% (Click/drag remove · Right-click or Shift cycle accent & ghost)`
                                  : `${meta.labelZh} · 力度 ${Math.round(hit.velocity * 100)}% (左键/拖拽删除 · 右键或Shift切换重音与鬼音)`
                                : locale === 'en'
                                  ? `Click or drag to add ${meta.label} (Shift+Click for accent)`
                                  : `点击或拖拽添加 ${meta.labelZh} (Shift+点击添加重音)`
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
                                  'font-mono-num text-[11px] font-bold',
                                  isGhost ? 'text-white/80' : 'text-[#060608]'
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

            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-white/[0.06] pt-2.5 text-[11px] text-[#8E8E9E]">
              <span>
                {tx(
                  'Space 播放 · ←/→ 切小节 · L 循环 · Ctrl+Z 撤销 · 拖拽连续绘点 · 右键/Shift 切重音(>) / 鬼音(g)',
                  'Space Play · ←/→ Measure · L Loop · Ctrl+Z Undo · Drag to Paint · Right-click/Shift Accent(>) / Ghost(g)'
                )}
              </span>
              <span className="font-mono-num text-[#B0B0BE]">
                TOTAL HITS: {score.hits.length}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
