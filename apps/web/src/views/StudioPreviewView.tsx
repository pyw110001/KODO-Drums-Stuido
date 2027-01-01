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
  StageSurface,
  ff10Atlas,
} from '@kodo/remotion-engine';
import {
  applyRhythmPreset,
  getBeatsPerMeasure,
  createScoreClock,
  getDefaultAnimeStyleForTheme,
  getVerificationCameraOptions,
  PRESET_THEMES,
  RYU_PROJECT_ID,
  DMC_PROJECT_ID,
  LION_PROJECT_ID,
  AEON_SHEET, AEONS, FF10_CAST, FF10_CAST_SHEET, LODOSS_DRAGON_SHEET, LODOSS_DRAGONS, DRUM_PIECE_MAP,
  LANGRESSIA_PROJECT_ID,
  ZOE2_MOTION_OPTIONS,
  studioUrl,
  getResolvedAnimeStyle,
  getNoteScrollRate,
  getResolvedRhythmTheme,
  MIN_NOTE_SCROLL_RATE,
  getResolvedScene3D,
  getScoreDurationSec,
  resolveScene3DId,
  stageTitle,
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
} from '@kodo/shared';
import {
  Activity,
  Box,
  Brush,
  Camera,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Download,
  Eye,
  Film,
  Maximize2,
  Minimize2,
  Music,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Sun,
  Upload,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { useAssetUpload } from '../lib/useAssetUpload';
import { useActiveStrip } from '../lib/useActiveStrip';
import { scenePoster, themeName } from '../lib/scenePoster';
import { useStagePlayback, useTheaterIdle } from '../lib/useStagePlayback';
import type { PlaybackMode } from '../lib/playbackOrder';
import './stagePlayback.css';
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
import { formatDuration } from '../lib/useLibrary';

gsap.registerPlugin(Flip, useGSAP);

interface StudioPreviewViewProps {
  onPlaybackStart: (id: string) => void;
  onShowAll?: () => void;
  project: ProjectRecord;
  projects?: ProjectListItem[];
  activeTheme: ThemePackageJSON;
  onSwitchProject?: (project: ProjectListItem) => void;
  pendingProjectId?: string;
  onUpdateTheme: (theme: ThemePackageJSON) => void;
  onTriggerRender: (mode: RenderJobMode) => void;
}

type InspectorTab = 'scene' | 'score' | 'style';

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

const NOTE_3D_STYLES: {
  id: Note3DStyle;
  labelZh: string;
  labelEn: string;
  subZh: string;
  subEn: string;
}[] = [
  { id: 'basketball', labelZh: '3D 篮球', labelEn: '3D Basketball', subZh: '灌篮高手皮革光感', subEn: 'Slam Dunk leather' },
  { id: 'flame_orb', labelZh: '炎珠晶球', labelEn: 'Flame Orb', subZh: '炽烈金属光泽', subEn: 'Molten metallic' },
  { id: 'cyber_core', labelZh: '赛博晶核', labelEn: 'Cyber Core', subZh: '高反光多面晶体', subEn: 'Faceted crystal' },
];

const ECLIPSE_NOTE_STYLES: typeof NOTE_3D_STYLES = [
  { id: 'behelit', labelZh: '霸王之卵', labelEn: 'Crimson Behelit', subZh: '绯红人面 · 黄铜吊环', subEn: 'Crimson shell · Brass loop' },
  ...NOTE_3D_STYLES,
];

const DMC_NOTE_STYLES: typeof NOTE_3D_STYLES = [
  { id: 'devil_arms', labelZh: '但丁与维吉尔 · 九组武器', labelEn: 'Devil Arms', subZh: '红光底鼓 · 蓝光军鼓', subEn: 'Dante kick · Vergil snare' },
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

const AEON_NOTE_STYLES: typeof NOTE_3D_STYLES = [
  { id: 'aeon_heads', labelZh: '召唤兽 Q 版头像', labelEn: 'Chibi aeons', subZh: '击中时切换欢呼表情', subEn: 'Cheer on contact' },
  ...NOTE_3D_STYLES,
];

const LODOSS_NOTE_STYLES: typeof NOTE_3D_STYLES = [
  { id: 'lodoss_dragons', labelZh: '五色魔龙', labelEn: 'Five Dragons', subZh: '金龙底鼓 · 赤龙军鼓 · 白青黑通鼓', subEn: 'Gold kick · Red snare · Ice, water and shadow toms' },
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

const RHYTHM_PRESET_BUTTONS: {
  id: RhythmVisualPreset;
  labelZh: string;
  labelEn: string;
  subZh: string;
  subEn: string;
}[] = [
  { id: 'CLEAN', labelZh: '极简', labelEn: 'CLEAN', subZh: '通透克制', subEn: 'Minimal & airy' },
  { id: 'CINEMATIC', labelZh: '电影', labelEn: 'CINEMATIC', subZh: '灌篮流光', subEn: 'Golden silk flow' },
  { id: 'ENERGETIC', labelZh: '燃爆', labelEn: 'ENERGETIC', subZh: '高能脉冲', subEn: 'Peak pulse' },
];

const HIHAT_STYLE_OPTIONS: {
  id: HiHatVisualStyle;
  labelZh: string;
  labelEn: string;
  subZh: string;
  subEn: string;
}[] = [
  {
    id: 'chibi_shohoku',
    labelZh: '湘北五人 Q 版',
    labelEn: 'Shohoku 5',
    subZh: '樱木 / 流川 / 赤木 / 三井 / 宫城',
    subEn: 'Sakuragi · Rukawa · Akagi · Mitsui · Miyagi',
  },
  {
    id: 'chibi_kamakura',
    labelZh: '镰仓六人 Q 版',
    labelEn: 'Kamakura 6',
    subZh: '晴子 / 仙道 / 牧 / 花形 / 藤真等',
    subEn: 'Haruko · Sendoh · Maki · Hanagata · Fujima',
  },
  {
    id: 'chibi_eclipse',
    labelZh: '剑风六人 Q 版',
    labelEn: 'Berserk 6',
    subZh: '格斯 / 格里菲斯 / 卡思嘉等',
    subEn: 'Guts · Griffith · Casca & more',
  },
  {
    id: 'chibi_dmc',
    labelZh: '鬼泣 3 六人 Q 版',
    labelEn: 'DMC 3 · Six Faces',
    subZh: '但丁 / 维吉尔 / 蕾蒂等 · 三组表情',
    subEn: 'Dante · Vergil · Lady & more',
  },
  {
    id: 'chibi_champloo',
    labelZh: '混沌武士六人 Q 版',
    labelEn: 'Champloo 6',
    subZh: '无幻 / 仁 / 风等 · 三组表情',
    subEn: 'Mugen · Jin · Fuu & friends',
  },
  {
    id: 'chibi_konoha',
    labelZh: '火影六人 Q 版',
    labelEn: 'Naruto 6',
    subZh: '鸣人 / 佐助 / 小樱 / 卡卡西 / 我爱罗 / 鼬',
    subEn: 'Naruto · Sasuke · Sakura · Kakashi · Gaara · Itachi',
  },
  {
    id: 'chibi_lion',
    labelZh: '狮骑六人 Q 版',
    labelEn: 'Lion 6',
    subZh: '六位角色 · 三组表情',
    subEn: 'Six faces · Three expressions',
  },
  {
    id: 'chibi_ff10',
    labelZh: 'FF10 六人 Q 版',
    labelEn: 'FFX heroes',
    subZh: '六位同伴 · 三组表情',
    subEn: 'Six faces · Three expressions',
  },
  {
    id: 'chibi_lodoss',
    labelZh: '罗德岛六人 Q 版',
    labelEn: 'Lodoss · Six companions',
    subZh: '六位旅伴 · 三组表情',
    subEn: 'Six faces · Three expressions',
  },
  {
    id: 'chibi_zoe2',
    labelZh: '机甲六组 Q 版',
    labelEn: 'ZOE2 · Mecha',
    subZh: '六台机甲 · 三组表情',
    subEn: 'Six mecha · Three expressions',
  },
  {
    id: 'chibi_ryu',
    labelZh: '街霸六人 Q 版',
    labelEn: 'SF · 6 Fighters',
    subZh: '隆 / 肯 / 春丽 / 古烈 / 嘉米 / 豪鬼',
    subEn: 'Ryu · Ken · Chun-Li · Guile · Cammy · Akuma',
  },
  {
    id: 'tactical',
    labelZh: '战术线框',
    labelEn: 'Tactical',
    subZh: '教练板 X / O 符号',
    subEn: 'Coach Playbook X / O',
  },
];

const DEFAULT_HIHAT_BY_SCENE: Record<Scene3DId, HiHatVisualStyle> = {
  shohoku_gym: 'chibi_shohoku',
  kamakura_crossing: 'chibi_kamakura',
  berserk_eclipse: 'chibi_eclipse',
  dmc_office: 'chibi_dmc',
  champloo_sunset: 'chibi_champloo',
  konoha_village: 'chibi_konoha',
  zanarkand: 'chibi_ff10',
  lodoss_clouds: 'chibi_lodoss',
  lion_charge: 'chibi_lion',
  zoe2_cockpit: 'chibi_zoe2',
  ryu_shrine: 'chibi_ryu',
};

function FF10CastLegend({ english }: { english: boolean }) {
  const strip = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const source = new Image();
    source.onload = () => {
      const ctx = strip.current?.getContext('2d');
      if (!ctx) return;
      const faces = ff10Atlas(source);
      ctx.imageSmoothingQuality = 'high';
      FF10_CAST.forEach((_,row) => ctx.drawImage(faces,11,256*row+22,212,212,row*112,0,112,112));
    };
    source.src = studioUrl(FF10_CAST_SHEET);
    return () => { source.onload = null; };
  }, []);
  return <div className="rounded-xl bg-black/30 px-1 py-2 text-center text-[10px] text-[#B5E9FF]">
    <canvas aria-hidden ref={strip} width={672} height={112} className="w-full" />
    <div className="grid grid-cols-6">{FF10_CAST.map(person =>
      <span key={person.en}>{english ? person.en : person.name}</span>)}</div>
  </div>;
}

export const StudioPreviewView: React.FC<StudioPreviewViewProps> = ({
  onPlaybackStart,
  onShowAll,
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
  const exportPopoverRef = useRef<HTMLDivElement>(null);

  const [theaterMode, setTheaterMode] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(() => window.innerWidth >= 1080);
  useEffect(() => {
    const narrow = window.matchMedia('(max-width: 1023px)');
    const closeOverlay = () => { if (narrow.matches) setInspectorOpen(false); };
    narrow.addEventListener('change', closeOverlay);
    return () => narrow.removeEventListener('change', closeOverlay);
  }, []);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('scene');
  const [crossIpOpen, setCrossIpOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const transport = useStagePlayback({
    playerRef, projects, projectId: project.id, pendingId: pendingProjectId,
    usesWebGL: activeTheme.scene3d?.enabled !== false,
    switchTo: onSwitchProject, recordPlay: onPlaybackStart,
  });
  const { playing, ready, multiple } = transport;
  const idle = useTheaterIdle(theaterMode && playing && !exportMenuOpen && ready);
  const PlaybackIcon = transport.mode === 'single' ? Repeat1 : transport.mode === 'sequence' ? Repeat : Shuffle;
  const poster = scenePoster(activeTheme);
  const [qualityMode, setQualityMode] = useState<'preview' | 'production'>('preview');
  const [activeSectionId, setActiveSectionId] = useState<string>(
    project.score.sections[0]?.id ?? ''
  );

  const { contextSafe } = useGSAP({ scope: scopeRef });

  const durationSec = useMemo(() => getScoreDurationSec(project.score), [project.score]);
  const durationInFrames = useMemo(
    () => Math.max(DEFAULT_FPS * 4, Math.ceil(durationSec * DEFAULT_FPS)),
    [durationSec]
  );

  const sectionRail = useActiveStrip(activeSectionId);
  const sections = useMemo(() => {
    const clock = createScoreClock(project.score);
    const bar = getBeatsPerMeasure(project.score);
    return project.score.sections.map((section) => {
      const cueSec = clock.toTime((section.startMeasure - 1) * bar);
      const frame = Math.ceil(cueSec * DEFAULT_FPS - 1e-7);
      return { ...section, frame: Math.max(0, Math.min(durationInFrames - 1, frame)) };
    });
  }, [project.score, durationInFrames]);

  const inputProps = useMemo(
    () => ({
      score: project.score,
      theme: activeTheme,
      showSceneName: !!project.originalThemeId,
      qualityMode,
      clipStartSec: 0,
    }),
    [project.score, project.originalThemeId, activeTheme, qualityMode]
  );

  // GSAP Flip Theater Mode Toggle
  const toggleTheaterMode = contextSafe(() => {
    const el = stageShellRef.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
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

  const handleTogglePlay = (event: React.MouseEvent<HTMLButtonElement>) => {
    const player = playerRef.current;
    if (player?.isPlaying()) player.pause();
    else if (ready) player?.play(event);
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
  const isZanarkand = sceneId === 'zanarkand';
  const isLodoss = sceneId === 'lodoss_clouds';
  const isLion = sceneId === 'lion_charge';
  const isLionBattleHud = isLion && !project.score.audio.metronomeExercise;
  const usesScenePass = isEclipse || isRyu || isDmc || isChamploo || isZoe2 || isKonoha || isLion || isLodoss || isZanarkand;

  const noteStyles = isZoe2
    ? ZOE2_NOTE_STYLES
    : isZanarkand ? AEON_NOTE_STYLES
    : isLodoss ? LODOSS_NOTE_STYLES
    : isLion
      ? LION_NOTE_STYLES
      : isKonoha
        ? KONOHA_NOTE_STYLES
        : isDmc
          ? DMC_NOTE_STYLES
          : isChamploo
            ? CHAMPLOO_NOTE_STYLES
            : isRyu
              ? RYU_NOTE_STYLES
              : isEclipse
                ? ECLIPSE_NOTE_STYLES
                : NOTE_3D_STYLES;

  const summer = scene3d.edition === 'summer';
  const verificationCamera = scene3d.verificationCamera ?? 'game_orbit';
  const fixed = verificationCamera !== 'game_orbit';
  const mode = scene3d.cameraMode ?? 'orbit';
  const manual = summer && !fixed && mode === 'manual';

  const cameraAngleOptions = useMemo(() => getVerificationCameraOptions(sceneId), [sceneId]);
  const activeCameraOption = useMemo(
    () => cameraAngleOptions.find((c) => c.id === verificationCamera),
    [cameraAngleOptions, verificationCamera]
  );

  const defaultHihatForScene = DEFAULT_HIHAT_BY_SCENE[sceneId] ?? 'chibi_shohoku';
  const hihatStyle: HiHatVisualStyle = scene3d.hihatStyle ?? defaultHihatForScene;
  const primaryHihatOptions = useMemo(() => {
    const sceneDefault = HIHAT_STYLE_OPTIONS.find((o) => o.id === defaultHihatForScene);
    const tactical = HIHAT_STYLE_OPTIONS.find((o) => o.id === 'tactical');
    return [sceneDefault, tactical].filter(
      (item): item is (typeof HIHAT_STYLE_OPTIONS)[number] => Boolean(item)
    );
  }, [defaultHihatForScene]);
  const crossIpHihatOptions = useMemo(
    () =>
      HIHAT_STYLE_OPTIONS.filter(
        (o) => o.id !== defaultHihatForScene && o.id !== 'tactical'
      ),
    [defaultHihatForScene]
  );
  const activeCrossIpOption = useMemo(
    () => crossIpHihatOptions.find((o) => o.id === hihatStyle),
    [crossIpHihatOptions, hihatStyle]
  );
  const activeHihatOption = useMemo(
    () => HIHAT_STYLE_OPTIONS.find((o) => o.id === hihatStyle),
    [hihatStyle]
  );

  const rhythmTheme = useMemo(() => getResolvedRhythmTheme(activeTheme), [activeTheme]);
  const canAdjustNoteSpeed = (isLion || isZoe2 || isLodoss || isZanarkand) && !project.score.audio.metronomeExercise;
  const scrollRate = getNoteScrollRate(sceneId, project.score, rhythmTheme.noteScrollRate);
  const animeStyle = useMemo(() => getResolvedAnimeStyle(activeTheme), [activeTheme]);
  const defaultAnimeStyle = useMemo(() => {
    const preset = PRESET_THEMES.find((t) => t.id === activeTheme.id);
    return preset ? getResolvedAnimeStyle(preset) : getDefaultAnimeStyleForTheme(activeTheme);
  }, [activeTheme]);

  // Auto-fallback to 'scene' tab if switching to a scene without Anime NPR while 'style' tab is active
  useEffect(() => {
    if (usesScenePass && inspectorTab === 'style') {
      setInspectorTab('scene');
    }
  }, [usesScenePass, inspectorTab]);

  const effectiveTab: InspectorTab =
    usesScenePass && inspectorTab === 'style' ? 'scene' : inspectorTab;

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
          camera3d: { ...resolvedScene.camera3d, bloomStrength: nextRhythm.bloomIntensity },
        },
      };
    });
  };

  // Both native controls and the dock drive the same transport. Only section
  // changes should re-render the inspector, not every frame of the player.
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    let lastSection: string | undefined;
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
    syncSection(player.getCurrentFrame());
    player.addEventListener('frameupdate', onFrame);
    return () => {
      player.removeEventListener('frameupdate', onFrame);
    };
  }, [project.id, sections]);

  // Close export popover on outside click
  useEffect(() => {
    if (!exportMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!exportPopoverRef.current?.contains(event.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [exportMenuOpen]);

  // Stage keyboard shortcuts: f/F theater, e/E env preview, i/I inspector, [/] sections, Escape
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;

      if (event.key === 'Escape') {
        if (document.fullscreenElement) return;
        if (exportMenuOpen) {
          event.preventDefault();
          setExportMenuOpen(false);
          return;
        }
        if (theaterMode) {
          event.preventDefault();
          setTheaterMode(false);
          return;
        }
        if (inspectorOpen && window.innerWidth < 1024) {
          event.preventDefault();
          setInspectorOpen(false);
        }
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const key = event.key;
      if (key === 'f' || key === 'F') {
        event.preventDefault();
        toggleTheaterMode();
      } else if (key === 'e' || key === 'E') {
        event.preventDefault();
        patchScene3D((s) => ({ ...s, environmentPreviewMode: !s.environmentPreviewMode }));
      } else if ((key === 'i' || key === 'I') && !theaterMode) {
        event.preventDefault();
        setInspectorOpen((v) => !v);
      } else if ((key === '[' || key === ']') && sections.length > 0) {
        const currentIdx = Math.max(
          0,
          sections.findIndex((s) => s.id === activeSectionId)
        );
        const nextIdx =
          key === '['
            ? Math.max(0, currentIdx - 1)
            : Math.min(sections.length - 1, currentIdx + 1);
        const targetSec = sections[nextIdx];
        if (targetSec) {
          event.preventDefault();
          setActiveSectionId(targetSec.id);
          playerRef.current?.seekTo(targetSec.frame);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    exportMenuOpen,
    theaterMode,
    inspectorOpen,
    sections,
    activeSectionId,
    activeTheme,
    onUpdateTheme,
  ]);

  const { upload: handleGlbUpload, uploading: uploadingGlb, failed: glbFailed } = useAssetUpload(
    project.id,
    (asset, file) =>
      patchScene3D((s) => ({
        ...s,
        enabled: true,
        arenaModelUrl: asset.url,
        lightmapUrl: '',
        arenaLabel: file.name,
      }))
  );

  const previewExportLabel =
    project.id === DMC_PROJECT_ID
      ? tx('双踩预览 10 秒', 'Double kick 10s')
      : project.id === LANGRESSIA_PROJECT_ID
        ? tx('原曲冲锋 10 秒', 'Charge 10s')
        : project.id === LION_PROJECT_ID
          ? tx('冲锋预览 10 秒', 'Charge 10s')
          : project.id === RYU_PROJECT_ID
            ? tx('主旋律 10 秒', 'Main theme 10s')
            : (summer || usesScenePass) &&
                project.score.sections.some((s) => s.moodTag === 'explosive_chorus')
              ? tx('首段副歌 10 秒', 'First chorus 10s')
              : tx('副歌 10 秒', 'Chorus 10s');

  const hasOriginalAudio = Boolean(project.score.audio.originalAudioUrl);
  const formattedDuration = formatDuration(durationSec);

  const triggerExportAndClose = (mode: RenderJobMode) => {
    setExportMenuOpen(false);
    onTriggerRender(mode);
  };

  const inspectorTabs: { id: InspectorTab; label: string; icon: React.ReactNode }[] = usesScenePass
    ? [
        { id: 'scene', label: tx('场景', 'Scene'), icon: <Camera className="h-3.5 w-3.5" /> },
        { id: 'score', label: tx('谱面', 'Score'), icon: <Sliders className="h-3.5 w-3.5" /> },
      ]
    : [
        { id: 'scene', label: tx('场景', 'Scene'), icon: <Camera className="h-3.5 w-3.5" /> },
        { id: 'score', label: tx('谱面', 'Score'), icon: <Sliders className="h-3.5 w-3.5" /> },
        { id: 'style', label: tx('风格', 'Style'), icon: <Brush className="h-3.5 w-3.5" /> },
      ];

  return (
    <div ref={scopeRef} className="relative flex h-full w-full overflow-hidden bg-[#060608]">
      {/* Center 16:9 Stage Column */}
      <div
        data-stage-project={project.id}
        data-stage-ready={ready}
        data-playing={playing}
        data-idle={idle}
        className={cn(
          'flex min-w-0 flex-1 flex-col items-center justify-between gap-3 overflow-auto',
          theaterMode ? 'stage-theater fixed inset-0 z-40 bg-[#040406]' : 'relative p-3 sm:px-5'
        )}
      >
        {/* Top Minimalist Stage HUD */}
        <div className="stage-hud flex w-full shrink-0 max-w-[1280px] items-center justify-between gap-2 whitespace-nowrap">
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
                  <select
                    aria-label={tx('切换演奏工程', 'Stage project')}
                    value={pendingProjectId ?? project.id}
                    aria-busy={Boolean(pendingProjectId)}
                    disabled={Boolean(pendingProjectId)}
                    onChange={event => transport.choose(event.target.value)}
                    className="h-8 min-w-0 max-w-full sm:max-w-[300px] cursor-pointer truncate rounded-lg border border-white/10 bg-[#111116] px-2 text-xs text-white transition-colors hover:border-white/25"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {stageTitle(p, p.id === project.id ? themeName(activeTheme, locale) : undefined)} · {p.score.meta.totalMeasures} {tx('小节', 'bars')}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="truncate font-display text-sm font-bold text-white">
                    {stageTitle(project, themeName(activeTheme, locale))}
                  </span>
                )}
                {onShowAll && (
                  <button type="button" className="stage-unfilter" onClick={onShowAll}
                    aria-label={tx('切回全部曲目', 'Play from all tracks')} title={tx('切回全部曲目', 'Play from all tracks')}>
                    <span className="hidden sm:inline">{tx('已筛选', 'Filtered')}</span>{projects?.length}<X aria-hidden="true" />
                  </button>
                )}
                <span
                  className={cn(
                    'hidden 2xl:inline-block max-w-[170px] truncate rounded-md border px-2 py-0.5 text-[10.5px] font-mono-num',
                    isKamakura
                      ? 'border-[#24B5C8]/35 bg-[#24B5C8]/[0.1] text-[#9EEAF4]'
                      : 'border-white/[0.08] bg-white/[0.03] text-[#A2A2B2]'
                  )}
                >
                  {themeName(activeTheme, locale)}
                </span>
              </div>
            </div>
          </div>

          <div className="stage-tools flex shrink-0 items-center gap-2">
            {multiple && (
              <label className="stage-mode">
                <PlaybackIcon aria-hidden="true" />
                <select aria-label={tx('播放模式', 'Playback mode')} value={transport.mode}
                  onChange={e => transport.chooseMode(e.target.value as PlaybackMode)}>
                  <option value="single">{tx('单曲循环', 'Repeat one')}</option>
                  <option value="sequence">{tx('连续播放', 'Continuous')}</option>
                  <option value="shuffle">{tx('随机播放', 'Shuffle')}</option>
                </select>
                <ChevronDown aria-hidden="true" />
              </label>
            )}
            {/* Single unified Environment Preview / Battle HUD switch */}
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
              title={
                isLionBattleHud
                  ? tx('切换鼓谱与战斗栏，保持音乐播放 (E)', 'Switch between score and battle HUD without stopping playback (E)')
                  : tx('切换纯场景环境预览，隐藏音符与 HUD (E)', 'Toggle Environment-Only Preview Mode (E)')
              }
              className={cn(
                'flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-mono-num transition-all cursor-pointer',
                scene3d.environmentPreviewMode
                  ? 'border-[#FF5A36]/50 bg-[#FF5A36]/[0.14] text-[#FFD3C7] hover:border-[#FF5A36]/75'
                  : 'border-white/[0.09] bg-[#0B0B10] text-[#9494A3] hover:border-white/[0.22] hover:text-white'
              )}
            >
              <Eye className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {isLionBattleHud ? tx('战斗栏', 'Battle HUD') : tx('纯环境', 'ENV ONLY')}
              </span>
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
              aria-label={theaterMode ? tx('退出影院', 'Exit Theater') : tx('影院模式', 'Theater')}
              title={
                theaterMode
                  ? tx('退出影院模式 (F / Esc)', 'Exit Theater Mode (F / Esc)')
                  : tx('切换影院模式 (F)', 'Theater Mode (F)')
              }
              className="flex h-8 items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0E0E14] px-3 text-xs text-[#D8D8E4] transition-colors hover:border-white/[0.22] hover:bg-white/[0.06] hover:text-white cursor-pointer"
            >
              {theaterMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">
                {theaterMode ? tx('退出影院', 'Exit Theater') : tx('影院模式', 'Theater')}
              </span>
            </button>

            {!theaterMode && (
              <button
                type="button"
                onClick={() => setInspectorOpen((v) => !v)}
                aria-expanded={inspectorOpen}
                title={tx('切换舞台设置面板 (I)', 'Toggle Stage Settings (I)')}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.1] bg-[#0E0E14] text-[#A2A2B2] transition-colors hover:border-white/[0.22] hover:bg-white/[0.06] hover:text-white cursor-pointer"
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
            'relative z-0 flex min-h-[160px] w-full flex-1 items-center justify-center [container-type:size]',
            theaterMode ? 'stage-screen' : 'max-w-[1160px]'
          )}
        >
          <BorderGlow
            active={!theaterMode}
            glowColor={activeTheme.palette.accentPrimary}
            roundedClass="rounded-2xl"
            className="w-full max-w-[177.777cqh] shadow-[0_32px_90px_-24px_rgba(0,0,0,0.95)]"
          >
            <div className="stage-player relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
              <StageSurface.Provider value={transport.surface}>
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
                loop={transport.loop}
                moveToBeginningWhenEnded={false}
                hideControlsWhenPointerDoesntMove={1800}
                spaceKeyToPlayOrPause
              />
              </StageSurface.Provider>
              <div className="stage-transition" data-visible={!ready} aria-hidden={ready} role="status">
                {poster && <img src={poster} alt="" />}
                <span>{pendingProjectId ? tx('正在切换曲目…', 'Switching tracks…') : project.score.meta.title || project.name}</span>
              </div>
            </div>
          </BorderGlow>
        </div>

        {/* Floating GlassDock Transport & Unified Export Popover */}
        <div className="stage-dock relative z-30 flex w-full shrink-0 justify-center">
          <GlassDock className="relative z-30 w-full max-w-[1160px] max-sm:gap-1 max-sm:px-1.5 max-sm:[&>button]:px-1.5 max-sm:[&>button]:text-[11px]">
            {multiple && <GlassDockItem className="stage-skip" disabled={!!pendingProjectId}
              aria-label={tx('上一首', 'Previous track')} title={tx('上一首', 'Previous track')}
              onClick={() => transport.step(-1)}><SkipBack className="size-4" /></GlassDockItem>}
            <GlassDockItem accent disabled={!ready && !playing} onClick={handleTogglePlay} aria-pressed={playing}>
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{playing ? tx('暂停', 'Pause') : tx('播放', 'Play')}</span>
            </GlassDockItem>
            {multiple && <GlassDockItem className="stage-skip" disabled={!!pendingProjectId}
              aria-label={tx('下一首', 'Next track')} title={tx('下一首', 'Next track')}
              onClick={() => transport.step(1)}><SkipForward className="size-4" /></GlassDockItem>}

            <div className="hidden sm:block h-5 w-[1px] bg-white/[0.1]" />

            {/* Section quick jumps (horizontally scrollable for full 13-section songs) */}
            <div
              ref={sectionRail}
              className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pb-0.5"
            >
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

            {/* Unified Export Popover Trigger */}
            <div ref={exportPopoverRef} className="relative shrink-0">
              <GlassDockItem
                disabled={Boolean(pendingProjectId)}
                aria-label={tx('导出视频', 'Export')}
                aria-haspopup="menu"
                aria-expanded={exportMenuOpen}
                onClick={() => setExportMenuOpen((prev) => !prev)}
                className={cn(
                  'border font-semibold transition-all',
                  exportMenuOpen
                    ? 'border-[#E9BA73]/60 bg-[#E9BA73]/[0.18] text-white shadow-[0_0_16px_rgba(233,186,115,0.22)]'
                    : 'border-white/[0.16] bg-white/[0.08] text-white hover:border-[#E9BA73]/45 hover:bg-white/[0.14]',
                  pendingProjectId && 'opacity-50 cursor-not-allowed'
                )}
              >
                <Download className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                <span className="hidden sm:inline">{tx('导出视频', 'Export')}</span>
                <ChevronUp
                  className={cn(
                    'h-3.5 w-3.5 text-[#A4A4B4] transition-transform duration-200',
                    exportMenuOpen ? 'rotate-180 text-white' : ''
                  )}
                />
              </GlassDockItem>

              {exportMenuOpen && (
                <div
                  role="menu"
                  aria-label={tx('视频导出选项', 'Video export options')}
                  className="absolute bottom-full right-0 z-50 mb-2.5 w-[318px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-white/[0.14] bg-[#0B0B10]/98 p-2 backdrop-blur-2xl shadow-[0_24px_64px_-12px_rgba(0,0,0,0.95),inset_0_1px_0_rgba(255,255,255,0.08)]"
                >
                  {/* Audio Track Status & Duration Summary */}
                  <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {hasOriginalAudio ? (
                        <Music className="h-3.5 w-3.5 shrink-0 text-[#5EEAD4]" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#E9BA73]" />
                      )}
                      <span className="truncate text-[11px] font-medium text-[#E8E8F0]">
                        {hasOriginalAudio
                          ? tx('原曲音频', 'Original Audio')
                          : tx('内置合成鼓', 'Synth Drums')}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono-num text-[10.5px] text-[#9494A3]">
                      {formattedDuration} · {project.score.meta.totalMeasures} {tx('小节', 'bars')}
                    </span>
                  </div>

                  {/* 3 Export Option Rows */}
                  <div className="space-y-1">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={Boolean(pendingProjectId)}
                      onClick={() => triggerExportAndClose('chorus_preview_10s')}
                      className="flex w-full items-start gap-2.5 rounded-xl border border-transparent px-2.5 py-2 text-left transition-all hover:border-white/[0.12] hover:bg-white/[0.06] disabled:opacity-45 cursor-pointer"
                    >
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#12121A]">
                        <Zap className="h-3.5 w-3.5" style={{ color: 'var(--accent-secondary)' }} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-white">
                            {previewExportLabel}
                          </span>
                          <span className="shrink-0 rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono-num text-[10.5px] text-[#C8C8D4]">
                            1080p60 · 10s
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#9494A3]">
                          {tx('快速验看高潮段落光效与节奏对齐', 'Quick lookdev check on highlight section')}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      disabled={Boolean(pendingProjectId)}
                      onClick={() => triggerExportAndClose('full_1080p60')}
                      className="flex w-full items-start gap-2.5 rounded-xl border border-transparent px-2.5 py-2 text-left transition-all hover:border-[#E9BA73]/30 hover:bg-[#E9BA73]/[0.08] disabled:opacity-45 cursor-pointer"
                    >
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#12121A]">
                        <Film className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-white">
                            {tx('导出 1080p60', 'Export 1080p60')}
                          </span>
                          <span className="shrink-0 rounded-md border border-[#E9BA73]/30 bg-[#E9BA73]/[0.1] px-1.5 py-0.5 font-mono-num text-[10.5px] text-[#F5D69E]">
                            1920×1080 · 60fps
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#9494A3]">
                          {tx('标准全高清完整成片，推荐日常发布', 'Full-length HD master for everyday sharing')}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      disabled={Boolean(pendingProjectId)}
                      onClick={() => triggerExportAndClose('full_4k60')}
                      className="flex w-full items-start gap-2.5 rounded-xl border border-transparent px-2.5 py-2 text-left transition-all hover:border-white/[0.12] hover:bg-white/[0.06] disabled:opacity-45 cursor-pointer"
                    >
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#12121A]">
                        <Clapperboard className="h-3.5 w-3.5 text-[#D8D8E6]" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-white">
                            {tx('导出 4K60 母带', 'Export 4K60 Master')}
                          </span>
                          <span className="shrink-0 rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono-num text-[10.5px] text-[#C8C8D4]">
                            3840×2160 · 60fps
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#9494A3]">
                          {tx('超清影院级画质，渲染耗时较长', 'Ultra-HD archival quality, longer render time')}
                        </div>
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </GlassDock>
        </div>
      </div>

      {/* Collapsible 356px Right Inspector Panel with Segmented Tabs */}
      {!theaterMode && inspectorOpen && (
        <aside className="max-lg:absolute max-lg:bg-[#09090D] max-w-full max-lg:right-0 max-lg:z-40 flex h-full w-[356px] shrink-0 flex-col border-l border-white/[0.08] bg-[#09090D]/95">
          {/* Inspector Header */}
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3">
            <h2 className="flex shrink-0 items-center gap-2 text-xs font-semibold text-white">
              <Clapperboard className="h-4 w-4" style={{ color: 'var(--accent)' }} />
              {tx('舞台设置', 'Stage settings')}
            </h2>
            <span className="ml-auto truncate text-right text-xs text-[#B8B8C4]">
              {themeName(activeTheme, locale)}
            </span>
            <button
              type="button"
              aria-label={tx('关闭舞台设置', 'Close stage settings')}
              onClick={() => setInspectorOpen(false)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 text-white transition-colors hover:border-white/30 hover:bg-white/[0.08] cursor-pointer lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Segmented Tab Bar */}
          <div className="shrink-0 border-b border-white/[0.07] px-3 py-2.5">
            <div
              role="tablist"
              aria-label={tx('舞台设置分区', 'Stage inspector tabs')}
              className={cn(
                'grid gap-1 rounded-xl border border-white/[0.08] bg-[#060609] p-1',
                usesScenePass ? 'grid-cols-2' : 'grid-cols-3'
              )}
            >
              {inspectorTabs.map((tab) => {
                const active = effectiveTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setInspectorTab(tab.id)}
                    className={cn(
                      'flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-all cursor-pointer',
                      active
                        ? 'border border-white/[0.14] bg-white/[0.11] text-white shadow-[0_2px_10px_rgba(0,0,0,0.45)]'
                        : 'border border-transparent text-[#9494A3] hover:bg-white/[0.04] hover:text-white'
                    )}
                  >
                    <span className={active ? 'text-[#E9BA73]' : 'text-current'}>{tab.icon}</span>
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tab Panel Scroll Body */}
          <div role="tabpanel" className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
            {/* ==================== TAB 1: SCENE ==================== */}
            {effectiveTab === 'scene' && (
              <>
                {/* Stage Quality */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#C8C8D4]">
                    {tx('监看画质', 'Stage quality')}
                  </span>
                  <div className="flex gap-1" role="group" aria-label={tx('监看画质', 'Stage quality')}>
                    {(['preview', 'production'] as const).map((choice) => (
                      <button
                        key={choice}
                        type="button"
                        aria-pressed={qualityMode === choice}
                        onClick={() => setQualityMode(choice)}
                        className="cursor-pointer rounded-lg border border-white/10 bg-[#0C0C10] px-3 py-1.5 text-[11px] font-medium text-[#A4A4B4] transition-all hover:border-white/25 hover:text-white aria-pressed:border-white/25 aria-pressed:bg-white/15 aria-pressed:text-white"
                      >
                        {choice === 'preview' ? tx('流畅', 'Draft') : tx('原生 1080p', 'Native 1080p')}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Lion Battle Style */}
                {isLionBattleHud && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#C8C8D4]">
                      {tx('战场风格', 'Battle style')}
                    </span>
                    <div className="flex gap-1" role="group" aria-label={tx('战场风格', 'Battle style')}>
                      {(['hd2d', 'classic'] as const).map((choice) => (
                        <button
                          key={choice}
                          type="button"
                          aria-pressed={(scene3d.lionStyle ?? 'hd2d') === choice}
                          onClick={() => patchScene3D((s) => ({ ...s, lionStyle: choice }))}
                          className="cursor-pointer rounded-lg border border-white/10 bg-[#0C0C10] px-3 py-1.5 text-[11px] font-medium text-[#A4A4B4] transition-all hover:border-white/25 hover:text-white aria-pressed:border-[#e9ba73]/45 aria-pressed:bg-[#e9ba73]/15 aria-pressed:text-[#ffe4ac]"
                        >
                          {choice === 'hd2d' ? tx('HD-2D 冲锋', 'HD-2D Charge') : tx('经典 3D', 'Classic 3D')}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {isZanarkand && (
                  <fieldset className="space-y-2 rounded-xl border border-white/[0.08] bg-[#0C0C10] p-3">
                    <legend className="px-1 text-xs text-[#B5E9FF]">{tx('广场大屏', 'Plaza screens')}</legend>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([0, 1, 2] as const).map(id => (
                        <button type="button" key={id}
                          aria-pressed={(scene3d.tideglassProgramme ?? 0) === id}
                          onClick={() => patchScene3D(s => ({ ...s, tideglassProgramme: id }))}
                          className="rounded-lg border border-white/10 py-1.5 text-xs text-[#BBBCCC] aria-pressed:border-cyan-200/50 aria-pressed:bg-cyan-200/10 aria-pressed:text-cyan-100">
                          {[tx('自动轮播','Cycle'), tx('人物','Heroes'), tx('召唤兽','Aeons')][id]}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}

                {/* ZOE2 Background Motion */}
                {isZoe2 && (
                  <fieldset className="space-y-2 rounded-xl border border-white/[0.08] bg-[#0C0C10] p-3">
                    <legend className="sr-only">{tx('背景动态', 'Background motion')}</legend>
                    <div aria-hidden className="flex items-center gap-1.5 text-xs font-medium text-[#D6D6E0]">
                      <Sun className="h-3.5 w-3.5 text-[#F5B365]" />
                      {tx('背景动态', 'Background motion')}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {ZOE2_MOTION_OPTIONS.map(({ id, labelZh, labelEn }) => (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={(scene3d.zoe2Motion ?? 'music') === id}
                          className="cursor-pointer rounded-lg border border-white/[0.09] bg-[#08080C] px-1.5 py-2 text-[11px] font-medium text-[#B7B7C4] transition-all hover:border-white/25 hover:text-white aria-pressed:border-[#F5AC56]/55 aria-pressed:bg-[#F5AC56]/15 aria-pressed:text-[#FFCA87]"
                          onClick={() => patchScene3D((s) => ({ ...s, zoe2Motion: id }))}
                        >
                          {tx(labelZh, labelEn)}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] leading-relaxed text-[#9494A3]">
                      {(scene3d.zoe2Motion ?? 'music') === 'music'
                        ? tx('机甲随鼓点亮起，副歌时光束和火星增强。', 'Drums light the armor. Rays and sparks swell in the chorus.')
                        : (scene3d.zoe2Motion ?? 'music') === 'ambient'
                          ? tx('光束、云雾和余烬缓慢流动，独立于节拍。', 'Light, haze and embers drift independently of the beat.')
                          : tx('保留轻微呼吸、缆线摆动和机甲光纹。', 'Gentle breathing, cable sway and glowing armor seams.')}
                    </p>
                  </fieldset>
                )}

                {/* Summer Edition Camera & Sections Mode */}
                {summer && (
                  <section className="space-y-2 rounded-xl border border-[#e9ba73]/25 bg-[#e9ba73]/[0.06] p-3">
                    <h3 className="text-xs font-medium text-[#f4d3a3]">
                      {tx('镜头与乐段', 'Camera and sections')}
                    </h3>
                    <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={tx('镜头与乐段', 'Camera and sections')}>
                      {(['music', 'orbit', 'manual'] as const).map((choice, i) => (
                        <button
                          key={choice}
                          type="button"
                          aria-pressed={!fixed && mode === choice}
                          className="cursor-pointer rounded-lg border border-white/10 bg-[#0A0A0F]/80 p-2 text-[11px] font-medium text-[#C8C8D4] transition-all hover:border-[#e9ba73]/40 hover:text-white aria-pressed:border-[#e9ba73] aria-pressed:bg-[#e9ba73] aria-pressed:text-black"
                          onClick={() =>
                            patchScene3D((s) => ({
                              ...s,
                              verificationCamera: 'game_orbit',
                              cameraMode: choice,
                            }))
                          }
                        >
                          {[tx('音乐分镜', 'Music'), tx('连续运镜', 'Drift'), tx('手动机位', 'Manual')][i]}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] leading-relaxed text-[#B6B1A8]">
                      {fixed
                        ? tx('正在查看固定机位。选择上方模式即可恢复运镜。', 'Fixed view. Select a mode above to resume.')
                        : manual
                          ? tx('在下方相机设置中调整方向和视野。', 'Set the angle and field of view below.')
                          : mode === 'music' && project.score.sections.length
                            ? tx('按校准拍点切换机位，鼓谱保持稳定。', 'Cut on calibrated beats while keeping the score stable.')
                            : tx('镜头连续移动，速度可在下方调整。', 'Continuous camera movement. Adjust speed below.')}
                    </p>
                  </section>
                )}

                {/* Unified Camera Angle Selector */}
                <section className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#0C0C10] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium tracking-[0.06em] text-[#C8C8D4]">
                      <Camera className="h-3.5 w-3.5 text-[#E9BA73]" />
                      {tx('检视机位', 'CAMERA ANGLE')}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {fixed && (
                        <button
                          type="button"
                          onClick={() =>
                            patchScene3D((s) => ({ ...s, verificationCamera: 'game_orbit' }))
                          }
                          className="cursor-pointer rounded-md border border-white/[0.12] bg-white/[0.05] px-2 py-0.5 text-[10.5px] font-mono-num text-[#D4D4E0] transition-colors hover:border-white/30 hover:bg-white/[0.1] hover:text-white"
                        >
                          {tx('恢复运镜', 'Resume')}
                        </button>
                      )}
                      {activeCameraOption && (
                        <span className="text-[10.5px] font-mono-num text-[#E9BA73]">
                          {locale === 'en' ? activeCameraOption.labelEn : activeCameraOption.labelZh}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 [&>button:first-child]:col-span-2">
                    {cameraAngleOptions.map((cam) => {
                      const active = verificationCamera === cam.id;
                      return (
                        <button
                          key={cam.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            patchScene3D((s) => ({ ...s, verificationCamera: cam.id }))
                          }
                          className={cn(
                            'flex items-center justify-between rounded-lg border px-2.5 py-2 text-left transition-all cursor-pointer',
                            active
                              ? 'border-[#E9BA73]/55 bg-[#E9BA73]/[0.13] text-white shadow-[0_0_12px_rgba(233,186,115,0.12)]'
                              : 'border-white/[0.08] bg-[#08080C] text-[#A4A4B4] hover:border-white/[0.2] hover:bg-white/[0.04] hover:text-white'
                          )}
                        >
                          <span className="truncate text-[11px] font-medium leading-tight">
                            {locale === 'en' ? cam.labelEn : cam.labelZh}
                          </span>
                          <span
                            className={cn(
                              'ml-2 h-1.5 w-1.5 shrink-0 rounded-full transition-colors',
                              active ? 'bg-[#E9BA73]' : 'bg-white/[0.16]'
                            )}
                          />
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Manual Camera Presets & Pose Controls */}
                {manual && (
                  <section className="space-y-3 border-t border-white/[0.07] pt-4">
                    <div className="text-[11px] font-medium tracking-[0.06em] text-[#B4B4C2]">
                      {tx('手动机位微调', 'MANUAL CAMERA POSE')}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {CAMERA_PRESETS.map((cp) => {
                        const isSelected = scene3d.camera3d.preset === cp.id;
                        return (
                          <button
                            key={cp.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() =>
                              patchScene3D((s) => ({
                                ...s,
                                camera3d: { ...s.camera3d, ...cp.patch },
                              }))
                            }
                            className={cn(
                              'flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer',
                              isSelected
                                ? 'border-white/30 bg-white/[0.1] text-white'
                                : 'border-white/[0.08] bg-[#0C0C12] text-[#A4A4B4] hover:border-white/[0.2] hover:text-white'
                            )}
                          >
                            <span className="text-[11px] font-medium leading-tight">
                              {locale === 'en' ? cp.labelEn : cp.labelZh}
                            </span>
                            <span className="mt-0.5 text-[11px] text-[#9494A3]">
                              {locale === 'en' ? cp.descEn : cp.descZh}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <ElasticSlider
                      label={tx('机位俯仰倾角', 'Camera Pitch')}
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
                      label={tx('水平斜角偏移', 'Camera Yaw')}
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
                      label={tx('视野范围', 'Field of view')}
                      min={5.5}
                      max={9.6}
                      step={0.1}
                      value={scene3d.camera3d.distance}
                      onChange={(distance) =>
                        patchScene3D((s) => ({ ...s, camera3d: { ...s.camera3d, distance } }))
                      }
                    />
                  </section>
                )}

                {/* Drift Speed & Lighting Exposure */}
                <section className="space-y-3 border-t border-white/[0.07] pt-4">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.06em] text-[#B4B4C2]">
                    <Sun className="h-3.5 w-3.5 text-[#E8C58E]" />
                    <span>{tx('运镜与采光', 'CAMERA MOTION & LIGHTING')}</span>
                  </div>

                  {!manual && !fixed && (
                    <ElasticSlider
                      label={
                        usesScenePass
                          ? tx('游移速度', 'Drift speed')
                          : summer && mode === 'music'
                            ? tx('镜头移动幅度', 'Shot travel')
                            : tx('运镜速度', 'Camera speed')
                      }
                      value={scene3d.camera3d.orbitSpeed ?? 1.0}
                      min={0}
                      max={summer && mode === 'music' ? 1.45 : 2.5}
                      step={0.05}
                      precision={2}
                      unit="x"
                      onChange={(v) =>
                        patchScene3D((s) => ({ ...s, camera3d: { ...s.camera3d, orbitSpeed: v } }))
                      }
                    />
                  )}

                  <ElasticSlider
                    label={
                      isZanarkand ? tx('水庭曝光', 'Plaza exposure')
                    : isLodoss ? tx('云海曝光', 'Cloud sea exposure')
                        : isZoe2 ? tx('橙光对峙曝光', 'Standoff exposure')
                        : isLion
                          ? tx('林间曝光', 'Forest exposure')
                          : isKonoha
                            ? tx('木叶村曝光', 'Village exposure')
                            : isDmc
                              ? tx('事务所曝光', 'Office exposure')
                              : isChamploo
                                ? tx('夕照曝光', 'Sunset exposure')
                                : isRyu
                                  ? tx('神社场景曝光', 'Shrine exposure')
                                  : isEclipse
                                    ? tx('黑日场景曝光', 'Eclipse exposure')
                                    : isKamakura
                                      ? tx('海滨采光曝光', 'Scene Exposure')
                                      : tx('球馆采光曝光', 'Gym Exposure')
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

                  {!usesScenePass && (
                    <>
                      <ElasticSlider
                        label={tx('烘焙光照强度', 'Baked Lightmap Intensity')}
                        value={scene3d.lightmapIntensity ?? 1.0}
                        min={0}
                        max={2.0}
                        step={0.05}
                        precision={2}
                        unit="x"
                        onChange={(v) => patchScene3D((s) => ({ ...s, lightmapIntensity: v }))}
                      />

                      {/* Tone Mapping Switcher (AgX / ACES) */}
                      <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#0C0C12] px-3 py-2">
                        <div className="flex items-center gap-1.5 text-xs text-[#C8C8D4]">
                          <Sun className="h-3.5 w-3.5 text-[#E8C58E]" />
                          <span>{tx('色调映射', 'Tone Mapping')}</span>
                        </div>
                        <div
                          role="group"
                          aria-label={tx('色调映射', 'Tone Mapping')}
                          className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#060609] p-0.5"
                        >
                          {(['agx', 'aces'] as ToneMappingMode[]).map((tm) => {
                            const active = (scene3d.toneMapping ?? 'agx') === tm;
                            return (
                              <button
                                key={tm}
                                type="button"
                                aria-pressed={active}
                                onClick={() => patchScene3D((s) => ({ ...s, toneMapping: tm }))}
                                className={cn(
                                  'rounded-md px-2.5 py-1 text-[10.5px] font-mono-num uppercase tracking-wider transition-all cursor-pointer',
                                  active
                                    ? 'bg-white/[0.15] text-white'
                                    : 'text-[#9494A3] hover:bg-white/[0.05] hover:text-white'
                                )}
                              >
                                {tm === 'agx' ? 'AgX' : 'ACES'}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}
                </section>

                {/* Custom GLB Upload (for user-created themes only) */}
                {!usesScenePass && !PRESET_THEMES.some((t) => t.id === activeTheme.id) && (
                  <section className="space-y-2.5 border-t border-white/[0.07] pt-4">
                    <div className="flex items-center gap-1.5 text-xs text-[#C8C8D4]">
                      <Box
                        className="h-3.5 w-3.5"
                        style={{ color: activeTheme.palette.accentPrimary }}
                      />
                      <span className="truncate">{scene3d.arenaLabel}</span>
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
                        : tx('导入自定义 .GLB 动漫场景', 'Upload Custom Blender / .GLB Scene')}
                    </SpecularButton>
                    {glbFailed && (
                      <p role="alert" className="text-xs text-amber-200">
                        {tx('导入失败，已保留原场景模型。', 'Upload failed. The original model is unchanged.')}
                      </p>
                    )}
                  </section>
                )}
              </>
            )}

            {/* ==================== TAB 2: SCORE ==================== */}
            {effectiveTab === 'score' && (
              <>
                {/* Note speed for supported scenes */}
                {canAdjustNoteSpeed && (
                  <div className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#0C0C10] p-3">
                    <ElasticSlider
                      compact
                      className="min-w-0 flex-1"
                      label={tx('音符移速', 'Note speed')}
                      value={Math.round(scrollRate * 100)}
                      min={MIN_NOTE_SCROLL_RATE * 100}
                      max={100}
                      unit="%"
                      onChange={(value) =>
                        patchRhythmTheme((r) => ({ ...r, noteScrollRate: value / 100 }))
                      }
                    />
                    <button
                      type="button"
                      aria-pressed={rhythmTheme.noteScrollRate == null}
                      title={tx(
                        '按曲速自动调整音符移动，音乐速度不变',
                        'Match note travel to the tempo without changing audio speed'
                      )}
                      className="cursor-pointer rounded-lg border border-white/10 bg-[#08080C] px-3 py-1.5 text-[11px] font-medium text-[#A4A4B4] transition-all hover:border-white/25 hover:text-white aria-pressed:border-white/25 aria-pressed:bg-white/15 aria-pressed:text-white"
                      onClick={() => patchRhythmTheme((r) => ({ ...r, noteScrollRate: undefined }))}
                    >
                      {tx('自动', 'Auto')}
                    </button>
                  </div>
                )}

                {/* Rhythm Flow Visual Presets & Sliders */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.06em] text-[#B4B4C2]">
                      <Activity className="h-3.5 w-3.5" style={{ color: rhythmTheme.accentColor }} />
                      <span>{tx('动漫流光预设', 'RHYTHM FLOW PRESETS')}</span>
                    </div>
                    <span className="rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-[10.5px] font-mono-num text-[#E9BA73]">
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
                          aria-pressed={active}
                          onClick={() =>
                            patchRhythmTheme((r) => applyRhythmPreset(r, presetBtn.id))
                          }
                          className={cn(
                            'flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer',
                            active
                              ? 'border-[#E9BA73]/60 bg-[#E9BA73]/[0.14] text-white shadow-[0_0_14px_rgba(233,186,115,0.16)]'
                              : 'border-white/[0.08] bg-[#0C0C12] text-[#A4A4B4] hover:border-white/[0.2] hover:bg-white/[0.04] hover:text-white'
                          )}
                        >
                          <span className="text-[11px] font-semibold leading-tight">
                            {locale === 'en' ? presetBtn.labelEn : presetBtn.labelZh}
                          </span>
                          <span className="mt-0.5 text-[11px] text-[#9494A3]">
                            {isZanarkand && presetBtn.id === 'CINEMATIC' ? tx('水蓝流光', 'Azure silk')
                              : isZoe2 && presetBtn.id === 'CINEMATIC'
                              ? tx('青绿色流光', 'Mint flow')
                              : (isRyu || isKonoha || isLion || isLodoss) && presetBtn.id === 'CINEMATIC'
                                ? tx('金色流光', 'Golden silk flow')
                                : locale === 'en'
                                  ? presetBtn.subEn
                                  : presetBtn.subZh}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <ElasticSlider
                    label={tx('轨道弯曲度', 'Lane Curvature')}
                    value={rhythmTheme.laneCurvature}
                    min={0}
                    max={1.8}
                    step={0.05}
                    precision={2}
                    unit="x"
                    onChange={(v) => patchRhythmTheme((r) => ({ ...r, laneCurvature: v }))}
                  />

                  <ElasticSlider
                    label={tx('丝绸光带浓度', 'Ribbon Opacity')}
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
                    label={tx('音符边缘光', 'Note Rim Light')}
                    value={rhythmTheme.noteRimIntensity}
                    min={0.2}
                    max={2.2}
                    step={0.05}
                    precision={2}
                    unit="x"
                    onChange={(v) => patchRhythmTheme((r) => ({ ...r, noteRimIntensity: v }))}
                  />

                  <ElasticSlider
                    label={
                      scene3d.noteStyle === 'vector'
                        ? tx('飞翼弹拖尾长度', 'Bolt trail')
                        : scene3d.noteStyle === 'shuriken'
                          ? tx('手里剑拖尾长度', 'Shuriken trail')
                          : scene3d.noteStyle === 'dual_katana'
                            ? tx('刀光长度', 'Blade wake')
                            : scene3d.noteStyle === 'hadoken'
                              ? tx('波动拳焰尾长度', 'Hadoken Flame Length')
                              : tx('拖尾长度', 'Trail Length')
                    }
                    value={rhythmTheme.trailLength}
                    min={0}
                    max={2.0}
                    step={0.05}
                    precision={2}
                    unit={tx('拍', ' beats')}
                    onChange={(v) => patchRhythmTheme((r) => ({ ...r, trailLength: v }))}
                  />

                  {/* Toggle for Cymbal Markers */}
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
                      'flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer',
                      rhythmTheme.showTacticalMarkers
                        ? 'border-[#E9BA73]/40 bg-[#E9BA73]/[0.09] text-white hover:border-[#E9BA73]/60'
                        : 'border-white/[0.08] bg-[#0C0C12] text-[#B4B4C2] hover:border-white/[0.2] hover:text-white'
                    )}
                  >
                    <div className="min-w-0 pr-3">
                      <div className="text-xs font-medium">
                        {tx('顶部镲片音符层', 'Show Cymbal Markers')}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#9494A3]">
                        {tx('按下方选择的样式显示镲片头像或线框符号', 'Show the selected character or wireframe markers')}
                      </div>
                    </div>
                    <span
                      className={cn(
                        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors',
                        rhythmTheme.showTacticalMarkers
                          ? 'border-[#FFF0CE]/40 bg-[#C85A2B]'
                          : 'border-white/[0.14] bg-[#181822]'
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

                {/* Compact Cymbal Icon Style Picker (2 Primary Cards + Collapsible Cross-IP Disclosure) */}
                <section className="space-y-2.5 border-t border-white/[0.07] pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium tracking-[0.06em] text-[#B4B4C2]">
                      {tx('镲片音符样式', 'CYMBAL ICON STYLE')}
                    </span>
                    <span className="truncate text-[10.5px] font-mono-num text-[#E9BA73]">
                      {activeHihatOption
                        ? locale === 'en'
                          ? activeHihatOption.labelEn
                          : activeHihatOption.labelZh
                        : ''}
                    </span>
                  </div>

                  {/* Primary 2 cards: Scene default chibi set + Tactical */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {primaryHihatOptions.map((opt) => {
                      const active = hihatStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => patchScene3D((s) => ({ ...s, hihatStyle: opt.id }))}
                          className={cn(
                            'flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer',
                            active
                              ? 'border-[#E9BA73]/55 bg-[#E9BA73]/[0.13] text-white shadow-[0_0_12px_rgba(233,186,115,0.12)]'
                              : 'border-white/[0.08] bg-[#0C0C12] text-[#A4A4B4] hover:border-white/[0.2] hover:bg-white/[0.04] hover:text-white'
                          )}
                        >
                          <span className="text-[11px] font-medium leading-tight">
                            {locale === 'en' ? opt.labelEn : opt.labelZh}
                          </span>
                          <span className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[#9494A3]">
                            {locale === 'en' ? opt.subEn : opt.subZh}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {hihatStyle === 'chibi_ff10' && <FF10CastLegend english={locale === 'en'} />}

                  {/* Collapsible Cross-IP Disclosure */}
                  <div className="rounded-xl border border-white/[0.08] bg-[#0C0C10]">
                    <button
                      type="button"
                      aria-expanded={crossIpOpen}
                      onClick={() => setCrossIpOpen((v) => !v)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-white/[0.04] cursor-pointer"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="text-[11px] font-medium text-[#C8C8D4]">
                          {tx('跨作品混搭', 'Cross-IP Sets')}
                        </span>
                        {activeCrossIpOption ? (
                          <span className="truncate rounded-md border border-[#E9BA73]/40 bg-[#E9BA73]/[0.14] px-1.5 py-0.5 text-[10.5px] font-medium text-[#F5D69E]">
                            {locale === 'en'
                              ? activeCrossIpOption.labelEn
                              : activeCrossIpOption.labelZh}
                          </span>
                        ) : (
                          <span className="rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono-num text-[10.5px] text-[#9494A3]">
                            {crossIpHihatOptions.length}
                          </span>
                        )}
                      </div>
                      <ChevronDown
                        className={cn(
                          'h-3.5 w-3.5 shrink-0 text-[#9494A3] transition-transform duration-200',
                          crossIpOpen ? 'rotate-180 text-[#E9BA73]' : ''
                        )}
                      />
                    </button>

                    {crossIpOpen && (
                      <div className="grid grid-cols-2 gap-1.5 border-t border-white/[0.06] p-2">
                        {crossIpHihatOptions.map((opt) => {
                          const active = hihatStyle === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => patchScene3D((s) => ({ ...s, hihatStyle: opt.id }))}
                              className={cn(
                                'flex flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-all cursor-pointer',
                                active
                                  ? 'border-[#E9BA73]/55 bg-[#E9BA73]/[0.13] text-white'
                                  : 'border-white/[0.07] bg-[#08080C] text-[#A4A4B4] hover:border-white/[0.2] hover:bg-white/[0.04] hover:text-white'
                              )}
                            >
                              <span className="text-[11px] font-medium leading-tight">
                                {locale === 'en' ? opt.labelEn : opt.labelZh}
                              </span>
                              <span className="mt-0.5 line-clamp-1 text-[11px] text-[#9494A3]">
                                {locale === 'en' ? opt.subEn : opt.subZh}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>

                {/* 3D Notehead Style & Glow Color Pickers */}
                <section className="space-y-3 border-t border-white/[0.07] pt-4">
                  <div className="text-[11px] font-medium tracking-[0.06em] text-[#B4B4C2]">
                    {tx('统一主题 3D 音符', 'UNIFIED 3D NOTEHEAD')}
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
                              noteModelUrl:
                                st.id === 'basketball' ? '/models/basketball_note.glb' : undefined,
                            }))
                          }
                          className={cn(
                            'flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer',
                            active
                              ? 'border-white/30 bg-white/[0.1] text-white'
                              : 'border-white/[0.08] bg-[#0C0C12] text-[#A4A4B4] hover:border-white/[0.2] hover:bg-white/[0.04] hover:text-white'
                          )}
                        >
                          <span className="flex items-center gap-1 text-[11px] font-medium">
                            {st.id === 'devil_arms' && (
                              <span
                                className="h-5 w-9 shrink-0"
                                style={{
                                  background: 'url(' + studioUrl('/sprites/dmc-arsenal.png') + ') left top / 300% 300%',
                                }}
                              />
                            )}
                            {st.id === 'vector' && (
                              <img src={studioUrl('/previews/vector.svg')} alt="" className="h-5 w-8 shrink-0" />
                            )}
                            {st.id === 'shuriken' && (
                              <img src={studioUrl('/previews/shuriken.svg')} alt="" className="h-5 w-8 shrink-0" />
                            )}
                            {st.id === 'aeon_heads' && (
                              <svg aria-hidden className="h-5 w-10 shrink-0" viewBox="0 0 1536 512" overflow="hidden">
                                <image href={studioUrl(AEON_SHEET)} width="1536" height="1024" />
                              </svg>
                            )}
                            {st.id === 'lodoss_dragons' && (
                              <img src={studioUrl(LODOSS_DRAGON_SHEET)} alt="" className="h-5 w-8 shrink-0 object-contain" />
                            )}
                            {st.id === 'heraldry' && (
                              <img src={studioUrl('/previews/heraldry.svg')} alt="" className="h-5 w-8 shrink-0" />
                            )}
                            {st.id === 'dual_katana' && (
                              <img src={studioUrl('/previews/katana.svg')} alt="" className="h-4 w-8 shrink-0" />
                            )}
                            {st.id === 'hadoken' && (
                              <img
                                src={studioUrl('/previews/hadoken.png')}
                                alt=""
                                className="h-4 w-8 shrink-0 object-contain"
                              />
                            )}
                            <span>{locale === 'en' ? st.labelEn : st.labelZh}</span>
                          </span>
                          <span className="mt-0.5 text-[11px] leading-snug text-[#9494A3]">
                            {locale === 'en' ? st.subEn : st.subZh}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {isZanarkand && scene3d.noteStyle === 'aeon_heads' && (
                    <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/30 px-1 py-2 text-center text-[10px]">
                      {AEONS.map(face => <div key={face.column}>
                        <svg aria-hidden className="mx-auto mb-1 h-11 w-11" viewBox={face.column*512 + ' 0 512 512'} overflow="hidden">
                          <image href={studioUrl(AEON_SHEET)} width="1536" height="1024" />
                        </svg>
                        <div style={{color: face.tint}}>{locale === 'en' ? face.en : face.name}</div>
                        <span className="text-[#B7BDC9]">{locale === 'en' ? face.partEn : face.part}</span>
                      </div>)}
                    </div>
                  )}

                  {isLodoss && scene3d.noteStyle === 'lodoss_dragons' && (
                    <div className="grid grid-cols-5 gap-1 rounded-xl bg-black/30 px-1 py-2 text-center text-[10px]">
                      {LODOSS_DRAGONS.map(({piece, name, en, title, crop}) => {
                        const drum = DRUM_PIECE_MAP[piece];
                        const label = locale === 'en' ? en : name;
                        return <div key={piece} title={locale === 'en' ? en + ' · ' + drum.label : title + ' · ' + name}>
                          <svg aria-hidden className="mx-auto mb-1 h-9 w-9" viewBox={crop.join(' ')} overflow="hidden">
                            <image href={studioUrl(LODOSS_DRAGON_SHEET)} width="1536" height="1024" />
                          </svg>
                          <div className="text-[#FFE7B9]">{label}</div>
                          <span className="text-[#AAA5B8]">{locale === 'en' ? drum.shortLabel : drum.labelZh}</span>
                        </div>;
                      })}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/[0.08] bg-[#0C0C12] px-2.5 py-2 text-[11px] text-[#C8C8D4] transition-colors hover:border-white/[0.2]">
                      <span>
                        {tx(
                          isRyu || isDmc || isChamploo || isZoe2 || isKonoha || isLion || isLodoss || isZanarkand
                            ? '击打光色'
                            : '击打熔金光色',
                          'Hit Glow'
                        )}
                      </span>
                      <input
                        type="color"
                        value={scene3d.noteMaterial.hitEmissiveColor}
                        onChange={(e) =>
                          patchScene3D((s) => ({
                            ...s,
                            rhythmTheme: { ...rhythmTheme, hitColor: e.target.value },
                            noteMaterial: { ...s.noteMaterial, hitEmissiveColor: e.target.value },
                          }))
                        }
                        className="h-5 w-7 cursor-pointer border-0 bg-transparent"
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/[0.08] bg-[#0C0C12] px-2.5 py-2 text-[11px] text-[#C8C8D4] transition-colors hover:border-white/[0.2]">
                      <span>{tx('镲片金属光色', 'Cymbal Glow')}</span>
                      <input
                        type="color"
                        value={scene3d.noteMaterial.cymbalHitColor}
                        onChange={(e) =>
                          patchScene3D((s) => ({
                            ...s,
                            rhythmTheme: { ...rhythmTheme, cymbalGlow: e.target.value },
                            noteMaterial: { ...s.noteMaterial, cymbalHitColor: e.target.value },
                          }))
                        }
                        className="h-5 w-7 cursor-pointer border-0 bg-transparent"
                      />
                    </label>
                  </div>
                </section>

                {/* Light Arcs / Selective Bloom / Staff Shading */}
                {!scene3d.environmentPreviewMode && (
                  <section className="space-y-3 border-t border-white/[0.07] pt-4">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.06em] text-[#B4B4C2]">
                      <Sparkles
                        className="h-3.5 w-3.5"
                        style={{ color: activeTheme.palette.accentPrimary }}
                      />
                      <span>{tx('演奏光效与谱面底色', 'PERFORMANCE GLOW & STAFF')}</span>
                    </div>

                    <ElasticSlider
                      label={tx('音符跃迁光弧辉光', 'Light Arc Glow')}
                      value={scene3d.camera3d.arcGlowIntensity}
                      min={0}
                      max={2.0}
                      step={0.05}
                      precision={2}
                      unit="x"
                      onChange={(v) =>
                        patchScene3D((s) => ({
                          ...s,
                          rhythmTheme: { ...rhythmTheme, arcGain: v },
                          camera3d: { ...s.camera3d, arcGlowIntensity: v },
                        }))
                      }
                    />

                    <ElasticSlider
                      label={tx('选择性辉光', 'Selective Bloom')}
                      value={rhythmTheme.bloomIntensity}
                      min={0}
                      max={1.4}
                      step={0.05}
                      precision={2}
                      unit="x"
                      onChange={(v) => patchRhythmTheme((r) => ({ ...r, bloomIntensity: v }))}
                    />

                    {summer && (
                      <ElasticSlider
                        label={tx('谱面下方底色', 'Staff shading')}
                        value={Math.round(scene3d.scoreSurface.glassOpacity * 100)}
                        min={0}
                        max={100}
                        step={1}
                        unit="%"
                        onChange={(v) =>
                          patchScene3D((s) => ({
                            ...s,
                            scoreSurface: { ...s.scoreSurface, glassOpacity: v / 100 },
                          }))
                        }
                      />
                    )}
                  </section>
                )}
              </>
            )}

            {/* ==================== TAB 3: STYLE (Anime NPR) ==================== */}
            {effectiveTab === 'style' && !usesScenePass && (
              <AnimeStylePanel
                animeStyle={animeStyle}
                defaultAnimeStyle={defaultAnimeStyle}
                sceneId={sceneId}
                onChangeAnimeStyle={patchAnimeStyle}
                onResetAnimeStyle={resetAnimeStyle}
              />
            )}
          </div>
        </aside>
      )}
    </div>
  );
};
