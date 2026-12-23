import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  getDefaultAnimeStyleForTheme,
  PRESET_THEMES,
  getResolvedAnimeStyle,
  getResolvedRhythmTheme,
  getResolvedScene3D,
  getScoreDurationSec,
  globalBeatToTimeSec,
  resolveScene3DId,
  type AnimeStyleConfig,
  type Camera3DPreset,
  type HiHatVisualStyle,
  type Note3DStyle,
  type ProjectRecord,
  type RenderJobMode,
  type RhythmThemeConfig,
  type RhythmVisualPreset,
  type Scene3DConfig,
  type Scene3DId,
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
import { AnimeStylePanel } from '../components/AnimeStylePanel';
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
import { useI18n } from '../lib/i18n';

gsap.registerPlugin(Flip, useGSAP);

interface StudioPreviewViewProps {
  project: ProjectRecord;
  projects?: ProjectRecord[];
  themes: ThemePackageJSON[];
  activeTheme: ThemePackageJSON;
  onSwitchProject?: (project: ProjectRecord) => void;
  onSelectTheme: (theme: ThemePackageJSON) => void;
  onUpdateTheme: (theme: ThemePackageJSON) => void;
  onThemeGenerated: (theme: ThemePackageJSON, notice?: string) => void;
  onTriggerRender: (mode: RenderJobMode) => void;
}

const CAMERA_PRESETS: {
  id: Camera3DPreset;
  labelZh: string;
  labelEn: string;
  descZh: string;
  descEn: string;
  patch: Partial<Scene3DConfig['camera3d']>;
}[] = [
  {
    id: 'diagonal_read',
    labelZh: '斜角中景',
    labelEn: 'Diagonal Read',
    descZh: '场景纵深',
    descEn: 'Balanced oblique DOF',
    patch: { preset: 'diagonal_read', pitchDeg: 32, yawDeg: -28, distance: 8.2 },
  },
  {
    id: 'macro_graze',
    labelZh: '低机位',
    labelEn: 'Macro Graze',
    descZh: '突出近景',
    descEn: 'Low grazing bokeh',
    patch: { preset: 'macro_graze', pitchDeg: 21, yawDeg: -36, distance: 7.1 },
  },
  {
    id: 'high_overview',
    labelZh: '俯视全景',
    labelEn: 'High Overview',
    descZh: '交代空间',
    descEn: 'Wide readable view',
    patch: { preset: 'high_overview', pitchDeg: 28, yawDeg: -22, distance: 9.1 },
  },
];

const NOTE_3D_STYLES: { id: Note3DStyle; labelZh: string; labelEn: string; subZh: string; subEn: string }[] = [
  { id: 'basketball', labelZh: '3D 篮球', labelEn: '3D Basketball', subZh: '灌篮高手皮革光感', subEn: 'Slam Dunk leather' },
  { id: 'flame_orb', labelZh: '炎珠晶球', labelEn: 'Flame Orb', subZh: '炽烈金属光泽', subEn: 'Molten metallic' },
  { id: 'cyber_core', labelZh: '赛博晶核', labelEn: 'Cyber Core', subZh: '高反光多面晶体', subEn: 'Faceted crystal' },
];

interface VerificationCameraCardItem {
  id: Exclude<VerificationCameraId, 'game_orbit'>;
  labelZh: string;
  labelEn: string;
  subZh: string;
  subEn: string;
}

