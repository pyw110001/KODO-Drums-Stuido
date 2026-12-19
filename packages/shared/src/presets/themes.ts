import type {
  Scene3DConfig,
  Scene3DId,
  ThemePackageJSON,
  VerificationCameraOption,
} from '../types.js';
import { DEFAULT_ANIME_STYLE, KAMAKURA_ANIME_STYLE, getResolvedAnimeStyle } from './animeStyle.js';
import { SLAM_DUNK_GOLDEN_FLOW } from './rhythmThemes.js';

export const SCENE_CAMERA_OPTIONS: Record<Scene3DId, VerificationCameraOption[]> = {
  shohoku_gym: [
    { id: 'game_orbit', labelZh: '运镜模式', labelEn: 'Orbit' },
    { id: 'cam01_balcony', labelZh: '二层看台', labelEn: 'Balcony' },
    { id: 'cam02_courtside', labelZh: '场边平视', labelEn: 'Courtside' },
    { id: 'cam03_baseline', labelZh: '篮下仰视', labelEn: 'Baseline' },
  ],
  kamakura_crossing: [
    { id: 'game_orbit', labelZh: '演奏视角', labelEn: 'Game Orbit' },
    { id: 'cam01_balcony', labelZh: '坡道全景', labelEn: 'Slope Wide' },
    { id: 'cam02_courtside', labelZh: '道口正中', labelEn: 'Crossing Center' },
    { id: 'cam03_baseline', labelZh: '信号灯特写', labelEn: 'Signal Closeup' },
  ],
};

export function resolveScene3DId(
  themeOrScene?: ThemePackageJSON | Scene3DConfig | null
): Scene3DId {
  if (!themeOrScene) return 'shohoku_gym';
  const scene3d =
    'scene3d' in themeOrScene
      ? (themeOrScene as ThemePackageJSON).scene3d
      : (themeOrScene as Scene3DConfig);
  if (scene3d?.sceneId) return scene3d.sceneId;
  const url = (scene3d?.arenaModelUrl || '').toLowerCase();
  if (url.includes('kamakura')) return 'kamakura_crossing';
  if ('id' in themeOrScene && (themeOrScene as ThemePackageJSON).id === 'slam-dunk-kamakura') {
    return 'kamakura_crossing';
  }
  return 'shohoku_gym';
}

export function getVerificationCameraOptions(sceneId?: Scene3DId): VerificationCameraOption[] {
  return SCENE_CAMERA_OPTIONS[sceneId ?? 'shohoku_gym'] ?? SCENE_CAMERA_OPTIONS.shohoku_gym;
}

export const DEFAULT_SCENE_3D: Scene3DConfig = {
  enabled: true,
  sceneId: 'shohoku_gym',
  environmentPreviewMode: false,
  verificationCamera: 'game_orbit',
  lightmapUrl: '/models/shohoku_lightmap.png',
  lightmapIntensity: 1.22,
  nprEdgeOpacity: 0.18,
  toneMapping: 'agx',
  arenaModelUrl: '/models/shohoku_gym.glb',
  arenaLabel: '湘北高中篮球馆 · Shohoku Gym (Blender GLB)',
  noteStyle: 'basketball',
  noteModelUrl: '/models/basketball_note.glb',
  noteMaterial: {
    restColor: '#F2A365',
    restMetalness: 0.14,
    restRoughness: 0.30,
    hitEmissiveColor: '#FF8C2B',
    hitEmissiveIntensity: 2.35,
    cymbalColor: '#E5DDD2',
    cymbalHitColor: '#FFE599',
  },
  scoreSurface: {
    glassOpacity: 0.80,
    glassRoughness: 0.38,
    tintColor: '#0A070B',
    staffLineColor: '#EAE0D5',
    stemColor: '#DDD4C8',
  },
  camera3d: {
    preset: 'diagonal_read',
    pitchDeg: 28,
    yawDeg: -26,
    distance: 7.8,
    dofAperture: 0.45,
    bloomStrength: 0.58,
    arcGlowIntensity: 1.2,
    gymExposure: 1.05,
    orbitSpeed: 1.0,
  },
  rhythmTheme: {
    ...SLAM_DUNK_GOLDEN_FLOW,
  },
  animeStyle: {
    ...DEFAULT_ANIME_STYLE,
    sunlightDirection: [...DEFAULT_ANIME_STYLE.sunlightDirection],
  },
  hihatStyle: 'chibi_shohoku',
};

