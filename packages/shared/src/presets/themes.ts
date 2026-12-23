import type {
  Scene3DConfig,
  Scene3DId,
  ThemePackageJSON,
  VerificationCameraOption,
} from '../types.js';
import { DEFAULT_ANIME_STYLE, KAMAKURA_ANIME_STYLE, getResolvedAnimeStyle } from './animeStyle.js';
import { SLAM_DUNK_GOLDEN_FLOW } from './rhythmThemes.js';

export const SUMMER_COAST = 'slam-dunk-kamakura-summer';
export const SUMMER_GYM = 'slam-dunk-shohoku-summer';

/** Preserve old score references without registering retired themes in the library. */
export function currentThemeId(id: string): string {
  switch (id) {
    case 'slam-dunk-kamakura':
      return SUMMER_COAST;
    case 'slam-dunk-shohoku':
    case 'demon-slayer-hinokami':
    case 'cyberpunk-edgerunners':
      return SUMMER_GYM;
    default:
      return id;
  }
}

export const SCENE_CAMERA_OPTIONS: Record<Scene3DId, VerificationCameraOption[]> = {
  shohoku_gym: [
    { id: 'game_orbit', labelZh: '运镜模式', labelEn: 'Orbit' },
    { id: 'cam01_balcony', labelZh: '二层看台', labelEn: 'Balcony' },
    { id: 'cam02_courtside', labelZh: '场边平视', labelEn: 'Courtside' },
    { id: 'cam03_baseline', labelZh: '篮下仰视', labelEn: 'Baseline' },
    { id: 'cam04_game_still', labelZh: '全场斜视', labelEn: 'Diagonal' },
  ],
  kamakura_crossing: [
    { id: 'game_orbit', labelZh: '演奏视角', labelEn: 'Game Orbit' },
    { id: 'cam01_balcony', labelZh: '坡道全景', labelEn: 'Slope Wide' },
    { id: 'cam02_courtside', labelZh: '道口正中', labelEn: 'Crossing Center' },
    { id: 'cam03_baseline', labelZh: '信号灯特写', labelEn: 'Signal Closeup' },
    { id: 'cam04_game_still', labelZh: '坡道中景', labelEn: 'Overview' },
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
  if ('id' in themeOrScene && currentThemeId(themeOrScene.id) === SUMMER_COAST) {
    return 'kamakura_crossing';
  }
  return 'shohoku_gym';
}

export function getVerificationCameraOptions(sceneId?: Scene3DId): VerificationCameraOption[] {
  return SCENE_CAMERA_OPTIONS[sceneId ?? 'shohoku_gym'] ?? SCENE_CAMERA_OPTIONS.shohoku_gym;
}

export const DEFAULT_SCENE_3D: Scene3DConfig = {
  enabled: true,
  edition: 'summer',
  cameraMode: 'music',
  sceneId: 'shohoku_gym',
  environmentPreviewMode: false,
  verificationCamera: 'game_orbit',
  lightmapUrl: '/models/shohoku_summer_lightmap.png',
  lightmapIntensity: 1.22,
  nprEdgeOpacity: 0.18,
  toneMapping: 'agx',
  arenaModelUrl: '/models/shohoku_gym_summer.glb',
  arenaLabel: '湘北 · 午后球馆',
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
    bloomStrength: 0.32,
    arcGlowIntensity: 1,
    gymExposure: 0.98,
    orbitSpeed: 1.0,
  },
  rhythmTheme: {
    ...SLAM_DUNK_GOLDEN_FLOW,
    adaptiveSpacing: true,
    bloomIntensity: 0.32,
    laneOpacity: 0.8,
    ribbonOpacity: 0.23,
    trailOpacity: 0.44,
    noteScale: 0.96,
    particleCount: 12,
    laneCurvature: 1.06,
  },
  animeStyle: {
    ...DEFAULT_ANIME_STYLE,
    filmGrain: 0.024,
    painterlyTextureStrength: 0.94,
    outlineStrength: 1.08,
    internalEdgeStrength: 0.82,
    textureDetail: 1.05,
    saturation: 1.14,
    colorWarmth: 0.115,
    sunlightDirection: [...DEFAULT_ANIME_STYLE.sunlightDirection],
  },
  hihatStyle: 'chibi_shohoku',
};

export function getResolvedScene3D(theme: ThemePackageJSON): Scene3DConfig {
  const resolvedAnimeStyle = getResolvedAnimeStyle(theme);
  const resolvedSceneId = resolveScene3DId(theme);
  const isShohoku = resolvedSceneId === 'shohoku_gym' && currentThemeId(theme.id) === SUMMER_GYM;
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
    id: SUMMER_GYM,
    name: '湘北 · 午后球馆 · 夏日手绘',
    sourceIp: '灌篮高手 / SLAM DUNK',
    description: '窗光落在木地板上，从二层看台一路推到篮下。',
    tags: ['夏日手绘', '音乐分镜', '3D', '湘北'],
    scene3d: { ...DEFAULT_SCENE_3D },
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
    id: SUMMER_COAST,
    name: '镰仓 · 海风道口 · 夏日手绘',
    sourceIp: '灌篮高手 / SLAM DUNK',
    description: '从树荫下的坡道走到海边，跟着音乐看电车掠过。',
    tags: ['夏日手绘', '音乐分镜', '3D', '镰仓'],
    scene3d: {
      ...DEFAULT_SCENE_3D,
      sceneId: 'kamakura_crossing',
      lightmapUrl: '/models/kamakura_summer_lightmap.png',
      lightmapIntensity: 1.05,
      nprEdgeOpacity: 0.2,
      toneMapping: 'agx',
      arenaModelUrl: '/models/kamakura_crossing_summer.glb',
      arenaLabel: '镰仓 · 海风道口',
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
        bloomStrength: 0.26,
        gymExposure: 1.04,
        orbitSpeed: 1.0,
      },
      rhythmTheme: {
        ...DEFAULT_SCENE_3D.rhythmTheme!,
        id: 'SLAM_DUNK_KAMAKURA_SUMMER',
        primaryColor: '#FFF6DC',
        accentColor: '#F2C166',
        haloColor: '#FF9F43',
        bloomIntensity: 0.26,
      },
      animeStyle: {
        ...KAMAKURA_ANIME_STYLE,
        filmGrain: 0.024,
        painterlyTextureStrength: 0.94,
        outlineStrength: 1.08,
        internalEdgeStrength: 0.82,
        textureDetail: 1.05,
        saturation: 1.23,
        colorWarmth: 0.055,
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
];

export function getThemeById(id: string): ThemePackageJSON {
  const current = currentThemeId(id);
  return PRESET_THEMES.find(t => t.id === current) ?? PRESET_THEMES[0];
}