const VERIFICATION_CAMERAS_BY_SCENE: Record<Scene3DId, VerificationCameraCardItem[]> = {
  shohoku_gym: [
    { id: 'cam01_balcony', labelZh: 'Cam 01 看台', labelEn: 'Cam 01 Balcony', subZh: '二层俯瞰', subEn: 'High overview' },
    { id: 'cam02_courtside', labelZh: 'Cam 02 场边', labelEn: 'Cam 02 Courtside', subZh: '平视视角', subEn: 'Eye-level court' },
    { id: 'cam03_baseline', labelZh: 'Cam 03 篮下', labelEn: 'Cam 03 Baseline', subZh: '底线仰视', subEn: 'Low hoop angle' },
    { id: 'cam04_game_still', labelZh: 'Cam 04 音游', labelEn: 'Cam 04 Stage', subZh: '默认机位', subEn: 'Default stage' },
  ],
  kamakura_crossing: [
    { id: 'cam01_balcony', labelZh: 'Cam 01 坡道全景', labelEn: 'Cam 01 Slope Wide', subZh: '镰仓坡道与海平线', subEn: 'Coastal slope wide' },
    { id: 'cam02_courtside', labelZh: 'Cam 02 道口正中', labelEn: 'Cam 02 Crossing Center', subZh: '江之电与湘南海面', subEn: 'Enoden & Shonan sea' },
    { id: 'cam03_baseline', labelZh: 'Cam 03 信号灯特写', labelEn: 'Cam 03 Signal Closeup', subZh: '红灯警报与列车', subEn: 'Signals & train' },
    { id: 'cam04_game_still', labelZh: 'Cam 04 演奏视角', labelEn: 'Cam 04 Game Orbit', subZh: '海滨舞台定格', subEn: 'Coastal stage view' },
  ],
};

const RHYTHM_PRESET_BUTTONS: {
  id: RhythmVisualPreset;
  labelZh: string;
  labelEn: string;
  subZh: string;
  subEn: string;
}[] = [
  { id: 'CLEAN', labelZh: 'CLEAN 极简', labelEn: 'CLEAN', subZh: '通透克制', subEn: 'Minimal & airy' },
  { id: 'CINEMATIC', labelZh: 'CINEMATIC 电影', labelEn: 'CINEMATIC', subZh: '灌篮流光', subEn: 'Golden silk flow' },
  { id: 'ENERGETIC', labelZh: 'ENERGETIC 燃爆', labelEn: 'ENERGETIC', subZh: '高能脉冲', subEn: 'Peak pulse' },
];