export function getResolvedScene3D(theme: ThemePackageJSON): Scene3DConfig {
  const resolvedAnimeStyle = getResolvedAnimeStyle(theme);
  const resolvedSceneId = resolveScene3DId(theme);
  const isShohoku = resolvedSceneId === 'shohoku_gym' && theme.id === 'slam-dunk-shohoku';
  const isKamakura = resolvedSceneId === 'kamakura_crossing';
  const defaultHihatStyle = isKamakura
    ? 'chibi_kamakura'
    : isShohoku
      ? 'chibi_shohoku'
      : 'tactical';
  if (!theme.scene3d) {
    return {
      ...DEFAULT_SCENE_3D,
      sceneId: resolvedSceneId,
      hihatStyle: defaultHihatStyle,
      noteMaterial: {
        ...DEFAULT_SCENE_3D.noteMaterial,
        hitEmissiveColor: theme.palette.accentPrimary,
        cymbalHitColor: theme.palette.accentSecondary,
      },
      rhythmTheme: {
        ...SLAM_DUNK_GOLDEN_FLOW,
        ...theme.rhythmTheme,
      },
      animeStyle: resolvedAnimeStyle,
    };
  }
  return {
    ...DEFAULT_SCENE_3D,
    ...theme.scene3d,
    sceneId: resolvedSceneId,
    hihatStyle: theme.scene3d.hihatStyle ?? defaultHihatStyle,
    noteMaterial: {
      ...DEFAULT_SCENE_3D.noteMaterial,
      ...theme.scene3d.noteMaterial,
    },
    scoreSurface: {
      ...DEFAULT_SCENE_3D.scoreSurface,
      ...theme.scene3d.scoreSurface,
    },
    camera3d: {
      ...DEFAULT_SCENE_3D.camera3d,
      ...theme.scene3d.camera3d,
    },
    rhythmTheme: {
      ...SLAM_DUNK_GOLDEN_FLOW,
      ...theme.rhythmTheme,
      ...theme.scene3d.rhythmTheme,
    },
    animeStyle: resolvedAnimeStyle,
  };
}

