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
  createScoreClock,
  getDefaultAnimeStyleForTheme,
  PRESET_THEMES,
  RYU_PROJECT_ID, DMC_PROJECT_ID, LION_PROJECT_ID, LANGRESSIA_PROJECT_ID,
  getResolvedAnimeStyle,
  getNoteScrollRate,
  getResolvedRhythmTheme,
  MIN_NOTE_SCROLL_RATE,
  getResolvedScene3D,
  getScoreDurationSec,
  resolveScene3DId,
  type AnimeStyleConfig,
  type Camera3DPreset,
  type HiHatVisualStyle,
  type Note3DStyle,
  type ProjectRecord,
  type ProjectListItem,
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
  Sun,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { useAssetUpload } from '../lib/useAssetUpload';
import { useActiveStrip } from '../lib/useActiveStrip';
import { themeName } from '../lib/scenePoster';
import { AnimeStylePanel } from '../components/AnimeStylePanel';
import {
  BorderGlow,
  ElasticSlider,
  GlassDock,
  GlassDockItem,
  RollingCounter,
  SpecularButton,
} from '../components/ui';
import { cn } from '../lib/cn';
import { useI18n } from '../lib/i18n';

gsap.registerPlugin(Flip, useGSAP);

interface StudioPreviewViewProps {
  project: ProjectRecord;
  projects?: ProjectListItem[];
  activeTheme: ThemePackageJSON;
  onSwitchProject?: (project: ProjectListItem) => void;
  pendingProjectId?: string;
  onUpdateTheme: (theme: ThemePackageJSON) => void;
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

const ECLIPSE_NOTE_STYLES: typeof NOTE_3D_STYLES = [
  { id: 'behelit', labelZh: '霸王之卵', labelEn: 'Crimson Behelit', subZh: '绯红人面 · 黄铜吊环', subEn: 'Crimson shell · Brass loop' },
  ...NOTE_3D_STYLES,
];

const DMC_NOTE_STYLES: typeof NOTE_3D_STYLES = [
  { id:'devil_arms',labelZh:'但丁与维吉尔 · 九组武器',labelEn:'Devil Arms',subZh:'红光底鼓 · 蓝光军鼓',subEn:'Dante kick · Vergil snare' },
  ...NOTE_3D_STYLES,
];

const CHAMPLOO_NOTE_STYLES: typeof NOTE_3D_STYLES = [
  { id: 'dual_katana', labelZh: '无幻与仁 · 双刀', labelEn: 'Mugen & Jin', subZh: '底鼓朱刃 · 军鼓银刃', subEn: 'Red kick · Blue snare' },
  ...NOTE_3D_STYLES,
];

const KONOHA_NOTE_STYLES: typeof NOTE_3D_STYLES = [
  { id: 'shuriken', labelZh: '四刃手里剑', labelEn: 'Shuriken', subZh: '橙光底鼓 · 冰蓝军鼓', subEn: 'Orange kick · Blue snare' },
  ...NOTE_3D_STYLES,
];

const LION_NOTE_STYLES: typeof NOTE_3D_STYLES = [
  { id: 'heraldry', labelZh: '骑士剑与步兵盾', labelEn: 'Sword & Shield', subZh: '底鼓蓝金剑 · 军鼓赤银盾', subEn: 'Sword on kick · Shield on snare' },
  ...NOTE_3D_STYLES,
];

const ZOE2_NOTE_STYLES: typeof NOTE_3D_STYLES = [
  { id: 'vector', labelZh: '飞翼弹', labelEn: 'Winged bolts', subZh: '底鼓红芯 · 军鼓青芯', subEn: 'Coral kick · Mint snare' },
  ...NOTE_3D_STYLES,
];

const RYU_NOTE_STYLES: typeof NOTE_3D_STYLES = [
  { id: 'hadoken', labelZh: '波动拳', labelEn: 'Hadoken', subZh: '蓝白焰尾 · 连击时收短', subEn: 'Shorter flames on fast hits' },
  ...NOTE_3D_STYLES,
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
  // These scenes have their own camera selector in AnimeStylePanel.
  berserk_eclipse: [],
  dmc_office: [],
  champloo_sunset: [],
  konoha_village: [],
  zoe2_cockpit: [],
  lion_charge: [],
  ryu_shrine: [],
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
  activeTheme,
  onSwitchProject,
  pendingProjectId,
  onUpdateTheme,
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

  const { contextSafe } = useGSAP({ scope: scopeRef });

  const durationInFrames = useMemo(() => {
    const durSec = getScoreDurationSec(project.score);
    return Math.max(DEFAULT_FPS * 4, Math.ceil(durSec * DEFAULT_FPS));
  }, [project.score]);

  const sectionRail = useActiveStrip(activeSectionId);
  const sections = useMemo(() => {
    const clock = createScoreClock(project.score);
    const bar = getBeatsPerMeasure(project.score);
    return project.score.sections.map(section => {
      const cueSec = clock.toTime((section.startMeasure - 1) * bar);
      const frame = Math.ceil(cueSec * DEFAULT_FPS - 1e-7);
      return { ...section, frame: Math.max(0, Math.min(durationInFrames - 1, frame)) };
    });
  }, [project.score, durationInFrames]);

  // Both native controls and the dock drive the same transport. Only section
  // changes should re-render the inspector, not every frame of the player.
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    let lastSection: string | undefined;
    const syncPlaying = () => setPlaying(player.isPlaying());
    const syncSection = (frame: number) => {
      let id = sections[0]?.id ?? '';
      for (const section of sections) {
        if (section.frame > frame) break;
        id = section.id;
      }
      if (id !== lastSection) {
        lastSection = id;
        setActiveSectionId(id);
      }
    };
    const onFrame = ({ detail }: { detail: { frame: number } }) => syncSection(detail.frame);
    syncPlaying();
    syncSection(player.getCurrentFrame());
    player.addEventListener('play', syncPlaying);
    player.addEventListener('pause', syncPlaying);
    player.addEventListener('ended', syncPlaying);
    player.addEventListener('frameupdate', onFrame);
    return () => {
      player.removeEventListener('play', syncPlaying);
      player.removeEventListener('pause', syncPlaying);
      player.removeEventListener('ended', syncPlaying);
      player.removeEventListener('frameupdate', onFrame);
    };
  }, [project.id, sections]);

  useEffect(() => {
    if (!theaterMode && !inspectorOpen) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.fullscreenElement) return;
      if (theaterMode) setTheaterMode(false);
      else if (window.innerWidth < 1024) setInspectorOpen(false);
    };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [theaterMode, inspectorOpen]);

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
    const player = playerRef.current;
    if (player?.isPlaying()) player.pause();
    else player?.play();
  };
  const patchTheme = (updater: (t: ThemePackageJSON) => ThemePackageJSON) => {
    const next = updater(activeTheme);
    onUpdateTheme(next);
  };

  const scene3d = useMemo(() => getResolvedScene3D(activeTheme), [activeTheme]);
  const sceneId = useMemo(() => resolveScene3DId(activeTheme), [activeTheme]);
  const isKamakura = sceneId === 'kamakura_crossing';
  const isEclipse = sceneId === 'berserk_eclipse';
  const isRyu = sceneId === 'ryu_shrine';
  const isDmc = sceneId === 'dmc_office';
  const isChamploo = sceneId === 'champloo_sunset';
  const isZoe2 = sceneId === 'zoe2_cockpit';
  const isKonoha = sceneId === 'konoha_village';
  const isLion = sceneId === 'lion_charge';
  const usesScenePass = isEclipse || isRyu || isDmc || isChamploo || isZoe2 || isKonoha || isLion;
  const noteStyles = isZoe2 ? ZOE2_NOTE_STYLES : isLion ? LION_NOTE_STYLES : isKonoha ? KONOHA_NOTE_STYLES : isDmc ? DMC_NOTE_STYLES
    : isChamploo ? CHAMPLOO_NOTE_STYLES : isRyu ? RYU_NOTE_STYLES : isEclipse ? ECLIPSE_NOTE_STYLES : NOTE_3D_STYLES;
  const summer = scene3d.edition === 'summer';
  const fixed = (scene3d.verificationCamera ?? 'game_orbit') !== 'game_orbit';
  const mode = scene3d.cameraMode ?? 'orbit';
  const manual = summer && !fixed && mode === 'manual';
  const verificationCameras = useMemo(
    () => VERIFICATION_CAMERAS_BY_SCENE[sceneId] ?? VERIFICATION_CAMERAS_BY_SCENE.shohoku_gym,
    [sceneId]
  );
  const rhythmTheme = useMemo(() => getResolvedRhythmTheme(activeTheme), [activeTheme]);
  const canAdjustNoteSpeed = (isLion || isZoe2) && !project.score.audio.metronomeExercise;
  const scrollRate = getNoteScrollRate(sceneId, project.score, rhythmTheme.noteScrollRate);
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

  const { upload: handleGlbUpload, uploading: uploadingGlb, failed: glbFailed } = useAssetUpload(
    project.id, (asset, file) => patchScene3D(s => ({
      ...s, enabled: true, arenaModelUrl: asset.url, lightmapUrl: '', arenaLabel: file.name,
    }))
  );

  return (
    <div ref={scopeRef} className="relative flex h-full w-full overflow-hidden bg-[#060608]">
      {/* Center 16:9 Stage Column */}
      <div
        className={cn(
          'flex min-w-0 flex-1 flex-col items-center justify-between gap-3 overflow-auto',
          theaterMode ? 'fixed inset-0 z-40 bg-[#040406] p-3 sm:p-5' : 'relative p-3 sm:px-5'
        )}
      >
        {/* Top Minimalist Stage HUD */}
        <div className="flex w-full shrink-0 max-w-[1280px] flex-wrap items-center justify-between gap-2 whitespace-nowrap">
          <div className="flex min-w-0 sm:min-w-[165px] flex-1 items-center gap-2">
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
                  <select aria-label={tx('切换演奏工程','Stage project')} value={pendingProjectId ?? project.id}
                    aria-busy={Boolean(pendingProjectId)}
                    onChange={event=>{
                      const found=projects.find(item=>item.id===event.target.value);
                      if (found) {
                        playerRef.current?.pause();
                        onSwitchProject(found);
                      }
                    }}
                    className="h-8 min-w-0 max-w-full sm:max-w-[300px] cursor-pointer truncate rounded-lg border border-white/10 bg-[#111116] px-2 text-xs text-white">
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
                  {themeName(activeTheme, locale)}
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
              title={isLion
                ? tx('切换鼓谱与战斗栏，保持音乐播放', 'Switch between score and battle HUD without stopping playback')
                : tx('切换纯场景环境预览（隐藏音符与 HUD）', 'Toggle Environment-Only Preview Mode')}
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
                aria-expanded={inspectorOpen}
                title={tx('切换舞台设置面板', 'Toggle Stage Settings')}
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
          <GlassDock className="w-full max-w-[1160px] max-sm:gap-1 max-sm:px-1.5 max-sm:[&>button]:px-1.5 max-sm:[&>button]:text-[11px]">
            <GlassDockItem accent onClick={handleTogglePlay} aria-pressed={playing}>
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{playing ? tx('暂停', 'Pause') : tx('播放', 'Play')}</span>
            </GlassDockItem>

            <div className="hidden sm:block h-5 w-[1px] bg-white/[0.1]" />

            {/* Section quick jumps (horizontally scrollable for full 13-section songs) */}
            <div ref={sectionRail} className="flex min-w-[100px] max-sm:basis-[65%] flex-1 items-center gap-1 overflow-x-auto pb-0.5">
              {sections.map((sec) => (
                <GlassDockItem
                  key={sec.id}
                  active={activeSectionId === sec.id}
                  aria-current={activeSectionId === sec.id ? 'step' : undefined}
                  onClick={() => playerRef.current?.seekTo(sec.frame)}
                  className="shrink-0"
                >
                  <span>{sec.label}</span>
                </GlassDockItem>
              ))}
            </div>

            <div className="hidden sm:block h-5 w-[1px] bg-white/[0.1]" />

            {/* Render actions */}
            <GlassDockItem disabled={Boolean(pendingProjectId)} onClick={() => onTriggerRender('chorus_preview_10s')}>
              <Zap className="h-3.5 w-3.5" style={{ color: 'var(--accent-secondary)' }} />
              <span>{project.id === DMC_PROJECT_ID ? tx('双踩预览 10 秒', 'Double kick 10s')
                : project.id === LANGRESSIA_PROJECT_ID ? tx('原曲冲锋 10 秒', 'Charge 10s')
                : project.id === LION_PROJECT_ID ? tx('冲锋预览 10 秒', 'Charge 10s')
                : project.id === RYU_PROJECT_ID ? tx('主旋律 10 秒', 'Main theme 10s')
                : (summer || usesScenePass) && project.score.sections.some(s => s.moodTag === 'explosive_chorus')
                  ? tx('首段副歌 10 秒', 'First chorus 10s') : tx('副歌 10 秒', 'Chorus 10s')}</span>
            </GlassDockItem>

            <GlassDockItem disabled={Boolean(pendingProjectId)} onClick={() => onTriggerRender('full_1080p60')}>
              <Film className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>{tx('导出 1080p60', 'Export 1080p60')}</span>
            </GlassDockItem>

            <GlassDockItem disabled={Boolean(pendingProjectId)} onClick={() => onTriggerRender('full_4k60')}>
              <Clapperboard className="h-3.5 w-3.5" />
              <span>4K60</span>
            </GlassDockItem>
          </GlassDock>
        </div>
      </div>

      {/* Collapsible Right Inspector Panel */}
      {!theaterMode && inspectorOpen && (
        <aside className="max-lg:absolute max-lg:bg-[#09090D] max-w-full max-lg:right-0 max-lg:z-20 flex h-full w-[356px] shrink-0 flex-col border-l border-white/[0.08] bg-[#09090D]/95">
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3">
            <h2 className="flex shrink-0 items-center gap-2 text-xs font-semibold text-white">
              <Clapperboard className="h-4 w-4" style={{ color: 'var(--accent)' }} />
              {tx('舞台设置', 'Stage settings')}
            </h2>
            <span className="ml-auto truncate text-right text-xs text-[#B8B8C4]">{themeName(activeTheme, locale)}</span>
            <button type="button" aria-label={tx('关闭舞台设置', 'Close stage settings')}
              onClick={() => setInspectorOpen(false)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 text-white lg:hidden">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-6 overflow-y-auto px-4 py-4">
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

            {isLion && !project.score.audio.metronomeExercise && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#bdbdc7]">{tx('战场风格', 'Battle style')}</span>
                <div className="flex gap-1" role="group" aria-label={tx('战场风格', 'Battle style')}>
                  {(['hd2d', 'classic'] as const).map(choice => (
                    <button
                      key={choice}
                      type="button"
                      className="rounded-lg border border-white/10 px-3 py-1.5 text-[11px] text-white/70 aria-pressed:border-[#e9ba73]/40 aria-pressed:bg-[#e9ba73]/15 aria-pressed:text-[#ffe4ac]"
                      aria-pressed={(scene3d.lionStyle ?? 'hd2d') === choice}
                      onClick={() => patchScene3D(s => ({ ...s, lionStyle: choice }))}
                    >
                      {choice === 'hd2d' ? tx('HD-2D 冲锋', 'HD-2D Charge') : tx('经典 3D', 'Classic 3D')}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {canAdjustNoteSpeed && (
              <div className="flex items-center gap-3">
                <ElasticSlider
                  compact
                  className="min-w-0 flex-1"
                  label={tx('音符移速', 'Note speed')}
                  value={Math.round(scrollRate * 100)}
                  min={MIN_NOTE_SCROLL_RATE * 100}
                  max={100}
                  unit="%"
                  onChange={value => patchRhythmTheme(r => ({ ...r, noteScrollRate: value / 100 }))}
                />
                <button
                  type="button"
                  aria-pressed={rhythmTheme.noteScrollRate == null}
                  title={tx('按曲速自动调整音符移动，音乐速度不变', 'Match note travel to the tempo without changing audio speed')}
                  className="rounded-lg border border-white/10 px-3 py-1.5 text-[11px] text-white/70 aria-pressed:bg-white/15 aria-pressed:text-white"
                  onClick={() => patchRhythmTheme(r => ({ ...r, noteScrollRate: undefined }))}
                >
                  {tx('自动', 'Auto')}
                </button>
              </div>
            )}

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
              zoe2Motion={scene3d.zoe2Motion}
              onSelectZoe2Motion={(zoe2Motion) => patchScene3D(s => ({...s, zoe2Motion}))}
              hihatStyle={
                scene3d.hihatStyle ??
                (isZoe2 ? 'chibi_zoe2' : isLion ? 'chibi_lion' : isKonoha ? 'chibi_konoha' : isDmc ? 'chibi_dmc' : isChamploo ? 'chibi_champloo' : isRyu ? 'chibi_ryu' : isEclipse ? 'chibi_eclipse' : isKamakura ? 'chibi_kamakura' : 'chibi_shohoku')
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
                        {isZoe2 && presetBtn.id === 'CINEMATIC' ? tx('青绿色流光', 'Mint flow')
                          : (isRyu || isKonoha || isLion) && presetBtn.id === 'CINEMATIC' ? tx('金色流光', 'Golden silk flow')
                          : locale === 'en' ? presetBtn.subEn : presetBtn.subZh}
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
                label={tx('音符边缘光 (Note Rim Light)', 'Note Rim Light')}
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
                label={scene3d.noteStyle === 'vector' ? tx('飞翼弹拖尾长度', 'Bolt trail') : scene3d.noteStyle === 'shuriken' ? tx('手里剑拖尾长度', 'Shuriken trail') : scene3d.noteStyle === 'dual_katana' ? tx('刀光长度','Blade wake') : scene3d.noteStyle === 'hadoken' ? tx('波动拳焰尾长度', 'Hadoken Flame Length') : tx('拖尾长度 (Trail Length)', 'Trail Length')}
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
                    {tx('按上方选择的样式显示镲片头像或线框符号', 'Show the selected character or wireframe markers')}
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
            {!usesScenePass && (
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
            )}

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
                label={usesScenePass ? tx('游移速度', 'Drift speed') : summer && mode==='music' ? tx('镜头移动幅度','Shot travel') : tx('运镜速度','Camera speed')}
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
                  isZoe2 ? tx('橙光对峙曝光', 'Standoff exposure') : isLion ? tx('林间曝光', 'Forest exposure') : isKonoha ? tx('木叶村曝光', 'Village exposure') : isDmc ? tx('事务所曝光','Office exposure') : isChamploo ? tx('夕照曝光','Sunset exposure') : isRyu ? tx('神社场景曝光', 'Shrine exposure') : isEclipse ? tx('黑日场景曝光', 'Eclipse exposure') : isKamakura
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

              <div className={cn('grid gap-1.5', usesScenePass ? 'grid-cols-2' : 'grid-cols-3')}>
                {noteStyles.map((st) => {
                  const active = scene3d.noteStyle === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      aria-pressed={active}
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
                      <span className="flex items-center gap-1 text-[11px] font-medium">
                        {st.id === 'devil_arms' && <span className="h-5 w-9" style={{background:'url(/sprites/dmc-arsenal.png) left top / 300% 300%'}} />}
                        {st.id === 'vector' && <img src="/previews/vector.svg" alt="" className="h-5 w-8" />}
                        {st.id === 'shuriken' && <img src="/previews/shuriken.svg" alt="" className="h-5 w-8" />}
                        {st.id === 'heraldry' && <img src="/previews/heraldry.svg" alt="" className="h-5 w-8" />}
                        {st.id === 'dual_katana' && <img src="/previews/katana.svg" alt="" className="h-4 w-8" />}
                        {st.id === 'hadoken' && <img src="/previews/hadoken.png" alt="" className="h-4 w-8 object-contain" />}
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
                  <span>{tx(isRyu || isDmc || isChamploo || isZoe2 || isKonoha || isLion ? '击打光色' : '击打熔金光色', 'Hit Glow')}</span>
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

            {/* User-created themes can edit their own model without replacing a bundled scene. */}
            {!usesScenePass && !PRESET_THEMES.some(t => t.id === activeTheme.id) && (
              <section className="space-y-2.5 border-t border-white/[0.07] py-4">
                <div className="flex items-center gap-1.5 text-[11px] text-[#B8B8C4]">
                  <Box className="h-3.5 w-3.5" style={{ color: activeTheme.palette.accentPrimary }} />
                  {scene3d.arenaLabel}
                </div>
                <input
                  ref={glbUploadRef}
                  type="file"
                  accept=".glb,.gltf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleGlbUpload(f);
                  }}
                />
                <SpecularButton
                  variant="obsidian"
                  size="sm"
                  className="w-full"
                  disabled={uploadingGlb}
                  aria-busy={uploadingGlb}
                  icon={<Upload className="h-3.5 w-3.5" />}
                  onClick={() => glbUploadRef.current?.click()}
                >
                  {uploadingGlb
                    ? tx('导入 3D 场馆中...', 'Uploading 3D Scene...')
                    : tx('导入自定义 Blender / .GLB 动漫场景', 'Upload Custom Blender / .GLB Scene')}
                </SpecularButton>
                {glbFailed && <p role="alert" className="text-xs text-amber-200">
                  {tx('导入失败，已保留原场景模型。', 'Upload failed. The original model is unchanged.')}
                </p>}
              </section>
            )}
          </div>
        </aside>
      )}
    </div>
  );
};