export const StudioPreviewView: React.FC<StudioPreviewViewProps> = ({
  project,
  projects,
  themes,
  activeTheme,
  onSwitchProject,
  onSelectTheme,
  onUpdateTheme,
  onThemeGenerated,
  onTriggerRender,
}) => {
  const { locale, tx } = useI18n();
  const scopeRef = useRef<HTMLDivElement>(null);
  const stageShellRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<PlayerRef>(null);
  const glbUploadRef = useRef<HTMLInputElement>(null);

  const [theaterMode, setTheaterMode] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(()=>window.innerWidth>=1080);
  const [playing, setPlaying] = useState(false);
  const [qualityMode, setQualityMode] = useState<'preview' | 'production'>('preview');
  const [activeSectionId, setActiveSectionId] = useState<string>(
    project.score.sections[0]?.id ?? ''
  );

  // AI Theme Director state
  const [ipPrompt, setIpPrompt] = useState(project.animeOrGame || '');
  const [moodPrompt, setMoodPrompt] = useState(
    resolveScene3DId(activeTheme) === 'kamakura_crossing'
      ? 'Blender 镰仓高校前海滨道口，盛夏湘南海岸、江之电 356 与手绘动漫流光谱面'
      : 'Blender 动漫篮球馆，暗调磨砂乐谱与质感篮球光弧'
  );
  const [generatingTheme, setGeneratingTheme] = useState(false);
  const [uploadingGlb, setUploadingGlb] = useState(false);

  // Sync local stage state smoothly when switching between projects (e.g. Shohoku <-> Kamakura)
  useEffect(() => {
    setPlaying(false);
    setActiveSectionId(project.score.sections[0]?.id ?? '');
    setIpPrompt(project.animeOrGame || '');
  }, [project.id, project.animeOrGame, project.score.sections]);

  const { contextSafe } = useGSAP({ scope: scopeRef });

  const durationInFrames = useMemo(() => {
    const durSec = getScoreDurationSec(project.score);
    return Math.max(DEFAULT_FPS * 4, Math.ceil(durSec * DEFAULT_FPS));
  }, [project.score]);

  const inputProps = useMemo(
    () => ({
      score: project.score,
      theme: activeTheme,
      qualityMode,
      clipStartSec: 0,
    }),
    [project.score, activeTheme, qualityMode]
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
    const targetFrame = Math.max(0, Math.min(durationInFrames - 1, Math.ceil(startSec * DEFAULT_FPS - 1e-7)));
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
  const sceneId = useMemo(() => resolveScene3DId(activeTheme), [activeTheme]);
  const isKamakura = sceneId === 'kamakura_crossing';
  const summer = scene3d.edition === 'summer';
  const fixed = (scene3d.verificationCamera ?? 'game_orbit') !== 'game_orbit';
  const mode = scene3d.cameraMode ?? 'orbit';
  const manual = summer && !fixed && mode === 'manual';
  const verificationCameras = useMemo(
    () => VERIFICATION_CAMERAS_BY_SCENE[sceneId] ?? VERIFICATION_CAMERAS_BY_SCENE.shohoku_gym,
    [sceneId]
  );
  const rhythmTheme = useMemo(() => getResolvedRhythmTheme(activeTheme), [activeTheme]);
  const animeStyle = useMemo(() => getResolvedAnimeStyle(activeTheme), [activeTheme]);
  const defaultAnimeStyle = useMemo(
    () => {
      const preset = PRESET_THEMES.find((t) => t.id === activeTheme.id);
      return preset ? getResolvedAnimeStyle(preset) : getDefaultAnimeStyleForTheme(activeTheme);
    },
    [activeTheme]
  );

  const patchScene3D = (updater: (s: Scene3DConfig) => Scene3DConfig) => {
    patchTheme((t) => ({
      ...t,
      scene3d: updater(getResolvedScene3D(t)),
    }));
  };

  const patchAnimeStyle = (updater: (a: AnimeStyleConfig) => AnimeStyleConfig) => {
    patchTheme((t) => {
      const resolvedScene = getResolvedScene3D(t);
      const nextAnime = updater(getResolvedAnimeStyle(t));
      return {
        ...t,
        scene3d: {
          ...resolvedScene,
          animeStyle: nextAnime,
        },
      };
    });
  };

  const resetAnimeStyle = () => {
    const presetDefault = defaultAnimeStyle;
    patchAnimeStyle(() => ({
      ...presetDefault,
      sunlightDirection: [
        presetDefault.sunlightDirection[0],
        presetDefault.sunlightDirection[1],
        presetDefault.sunlightDirection[2],
      ],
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
          camera3d:{...resolvedScene.camera3d,bloomStrength:nextRhythm.bloomIntensity},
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
        lightmapUrl: '',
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
          'flex min-w-0 flex-1 flex-col items-center justify-between gap-3 overflow-auto',
          theaterMode ? 'fixed inset-0 z-40 bg-[#040406] p-5' : 'relative px-5 py-3'
        )}
      >
        {/* Top Minimalist Stage HUD */}
        <div className="flex w-full shrink-0 max-w-[1280px] flex-wrap items-center justify-between gap-2 whitespace-nowrap">
          <div className="flex min-w-[165px] flex-1 items-center gap-2">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{
                background: activeTheme.palette.accentPrimary,
                boxShadow: `0 0 12px ${activeTheme.palette.accentPrimary}`,
              }}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {projects && projects.length > 1 && onSwitchProject ? (
                  <select aria-label={tx('切换演奏工程','Stage project')} value={project.id}
                    onChange={event=>{
                      const found=projects.find(item=>item.id===event.target.value);
                      if(found) onSwitchProject(found);
                    }}
                    className="h-8 min-w-0 max-w-[300px] cursor-pointer truncate rounded-lg border border-white/10 bg-[#111116] px-2 text-xs text-white">
                    {projects.map(p=><option key={p.id} value={p.id}>{p.name} · {p.score.meta.totalMeasures} {tx('小节','bars')}</option>)}
                  </select>
                ) : (
                  <span className="truncate font-display text-sm font-bold text-white">
                    {locale === 'en' ? project.name : `《${project.name}》`}
                  </span>
                )}
                <span
                  className={cn(
                    'hidden 2xl:inline-block max-w-[170px] truncate rounded-md border px-2 py-0.5 text-[10px] font-mono-num',
                    isKamakura
                      ? 'border-[#24B5C8]/35 bg-[#24B5C8]/[0.1] text-[#9EEAF4]'
                      : 'border-white/[0.08] bg-white/[0.03] text-[#9A9AA8]'
                  )}
                >
                  {activeTheme.name}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap shrink-0 items-center gap-2">
            {/* Quick Environment Preview Toggle in Stage Bar */}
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
              title={tx('切换纯场景环境预览（隐藏音符与 HUD）', 'Toggle Environment-Only Preview Mode')}
              className={cn(
                'flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-[10px] font-mono-num transition-all cursor-pointer',
                scene3d.environmentPreviewMode
                  ? 'border-[#FF5A36]/50 bg-[#FF5A36]/[0.14] text-[#FFD3C7]'
                  : 'border-white/[0.09] bg-[#0B0B10] text-[#8A8A96] hover:border-white/[0.2] hover:text-white'
              )}
            >
              <Eye className="h-3 w-3" />
              <span className="hidden sm:inline">{tx('纯环境', 'ENV ONLY')}</span>
            </button>

            <div className="hidden 2xl:flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#0B0B10] px-3 py-1 text-[11px] font-mono-num text-[#9A9AA8]">
              <span>
                <RollingCounter value={project.score.meta.bpm} className="text-white font-semibold" /> BPM
              </span>
              <span className="text-white/15">|</span>
              <span>1920×1080 · {DEFAULT_FPS}FPS</span>
            </div>

            <button
              type="button"
              onClick={toggleTheaterMode}
              title={theaterMode ? tx('退出影院模式', 'Exit Theater Mode') : tx('GSAP Flip 影院模式', 'Theater Mode')}
              className="flex h-8 items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0E0E14] px-3 text-xs text-[#D8D8E4] transition-colors hover:border-white/[0.22] hover:text-white cursor-pointer"
            >
              {theaterMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{theaterMode ? tx('退出影院', 'Exit Theater') : tx('影院模式', 'Theater')}</span>
            </button>

            {!theaterMode && (
              <button
                type="button"
                onClick={() => setInspectorOpen((v) => !v)}
                title={tx('切换右侧导演面板', 'Toggle Director Inspector')}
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
            'flex min-h-[160px] w-full flex-1 items-center justify-center [container-type:size]',
            theaterMode ? 'max-w-[1520px]' : 'max-w-[1160px]'
          )}
        >
          <BorderGlow
            active
            glowColor={activeTheme.palette.accentPrimary}
            roundedClass="rounded-2xl"
            className="w-full max-w-[177.777cqh] shadow-[0_32px_90px_-24px_rgba(0,0,0,0.95)]"
          >
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
              <Player
                key={project.id}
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
        <div className="flex w-full shrink-0 justify-center">
          <GlassDock className="w-full max-w-[1160px]">
            <GlassDockItem accent onClick={handleTogglePlay}>
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{playing ? tx('暂停', 'Pause') : tx('播放', 'Play')}</span>
            </GlassDockItem>

            <div className="h-5 w-[1px] bg-white/[0.1]" />

            {/* Section quick jumps (horizontally scrollable for full 13-section songs) */}
            <div className="flex min-w-[100px] flex-1 items-center gap-1 overflow-x-auto pb-0.5">
              {project.score.sections.map((sec) => (
                <GlassDockItem
                  key={sec.id}
                  active={activeSectionId === sec.id}
                  onClick={() => jumpToSection(sec.id, sec.startMeasure)}
                  className="shrink-0"
                >
                  <span>{sec.label}</span>
                </GlassDockItem>
              ))}
            </div>

            <div className="h-5 w-[1px] bg-white/[0.1]" />

            {/* Render actions */}
            <GlassDockItem onClick={() => onTriggerRender('chorus_preview_10s')}>
              <Zap className="h-3.5 w-3.5" style={{ color: 'var(--accent-secondary)' }} />
              <span>{summer && project.score.sections.some(s=>s.moodTag==='explosive_chorus') ? tx('首段副歌 10 秒','First chorus 10s') : tx('副歌 10 秒', 'Chorus 10s')}</span>
            </GlassDockItem>

            <GlassDockItem onClick={() => onTriggerRender('full_1080p60')}>
              <Film className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>{tx('导出 1080p60', 'Export 1080p60')}</span>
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
        <aside className="max-lg:absolute max-lg:right-0 max-lg:z-20 flex h-full w-[356px] shrink-0 flex-col border-l border-white/[0.08] bg-[#09090D]/95">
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
                {tx(
                  '输入任意动漫 / 游戏名称，AI 定制光轨与 6 件套鼓点剪影',
                  'Enter any anime or game title to generate custom ribbons & theme palette'
                )}
              </div>
              <input
                type="text"
                value={ipPrompt}
                onChange={(e) => setIpPrompt(e.target.value)}
                placeholder={tx('动漫/游戏 IP（如：鬼灭之刃、火影忍者、EVA）', 'Anime / Game IP (e.g. Slam Dunk, Demon Slayer, EVA)')}
                className="w-full rounded-lg border border-white/[0.09] bg-[#060609] px-3 py-2 text-xs text-white placeholder:text-[#565664] focus:border-white/30 focus:outline-none"
              />
              <textarea
                rows={2}
                value={moodPrompt}
                onChange={(e) => setMoodPrompt(e.target.value)}
                placeholder={tx('视觉氛围关键词（配色、光轨质感、高潮特效）', 'Visual mood keywords (palette, ribbon texture, climax VFX)')}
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
                  tx('生成并实时应用定制主题', 'Generate & Apply Custom Theme')
                )}
              </SpecularButton>
            </section>

            {/* Theme / 3D Scene Selector Cards */}
            <section className="space-y-2">
              <div className="flex items-center justify-between text-[10px] font-mono-num uppercase tracking-[0.16em] text-[#8A8A96]">
                <span>{tx('THEME & 3D SCENE · 主题与场景切换', 'THEME & 3D SCENE PRESETS')}</span>
                <span className="text-[#747482]">{themes.length}</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {themes.map((t) => {
                  const selected = t.id === activeTheme.id;
                  const tSceneId = resolveScene3DId(t);
                  const tIsKamakura = tSceneId === 'kamakura_crossing';
                  const tScene = getResolvedScene3D(t);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onSelectTheme(t)}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer',
                        selected
                          ? tIsKamakura
                            ? 'border-[#24B5C8]/55 bg-gradient-to-r from-[#155B96]/25 via-[#0F1B24] to-[#166B7A]/20 text-white shadow-[0_0_16px_rgba(36,181,200,0.16)]'
                            : 'border-white/35 bg-white/[0.10] text-white'
                          : 'border-white/[0.07] bg-[#0C0C12] text-[#9A9AA8] hover:border-white/[0.18] hover:text-white'
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="flex shrink-0 items-center -space-x-1">
                          <span
                            className="h-2.5 w-2.5 rounded-full ring-1 ring-black/60"
                            style={{ backgroundColor: t.palette.accentPrimary }}
                          />
                          <span
                            className="h-2.5 w-2.5 rounded-full ring-1 ring-black/60"
                            style={{ backgroundColor: t.palette.accentSecondary }}
                          />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-[11px] font-medium leading-tight">
                            {t.name}
                          </div>
                          <div className="mt-0.5 truncate text-[9px] text-[#747482]">
                            {tScene.arenaLabel}
                          </div>
                        </div>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 rounded-md border px-1.5 py-0.5 text-[8.5px] font-mono-num uppercase',
                          tIsKamakura
                            ? 'border-[#24B5C8]/40 bg-[#24B5C8]/[0.12] text-[#9EEAF4]'
                            : 'border-white/[0.08] bg-white/[0.03] text-[#8A8A96]'
                        )}
                      >
                        {selected ? tx('当前场景', 'ACTIVE') : tx('切换', 'SELECT')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#bdbdc7]">{tx('监看画质', 'Stage quality')}</span>
              <div className="flex gap-1" role="group" aria-label={tx('监看画质', 'Stage quality')}>
                {(['preview', 'production'] as const).map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    className="rounded-lg border border-white/10 px-3 py-1.5 text-[11px] text-white/70 aria-pressed:bg-white/15 aria-pressed:text-white"
                    aria-pressed={qualityMode === choice}
                    onClick={() => setQualityMode(choice)}
                  >
                    {choice === 'preview' ? tx('流畅', 'Draft') : tx('原生 1080p', 'Native 1080p')}
                  </button>
                ))}
              </div>
            </div>

            {summer && <section className="space-y-2 rounded-xl border border-[#e9ba73]/20 bg-[#e9ba73]/5 p-3">
              <h3 className="text-xs font-medium text-[#f4d3a3]">{tx('镜头与乐段','Camera and sections')}</h3>
              <div className="grid grid-cols-3 gap-1">
                {(['music','orbit','manual'] as const).map((choice,i)=>
                  <button key={choice} type="button" aria-pressed={!fixed && mode===choice}
                    className="rounded-lg border border-white/10 p-2 text-[11px] text-[#cbcbd4] aria-pressed:bg-[#e9ba73] aria-pressed:text-black"
                    onClick={()=>patchScene3D(s=>({...s,verificationCamera:'game_orbit',cameraMode:choice}))}>
                    {[tx('音乐分镜','Music'),tx('连续运镜','Drift'),tx('手动机位','Manual')][i]}
                  </button>)}
              </div>
              <p className="text-[10px] leading-relaxed text-[#bdb9b3]">
                {fixed ? tx('正在查看固定机位。选择上方模式即可退出。','Fixed view. Select a mode above to resume.')
                  : manual ? tx('在下方相机设置中调整方向和视野。','Set the angle and field of view below.')
                  : mode==='music' && project.score.sections.length ? tx('按校准拍点切换机位，鼓谱保持稳定。','Cut on calibrated beats while keeping the score stable.')
                  : tx('镜头连续移动，速度可在下方调整。','Continuous camera movement. Adjust speed below.')}
              </p>
            </section>}
            {/* Anime style */}
            <AnimeStylePanel
              animeStyle={animeStyle}
              defaultAnimeStyle={defaultAnimeStyle}
              sceneId={sceneId}
              environmentPreviewMode={Boolean(scene3d.environmentPreviewMode)}
              verificationCamera={scene3d.verificationCamera ?? 'game_orbit'}
              hihatStyle={
                scene3d.hihatStyle ??
                (sceneId === 'kamakura_crossing' ? 'chibi_kamakura' : 'chibi_shohoku')
              }
              onChangeAnimeStyle={patchAnimeStyle}
              onResetAnimeStyle={resetAnimeStyle}
              onToggleEnvironmentPreview={(next) =>
                patchScene3D((s) => ({ ...s, environmentPreviewMode: next }))
              }
              onSelectVerificationCamera={(camera) =>
                patchScene3D((s) => ({ ...s, verificationCamera: camera }))
              }
              onChangeHihatStyle={(style: HiHatVisualStyle) =>
                patchScene3D((s) => ({ ...s, hihatStyle: style }))
              }
            />

            {/* Rhythm Flow Visual Presets & Golden Silk Parameters */}
            <section className="space-y-3 border-t border-white/[0.07] pt-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[10px] font-mono-num uppercase tracking-[0.16em] text-[#8A8A96]">
                  <Activity className="h-3.5 w-3.5" style={{ color: rhythmTheme.accentColor }} />
                  <span>{tx('RHYTHM FLOW · 动漫流光预设', 'RHYTHM FLOW PRESETS')}</span>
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
                        {locale === 'en' ? presetBtn.labelEn : presetBtn.labelZh}
                      </span>
                      <span className="mt-0.5 text-[9px] text-[#7A7A88]">
                        {locale === 'en' ? presetBtn.subEn : presetBtn.subZh}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Compact Rhythm Flow Sliders */}
              <ElasticSlider
                label={tx('轨道弯曲度 (Lane Curvature)', 'Lane Curvature')}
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
                label={tx('丝绸光带浓度 (Ribbon Opacity)', 'Ribbon Opacity')}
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
                label={tx('篮球暖金边缘光 (Note Rim Light)', 'Note Rim Light')}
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
                label={tx('拖尾长度 (Trail Length)', 'Trail Length')}
                value={rhythmTheme.trailLength}
                min={0}
                max={2.0}
                step={0.05}
                precision={2}
                unit={tx('拍', ' beats')}
                onChange={(v) =>
                  patchRhythmTheme((r) => ({ ...r, trailLength: v }))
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
                  <div className="text-[11px] font-medium">
                    {tx('顶部镲片音符层 (Cymbal Markers)', 'Show Cymbal Markers')}
                  </div>
                  <div className="mt-0.5 text-[9px] text-[#747482]">
                    {tx('显示湘北五人 Q 版头像或教练板线框符号', 'Display Shohoku chibi heads or playbook wireframe symbols')}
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
                  <span>{tx('环境美术验收 (Environment QA)', 'ENVIRONMENT QA')}</span>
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
                    {tx('恢复运镜', 'Resume camera')}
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
                  <div className="text-[11px] font-medium">
                    {tx('纯环境验收模式 (隐藏乐谱/UI)', 'Environment-Only QA Mode')}
                  </div>
                  <div className="mt-0.5 text-[9px] text-[#747482]">
                    {isKamakura
                      ? tx('隐藏节奏谱面、音符特效与 HUD，无景深模糊直出镰仓海滨道口', 'Hide staff, notes & HUD for clean Kamakura Crossing inspection')
                      : tx('隐藏节奏谱面、音符特效与 HUD，无景深模糊直出纯球馆', 'Hide staff, notes & HUD for clean 3D gym inspection')}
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
                {verificationCameras.map((cam) => {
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
                      <span className="text-[11px] font-medium leading-tight">
                        {locale === 'en' ? cam.labelEn : cam.labelZh}
                      </span>
                      <span className="mt-0.5 text-[9px] text-[#6E6E7A]">
                        {locale === 'en' ? cam.subEn : cam.subZh}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Baked Lightmap Intensity Slider */}
              <ElasticSlider
                label={tx('烘焙光照强度 (Lightmap)', 'Baked Lightmap Intensity')}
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
                  <span>{tx('场景相机与演奏光效', 'CAMERA & LIGHT EFFECTS')}</span>
                </div>
              </div>

              {manual && <>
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
                      <span className="text-[11px] font-medium leading-tight">
                        {locale === 'en' ? cp.labelEn : cp.labelZh}
                      </span>
                      <span className="mt-0.5 text-[9px] text-[#6E6E7A]">
                        {locale === 'en' ? cp.descEn : cp.descZh}
                      </span>
                    </button>
                  );
                })}
              </div>

              <ElasticSlider
                label={tx('机位俯仰倾角 (Camera Pitch)', 'Camera Pitch')}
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
                label={tx('水平斜角偏移 (Camera Yaw)', 'Camera Yaw')}
                value={scene3d.camera3d.yawDeg}
                min={-48}
                max={20}
                step={1}
                unit="°"
                onChange={(v) =>
                  patchScene3D((s) => ({ ...s, camera3d: { ...s.camera3d, yawDeg: v } }))
                }
              />

              <ElasticSlider label={tx('视野范围','Field of view')} min={5.5} max={9.6} step={.1}
                value={scene3d.camera3d.distance} onChange={distance=>patchScene3D(s=>({...s,camera3d:{...s.camera3d,distance}}))} />
              </>}
              {!scene3d.environmentPreviewMode && <>
              <ElasticSlider
                label={tx('音符跃迁光弧辉光 (Light Arcs)', 'Light Arc Glow')}
                value={scene3d.camera3d.arcGlowIntensity}
                min={0}
                max={2.0}
                step={0.05}
                precision={2}
                unit="x"
                onChange={(v) =>
                  patchScene3D((s) => ({ ...s, rhythmTheme:{...rhythmTheme,arcGain:v},camera3d: { ...s.camera3d, arcGlowIntensity: v } }))
                }
              />

              <ElasticSlider
                label={tx('Selective Bloom 辉光', 'Selective Bloom')}
                value={rhythmTheme.bloomIntensity}
                min={0}
                max={1.4}
                step={0.05}
                precision={2}
                unit="x"
                onChange={(v) =>
                  patchRhythmTheme((r)=>({...r,bloomIntensity:v}))
                }
              />

              {summer && <ElasticSlider
                label={tx('谱面下方底色','Staff shading')} value={Math.round(scene3d.scoreSurface.glassOpacity*100)}
                min={0} max={100} step={1} unit="%"
                onChange={v=>patchScene3D(s=>({...s,scoreSurface:{...s.scoreSurface,glassOpacity:v/100}}))} />}
              </>}
              {!manual && !fixed && <ElasticSlider
                label={summer && mode==='music' ? tx('镜头移动幅度','Shot travel') : tx('运镜速度','Camera speed')}
                value={scene3d.camera3d.orbitSpeed ?? 1.0}
                min={0}
                max={summer && mode==='music'?1.45:2.5}
                step={0.05}
                precision={2}
                unit="x"
                onChange={(v) =>
                  patchScene3D((s) => ({ ...s, camera3d: { ...s.camera3d, orbitSpeed: v } }))
                }
              />}

              <ElasticSlider
                label={
                  isKamakura
                    ? tx('3D 海滨采光曝光 (Scene Exposure)', 'Scene Exposure')
                    : tx('3D 球馆采光曝光 (Gym Exposure)', 'Gym Exposure')
                }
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

            {/* Notehead controls */}
            <section className="space-y-3 border-t border-white/[0.07] pt-4">
              <div className="text-[10px] font-mono-num uppercase tracking-[0.16em] text-[#8A8A96]">
                {tx('UNIFIED 3D NOTEHEAD · 统一主题质感音符', 'UNIFIED 3D NOTEHEAD')}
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
                      <span className="text-[11px] font-medium">
                        {locale === 'en' ? st.labelEn : st.labelZh}
                      </span>
                      <span className="mt-0.5 text-[9px] text-[#6E6E7A]">
                        {locale === 'en' ? st.subEn : st.subZh}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#0C0C12] px-2.5 py-1.5 text-[11px] text-[#9A9AA8]">
                  <span>{tx('击打熔金光色', 'Hit Glow')}</span>
                  <input
                    type="color"
                    value={scene3d.noteMaterial.hitEmissiveColor}
                    onChange={(e) =>
                      patchScene3D((s) => ({
                        ...s,
                        rhythmTheme:{...rhythmTheme,hitColor:e.target.value},
                        noteMaterial: { ...s.noteMaterial, hitEmissiveColor: e.target.value },
                      }))
                    }
                    className="h-5 w-7 cursor-pointer border-0 bg-transparent"
                  />
                </label>
                <label className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#0C0C12] px-2.5 py-1.5 text-[11px] text-[#9A9AA8]">
                  <span>{tx('镲片金属光色', 'Cymbal Glow')}</span>
                  <input
                    type="color"
                    value={scene3d.noteMaterial.cymbalHitColor}
                    onChange={(e) =>
                      patchScene3D((s) => ({
                        ...s,
                        rhythmTheme:{...rhythmTheme,cymbalGlow:e.target.value},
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
                <span>{tx('BLENDER 3D ARENA · 场馆模型 (.GLB)', 'BLENDER 3D ARENA (.GLB)')}</span>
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
                {uploadingGlb
                  ? tx('导入 3D 场馆中...', 'Uploading 3D Scene...')
                  : tx('导入自定义 Blender / .GLB 动漫场景', 'Upload Custom Blender / .GLB Scene')}
              </SpecularButton>
            </section>
          </div>
        </aside>
      )}
    </div>
  );
};