export const PRESET_THEMES: ThemePackageJSON[] = [
  {
    id: 'slam-dunk-shohoku',
    name: '灌篮高手 · 湘北炽夏球馆 3D',
    sourceIp: '灌篮高手 / SLAM DUNK',
    description:
      'Blender 精建动漫风湘北高中篮球馆 + 暗调磨砂玻璃 3D 完整乐谱面；鼓件统一采用 PBR 质感篮球符头，击打瞬间物理点亮谱面并拉出电影级跃迁光弧。',
    tags: ['3D 篮球馆', '灌篮高手', 'PBR 篮球音符', '浅景深光弧'],
    scene3d: {
      ...DEFAULT_SCENE_3D,
      animeStyle: {
        ...DEFAULT_ANIME_STYLE,
        sunlightDirection: [...DEFAULT_ANIME_STYLE.sunlightDirection],
      },
      hihatStyle: 'chibi_shohoku',
    },
    palette: {
      bgBase: '#09060B',
      bgGradientTop: '#1A0B14',
      bgGradientBottom: '#2B1109',
      railCore: '#FFB347',
      railGlow: '#FF4D29',
      staffInk: '#FFF5EB',
      staffBackdrop: 'rgba(10, 7, 12, 0.72)',
      playheadLaser: '#FFE066',
      accentPrimary: '#FF4D29',
      accentSecondary: '#FFB703',
    },
    backdrop: {
      type: 'shader_procedural',
      scenePreset: 'shohoku_sunset',
      colorGradeFilter: 'contrast(1.08) saturate(1.18)',
      horizonGlowOpacity: 0.9,
    },
    rails: {
      waveAmplitudePx: 30,
      waveFrequency: 0.0085,
      glowBlurPx: 18,
      trailStyle: 'flame_ribbon',
      tiltAngleDeg: -4.5,
      lookAheadBeats: 8,
      lookBehindBeats: 4.5,
    },
    camera: {
      baseDriftIntensity: 0.65,
      kickZoomPunch: 0.048,
      crashShakePx: 14,
      chorusIntensityMultiplier: 1.55,
      speedLinesOnChorus: true,
    },
    particles: {
      density: 1.25,
      ambientStyle: 'embers',
    },
    pieceMotifs: {
      kick: {
        label: '炽热旋转篮球',
        // Basketball silhouette with curved seams (64x64)
        flyingSvgPath:
          'M32 6 A26 26 0 1 0 32 58 A26 26 0 1 0 32 6 Z M6 32 H58 M32 6 V58 M14 13 C23 23 23 41 14 51 M50 13 C41 23 41 41 50 51',
        primaryColor: '#FF4D29',
        glowColor: '#FF9E00',
        hitVfx: 'shockwave_ring',
        hitScale: 1.85,
        cameraImpulse: 0.9,
        rotationSpeed: 240,
      },
      snare: {
        label: '球鞋电光星芒',
        // Sharp 4-point explosive flash star
        flyingSvgPath:
          'M32 4 L39 24 L60 32 L39 40 L32 60 L25 40 L4 32 L25 24 Z',
        primaryColor: '#FFF7ED',
        glowColor: '#FFBE0B',
        hitVfx: 'spark_burst',
        hitScale: 1.45,
        cameraImpulse: 0.45,
        rotationSpeed: 90,
      },
      hihat: {
        label: '盛夏炽羽光刃',
        // Sleek aerodynamic wing / dart
        flyingSvgPath:
          'M8 36 C20 20 38 14 58 18 C46 28 38 38 30 48 C24 41 16 38 8 36 Z',
        primaryColor: '#FFE066',
        glowColor: '#FF8800',
        hitVfx: 'slash_streak',
        hitScale: 0.95,
        cameraImpulse: 0.1,
        rotationSpeed: 0,
      },
      crash: {
        label: '赤红彗星爆发',
        // Dynamic twin-tail shooting comet star
        flyingSvgPath:
          'M42 10 L47 24 L62 28 L48 35 L46 50 L36 39 L10 46 L28 30 L16 18 L34 23 Z',
        primaryColor: '#FF2A2A',
        glowColor: '#FFD166',
        hitVfx: 'ember_nova',
        hitScale: 2.35,
        cameraImpulse: 1.0,
        rotationSpeed: 120,
      },
      ride: {
        label: '海岸金芒菱晶',
        flyingSvgPath: 'M32 8 L54 32 L32 56 L10 32 Z M32 18 L44 32 L32 46 L20 32 Z',
        primaryColor: '#38BDF8',
        glowColor: '#FFE066',
        hitVfx: 'flare_bloom',
        hitScale: 1.15,
        cameraImpulse: 0.2,
        rotationSpeed: 60,
      },
      toms: {
        label: '燃火流光球链',
        // Flame teardrop orb
        flyingSvgPath:
          'M32 6 C42 18 52 26 52 38 A20 20 0 1 1 12 38 C12 26 22 18 32 6 Z',
        primaryColor: '#FB923C',
        glowColor: '#EF4444',
        hitVfx: 'spark_burst',
        hitScale: 1.35,
        cameraImpulse: 0.55,
        rotationSpeed: 180,
      },
    },
    hud: {
      fontFamily: 'Syne, Noto Sans SC, sans-serif',
      badgeStyle: 'jersey_tag',
      showSectionBanner: true,
      showBpmMeter: true,
    },
  },
  {
    id: 'slam-dunk-kamakura',
    name: '灌篮高手 · 镰仓高校前海滨道口 3D',
    sourceIp: '灌篮高手 / SLAM DUNK',
    description:
      'Blender 精建 90s 盛夏手绘动漫风镰仓高校前海滨道口：江之电 356 列车穿梭、红灯交替闪烁、道口栏杆自动起落、湘南海面波光粼粼与江之岛远景，搭配湘北五人 Q 版音符与流金谱面。',
    tags: ['镰仓高校前', '江之电 356', '湘南海景', '动态道口 3D'],
    scene3d: {
      ...DEFAULT_SCENE_3D,
      sceneId: 'kamakura_crossing',
      lightmapUrl: '/models/kamakura_lightmap.png',
      lightmapIntensity: 1.05,
      nprEdgeOpacity: 0.2,
      toneMapping: 'agx',
      arenaModelUrl: '/models/kamakura_crossing.glb',
      arenaLabel: '镰仓高校前 · 湘南海滨电铁道口 (Blender GLB)',
      noteStyle: 'basketball',
      noteModelUrl: '/models/basketball_note.glb',
      noteMaterial: {
        restColor: '#F59E56',
        restMetalness: 0.14,
        restRoughness: 0.28,
        hitEmissiveColor: '#FF5A36',
        hitEmissiveIntensity: 2.45,
        cymbalColor: '#F1F5F9',
        cymbalHitColor: '#FFE58F',
      },
      scoreSurface: {
        glassOpacity: 0.78,
        glassRoughness: 0.36,
        tintColor: '#0A1926',
        staffLineColor: '#FFF7E8',
        stemColor: '#E5EEF5',
      },
      camera3d: {
        ...DEFAULT_SCENE_3D.camera3d,
        preset: 'diagonal_read',
        pitchDeg: 24,
        yawDeg: -18,
        distance: 7.8,
        dofAperture: 0.35,
        bloomStrength: 0.56,
        arcGlowIntensity: 1.22,
        gymExposure: 1.0,
        orbitSpeed: 1.0,
      },
      rhythmTheme: {
        ...SLAM_DUNK_GOLDEN_FLOW,
        id: 'SLAM_DUNK_KAMAKURA_SUMMER',
        primaryColor: '#FFF6DC',
        accentColor: '#F2C166',
        haloColor: '#FF9F43',
        laneOpacity: 0.84,
        ribbonOpacity: 0.28,
        bloomIntensity: 0.5,
      },
      animeStyle: {
        ...KAMAKURA_ANIME_STYLE,
        sunlightDirection: [...KAMAKURA_ANIME_STYLE.sunlightDirection],
      },
      hihatStyle: 'chibi_kamakura',
    },
    palette: {
      bgBase: '#0A1926',
      bgGradientTop: '#155B96',
      bgGradientBottom: '#166B7A',
      railCore: '#F3DE8A',
      railGlow: '#24B5C8',
      staffInk: '#FFF9EC',
      staffBackdrop: 'rgba(10, 25, 38, 0.68)',
      playheadLaser: '#FFE066',
      accentPrimary: '#E63946',
      accentSecondary: '#24B5C8',
    },
    backdrop: {
      type: 'shader_procedural',
      scenePreset: 'kamakura_crossing',
      colorGradeFilter: 'contrast(1.06) saturate(1.16)',
      horizonGlowOpacity: 0.92,
    },
    rails: {
      waveAmplitudePx: 28,
      waveFrequency: 0.0082,
      glowBlurPx: 18,
      trailStyle: 'flame_ribbon',
      tiltAngleDeg: -4.0,
      lookAheadBeats: 8,
      lookBehindBeats: 4.5,
    },
    camera: {
      baseDriftIntensity: 0.6,
      kickZoomPunch: 0.045,
      crashShakePx: 12,
      chorusIntensityMultiplier: 1.5,
      speedLinesOnChorus: true,
    },
    particles: {
      density: 1.15,
      ambientStyle: 'starlight',
    },
    pieceMotifs: {
      kick: {
        label: '炽夏湘南篮球',
        flyingSvgPath:
          'M32 6 A26 26 0 1 0 32 58 A26 26 0 1 0 32 6 Z M6 32 H58 M32 6 V58 M14 13 C23 23 23 41 14 51 M50 13 C41 23 41 41 50 51',
        primaryColor: '#FF5A36',
        glowColor: '#FFB703',
        hitVfx: 'shockwave_ring',
        hitScale: 1.85,
        cameraImpulse: 0.88,
        rotationSpeed: 240,
      },
      snare: {
        label: '盛夏碧浪星芒',
        flyingSvgPath: 'M32 4 L39 24 L60 32 L39 40 L32 60 L25 40 L4 32 L25 24 Z',
        primaryColor: '#FFF9EC',
        glowColor: '#24B5C8',
        hitVfx: 'spark_burst',
        hitScale: 1.45,
        cameraImpulse: 0.45,
        rotationSpeed: 90,
      },
      hihat: {
        label: '江之电青羽光刃',
        flyingSvgPath: 'M8 36 C20 20 38 14 58 18 C46 28 38 38 30 48 C24 41 16 38 8 36 Z',
        primaryColor: '#F3DE8A',
        glowColor: '#2C6E49',
        hitVfx: 'slash_streak',
        hitScale: 0.95,
        cameraImpulse: 0.1,
        rotationSpeed: 0,
      },
      crash: {
        label: '道口红灯爆闪',
        flyingSvgPath:
          'M42 10 L47 24 L62 28 L48 35 L46 50 L36 39 L10 46 L28 30 L16 18 L34 23 Z',
        primaryColor: '#E63946',
        glowColor: '#FFB703',
        hitVfx: 'ember_nova',
        hitScale: 2.35,
        cameraImpulse: 1.0,
        rotationSpeed: 120,
      },
      ride: {
        label: '湘南波光菱晶',
        flyingSvgPath: 'M32 8 L54 32 L32 56 L10 32 Z M32 18 L44 32 L32 46 L20 32 Z',
        primaryColor: '#38BDF8',
        glowColor: '#FFF3B0',
        hitVfx: 'flare_bloom',
        hitScale: 1.15,
        cameraImpulse: 0.2,
        rotationSpeed: 60,
      },
      toms: {
        label: '海风流光球链',
        flyingSvgPath:
          'M32 6 C42 18 52 26 52 38 A20 20 0 1 1 12 38 C12 26 22 18 32 6 Z',
        primaryColor: '#24B5C8',
        glowColor: '#FFB703',
        hitVfx: 'spark_burst',
        hitScale: 1.35,
        cameraImpulse: 0.55,
        rotationSpeed: 180,
      },
    },
    hud: {
      fontFamily: 'Syne, Noto Sans SC, sans-serif',
      badgeStyle: 'jersey_tag',
      showSectionBanner: true,
      showBpmMeter: true,
    },
  },
  {
    id: 'demon-slayer-hinokami',
    name: '鬼灭之刃 · 火之神神乐 3D',
    sourceIp: '鬼灭之刃 / Demon Slayer',
    description:
      '暗夜绯红氛围与磨砂黑曜谱面，日轮炎珠质感符头配绯红跃迁光弧，浅景深微距呈现斩击般的光感张力。',
    tags: ['日漫剑戟', '炎珠音符', '绯红光弧', '浅景深'],
    scene3d: {
      ...DEFAULT_SCENE_3D,
      hihatStyle: 'tactical',
      noteStyle: 'flame_orb',
      noteMaterial: {
        restColor: '#8B1A1A',
        restMetalness: 0.45,
        restRoughness: 0.24,
        hitEmissiveColor: '#FF4522',
        hitEmissiveIntensity: 3.6,
        cymbalColor: '#CBD5E1',
        cymbalHitColor: '#38BDF8',
      },
      scoreSurface: {
        glassOpacity: 0.78,
        glassRoughness: 0.46,
        tintColor: '#0A070C',
        staffLineColor: '#E2D9D8',
        stemColor: '#C8C0C4',
      },
      camera3d: {
        ...DEFAULT_SCENE_3D.camera3d,
        preset: 'macro_graze',
        pitchDeg: 28,
        yawDeg: -28,
        distance: 7.4,
        dofAperture: 0.65,
        bloomStrength: 1.2,
        arcGlowIntensity: 1.4,
        gymExposure: 0.55,
      },
      rhythmTheme: {
        ...SLAM_DUNK_GOLDEN_FLOW,
        id: 'HINOKAMI_CRIMSON_FLOW',
        primaryColor: '#FFF2E6',
        accentColor: '#F97316',
        haloColor: '#DC2626',
      },
    },
    palette: {
      bgBase: '#07050A',
      bgGradientTop: '#160712',
      bgGradientBottom: '#0B1220',
      railCore: '#F97316',
      railGlow: '#DC2626',
      staffInk: '#FEF2F2',
      staffBackdrop: 'rgba(9, 6, 12, 0.76)',
      playheadLaser: '#FDE047',
      accentPrimary: '#EF4444',
      accentSecondary: '#38BDF8',
    },
    backdrop: {
      type: 'shader_procedural',
      scenePreset: 'hinokami_eclipse',
      colorGradeFilter: 'contrast(1.12) saturate(1.22)',
      horizonGlowOpacity: 0.85,
    },
    rails: {
      waveAmplitudePx: 36,
      waveFrequency: 0.0095,
      glowBlurPx: 22,
      trailStyle: 'ink_brush',
      tiltAngleDeg: -5.5,
      lookAheadBeats: 8,
      lookBehindBeats: 4.5,
    },
    camera: {
      baseDriftIntensity: 0.75,
      kickZoomPunch: 0.055,
      crashShakePx: 18,
      chorusIntensityMultiplier: 1.65,
      speedLinesOnChorus: true,
    },
    particles: {
      density: 1.4,
      ambientStyle: 'petals',
    },
    pieceMotifs: {
      kick: {
        label: '日轮烈焰鼓纹',
        flyingSvgPath:
          'M32 8 A24 24 0 1 0 32 56 A24 24 0 1 0 32 8 Z M32 16 L36 28 L48 32 L36 36 L32 48 L28 36 L16 32 L28 28 Z',
        primaryColor: '#EF4444',
        glowColor: '#F59E0B',
        hitVfx: 'ember_nova',
        hitScale: 1.9,
        cameraImpulse: 0.95,
        rotationSpeed: 150,
      },
      snare: {
        label: '水之呼吸斩弧',
        flyingSvgPath: 'M8 46 C22 14 42 10 58 22 C44 26 28 36 16 54 Z',
        primaryColor: '#38BDF8',
        glowColor: '#E0F2FE',
        hitVfx: 'slash_streak',
        hitScale: 1.6,
        cameraImpulse: 0.55,
        rotationSpeed: 40,
      },
      hihat: {
        label: '绯红火蝶余烬',
        flyingSvgPath: 'M12 24 C24 10 42 18 54 14 C46 30 34 42 18 46 Z',
        primaryColor: '#FCA5A5',
        glowColor: '#F97316',
        hitVfx: 'spark_burst',
        hitScale: 0.95,
        cameraImpulse: 0.12,
        rotationSpeed: 20,
      },
      crash: {
        label: '火神龙炎月牙',
        flyingSvgPath:
          'M46 8 C24 10 10 26 14 44 C18 54 34 58 50 52 C34 48 26 36 30 24 C34 16 40 12 46 8 Z',
        primaryColor: '#FDE047',
        glowColor: '#DC2626',
        hitVfx: 'ember_nova',
        hitScale: 2.4,
        cameraImpulse: 1.0,
        rotationSpeed: 110,
      },
      ride: {
        label: '水波纹环',
        flyingSvgPath: 'M32 12 A20 20 0 1 0 32 52 A20 20 0 1 0 32 12 Z',
        primaryColor: '#60A5FA',
        glowColor: '#38BDF8',
        hitVfx: 'shockwave_ring',
        hitScale: 1.15,
        cameraImpulse: 0.2,
        rotationSpeed: 0,
      },
      toms: {
        label: '紫藤雷火球',
        flyingSvgPath: 'M32 6 L44 22 L56 36 L32 58 L8 36 L20 22 Z',
        primaryColor: '#C084FC',
        glowColor: '#F43F5E',
        hitVfx: 'flare_bloom',
        hitScale: 1.4,
        cameraImpulse: 0.5,
        rotationSpeed: 160,
      },
    },
    hud: {
      fontFamily: 'Noto Serif SC, serif',
      badgeStyle: 'ink_seal',
      showSectionBanner: true,
      showBpmMeter: true,
    },
  },
  {
    id: 'cyberpunk-edgerunners',
    name: '赛博朋克 · 霓虹光谱 3D',
    sourceIp: '赛博朋克 / Cyberpunk Edgerunners',
    description:
      '暗黑磨砂玻璃谱面与电光青黄晶体音符，击打触发强 Selective Bloom 激光跃迁弧与夜之城景深散景。',
    tags: ['赛博朋克', '晶体音符', '青黄光弧', '3D 浅景深'],
    scene3d: {
      ...DEFAULT_SCENE_3D,
      hihatStyle: 'tactical',
      noteStyle: 'cyber_core',
      noteMaterial: {
        restColor: '#164E63',
        restMetalness: 0.75,
        restRoughness: 0.18,
        hitEmissiveColor: '#00F5D4',
        hitEmissiveIntensity: 3.8,
        cymbalColor: '#E2E8F0',
        cymbalHitColor: '#FCEE09',
      },
      scoreSurface: {
        glassOpacity: 0.76,
        glassRoughness: 0.35,
        tintColor: '#050810',
        staffLineColor: '#C7E8F3',
        stemColor: '#94C5D6',
      },
      camera3d: {
        ...DEFAULT_SCENE_3D.camera3d,
        preset: 'diagonal_read',
        pitchDeg: 36,
        yawDeg: -24,
        distance: 8.2,
        dofAperture: 0.58,
        bloomStrength: 1.25,
        arcGlowIntensity: 1.35,
        gymExposure: 0.45,
      },
      rhythmTheme: {
        ...SLAM_DUNK_GOLDEN_FLOW,
        id: 'NIGHTCITY_NEON_FLOW',
        primaryColor: '#E0F7FA',
        accentColor: '#00F5D4',
        haloColor: '#FCEE09',
      },
    },
    palette: {
      bgBase: '#05060A',
      bgGradientTop: '#0A081A',
      bgGradientBottom: '#061A24',
      railCore: '#00F5D4',
      railGlow: '#FCEE09',
      staffInk: '#F4F4F6',
      staffBackdrop: 'rgba(5, 8, 16, 0.78)',
      playheadLaser: '#FCEE09',
      accentPrimary: '#FCEE09',
      accentSecondary: '#00F5D4',
    },
    backdrop: {
      type: 'shader_procedural',
      scenePreset: 'nightcity_grid',
      colorGradeFilter: 'contrast(1.15) saturate(1.25)',
      horizonGlowOpacity: 0.95,
    },
    rails: {
      waveAmplitudePx: 26,
      waveFrequency: 0.011,
      glowBlurPx: 20,
      trailStyle: 'electric_arc',
      tiltAngleDeg: -3.5,
      lookAheadBeats: 8,
      lookBehindBeats: 4.5,
    },
    camera: {
      baseDriftIntensity: 0.8,
      kickZoomPunch: 0.052,
      crashShakePx: 16,
      chorusIntensityMultiplier: 1.6,
      speedLinesOnChorus: true,
    },
    particles: {
      density: 1.35,
      ambientStyle: 'cyber_rain',
    },
    pieceMotifs: {
      kick: {
        label: '脉冲六角核心',
        flyingSvgPath: 'M32 6 L55 19 L55 45 L32 58 L9 45 L9 19 Z',
        primaryColor: '#FCEE09',
        glowColor: '#FF007F',
        hitVfx: 'shockwave_ring',
        hitScale: 1.9,
        cameraImpulse: 0.92,
        rotationSpeed: 120,
      },
      snare: {
        label: '螳螂数据光刃',
        flyingSvgPath: 'M6 34 L36 12 L58 24 L28 52 Z',
        primaryColor: '#00F5D4',
        glowColor: '#38BDF8',
        hitVfx: 'slash_streak',
        hitScale: 1.55,
        cameraImpulse: 0.5,
        rotationSpeed: 0,
      },
      hihat: {
        label: '高速激光碎片',
        flyingSvgPath: 'M8 32 L34 22 L56 32 L34 42 Z',
        primaryColor: '#38BDF8',
        glowColor: '#00F5D4',
        hitVfx: 'spark_burst',
        hitScale: 0.9,
        cameraImpulse: 0.1,
        rotationSpeed: 0,
      },
      crash: {
        label: '斯安威斯坦爆发核',
        flyingSvgPath:
          'M32 4 L40 20 L58 14 L46 30 L60 44 L40 42 L32 60 L24 42 L4 44 L18 30 L6 14 L24 20 Z',
        primaryColor: '#FF007F',
        glowColor: '#FCEE09',
        hitVfx: 'flare_bloom',
        hitScale: 2.35,
        cameraImpulse: 1.0,
        rotationSpeed: 180,
      },
      ride: {
        label: '霓虹棱镜节点',
        flyingSvgPath: 'M32 10 L52 32 L32 54 L12 32 Z',
        primaryColor: '#A855F7',
        glowColor: '#00F5D4',
        hitVfx: 'flare_bloom',
        hitScale: 1.1,
        cameraImpulse: 0.2,
        rotationSpeed: 90,
      },
      toms: {
        label: '等离子电弧胶囊',
        flyingSvgPath: 'M18 16 H46 A16 16 0 0 1 46 48 H18 A16 16 0 0 1 18 16 Z',
        primaryColor: '#EC4899',
        glowColor: '#00F5D4',
        hitVfx: 'spark_burst',
        hitScale: 1.3,
        cameraImpulse: 0.5,
        rotationSpeed: 210,
      },
    },
    hud: {
      fontFamily: 'JetBrains Mono, Noto Sans SC, monospace',
      badgeStyle: 'cyber_frame',
      showSectionBanner: true,
      showBpmMeter: true,
    },
  },
];

export function getThemeById(id: string): ThemePackageJSON {
  return PRESET_THEMES.find((t) => t.id === id) ?? PRESET_THEMES[0];
}
