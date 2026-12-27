import React, { useMemo, useRef, useState } from 'react';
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
    <div ref={strip} className="mb-3 flex shrink-0 gap-1 overflow-x-auto pb-1">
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
  );
});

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

  const {
    selectedMeasure, seekMeasure, loopMeasure, setLoopMeasure, isPlaying, togglePlay, stop,
    playheadStep, playheadMeasure, playheadRef, timeLabelRef, audioElRef, totalDurationSec, clock,
  } = useScorePlayback(score);
  const [saving, setSaving] = useState(false);
  const [draggingMarkerId, setDraggingMarkerId] = useState<string | null>(null);
  const activePin = draggingMarkerId ?? score.audio.warpMarkers.find(m => m.measure === selectedMeasure)?.id;
  const pinStrip = useActiveStrip(activePin);
  const warpTrackRef = useRef<HTMLDivElement>(null);
  const audioUploadRef = useRef<HTMLInputElement>(null);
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
      return { measure: index + 1, pct: 100 * clock.toTime(index * beatsPerMeasure) / totalDurationSec };
    });
  }, [beatsPerMeasure, clock, totalMeasures, totalDurationSec]);

  const updateScore = (updater: (prev: DrumScoreJSON) => DrumScoreJSON) => {
    const nextScore = updater(score);
    onUpdateProject({ ...project, score: nextScore });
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
    const defaultTime = clock.toTime(globalBeat);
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
        warpMarkers: [...prev.audio.warpMarkers, marker].sort((a, b) => a.measure - b.measure || a.beat - b.beat),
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
    const marker = score.audio.warpMarkers.find(m => m.id === draggingMarkerId);
    if (marker) movePin(marker, ratio * totalDurationSec);
  };

  const nudgePin = (e: React.KeyboardEvent, marker: WarpMarker) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const direction = e.key === 'ArrowRight' ? 1 : -1;
    movePin(marker, marker.audioTimeSec + direction * (e.shiftKey ? 0.1 : 0.01));
  };

  const movePin = (marker: WarpMarker, seconds: number) => {
    // Keep beat and recording order consistent even when a pin is dragged across its neighbours.
    const firstPinned = score.audio.warpMarkers.some(pin => pin.measure === 1 && pin.beat === 1);
    let min = firstPinned ? 0 : Math.max(0, score.audio.startOffsetSec + 0.001);
    let max = totalDurationSec;
    for (const m of score.audio.warpMarkers) {
      const diff = m.measure - marker.measure || m.beat - marker.beat;
      if (diff < 0) min = Math.max(min, m.audioTimeSec + 0.001);
      if (diff > 0) max = Math.min(max, m.audioTimeSec - 0.001);
    }
    if (min > max) return;
    const nextSec = Number(Math.max(min, Math.min(max, seconds)).toFixed(3));
    if (marker.audioTimeSec === nextSec) return;
    updateScore((prev) => ({
      ...prev,
      audio: {
        ...prev.audio,
        warpMarkers: prev.audio.warpMarkers.map((m) =>
          m.id === marker.id ? { ...m, audioTimeSec: nextSec } : m
        ),
      },
    }));
  };

  const { upload, uploading, failed } = useAssetUpload(project.id, res => {
    stop();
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
  });

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveProject(project);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-x-hidden overflow-y-auto bg-[#060608]">
      {score.audio.originalAudioUrl && (
        <audio ref={audioElRef} src={score.audio.originalAudioUrl} preload="auto" />
      )}

      {/* Top Audio Sync & Mix Strip */}
      <div className="shrink-0 border-b border-white/[0.08] bg-[#0A0A0E]/95 px-3 py-2 sm:px-6 sm:py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          <div className="flex max-w-full flex-wrap items-center gap-1.5 sm:gap-3">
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
                aria-label={tx('速度 BPM', 'Tempo BPM')}
                min={40}
                max={260}
                value={score.meta.bpm}
                onChange={(e) =>
                  updateScore((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, bpm: Math.max(40, Math.min(260, Number(e.target.value) || 120)) },
                  }))
                }
                className="w-12 sm:w-14 bg-transparent font-mono-num text-sm font-semibold text-white focus:outline-none"
              />
            </div>

            <div className="hidden sm:flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#060609] px-3 py-1.5 text-xs font-mono-num text-[#B8B8C4]">
              <span ref={timeLabelRef}>00:00.00</span>
              <span className="text-[#565664]">/</span>
              <span className="text-[#747482]">{formatTimecode(totalDurationSec)}</span>
            </div>
          </div>

          <div className="flex max-w-full flex-wrap items-center gap-1.5 sm:gap-2 max-sm:[&>button]:px-2">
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
              onClick={handleSave}
            >
              {saving ? tx('保存中...', 'Saving...') : tx('保存谱面', 'Save Score')}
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

        {failed && <p role="alert" className="mt-2 text-xs text-amber-200">
          {tx('上传失败，已保留原有音频。请检查连接后重试。', 'Upload failed. The existing recording is unchanged. Check the connection and try again.')}
        </p>}

        {/* Sliders Row: Start Offset + Mix */}
        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-white/[0.06] pt-2 sm:mt-3.5 sm:gap-y-4 sm:pt-3 lg:grid-cols-4">
          <ElasticSlider
            compact
            label={tx('起始偏移', 'Start Offset')}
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
            label={tx('原曲伴奏', 'Original Audio')}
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
            label={tx('合成鼓组', 'Synth Drums')}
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
            label={tx('节拍器', 'Click Track')}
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
        <div className="mt-2 sm:mt-3 rounded-xl border border-white/[0.07] bg-[#060609] px-2 py-1.5 sm:px-3.5 sm:py-2.5">
          <div className="flex items-center justify-between text-[10px] font-mono-num">
            <span className="flex items-center gap-1.5 uppercase tracking-[0.14em] text-[#9A9AA8]">
              <Flag className="h-3 w-3" style={{ color: 'var(--accent)' }} />
              <span className="hidden sm:inline">{tx('WARP MARKERS · 弹性变速对轨锚点', 'WARP MARKERS · BEAT SYNC')}</span>
              <span className="sm:hidden">{tx('对轨锚点', 'SYNC PINS')}</span> ({score.audio.warpMarkers.length})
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
            onPointerCancel={() => setDraggingMarkerId(null)}
            className="relative mt-2 h-8 select-none rounded-lg border border-white/[0.06] bg-[#0B0B11] overflow-hidden"
          >
            {/* Subtle measure ticks */}
            <div className="pointer-events-none absolute inset-0">
              {measureTicks.map(({ measure, pct }, index) => pct >= 0 && pct < 97 && (
                <div key={measure} style={{ left: `${pct}%` }}
                  className="absolute inset-y-0 border-l border-white/[0.07] pl-1 pt-0.5 text-[9px] font-mono-num text-[#747482]">
                  <span className={index % 2 ? 'hidden sm:inline' : undefined}>M{measure}</span>
                </div>
              ))}
            </div>

            {/* Frame-level position updates do not re-render the entire grid. */}
            <div
              ref={playheadRef}
              className="pointer-events-none absolute inset-y-0 left-0 w-[1.5px] bg-white/75"
            />
            {/* Pin positions stay on the time axis. Labels are separate so adjacent pins remain usable. */}
            {score.audio.warpMarkers.map(pin => (
              <button
                key={pin.id}
                type="button"
                aria-label={tx(`移动锚点 M${pin.measure}`, `Move pin M${pin.measure}`)}
                title={`M${pin.measure} · ${pin.audioTimeSec.toFixed(3)}s`}
                onPointerDown={e => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDraggingMarkerId(pin.id);
                }}
                onLostPointerCapture={() => setDraggingMarkerId(null)}
                onKeyDown={e => nudgePin(e, pin)}
                onClick={() => seekMeasure(pin.measure)}
                style={{ left: `${Math.max(0, Math.min(100, pin.audioTimeSec / totalDurationSec * 100))}%` }}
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

          {score.audio.warpMarkers.length > 0 && (
            <div ref={pinStrip} className="mt-1.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {score.audio.warpMarkers.map(pin => (
                <div key={pin.id} className="flex shrink-0 items-center rounded-md border border-white/10 bg-[#101016]">
                  <button type="button" aria-pressed={pin.id === activePin}
                    onClick={() => seekMeasure(pin.measure)} onKeyDown={e => nudgePin(e, pin)}
                    title={tx('左右键微调 10 ms，按住 Shift 微调 100 ms', 'Arrow keys adjust by 10 ms, Shift by 100 ms')}
                    className="px-2 py-1 text-[10px] font-mono-num text-white/75 aria-pressed:text-[var(--accent)]">
                    M{pin.measure} · {pin.audioTimeSec.toFixed(3)}s
                  </button>
                  <button type="button" onClick={() => removeWarpMarker(pin.id)}
                    className="p-1.5 text-white/50 hover:text-white"
                    aria-label={tx(`移除锚点 M${pin.measure}`, `Remove pin M${pin.measure}`)}>
                    <Trash2 className="size-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Drum Grid Editor Workspace */}
      <div className="flex min-h-[350px] flex-1 flex-col overflow-hidden px-3 py-3 sm:px-6 sm:py-4">
        {/* Measure Navigator + Section Badges */}
        <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              aria-label={tx('上一小节', 'Previous measure')}
              onClick={() => seekMeasure(Math.max(1, selectedMeasure - 1))}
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
              aria-label={tx('下一小节', 'Next measure')}
              onClick={() => seekMeasure(Math.min(totalMeasures, selectedMeasure + 1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.09] bg-[#0D0D13] text-[#B8B8C4] hover:text-white cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            {activeSection && (
              <span
                className="ml-1 hidden max-w-[200px] truncate rounded-full sm:inline border px-2.5 py-0.5 text-[11px] font-medium"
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
          <div ref={sectionRail} className="flex min-w-0 max-w-full flex-[1_1_300px] items-center gap-1.5 overflow-x-auto pb-1">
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

        <MeasureStrip
          totalMeasures={totalMeasures}
          selectedMeasure={selectedMeasure}
          isPlaying={isPlaying}
          playheadMeasure={playheadMeasure}
          seekMeasure={seekMeasure}
        />

        {/* 16th-Note Drum Matrix */}
        <div className="relative isolate flex-1 overflow-auto rounded-2xl border border-white/[0.08] bg-[#09090D]">
          <div className="min-w-[760px] p-2 sm:p-3">
            {/* Step header */}
            <div className="sticky top-0 z-20 mb-1 grid grid-cols-[96px_1fr] bg-[#09090D] py-1 sm:grid-cols-[124px_1fr] items-center gap-2">
              <div className="sticky left-0 z-10 bg-[#09090D] px-2 text-[10px] font-mono-num uppercase tracking-wider text-[#686876]">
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
                            aria-pressed={Boolean(hit)}
                            aria-label={`${locale === 'en' ? meta.label : meta.labelZh} · ${tx('格', 'Step')} ${stepIdx + 1}`}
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
