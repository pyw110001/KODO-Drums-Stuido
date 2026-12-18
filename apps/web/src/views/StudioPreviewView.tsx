import React, { useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { useGSAP } from '@gsap/react';
import { Player, type PlayerRef } from '@remotion/player';
import {
  DEFAULT_FPS,
  DEFAULT_HEIGHT,
  DEFAULT_WIDTH,
  DrumVideoComposition,
} from '@kodo/remotion-engine';
import {
  applyRhythmPreset,
  getBeatsPerMeasure,
  getResolvedRhythmTheme,
  getResolvedScene3D,
  getScoreDurationSec,
  globalBeatToTimeSec,
  type Camera3DPreset,
  type Note3DStyle,
  type ProjectRecord,
  type RenderJobMode,
  type RhythmThemeConfig,
  type RhythmVisualPreset,
  type Scene3DConfig,
  type ThemePackageJSON,
  type ToneMappingMode,
  type VerificationCameraId,
} from '@kodo/shared';
import {
  Activity,
  Box,
  Camera,
  Clapperboard,
  Eye,
  Film,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Sparkles,
  Sun,
  Upload,
  Wand2,
  Zap,
} from 'lucide-react';
import { kodoApi } from '../lib/api';
import {
  BorderGlow,
  ElasticSlider,
  GlassDock,
  GlassDockItem,
  RollingCounter,
  ScrambleStatus,
  SpecularButton,
} from '../components/ui';
import { cn } from '../lib/cn';

gsap.registerPlugin(Flip, useGSAP);

interface StudioPreviewViewProps {
  project: ProjectRecord;
  themes: ThemePackageJSON[];
  activeTheme: ThemePackageJSON;
  onSelectTheme: (theme: ThemePackageJSON) => void;
  onUpdateTheme: (theme: ThemePackageJSON) => void;
  onThemeGenerated: (theme: ThemePackageJSON, notice?: string) => void;
  onTriggerRender: (mode: RenderJobMode) => void;
}

const CAMERA_PRESETS: {
  id: Camera3DPreset;
  label: string;
  desc: string;
  patch: Partial<Scene3DConfig['camera3d']>;
}[] = [
  {
    id: 'diagonal_read',
    label: '斜角视奏 · 图2',
    desc: '均衡斜角浅景深',
    patch: { preset: 'diagonal_read', pitchDeg: 32, yawDeg: -28, distance: 8.2, dofAperture: 0.48 },
  },
  {
    id: 'macro_graze',
    label: '低仰微距 · 图3',
    desc: '贴面光弧强散景',
    patch: { preset: 'macro_graze', pitchDeg: 21, yawDeg: -36, distance: 7.1, dofAperture: 0.72 },
  },
  {
    id: 'high_overview',
    label: '高俯全谱',
    desc: '视野开阔便跟打',
    patch: { preset: 'high_overview', pitchDeg: 45, yawDeg: -18, distance: 9.1, dofAperture: 0.28 },
  },
];

const NOTE_3D_STYLES: { id: Note3DStyle; label: string; sub: string }[] = [
  { id: 'basketball', label: 'PBR 3D 篮球', sub: '灌篮高手皮革光感' },
  { id: 'flame_orb', label: '炎珠晶球', sub: '炽烈金属光泽' },
  { id: 'cyber_core', label: '赛博晶核', sub: '高反光多面晶体' },
];

const VERIFICATION_CAMERAS: { id: Exclude<VerificationCameraId, 'game_orbit'>; label: string; sub: string }[] = [
  { id: 'cam01_balcony', label: 'Cam 01 看台', sub: '二层俯瞰' },
  { id: 'cam02_courtside', label: 'Cam 02 场边', sub: '平视视角' },
  { id: 'cam03_baseline', label: 'Cam 03 篮下', sub: '底线仰视' },
  { id: 'cam04_game_still', label: 'Cam 04 音游', sub: '默认机位' },
];

const RHYTHM_PRESET_BUTTONS: {
  id: RhythmVisualPreset;
  label: string;
  sub: string;
}[] = [
  { id: 'CLEAN', label: 'CLEAN 极简', sub: '通透克制' },
  { id: 'CINEMATIC', label: 'CINEMATIC 电影', sub: '灌篮流光' },
  { id: 'ENERGETIC', label: 'ENERGETIC 燃爆', sub: '高能脉冲' },
];

export const StudioPreviewView: React.FC<StudioPreviewViewProps> = ({
  project,
  themes,
  activeTheme,
  onSelectTheme,
  onUpdateTheme,
  onThemeGenerated,
  onTriggerRender,
}) => {
  const scopeRef = useRef<HTMLDivElement>(null);
  const stageShellRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<PlayerRef>(null);
  const glbUploadRef = useRef<HTMLInputElement>(null);

  const [theaterMode, setTheaterMode] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<string>(
    project.score.sections[0]?.id ?? ''
  );

  // AI Theme Director state
  const [ipPrompt, setIpPrompt] = useState(project.animeOrGame || '');
  const [moodPrompt, setMoodPrompt] = useState('Blender 动漫篮球馆，暗调磨砂乐谱与质感篮球光弧');
  const [generatingTheme, setGeneratingTheme] = useState(false);
  const [uploadingGlb, setUploadingGlb] = useState(false);

  const { contextSafe } = useGSAP({ scope: scopeRef });

  const durationInFrames = useMemo(() => {
    const durSec = getScoreDurationSec(project.score);
    return Math.max(DEFAULT_FPS * 4, Math.ceil(durSec * DEFAULT_FPS));
  }, [project.score]);

  const inputProps = useMemo(
    () => ({
      score: project.score,
      theme: activeTheme,
      qualityMode: 'preview' as const,
      clipStartSec: 0,
    }),
    [project.score, activeTheme]
  );

  // GSAP Flip Theater Mode Toggle
  const toggleTheaterMode = contextSafe(() => {
    const el = stageShellRef.current;
    if (!el) {
      setTheaterMode((v) => !v);
      return;
    }
    const state = Flip.getState(el);
    setTheaterMode((prev) => !prev);
    requestAnimationFrame(() => {
      Flip.from(state, {
        duration: 0.56,
        ease: 'power3.inOut',
        absolute: false,
        scale: true,
      });
    });
  });

  const handleTogglePlay = () => {
    const p = playerRef.current;
    if (!p) return;
    if (p.isPlaying()) {
      p.pause();
      setPlaying(false);
    } else {
      p.play();
      setPlaying(true);
    }
  };

  const jumpToSection = (sectionId: string, startMeasure: number) => {
    const p = playerRef.current;
    if (!p) return;
    const beatsPerMeasure = getBeatsPerMeasure(project.score);
    const startSec = globalBeatToTimeSec((startMeasure - 1) * beatsPerMeasure, project.score);
    const targetFrame = Math.max(0, Math.min(durationInFrames - 1, Math.round(startSec * DEFAULT_FPS)));
    p.seekTo(targetFrame);
    setActiveSectionId(sectionId);
  };

  const handleGenerateTheme = async () => {
    if (!ipPrompt.trim() && !moodPrompt.trim()) return;
    setGeneratingTheme(true);
    try {
      const res = await kodoApi.generateTheme({
        animeOrGame: ipPrompt.trim() || project.animeOrGame || '热血动漫',
        moodPrompt: moodPrompt.trim(),
      });
      onThemeGenerated(res.theme, res.notice);
    } finally {
      setGeneratingTheme(false);
    }
  };

  const patchTheme = (updater: (t: ThemePackageJSON) => ThemePackageJSON) => {
    const next = updater(activeTheme);
    onUpdateTheme(next);
  };

  const scene3d = useMemo(() => getResolvedScene3D(activeTheme), [activeTheme]);
  const rhythmTheme = useMemo(() => getResolvedRhythmTheme(activeTheme), [activeTheme]);

  const patchScene3D = (updater: (s: Scene3DConfig) => Scene3DConfig) => {
    patchTheme((t) => ({
      ...t,
      scene3d: updater(getResolvedScene3D(t)),
    }));
  };

  const patchRhythmTheme = (updater: (r: RhythmThemeConfig) => RhythmThemeConfig) => {
    patchTheme((t) => {
      const resolvedScene = getResolvedScene3D(t);
      const nextRhythm = updater(getResolvedRhythmTheme(t));
      return {
        ...t,
        rhythmTheme: nextRhythm,
        scene3d: {
          ...resolvedScene,
          rhythmTheme: nextRhythm,
        },
      };
    });
  };

  const handleGlbUpload = async (file: File) => {
    setUploadingGlb(true);
    try {
      const uploaded = await kodoApi.uploadAsset(file);
      patchScene3D((s) => ({
        ...s,
        enabled: true,
        arenaModelUrl: uploaded.url,
        arenaLabel: file.name,
      }));
    } finally {
      setUploadingGlb(false);
    }
  };

  return (
    <div ref={scopeRef} className="relative flex h-full w-full overflow-hidden bg-[#060608]">
      {/* Center 16:9 Stage Column */}
      <div
        className={cn(
          'relative flex flex-1 flex-col items-center justify-between overflow-hidden transition-all duration-300',
          theaterMode ? 'fixed inset-0 z-40 bg-[#040406] p-5' : 'px-6 py-4'
        )}
      >
        {/* Top Minimalist Stage HUD */}
        <div className="flex w-full max-w-[1280px] items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{
                background: activeTheme.palette.accentPrimary,
                boxShadow: `0 0 12px ${activeTheme.palette.accentPrimary}`,
              }}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate font-display text-sm font-bold text-white">
                  《{project.name}》
                </span>
                <span className="hidden sm:inline-block rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[10px] font-mono-num text-[#9A9AA8]">
                  {activeTheme.name}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden md:flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#0B0B10] px-3 py-1 text-[11px] font-mono-num text-[#9A9AA8]">
              <span>
                <RollingCounter value={project.score.meta.bpm} className="text-white font-semibold" /> BPM
              </span>
              <span className="text-white/15">|</span>
              <span>1920×1080 · {DEFAULT_FPS}FPS</span>
            </div>

            <button
              type="button"
              onClick={toggleTheaterMode}
              title={theaterMode ? '退出影院模式' : 'GSAP Flip 影院模式'}
              className="flex h-8 items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0E0E14] px-3 text-xs text-[#D8D8E4] transition-colors hover:border-white/[0.22] hover:text-white cursor-pointer"
            >
              {theaterMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{theaterMode ? '退出影院' : '影院模式'}</span>
            </button>

            {!theaterMode && (
              <button
                type="button"
                onClick={() => setInspectorOpen((v) => !v)}
                title="切换右侧导演面板"
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.1] bg-[#0E0E14] text-[#9A9AA8] transition-colors hover:text-white cursor-pointer"
              >
                {inspectorOpen ? (
                  <PanelRightClose className="h-4 w-4" />
                ) : (
                  <PanelRightOpen className="h-4 w-4" />
                )}
              </button>
            )}
          </div>
        </div>

        {/* Center 16:9 Remotion Player Stage (Flip target) */}
        <div
          ref={stageShellRef}
          className={cn(
            'my-auto flex w-full items-center justify-center',
            theaterMode ? 'max-w-[1520px]' : 'max-w-[1160px]'
          )}
        >
          <BorderGlow
            active
            glowColor={activeTheme.palette.accentPrimary}
            roundedClass="rounded-2xl"
            className="w-full shadow-[0_32px_90px_-24px_rgba(0,0,0,0.95)]"
          >
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
              <Player
                ref={playerRef}
                component={DrumVideoComposition}
                inputProps={inputProps}
                durationInFrames={durationInFrames}
                fps={DEFAULT_FPS}
                compositionWidth={DEFAULT_WIDTH}
                compositionHeight={DEFAULT_HEIGHT}
                style={{ width: '100%', height: '100%' }}
                controls
                loop
                spaceKeyToPlayOrPause
              />
            </div>
          </BorderGlow>
        </div>

        {/* Floating GlassDock Transport & Render Triggers */}
        <div className="flex w-full justify-center pt-2">
          <GlassDock className="max-w-full">
            <GlassDockItem accent onClick={handleTogglePlay}>
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{playing ? '暂停' : '播放'}</span>
            </GlassDockItem>

            <div className="h-5 w-[1px] bg-white/[0.1]" />

            {/* Section quick jumps */}
            <div className="flex items-center gap-1">
              {project.score.sections.map((sec) => (
                <GlassDockItem
                  key={sec.id}
                  active={activeSectionId === sec.id}
                  onClick={() => jumpToSection(sec.id, sec.startMeasure)}
                >
                  <span>{sec.label}</span>
                </GlassDockItem>
              ))}
            </div>

            <div className="h-5 w-[1px] bg-white/[0.1]" />

            {/* Render actions */}
            <GlassDockItem onClick={() => onTriggerRender('chorus_preview_10s')}>
              <Zap className="h-3.5 w-3.5" style={{ color: 'var(--accent-secondary)' }} />
              <span>10秒高潮极速预览</span>
            </GlassDockItem>

            <GlassDockItem onClick={() => onTriggerRender('full_1080p60')}>
              <Film className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>导出 1080p60</span>
            </GlassDockItem>

            <GlassDockItem onClick={() => onTriggerRender('full_4k60')}>
              <Clapperboard className="h-3.5 w-3.5" />
              <span>4K60</span>
            </GlassDockItem>
          </GlassDock>
        </div>
      </div>

      {/* Collapsible Right Inspector Panel */}
      {!theaterMode && inspectorOpen && (
        <aside className="flex h-full w-[356px] shrink-0 flex-col border-l border-white/[0.08] bg-[#09090D]/95">
          <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4" style={{ color: 'var(--accent)' }} />
              <span className="text-xs font-mono-num uppercase tracking-[0.16em] text-white">
                AI THEME DIRECTOR
              </span>
            </div>
            <span className="text-[10px] font-mono-num text-[#747482]">LIVE SYNC</span>
          </div>

          <div className="flex-1 space-y-6 overflow-y-auto px-4 py-4">
            {/* AI Theme Director Prompt Box */}
            <section className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#0D0D14] p-3.5">
              <div className="text-[11px] font-medium text-[#D6D6E0]">
                输入任意动漫 / 游戏名称，AI 定制光轨与 6 件套鼓点剪影
              </div>
              <input
                type="text"
                value={ipPrompt}
                onChange={(e) => setIpPrompt(e.target.value)}
                placeholder="动漫/游戏 IP（如：鬼灭之刃、火影忍者、EVA）"
                className="w-full rounded-lg border border-white/[0.09] bg-[#060609] px-3 py-2 text-xs text-white placeholder:text-[#565664] focus:border-white/30 focus:outline-none"
              />
              <textarea
                rows={2}
                value={moodPrompt}
                onChange={(e) => setMoodPrompt(e.target.value)}
                placeholder="视觉氛围关键词（配色、光轨质感、高潮特效）"
                className="w-full resize-none rounded-lg border border-white/[0.09] bg-[#060609] px-3 py-2 text-xs text-white placeholder:text-[#565664] focus:border-white/30 focus:outline-none"
              />
              <SpecularButton
                variant="accent"
                size="sm"
                className="w-full"
                disabled={generatingTheme}
                icon={<Wand2 className="h-3.5 w-3.5" />}
                onClick={handleGenerateTheme}
              >
                {generatingTheme ? (
                  <ScrambleStatus text="SYNTHESIZING ANIME THEME..." />
                ) : (
                  '生成并实时应用定制主题'
                )}
              </SpecularButton>
            </section>

            {/* Theme Selector Pills */}
            <section className="space-y-2">
              <div className="text-[10px] font-mono-num uppercase tracking-[0.16em] text-[#8A8A96]">
                THEME PRESETS · 主题切换
              </div>
              <div className="flex flex-wrap gap-1.5">
                {themes.map((t) => {
                  const selected = t.id === activeTheme.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTheme(t)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-all cursor-pointer',
                        selected
                          ? 'border-white/35 bg-white/[0.11] text-white'
                          : 'border-white/[0.08] bg-[#0C0C12] text-[#8A8A96] hover:text-white'
                      )}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: t.palette.accentPrimary }}
                      />
                      <span className="max-w-[140px] truncate">{t.name}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Rhythm Flow Visual Presets & Golden Silk Parameters */}
            <section className="space-y-3 border-t border-white/[0.07] pt-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[10px] font-mono-num uppercase tracking-[0.16em] text-[#8A8A96]">
                  <Activity className="h-3.5 w-3.5" style={{ color: rhythmTheme.accentColor }} />
                  <span>RHYTHM FLOW · 动漫流光预设</span>
                </div>
                <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[9px] font-mono-num text-[#E9BA73]">
                  {rhythmTheme.preset}
                </span>
              </div>

              {/* 3-Button Instant Visual Preset Switcher (CLEAN / CINEMATIC / ENERGETIC) */}
              <div className="grid grid-cols-3 gap-1.5">
                {RHYTHM_PRESET_BUTTONS.map((presetBtn) => {
                  const active = rhythmTheme.preset === presetBtn.id;
                  return (
                    <button
                      key={presetBtn.id}
                      type="button"
                      onClick={() =>
                        patchRhythmTheme((r) => applyRhythmPreset(r, presetBtn.id))
                      }
                      className={cn(
                        'flex flex-col items-start rounded-xl border px-2 py-2 text-left transition-all cursor-pointer',
                        active
                          ? 'border-[#E9BA73]/60 bg-[#E9BA73]/[0.14] text-white shadow-[0_0_14px_rgba(233,186,115,0.16)]'
                          : 'border-white/[0.07] bg-[#0C0C12] text-[#8A8A96] hover:border-white/[0.18] hover:text-white'
                      )}
                    >
                      <span className="text-[10.5px] font-semibold leading-tight">
                        {presetBtn.label}
                      </span>
                      <span className="mt-0.5 text-[9px] text-[#7A7A88]">
                        {presetBtn.sub}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Compact Rhythm Flow Sliders */}
              <ElasticSlider
                label="轨道弯曲度 (Lane Curvature)"
                value={rhythmTheme.laneCurvature}
                min={0}
                max={1.8}
                step={0.05}
                precision={2}
                unit="x"
                onChange={(v) =>
                  patchRhythmTheme((r) => ({ ...r, laneCurvature: v }))
                }
              />

              <ElasticSlider
                label="丝绸光带浓度 (Ribbon Opacity)"
                value={Number((rhythmTheme.ribbonOpacity * 100).toFixed(0))}
                min={0}
                max={65}
                step={2}
                unit="%"
                onChange={(v) =>
                  patchRhythmTheme((r) => ({
                    ...r,
                    ribbonOpacity: Number((v / 100).toFixed(2)),
                  }))
                }
              />

              <ElasticSlider
                label="篮球暖金边缘光 (Note Rim Light)"
                value={rhythmTheme.noteRimIntensity}
                min={0.2}
                max={2.2}
                step={0.05}
                precision={2}
                unit="x"
                onChange={(v) =>
                  patchRhythmTheme((r) => ({ ...r, noteRimIntensity: v }))
                }
              />

              <ElasticSlider
                label="拖尾长度 (Trail Length)"
                value={rhythmTheme.trailLength}
                min={0}
                max={2.0}
                step={0.05}
                precision={2}
                unit="拍"
                onChange={(v) =>
                  patchRhythmTheme((r) => ({ ...r, trailLength: v }))
                }
              />

              <ElasticSlider
                label="小节末镜头震动 (Measure Shake)"
                value={rhythmTheme.measureEndShakeIntensity}
                min={0}
                max={2.0}
                step={0.05}
                precision={2}
                unit="x"
                onChange={(v) =>
                  patchRhythmTheme((r) => ({ ...r, measureEndShakeIntensity: v }))
                }
              />

              {/* Crisp Toggle for Coach Playbook Tactical X/O Markers */}
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(rhythmTheme.showTacticalMarkers)}
                onClick={() =>
                  patchRhythmTheme((r) => ({
                    ...r,
                    showTacticalMarkers: !r.showTacticalMarkers,
                  }))
                }
                className={cn(
                  'flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition-all cursor-pointer',
                  rhythmTheme.showTacticalMarkers
                    ? 'border-[#E9BA73]/40 bg-[#E9BA73]/[0.08] text-white'
                    : 'border-white/[0.08] bg-[#0C0C12] text-[#9A9AA8] hover:border-white/[0.18] hover:text-white'
                )}
              >
                <div className="min-w-0 pr-3">
                  <div className="text-[11px] font-medium">战术板 X/O 符号 (Tactical Markers)</div>
                  <div className="mt-0.5 text-[9px] text-[#747482]">
                    以教练战术板线框 × / ○ / ⊗ / ◇ 呈现镲片打击点
                  </div>
                </div>
                <span
                  className={cn(
                    'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors',
                    rhythmTheme.showTacticalMarkers
                      ? 'border-[#FFF0CE]/40 bg-[#C85A2B]'
                      : 'border-white/[0.12] bg-[#181822]'
                  )}
                >
                  <span
                    className={cn(
                      'inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform',
                      rhythmTheme.showTacticalMarkers ? 'translate-x-[18px]' : 'translate-x-[2px]'
                    )}
                  />
                </span>
              </button>
            </section>

            {/* Environment Art QA & Lookdev Inspector */}
            <section className="space-y-3 border-t border-white/[0.07] pt-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[10px] font-mono-num uppercase tracking-[0.16em] text-[#8A8A96]">
                  <Eye className="h-3.5 w-3.5" style={{ color: activeTheme.palette.accentPrimary }} />
                  <span>环境美术验收 (Environment QA)</span>
                </div>
                {(scene3d.verificationCamera ?? 'game_orbit') !== 'game_orbit' && (
                  <button
                    type="button"
                    onClick={() =>
                      patchScene3D((s) => ({
                        ...s,
                        verificationCamera: 'game_orbit',
                      }))
                    }
                    className="rounded-md border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[10px] font-mono-num text-[#B6B6C4] transition-colors hover:border-white/25 hover:text-white cursor-pointer"
                  >
                    恢复 360° 环绕
                  </button>
                )}
              </div>

              {/* Pure Environment Preview Toggle */}
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(scene3d.environmentPreviewMode)}
                onClick={() =>
                  patchScene3D((s) => ({
                    ...s,
                    environmentPreviewMode: !s.environmentPreviewMode,
                  }))
                }
                className={cn(
                  'flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer',
                  scene3d.environmentPreviewMode
                    ? 'border-white/30 bg-white/[0.09] text-white'
                    : 'border-white/[0.08] bg-[#0C0C12] text-[#B0B0BE] hover:border-white/[0.18] hover:text-white'
                )}
              >
                <div className="min-w-0 pr-3">
                  <div className="text-[11px] font-medium">纯环境验收模式 (隐藏乐谱/UI)</div>
                  <div className="mt-0.5 text-[9px] text-[#747482]">
                    隐藏节奏谱面、音符特效与 HUD，无景深模糊直出纯球馆
                  </div>
                </div>
                <span
                  className={cn(
                    'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors',
                    scene3d.environmentPreviewMode
                      ? 'border-white/30 bg-[#FF5A36]'
                      : 'border-white/[0.12] bg-[#181822]'
                  )}
                >
                  <span
                    className={cn(
                      'inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform',
                      scene3d.environmentPreviewMode ? 'translate-x-[18px]' : 'translate-x-[2px]'
                    )}
                  />
                </span>
              </button>

              {/* 4-Camera Verification Switcher */}
              <div className="grid grid-cols-2 gap-1.5">
                {VERIFICATION_CAMERAS.map((cam) => {
                  const active = scene3d.verificationCamera === cam.id;
                  return (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() =>
                        patchScene3D((s) => ({
                          ...s,
                          verificationCamera: active ? 'game_orbit' : cam.id,
                        }))
                      }
                      className={cn(
                        'flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer',
                        active
                          ? 'border-white/35 bg-white/[0.11] text-white'
                          : 'border-white/[0.07] bg-[#0C0C12] text-[#8A8A96] hover:border-white/[0.18] hover:text-white'
                      )}
                    >
                      <span className="text-[11px] font-medium leading-tight">{cam.label}</span>
                      <span className="mt-0.5 text-[9px] text-[#6E6E7A]">{cam.sub}</span>
                    </button>
                  );
                })}
              </div>

              {/* Baked Lightmap Intensity Slider */}
              <ElasticSlider
                label="烘焙光照强度 (Lightmap)"
                value={scene3d.lightmapIntensity ?? 1.0}
                min={0}
                max={2.0}
                step={0.05}
                precision={2}
                unit="x"
                onChange={(v) =>
                  patchScene3D((s) => ({ ...s, lightmapIntensity: v }))
                }
              />

              {/* Restrained NPR Ink Edge Slider */}
              <ElasticSlider
                label="NPR 结构描线 (Ink Edge)"
                value={Number(((scene3d.nprEdgeOpacity ?? 0.28) * 100).toFixed(0))}
                min={0}
                max={80}
                step={2}
                unit="%"
                onChange={(v) =>
                  patchScene3D((s) => ({
                    ...s,
                    nprEdgeOpacity: Number((v / 100).toFixed(2)),
                  }))
                }
              />

              {/* Tone Mapping Switcher (AgX / ACES) */}
              <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#0C0C12] px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] text-[#A4A4B2]">
                  <Sun className="h-3.5 w-3.5 text-[#E8C58E]" />
                  <span>Tone Mapping</span>
                </div>
                <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#060609] p-0.5">
                  {(['agx', 'aces'] as ToneMappingMode[]).map((tm) => {
                    const active = (scene3d.toneMapping ?? 'agx') === tm;
                    return (
                      <button
                        key={tm}
                        type="button"
                        onClick={() => patchScene3D((s) => ({ ...s, toneMapping: tm }))}
                        className={cn(
                          'rounded-md px-2.5 py-1 text-[10px] font-mono-num uppercase tracking-wider transition-all cursor-pointer',
                          active
                            ? 'bg-white/[0.14] text-white'
                            : 'text-[#747482] hover:text-white'
                        )}
                      >
                        {tm === 'agx' ? 'AgX' : 'ACES'}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* 3D Camera Pose & Score Placement Presets (Img 2 <-> Img 3) */}
            <section className="space-y-3 border-t border-white/[0.07] pt-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[10px] font-mono-num uppercase tracking-[0.16em] text-[#8A8A96]">
                  <Camera className="h-3.5 w-3.5" style={{ color: activeTheme.palette.accentPrimary }} />
                  <span>3D 乐谱摆放 &amp; 电影浅景深</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {CAMERA_PRESETS.map((cp) => {
                  const isSelected = scene3d.camera3d.preset === cp.id;
                  return (
                    <button
                      key={cp.id}
                      type="button"
                      onClick={() =>
                        patchScene3D((s) => ({
                          ...s,
                          camera3d: { ...s.camera3d, ...cp.patch },
                        }))
                      }
                      className={cn(
                        'flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer',
                        isSelected
                          ? 'border-white/30 bg-white/[0.09] text-white'
                          : 'border-white/[0.07] bg-[#0C0C12] text-[#8A8A96] hover:border-white/[0.18] hover:text-white'
                      )}
                    >
                      <span className="text-[11px] font-medium leading-tight">{cp.label}</span>
                      <span className="mt-0.5 text-[9px] text-[#6E6E7A]">{cp.desc}</span>
                    </button>
                  );
                })}
              </div>

              <ElasticSlider
                label="机位俯仰倾角 (Camera Pitch)"
                value={scene3d.camera3d.pitchDeg}
                min={18}
                max={55}
                step={1}
                unit="°"
                onChange={(v) =>
                  patchScene3D((s) => ({ ...s, camera3d: { ...s.camera3d, pitchDeg: v } }))
                }
              />

              <ElasticSlider
                label="水平斜角偏移 (Camera Yaw)"
                value={scene3d.camera3d.yawDeg}
                min={-48}
                max={20}
                step={1}
                unit="°"
                onChange={(v) =>
                  patchScene3D((s) => ({ ...s, camera3d: { ...s.camera3d, yawDeg: v } }))
                }
              />

              <ElasticSlider
                label="浅景深散景光圈 (DOF Bokeh)"
                value={Number((scene3d.camera3d.dofAperture * 100).toFixed(0))}
                min={0}
                max={100}
                step={2}
                unit="%"
                onChange={(v) =>
                  patchScene3D((s) => ({
                    ...s,
                    camera3d: { ...s.camera3d, dofAperture: Number((v / 100).toFixed(2)) },
                  }))
                }
              />

              <ElasticSlider
                label="音符跃迁光弧辉光 (Light Arcs)"
                value={scene3d.camera3d.arcGlowIntensity}
                min={0.2}
                max={2.0}
                step={0.05}
                precision={2}
                unit="x"
                onChange={(v) =>
                  patchScene3D((s) => ({ ...s, camera3d: { ...s.camera3d, arcGlowIntensity: v } }))
                }
              />

              <ElasticSlider
                label="Selective Bloom 辉光"
                value={scene3d.camera3d.bloomStrength}
                min={0.15}
                max={1.4}
                step={0.05}
                precision={2}
                unit="x"
                onChange={(v) =>
                  patchScene3D((s) => ({ ...s, camera3d: { ...s.camera3d, bloomStrength: v } }))
                }
              />

              <ElasticSlider
                label="暗调磨砂谱面浓度 (Frosted Glass)"
                value={Number((scene3d.scoreSurface.glassOpacity * 100).toFixed(0))}
                min={35}
                max={95}
                step={1}
                unit="%"
                onChange={(v) =>
                  patchScene3D((s) => ({
                    ...s,
                    scoreSurface: { ...s.scoreSurface, glassOpacity: Number((v / 100).toFixed(2)) },
                  }))
                }
              />

              <ElasticSlider
                label="360° 场馆环绕运镜速度 (Orbit Speed)"
                value={scene3d.camera3d.orbitSpeed ?? 1.0}
                min={0}
                max={2.5}
                step={0.1}
                precision={1}
                unit="x"
                onChange={(v) =>
                  patchScene3D((s) => ({ ...s, camera3d: { ...s.camera3d, orbitSpeed: v } }))
                }
              />

              <ElasticSlider
                label="3D 球馆采光曝光 (Gym Exposure)"
                value={scene3d.camera3d.gymExposure}
                min={0.25}
                max={1.6}
                step={0.05}
                precision={2}
                unit="x"
                onChange={(v) =>
                  patchScene3D((s) => ({ ...s, camera3d: { ...s.camera3d, gymExposure: v } }))
                }
              />
            </section>

            {/* Unified 3D PBR Notehead Material Inspector (Replaces old 6-icon panel) */}
            <section className="space-y-3 border-t border-white/[0.07] pt-4">
              <div className="text-[10px] font-mono-num uppercase tracking-[0.16em] text-[#8A8A96]">
                UNIFIED 3D NOTEHEAD · 统一主题质感音符
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {NOTE_3D_STYLES.map((st) => {
                  const active = scene3d.noteStyle === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() =>
                        patchScene3D((s) => ({
                          ...s,
                          noteStyle: st.id,
                          noteModelUrl: st.id === 'basketball' ? '/models/basketball_note.glb' : undefined,
                        }))
                      }
                      className={cn(
                        'flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer',
                        active
                          ? 'border-white/30 bg-white/[0.09] text-white'
                          : 'border-white/[0.07] bg-[#0C0C12] text-[#8A8A96] hover:border-white/[0.18]'
                      )}
                    >
                      <span className="text-[11px] font-medium">{st.label}</span>
                      <span className="mt-0.5 text-[9px] text-[#6E6E7A]">{st.sub}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#0C0C12] px-2.5 py-1.5 text-[11px] text-[#9A9AA8]">
                  <span>击打熔金光色</span>
                  <input
                    type="color"
                    value={scene3d.noteMaterial.hitEmissiveColor}
                    onChange={(e) =>
                      patchScene3D((s) => ({
                        ...s,
                        noteMaterial: { ...s.noteMaterial, hitEmissiveColor: e.target.value },
                      }))
                    }
                    className="h-5 w-7 cursor-pointer border-0 bg-transparent"
                  />
                </label>
                <label className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#0C0C12] px-2.5 py-1.5 text-[11px] text-[#9A9AA8]">
                  <span>镲片金属光色</span>
                  <input
                    type="color"
                    value={scene3d.noteMaterial.cymbalHitColor}
                    onChange={(e) =>
                      patchScene3D((s) => ({
                        ...s,
                        noteMaterial: { ...s.noteMaterial, cymbalHitColor: e.target.value },
                      }))
                    }
                    className="h-5 w-7 cursor-pointer border-0 bg-transparent"
                  />
                </label>
              </div>
            </section>

            {/* Blender 3D Arena Scene (.glb) Manager */}
            <section className="space-y-2.5 border-t border-white/[0.07] pt-4 pb-4">
              <div className="flex items-center gap-1.5 text-[10px] font-mono-num uppercase tracking-[0.16em] text-[#8A8A96]">
                <Box className="h-3.5 w-3.5" style={{ color: activeTheme.palette.accentPrimary }} />
                <span>BLENDER 3D ARENA · 场馆模型 (.GLB)</span>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#0C0C12] px-3 py-2 text-[11px]">
                <div className="text-[10px] font-mono-num text-[#6E6E7A]">CURRENT 3D SCENE</div>
                <div className="mt-0.5 truncate font-medium text-[#F4F4F6]">{scene3d.arenaLabel}</div>
              </div>

              <input
                ref={glbUploadRef}
                type="file"
                accept=".glb,.gltf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleGlbUpload(f);
                }}
              />
              <SpecularButton
                variant="obsidian"
                size="sm"
                className="w-full"
                disabled={uploadingGlb}
                icon={<Upload className="h-3.5 w-3.5" />}
                onClick={() => glbUploadRef.current?.click()}
              >
                {uploadingGlb ? '导入 3D 场馆中...' : '导入自定义 Blender / .GLB 动漫场景'}
              </SpecularButton>
            </section>
          </div>
        </aside>
      )}
    </div>
  );
};
