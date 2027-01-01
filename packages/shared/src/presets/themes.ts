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
export const DMC = 'dmc-office';
export function isDevilsThemePrompt(text:string):boolean {
  return /鬼泣|但丁|维吉尔|devil\s*may\s*cry|\bdmc\s*3?\b|devils\s*never\s*cry/i.test(text);
}
export const CHAMPLOO = 'champloo-sunset';
export function isChamplooThemePrompt(text: string): boolean {
  return /混沌武士|琉球武士|杂烩武士|无幻|champloo|luv\s*\(?sic\)?\s*(part\s*)?3/i.test(text);
}
export const KONOHA = 'konoha-village';
export function isKonohaThemePrompt(text: string): boolean {
  return /木叶|木ノ葉|火影|鸣人|疾风传|naruto|konoha|hero[’']?s\s*come\s*back/i.test(text);
}
export const LION = 'lion-charge';
export function isLionThemePrompt(text: string): boolean {
  return /狮骑|林间冲锋|骑士冲锋|梦幻模拟战|langrisser|\blion[\s_-]*charge\b|^lion$/i.test(text.trim());
}
export const ZANARKAND = 'ff10-zanarkand';
export function isZanarkandThemePrompt(text: string): boolean {
  return /扎纳尔坎德|札納爾坎德|星潮水庭|zanarkand|tideglass|最终幻想\s*(?:10|x|十)|\b(?:ff|final\s+fantasy)[\s_-]*(?:10|x)\b/i.test(text);
}
export const LODOSS = 'lodoss-clouds';
export function isLodossThemePrompt(text: string): boolean {
  return /罗德斯?岛战记|羅德斯?島戰記|ロードス島|lodoss|云海终幕|雲海終幕|炎と永遠|adesso[\s_-]+e[\s_-]+fortuna/i.test(text);
}
export const ZOE2 = 'zoe2-cockpit';
export function isZoe2ThemePrompt(text: string): boolean {
  return /zone\s*of\s*the\s*enders?\s*(?:2|ii|the\s*2nd\s*runner)|z\.?\s*o\.?\s*e\.?[\s_-]*2|beyond\s*the\s*bounds|终极地带\s*2|橙光对峙|amber\s+standoff/i.test(text);
}
export const RYU_SHRINE = 'ryu-shrine';
export const BERSERK_ECLIPSE = 'berserk-eclipse';

export function isRyuThemePrompt(text: string): boolean {
  return /街头霸王|街霸|波动拳|樱下神社|street\s*fighter|\bryu\b|hadou?ken|\bsf2\b/i.test(text);
}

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
  dmc_office: [
    { id:'game_orbit',labelZh:'事务所漫游',labelEn:'Office drift' },
    { id:'cam01_balcony',labelZh:'维吉尔与披萨',labelEn:'Vergil' },
    { id:'cam02_courtside',labelZh:'但丁的抗议',labelEn:'Dante' },
    { id:'cam03_baseline',labelZh:'高位俯瞰',labelEn:'Loft overhead' },
    { id:'cam04_game_still',labelZh:'事务所正面',labelEn:'Office wide' },
  ],
  champloo_sunset: [
    { id: 'game_orbit', labelZh: '随风横移', labelEn: 'Wind drift' },
    { id: 'cam01_balcony', labelZh: '无幻近景', labelEn: 'Mugen' },
    { id: 'cam02_courtside', labelZh: '仁与远山', labelEn: 'Jin' },
    { id: 'cam03_baseline', labelZh: '刀阵俯瞰', labelEn: 'High field' },
    { id: 'cam04_game_still', labelZh: '夕照正面', labelEn: 'Sunset' },
  ],
  konoha_village: [
    { id: 'game_orbit', labelZh: '木叶漫游', labelEn: 'Village drift' },
    { id: 'cam01_balcony', labelZh: '螺旋塔', labelEn: 'Spiral tower' },
    { id: 'cam02_courtside', labelZh: '东街屋顶', labelEn: 'East rooftops' },
    { id: 'cam03_baseline', labelZh: '高位俯瞰', labelEn: 'High view' },
    { id: 'cam04_game_still', labelZh: '火影岩正面', labelEn: 'Hokage Rock' },
  ],
  lion_charge: [
    { id: 'game_orbit', labelZh: '林间运镜', labelEn: 'Forest drift' },
    { id: 'cam01_balcony', labelZh: '骑士侧翼', labelEn: 'Knight flank' },
    { id: 'cam02_courtside', labelZh: '步兵侧翼', labelEn: 'Infantry flank' },
    { id: 'cam03_baseline', labelZh: '阵形俯瞰', labelEn: 'High view' },
    { id: 'cam04_game_still', labelZh: '交锋正面', labelEn: 'Battlefront' },
  ],
  zanarkand: [
    { id: 'game_orbit', labelZh: '沿池漫游', labelEn: 'Promenade' },
    { id: 'cam01_balcony', labelZh: '西侧廊桥', labelEn: 'West arcade' },
    { id: 'cam02_courtside', labelZh: '东侧水庭', labelEn: 'East fountain' },
    { id: 'cam03_baseline', labelZh: '高位俯瞰', labelEn: 'High view' },
    { id: 'cam04_game_still', labelZh: '广场正面', labelEn: 'Plaza' },
  ],
  lodoss_clouds: [
    { id: 'game_orbit', labelZh: '自动运镜', labelEn: 'Cloud drift' },
    { id: 'cam01_balcony', labelZh: '龙首', labelEn: 'Dragon' },
    { id: 'cam02_courtside', labelZh: '跟骑', labelEn: 'Gallop' },
    { id: 'cam03_baseline', labelZh: '高位', labelEn: 'High view' },
    { id: 'cam04_game_still', labelZh: '原画', labelEn: 'Key art' },
  ],
  zoe2_cockpit: [
    { id: 'game_orbit', labelZh: '自动微移', labelEn: 'Auto drift' },
    { id: 'cam01_balcony', labelZh: '左侧', labelEn: 'Left' },
    { id: 'cam02_courtside', labelZh: '右侧', labelEn: 'Right' },
    { id: 'cam03_baseline', labelZh: '高位', labelEn: 'High view' },
    { id: 'cam04_game_still', labelZh: '原画', labelEn: 'Key art' },
  ],
  ryu_shrine: [
    { id: 'game_orbit', labelZh: '樱下运镜', labelEn: 'Shrine Drift' },
    { id: 'cam01_balcony', labelZh: '石灯侧俯', labelEn: 'Lantern View' },
    { id: 'cam02_courtside', labelZh: '参道侧望', labelEn: 'Side View' },
    { id: 'cam03_baseline', labelZh: '庭院高位', labelEn: 'High View' },
    { id: 'cam04_game_still', labelZh: '神社定帧', labelEn: 'Courtyard' },
  ],
  berserk_eclipse: [
    { id: 'game_orbit', labelZh: '黑日游移', labelEn: 'Eclipse Drift' },
    { id: 'cam01_balcony', labelZh: '高位俯视', labelEn: 'High View' },
    { id: 'cam02_courtside', labelZh: '侧面远眺', labelEn: 'Side View' },
    { id: 'cam03_baseline', labelZh: '深渊仰视', labelEn: 'Low View' },
    { id: 'cam04_game_still', labelZh: '黑日定帧', labelEn: 'Hero' },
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
  if (url.includes('dmc-office.glb') || ('id' in themeOrScene && themeOrScene.id === DMC)) return 'dmc_office';
  if (url.includes('champloo.glb') || ('id' in themeOrScene && themeOrScene.id === CHAMPLOO)) {
    return 'champloo_sunset';
  }
  if (url.includes('konoha.glb') || ('id' in themeOrScene && themeOrScene.id === KONOHA)) {
    return 'konoha_village';
  }
  if (url.includes('lion.glb') || ('id' in themeOrScene && themeOrScene.id === LION)) {
    return 'lion_charge';
  }
  if (url.includes('tideglass.glb') || ('id' in themeOrScene && themeOrScene.id === ZANARKAND)) {
    return 'zanarkand';
  }
  if (url.includes('lodoss.glb') || ('id' in themeOrScene && themeOrScene.id === LODOSS)) {
    return 'lodoss_clouds';
  }
  if (url.includes('zoe2.glb') || ('id' in themeOrScene && themeOrScene.id === ZOE2)) {
    return 'zoe2_cockpit';
  }
  if (url.includes('ryu.glb') || ('id' in themeOrScene && themeOrScene.id === RYU_SHRINE)) {
    return 'ryu_shrine';
  }
  if (url.includes('eclipse.glb') || ('id' in themeOrScene && themeOrScene.id === BERSERK_ECLIPSE)) {
    return 'berserk_eclipse';
  }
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

const ECLIPSE_SCENE: Scene3DConfig = {
  enabled: true,
  edition: 'eclipse',
  cameraMode: 'orbit',
  sceneId: 'berserk_eclipse',
  arenaLabel: '剑风传奇 · 蚀之刻',
  arenaModelUrl: '/models/eclipse.glb',
  environmentPreviewMode: false,
  verificationCamera: 'game_orbit',
  lightmapUrl: '',
  lightmapIntensity: 0,
  nprEdgeOpacity: 0,
  camera3d: {
    ...DEFAULT_SCENE_3D.camera3d,
    gymExposure: 1,
    dofAperture: 0,
    bloomStrength: 0.24,
  },
  noteStyle: 'behelit',
  noteMaterial: {
    ...DEFAULT_SCENE_3D.noteMaterial,
    restColor: '#AB3426',
    hitEmissiveColor: '#FF9C4A',
    cymbalHitColor: '#FFDE9A',
  },
  scoreSurface: { ...DEFAULT_SCENE_3D.scoreSurface, tintColor: '#170608' },
  hihatStyle: 'chibi_eclipse',
  rhythmTheme: {
    ...SLAM_DUNK_GOLDEN_FLOW,
    id: 'ECLIPSE',
    primaryColor: '#FFF1D3',
    accentColor: '#E4B679',
    haloColor: '#FF7944',
    bloomIntensity: 0.24,
    adaptiveSpacing: true,
    ribbonOpacity: 0.18,
    laneOpacity: 0.76,
    noteScale: 0.96,
  },
};

const RYU_SCENE: Scene3DConfig = {
  enabled: true,
  edition: 'ryu',
  cameraMode: 'orbit',
  sceneId: 'ryu_shrine',
  arenaLabel: '隆 · 樱下神社',
  arenaModelUrl: '/models/ryu.glb',
  environmentPreviewMode: false,
  verificationCamera: 'game_orbit',
  lightmapUrl: '',
  lightmapIntensity: 0,
  nprEdgeOpacity: 0,
  camera3d: {
    ...DEFAULT_SCENE_3D.camera3d,
    gymExposure: 1,
    dofAperture: 0,
    bloomStrength: 0.24,
  },
  noteStyle: 'hadoken',
  noteMaterial: {
    ...DEFAULT_SCENE_3D.noteMaterial,
    restColor: '#278AFF',
    hitEmissiveColor: '#7DDFFF',
    cymbalHitColor: '#FFDE9A',
  },
  scoreSurface: { ...DEFAULT_SCENE_3D.scoreSurface, tintColor: '#0A1028' },
  hihatStyle: 'chibi_ryu',
  rhythmTheme: {
    ...SLAM_DUNK_GOLDEN_FLOW,
    id: 'RYU',
    primaryColor: '#FFF5DE',
    accentColor: '#EDBA7B',
    haloColor: '#F89254',
    bloomIntensity: 0.24,
    adaptiveSpacing: true,
    beatSpacing: 1.5,
    ribbonOpacity: 0.15,
    laneOpacity: 0.69,
    noteScale: 0.98,
  },
};

const DMC_SCENE: Scene3DConfig = {
  enabled:true,edition:'dmc',cameraMode:'orbit',sceneId:'dmc_office',
  arenaModelUrl:'/models/dmc-office.glb',arenaLabel:'鬼泣 3 · 最后一片披萨',
  verificationCamera:'game_orbit',environmentPreviewMode:false,
  lightmapUrl:'',lightmapIntensity:0,nprEdgeOpacity:0,
  camera3d:{...DEFAULT_SCENE_3D.camera3d,gymExposure:1,dofAperture:0,bloomStrength:.14},
  noteStyle:'devil_arms',hihatStyle:'chibi_dmc',
  noteMaterial:{...DEFAULT_SCENE_3D.noteMaterial,restColor:'#AB2220',hitEmissiveColor:'#FF9534',cymbalHitColor:'#FFCE69'},
  scoreSurface:{...DEFAULT_SCENE_3D.scoreSurface,tintColor:'#180B08',glassOpacity:.44},
  rhythmTheme:{...SLAM_DUNK_GOLDEN_FLOW,id:'DMC',primaryColor:'#FFE6B8',accentColor:'#FFBD74',haloColor:'#FF852B',
    adaptiveSpacing:true,beatSpacing:1,laneSpacing:.917,laneCurvature:.425,laneWidth:.114,coreLineWidth:.0105,laneOpacity:.68,
    environmentBlend:.87,ribbonOpacity:.095,pulseIntensity:.55,noteScale:1,bloomIntensity:.14,trailLength:.62,particleCount:10},
};

const CHAMPLOO_SCENE: Scene3DConfig = {
  enabled: true, edition: 'champloo', cameraMode: 'orbit', sceneId: 'champloo_sunset',
  arenaModelUrl: '/models/champloo.glb', arenaLabel: '混沌武士 · 夕照下的双刀',
  verificationCamera: 'game_orbit', environmentPreviewMode: false,
  lightmapUrl: '', lightmapIntensity: 0, nprEdgeOpacity: 0,
  camera3d: { ...DEFAULT_SCENE_3D.camera3d, gymExposure: 1, dofAperture: 0, bloomStrength: .15 },
  noteStyle: 'dual_katana', hihatStyle: 'chibi_champloo',
  noteMaterial: { ...DEFAULT_SCENE_3D.noteMaterial, restColor: '#BA2E12',
    hitEmissiveColor: '#FF9E36', cymbalHitColor: '#FFDE80' },
  scoreSurface: { ...DEFAULT_SCENE_3D.scoreSurface, tintColor: '#180B08', glassOpacity: .48 },
  rhythmTheme: { ...SLAM_DUNK_GOLDEN_FLOW, id:'CHAMPLOO', primaryColor:'#FFE4AA',
    accentColor:'#FFBA5E', haloColor:'#F5701F', adaptiveSpacing:true, beatSpacing:1,
    laneCurvature:.62, laneSpacing:1, laneOpacity:.73, ribbonOpacity:.12,
    coreLineWidth:.013, bloomIntensity:.15, noteScale:1, rippleRadius:.56,
    trailLength:.62, particleCount:10, pulseIntensity:.49 },
};

const KONOHA_SCENE: Scene3DConfig = {
  enabled: true, edition: 'konoha', cameraMode: 'orbit', sceneId: 'konoha_village',
  arenaModelUrl: '/models/konoha.glb', arenaLabel: '火影忍者 · 木叶村',
  verificationCamera: 'game_orbit', environmentPreviewMode: false,
  lightmapUrl: '', lightmapIntensity: 0, nprEdgeOpacity: 0,
  camera3d: { ...DEFAULT_SCENE_3D.camera3d, gymExposure: 1, dofAperture: 0, bloomStrength: .14 },
  noteStyle: 'shuriken', hihatStyle: 'chibi_konoha',
  noteMaterial: { ...DEFAULT_SCENE_3D.noteMaterial, restColor: '#344157',
    hitEmissiveColor: '#FF712E', cymbalHitColor: '#FFE88B' },
  scoreSurface: { ...DEFAULT_SCENE_3D.scoreSurface, tintColor: '#10262E', glassOpacity: .46 },
  rhythmTheme: { ...SLAM_DUNK_GOLDEN_FLOW, id: 'KONOHA', primaryColor: '#FFF4CB',
    accentColor: '#FFC56B', haloColor: '#FA7423', adaptiveSpacing: true, beatSpacing: 1,
    laneCurvature: .54, laneSpacing: 1, laneOpacity: .80, ribbonOpacity: .12,
    coreLineWidth: .014, bloomIntensity: .14, noteScale: 1, rippleRadius: .56,
    trailLength: .56, particleCount: 10, pulseIntensity: .48 },
};

const LION_SCENE: Scene3DConfig = {
  enabled: true, edition: 'lion', cameraMode: 'orbit', sceneId: 'lion_charge',
  arenaModelUrl: '/models/lion.glb', arenaLabel: '狮骑 · 林间冲锋',
  verificationCamera: 'cam04_game_still', environmentPreviewMode: false,
  lightmapUrl: '', lightmapIntensity: 0, nprEdgeOpacity: 0,
  camera3d: { ...DEFAULT_SCENE_3D.camera3d, gymExposure: 1, dofAperture: 0, bloomStrength: .14 },
  noteStyle: 'heraldry', hihatStyle: 'chibi_lion',
  noteMaterial: { ...DEFAULT_SCENE_3D.noteMaterial, restColor: '#203C84',
    hitEmissiveColor: '#458BFF', cymbalColor: '#DAE9FF', cymbalHitColor: '#FFD16D' },
  scoreSurface: { ...DEFAULT_SCENE_3D.scoreSurface, tintColor: '#0D193D', glassOpacity: .48 },
  rhythmTheme: { ...SLAM_DUNK_GOLDEN_FLOW, id: 'LION', ballStyle: 'heraldry',
    primaryColor: '#FFF1BD', accentColor: '#FFD16D', haloColor: '#FF9E39',
    adaptiveSpacing: true, beatSpacing: 1, laneCurvature: .48, laneSpacing: .96,
    laneOpacity: .78, ribbonOpacity: .11, coreLineWidth: .013, bloomIntensity: .14,
    noteScale: 1, rippleRadius: .55, trailLength: .54, particleCount: 10, pulseIntensity: .48 },
};

const ZANARKAND_SCENE: Scene3DConfig = {
  enabled: true, edition: 'tideglass', cameraMode: 'orbit', sceneId: 'zanarkand',
  arenaModelUrl: '/models/tideglass.glb', arenaLabel: '扎纳尔坎德 · 星潮水庭',
  verificationCamera: 'cam04_game_still', environmentPreviewMode: false, tideglassProgramme: 0,
  lightmapUrl: '', lightmapIntensity: 0, nprEdgeOpacity: 0,
  camera3d: { ...DEFAULT_SCENE_3D.camera3d, gymExposure: 1, dofAperture: 0, bloomStrength: .07 },
  noteStyle: 'aeon_heads', hihatStyle: 'chibi_ff10',
  noteMaterial: { ...DEFAULT_SCENE_3D.noteMaterial, restColor: '#BFA6FF',
    hitEmissiveColor: '#FFCF83', cymbalColor: '#ADEAFF', cymbalHitColor: '#72ECFF' },
  scoreSurface: { ...DEFAULT_SCENE_3D.scoreSurface, tintColor: '#08172D',
    glassOpacity: .74, staffLineColor: '#D2F5FF', stemColor: '#F5D082' },
  rhythmTheme: { ...SLAM_DUNK_GOLDEN_FLOW, id: 'ZANARKAND', ballStyle: 'aeon_heads',
    primaryColor: '#B2F0FF', accentColor: '#FFCF83', haloColor: '#52D5FF',
    adaptiveSpacing: true, beatSpacing: 1, laneCurvature: .58, laneSpacing: .98,
    laneOpacity: .74, ribbonOpacity: .105, coreLineWidth: .011, bloomIntensity: .09,
    noteScale: 1, rippleRadius: .49, trailLength: .4, particleCount: 8, pulseIntensity: .44 },
};

const LODOSS_SCENE: Scene3DConfig = {
  enabled: true, edition: 'lodoss', cameraMode: 'orbit', sceneId: 'lodoss_clouds',
  arenaModelUrl: '/models/lodoss.glb', arenaLabel: '罗德岛战记 · 云海终幕',
  verificationCamera: 'cam04_game_still', environmentPreviewMode: false,
  lightmapUrl: '', lightmapIntensity: 0, nprEdgeOpacity: 0,
  camera3d: { ...DEFAULT_SCENE_3D.camera3d, gymExposure: 1, dofAperture: 0, bloomStrength: .12 },
  noteStyle: 'lodoss_dragons', hihatStyle: 'chibi_lodoss',
  noteMaterial: { ...DEFAULT_SCENE_3D.noteMaterial, restColor: '#284F55',
    hitEmissiveColor: '#74D7C9', cymbalColor: '#FFEECC', cymbalHitColor: '#FFCE78' },
  scoreSurface: { ...DEFAULT_SCENE_3D.scoreSurface, tintColor: '#251F33',
    glassOpacity: .38, staffLineColor: '#FFF1CC', stemColor: '#FFCF83' },
  rhythmTheme: { ...SLAM_DUNK_GOLDEN_FLOW, id: 'LODOSS', ballStyle: 'lodoss_dragons',
    primaryColor: '#FFF1CC', accentColor: '#FFCF83', haloColor: '#F89550',
    adaptiveSpacing: true, beatSpacing: 1, laneCurvature: .45, laneSpacing: .9,
    laneOpacity: .76, ribbonOpacity: .09, coreLineWidth: .012, bloomIntensity: .12,
    noteScale: 1, rippleRadius: .5, trailLength: .54, particleCount: 8, pulseIntensity: .46 },
};

const ZOE2_SCENE: Scene3DConfig = {
  enabled: true, edition: 'zoe2', cameraMode: 'orbit', sceneId: 'zoe2_cockpit',
  zoe2Motion: 'music',
  arenaModelUrl: '/models/zoe2.glb', arenaLabel: 'ZONE OF THE ENDERS 2 · 橙光对峙',
  verificationCamera: 'game_orbit', environmentPreviewMode: false,
  lightmapUrl: '', lightmapIntensity: 0, nprEdgeOpacity: 0,
  camera3d: { ...DEFAULT_SCENE_3D.camera3d, gymExposure: 1, dofAperture: 0, bloomStrength: .12 },
  noteStyle: 'vector', hihatStyle: 'chibi_zoe2',
  noteMaterial: { ...DEFAULT_SCENE_3D.noteMaterial, restColor: '#194A55',
    hitEmissiveColor: '#FF5446', cymbalHitColor: '#74FFDE' },
  scoreSurface: { ...DEFAULT_SCENE_3D.scoreSurface, tintColor: '#071F25',
    glassOpacity: .35, staffLineColor: '#DFFFF4', stemColor: '#74FFDE' },
  rhythmTheme: { ...SLAM_DUNK_GOLDEN_FLOW, id: 'ZOE2', ballStyle: 'vector', primaryColor: '#DFFFF4',
    accentColor: '#74FFDE', haloColor: '#23DBC6', adaptiveSpacing: true, beatSpacing: 1,
    laneCurvature: .45, laneSpacing: .9, laneOpacity: .65, ribbonOpacity: .08,
    coreLineWidth: .01, laneWidth: .095, bloomIntensity: .12, noteScale: 1, rippleRadius: .4,
    trailLength: .64, trailOpacity: .76, particleCount: 6, pulseIntensity: .6 },
};

const sceneDefaults: Partial<Record<Scene3DId, Scene3DConfig>> = {
  dmc_office: DMC_SCENE,
  champloo_sunset: CHAMPLOO_SCENE,
  konoha_village: KONOHA_SCENE,
  zanarkand: ZANARKAND_SCENE,
  lodoss_clouds: LODOSS_SCENE,
  zoe2_cockpit: ZOE2_SCENE,
  lion_charge: LION_SCENE,
  ryu_shrine: RYU_SCENE,
  berserk_eclipse: ECLIPSE_SCENE,
};

export function getResolvedScene3D(theme: ThemePackageJSON): Scene3DConfig {
  const resolvedAnimeStyle = getResolvedAnimeStyle(theme);
  const resolvedSceneId = resolveScene3DId(theme);
  const defaults = sceneDefaults[resolvedSceneId];
  if (defaults) {
    const scene = theme.scene3d;
    // Imported themes and open tabs can predate the Lodoss note set.
    const style = scene?.noteStyle ?? defaults.noteStyle;
    const noteStyle = resolvedSceneId === 'lodoss_clouds' && style === 'heraldry'
      ? 'lodoss_dragons' : style;
    return {
      ...defaults,
      ...scene,
      sceneId: resolvedSceneId,
      edition: defaults.edition,
      noteStyle,
      // Early copies of the water plaza used Shiva on the upper line as well.
      ...(String(scene?.hihatStyle) === 'chibi_aeons' ? { hihatStyle: 'chibi_ff10' as const } : {}),
      lightmapUrl: '',
      camera3d: { ...defaults.camera3d, ...scene?.camera3d },
      noteMaterial: { ...defaults.noteMaterial, ...scene?.noteMaterial },
      scoreSurface: { ...defaults.scoreSurface, ...scene?.scoreSurface },
      rhythmTheme: { ...defaults.rhythmTheme!, ...theme.rhythmTheme, ...scene?.rhythmTheme,
        ...(resolvedSceneId === 'lodoss_clouds' || resolvedSceneId === 'zanarkand' ? { ballStyle: noteStyle } : {}) },
      animeStyle: resolvedAnimeStyle,
    };
  }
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

const summerThemes: ThemePackageJSON[] = [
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

const motifs = summerThemes[0].pieceMotifs;
const vectorPath = 'M2 32 L57 6 L44 25 L62 32 L44 39 L57 58 Z M15 32 L36 37 L44 32 L36 27 Z';
// Match the open metal hub and four points in the 2D fallback and theme inspector.
const shurikenPath = 'M32 2 Q33 16 42 22 L62 32 Q48 33 42 42 L32 62 Q31 48 22 42 L2 32 Q16 31 22 22 Z M32 26 A6 6 0 1 0 32 38 A6 6 0 1 0 32 26 Z';
const knightSword = 'M32 1 L39 13 V40 L51 37 V45 L36 48 V58 L39 61 H25 L28 58 V48 L13 45 V37 L25 40 V13 Z';
const dragonCrest = 'M4 39L12 31L21 28L12 14L27 19L46 3L42 14L61 10L51 24L61 25L50 34L58 42L43 41L47 57L33 50L26 61L22 47L8 48Z M20 32L33 27L25 36Z';
const infantryShield = 'M32 3 Q40 10 56 12 V29 Q56 48 32 62 Q8 48 8 29 V12 Q24 10 32 3 Z';

export const PRESET_THEMES: ThemePackageJSON[] = [
  ...summerThemes,
  {
    id: BERSERK_ECLIPSE,
    name: '剑风传奇 · 蚀之刻',
    sourceIp: '剑风传奇 / BERSERK',
    description: '黑日下的人面之海，日冕与飞灰在赤色天幕上流动。',
    tags: ['剑风传奇', '蚀之刻', '3D', 'Forces'],
    scene3d: ECLIPSE_SCENE,
    palette: {
      bgBase: '#0C0609',
      bgGradientTop: '#2B080D',
      bgGradientBottom: '#160809',
      railCore: '#FFEAC6',
      railGlow: '#E86B3C',
      staffInk: '#FFF1D3',
      staffBackdrop: 'rgba(18, 6, 8, 0.78)',
      playheadLaser: '#FFDA82',
      accentPrimary: '#D64030',
      accentSecondary: '#FFCB86',
    },
    backdrop: { ...summerThemes[0].backdrop, scenePreset: 'custom' },
    rails: { ...summerThemes[0].rails },
    camera: { baseDriftIntensity: 0.5, chorusIntensityMultiplier: 1, speedLinesOnChorus: false },
    particles: { density: 1, ambientStyle: 'embers' },
    pieceMotifs: {
      kick: { ...motifs.toms, label: '烙印火球', primaryColor: '#E25532', cameraImpulse: 0 },
      snare: { ...motifs.snare, label: '银刃', primaryColor: '#FFE7C8', cameraImpulse: 0 },
      hihat: { ...motifs.hihat, label: '鹰之团', primaryColor: '#FFD493', cameraImpulse: 0 },
      crash: { ...motifs.crash, label: '日冕', cameraImpulse: 0 },
      ride: { ...motifs.ride, label: '金色火星', primaryColor: '#F2AD6D', cameraImpulse: 0 },
      toms: { ...motifs.toms, label: '余烬', cameraImpulse: 0 },
    },
    hud: { ...summerThemes[0].hud, badgeStyle: 'ink_seal' },
  },
  {
    id: RYU_SHRINE,
    name: '隆 · 樱下神社',
    sourceIp: '街头霸王 II / STREET FIGHTER II',
    description: '樱花掠过石灯与注连绳，蓝白波动拳沿金色谱线飞向击打点。',
    tags: ['街头霸王 II', '隆', '3D', 'Ryu Stage Theme'],
    scene3d: RYU_SCENE,
    palette: {
      bgBase: '#0A1028',
      bgGradientTop: '#19233C',
      bgGradientBottom: '#241827',
      railCore: '#FFF5DE',
      railGlow: '#F89254',
      staffInk: '#FFF5DE',
      staffBackdrop: 'rgba(10, 16, 40, 0.78)',
      playheadLaser: '#FFDA82',
      accentPrimary: '#329CFF',
      accentSecondary: '#FFE1AD',
    },
    backdrop: { ...summerThemes[0].backdrop, scenePreset: 'custom' },
    rails: { ...summerThemes[0].rails },
    camera: { baseDriftIntensity: 0.5, chorusIntensityMultiplier: 1, speedLinesOnChorus: false },
    particles: { density: 1, ambientStyle: 'petals' },
    pieceMotifs: {
      kick: { ...motifs.kick, label: '波动拳', primaryColor: '#328DFF', cameraImpulse: 0 },
      snare: { ...motifs.snare, label: '蓝白焰尾', primaryColor: '#7DDFFF', cameraImpulse: 0 },
      hihat: { ...motifs.hihat, label: '格斗家', primaryColor: '#FFD493', cameraImpulse: 0 },
      crash: { ...motifs.crash, label: '击打闪光', cameraImpulse: 0 },
      ride: { ...motifs.ride, label: '金色火星', primaryColor: '#FFDE9A', cameraImpulse: 0 },
      toms: { ...motifs.toms, label: '气焰', primaryColor: '#348BFF', cameraImpulse: 0 },
    },
    hud: { ...summerThemes[0].hud, badgeStyle: 'ink_seal' },
  },
  {
    id:DMC,name:'鬼泣 3 · 最后一片披萨',sourceIp:'鬼泣 3 / Devil May Cry 3',
    description:'点唱机亮起，维吉尔咬下最后一片披萨。但丁的六组武器与维吉尔的三种剑光在谱线上交锋。',
    tags:['鬼泣 3','但丁','维吉尔','Devils Never Cry','3D'],scene3d:DMC_SCENE,
    palette:{bgBase:'#160E0D',bgGradientTop:'#77391C',bgGradientBottom:'#220E0A',
      railCore:'#FFE6B8',railGlow:'#FA8F27',staffInk:'#FFDC9B',staffBackdrop:'rgba(16,8,3,.5)',
      playheadLaser:'#FFC35B',accentPrimary:'#E65334',accentSecondary:'#75D5FF'},
    backdrop:{...summerThemes[0].backdrop,scenePreset:'custom'},
    rails:{...summerThemes[0].rails,trailStyle:'ink_brush'},
    camera:{baseDriftIntensity:.42,chorusIntensityMultiplier:1,speedLinesOnChorus:false},
    particles:{density:.7,ambientStyle:'petals'},
    pieceMotifs:{
      kick:{...motifs.kick,label:'但丁 · 魔具',primaryColor:'#FE4824',hitVfx:'slash_streak',cameraImpulse:0},
      snare:{...motifs.snare,label:'维吉尔 · 剑光',primaryColor:'#92D7FF',hitVfx:'slash_streak',cameraImpulse:0},
      hihat:{...motifs.hihat,label:'六人头像',primaryColor:'#FFCC60',cameraImpulse:0},
      ride:{...motifs.ride,label:'点唱机',cameraImpulse:0},
      crash:{...motifs.crash,label:'星光',cameraImpulse:0},
      toms:{...motifs.toms,label:'三节棍',cameraImpulse:0},
    },
    hud:{...summerThemes[0].hud,badgeStyle:'ink_seal'},
  },
  {
    id: CHAMPLOO,
    name: '混沌武士 · 夕照下的双刀', sourceIp: '混沌武士 / SAMURAI CHAMPLOO',
    description: '风过芒草，无幻的朱红刀锋与仁的银蓝长刀沿金色谱线相继掠过。',
    tags: ['混沌武士','无幻与仁','3D','Luv Sic Part 3'], scene3d: CHAMPLOO_SCENE,
    palette: { bgBase:'#100A09', bgGradientTop:'#F87917',bgGradientBottom:'#251109',
      railCore:'#FFE6B8',railGlow:'#FA8F27',staffInk:'#FFDC9B',staffBackdrop:'rgba(16,8,3,.5)',
      playheadLaser:'#FFC35B',accentPrimary:'#F25A18',accentSecondary:'#72CEFE' },
    backdrop: { ...summerThemes[0].backdrop, scenePreset:'custom' },
    rails: { ...summerThemes[0].rails, trailStyle:'ink_brush' },
    camera: { baseDriftIntensity:.5, chorusIntensityMultiplier:1, speedLinesOnChorus:false },
    particles: { density:1, ambientStyle:'petals' },
    pieceMotifs: {
      kick: { ...motifs.kick, label:'无幻 · 朱刃', primaryColor:'#E64419', hitVfx:'slash_streak', cameraImpulse:0 },
      snare: { ...motifs.snare, label:'仁 · 银刃', primaryColor:'#92D7FF', hitVfx:'slash_streak', cameraImpulse:0 },
      hihat: { ...motifs.hihat, label:'旅伴', primaryColor:'#FFCC60', cameraImpulse:0 },
      ride: { ...motifs.ride, label:'向日葵', cameraImpulse:0 },
      crash: { ...motifs.crash, label:'风斩', cameraImpulse:0 },
      toms: { ...motifs.toms, label:'双刀', cameraImpulse:0 },
    },
    hud: { ...summerThemes[0].hud, badgeStyle:'ink_seal' },
  },
  {
    id: KONOHA,
    name: '火影忍者 · 木叶村', sourceIp: '火影忍者疾风传 / NARUTO SHIPPUDEN',
    description: '火影岩下，四刃手里剑沿着谱线旋转。底鼓亮起橙光，军鼓闪过冰蓝，六位忍者随镲声变换表情。',
    tags: ['木叶村', '手里剑', '3D', 'Hero’s Come Back!!'], scene3d: KONOHA_SCENE,
    palette: { bgBase: '#10262E', bgGradientTop: '#377C8E', bgGradientBottom: '#162F36',
      railCore: '#FFF4CB', railGlow: '#FA7423', staffInk: '#FFF5D7', staffBackdrop: 'rgba(8,24,32,.5)',
      playheadLaser: '#FFCD64', accentPrimary: '#FF712E', accentSecondary: '#67CDFF' },
    backdrop: { ...summerThemes[0].backdrop, scenePreset: 'custom' },
    rails: { ...summerThemes[0].rails, trailStyle: 'ink_brush' },
    camera: { baseDriftIntensity: .5, chorusIntensityMultiplier: 1, speedLinesOnChorus: false },
    particles: { density: .85, ambientStyle: 'petals' },
    pieceMotifs: {
      kick: { ...motifs.kick, label: '手里剑 · 橙刃', flyingSvgPath: shurikenPath, glowColor: '#FF712E', primaryColor: '#FF712E', hitVfx: 'slash_streak', cameraImpulse: 0 },
      snare: { ...motifs.snare, label: '手里剑 · 蓝刃', flyingSvgPath: shurikenPath, glowColor: '#67CDFF', primaryColor: '#67CDFF', hitVfx: 'slash_streak', cameraImpulse: 0 },
      hihat: { ...motifs.hihat, label: '忍者头像', primaryColor: '#FFE88B', cameraImpulse: 0 },
      ride: { ...motifs.ride, label: '忍者头像', cameraImpulse: 0 },
      crash: { ...motifs.crash, label: '星光', cameraImpulse: 0 },
      toms: { ...motifs.toms, label: '手里剑', flyingSvgPath: shurikenPath, cameraImpulse: 0 },
    },
    hud: { ...summerThemes[0].hud, badgeStyle: 'ink_seal' },
  },
  {
    id: LION,
    name: '狮骑 · 林间冲锋', sourceIp: '狮骑 / LION',
    description: '骑士带着残影冲向步兵盾阵。底鼓挥剑，军鼓举盾，六张头像随镲声变换表情。',
    tags: ['狮骑', '剑盾', '3D', '四小节循环'], scene3d: LION_SCENE,
    palette: { bgBase: '#0C1837', bgGradientTop: '#265D48', bgGradientBottom: '#111D3A',
      railCore: '#FFF1BD', railGlow: '#FFD16D', staffInk: '#FFF3CD', staffBackdrop: 'rgba(5,16,40,.55)',
      playheadLaser: '#FFD16D', accentPrimary: '#FFD16D', accentSecondary: '#71ADFF' },
    backdrop: { ...summerThemes[0].backdrop, scenePreset: 'custom' },
    rails: { ...summerThemes[0].rails, trailStyle: 'ink_brush' },
    camera: { baseDriftIntensity: .35, chorusIntensityMultiplier: 1, speedLinesOnChorus: false },
    particles: { density: .65, ambientStyle: 'petals' },
    pieceMotifs: {
      kick: { ...motifs.kick, label: '骑士剑', flyingSvgPath: knightSword, glowColor: '#FFD16D', primaryColor: '#458BFF', hitVfx: 'slash_streak', cameraImpulse: 0 },
      snare: { ...motifs.snare, label: '步兵盾', flyingSvgPath: infantryShield, glowColor: '#DAE9FF', primaryColor: '#F05446', hitVfx: 'spark_burst', cameraImpulse: 0 },
      hihat: { ...motifs.hihat, label: '六人头像', primaryColor: '#FFD16D', cameraImpulse: 0 },
      ride: { ...motifs.ride, label: '六人头像', cameraImpulse: 0 },
      crash: { ...motifs.crash, label: '星光', cameraImpulse: 0 },
      toms: { ...motifs.toms, label: '纹章盾', flyingSvgPath: infantryShield, cameraImpulse: 0 },
    },
    hud: { ...summerThemes[0].hud, badgeStyle: 'ink_seal' },
  },
  {
    id: ZOE2,
    name: 'ZONE OF THE ENDERS 2 · 橙光对峙', sourceIp: 'ZONE OF THE ENDERS 2',
    description: '两人在橙光中隔刃对峙，身后是巨型机甲的轮廓。红、青两色的飞翼弹标记底鼓和军鼓，六组机甲头像随镲声切换表情。',
    tags: ['橙光对峙', '双人', '3D', 'Beyond the Bounds'], scene3d: ZOE2_SCENE,
    palette: { bgBase: '#0B2022', bgGradientTop: '#E89441', bgGradientBottom: '#112322',
      railCore: '#DFFFF4', railGlow: '#23DBC6', staffInk: '#DFFFF4', staffBackdrop: 'rgba(3,29,33,.5)',
      playheadLaser: '#B5FDE9', accentPrimary: '#74FFDE', accentSecondary: '#FF6657' },
    backdrop: { ...summerThemes[0].backdrop, scenePreset: 'custom' },
    rails: { ...summerThemes[0].rails },
    camera: { baseDriftIntensity: .5, chorusIntensityMultiplier: 1, speedLinesOnChorus: false },
    particles: { density: .55, ambientStyle: 'embers' },
    pieceMotifs: {
      kick: { ...motifs.kick, label: '飞翼弹 · 红芯', flyingSvgPath: vectorPath, glowColor: '#FF5446', primaryColor: '#FF5446', hitVfx: 'slash_streak', cameraImpulse: 0 },
      snare: { ...motifs.snare, label: '飞翼弹 · 青芯', flyingSvgPath: vectorPath, glowColor: '#31FFD4', primaryColor: '#31FFD4', hitVfx: 'slash_streak', cameraImpulse: 0 },
      hihat: { ...motifs.hihat, label: '机甲头像', primaryColor: '#74FFDE', cameraImpulse: 0 },
      ride: { ...motifs.ride, label: '机甲头像', cameraImpulse: 0 },
      crash: { ...motifs.crash, label: '机甲闪光', cameraImpulse: 0 },
      toms: { ...motifs.toms, label: '飞翼弹', flyingSvgPath: vectorPath, cameraImpulse: 0 },
    },
    hud: { ...summerThemes[0].hud, badgeStyle: 'ink_seal' },
  },
  {
    id: ZANARKAND,
    name: '最终幻想 X · 扎纳尔坎德', sourceIp: '最终幻想 X / FINAL FANTASY X',
    description: '月下水庭的三块大屏在人物与召唤兽之间轮播。六位同伴跟随镲声变换表情，三只召唤兽标记鼓点。',
    tags: ['扎纳尔坎德', '六人组', '召唤兽', 'Battle Theme'], scene3d: ZANARKAND_SCENE,
    palette: { bgBase: '#091832', bgGradientTop: '#082045', bgGradientBottom: '#113658',
      railCore: '#C5FAFF', railGlow: '#70DEFF', staffInk: '#D2F5FF', staffBackdrop: 'rgba(6,19,40,.62)',
      playheadLaser: '#FFDD94', accentPrimary: '#76E7FF', accentSecondary: '#F6C771' },
    backdrop: { ...summerThemes[0].backdrop, scenePreset: 'custom' },
    rails: { ...summerThemes[0].rails, trailStyle: 'ink_brush' },
    camera: { baseDriftIntensity: .16, chorusIntensityMultiplier: 1, speedLinesOnChorus: false },
    particles: { density: .35, ambientStyle: 'petals' },
    pieceMotifs: {
      kick: { ...motifs.kick, label: '巴哈姆特', primaryColor: '#BFA6FF', glowColor: '#FFE491', hitVfx: 'spark_burst', cameraImpulse: 0 },
      snare: { ...motifs.snare, label: '伊弗利特', primaryColor: '#FF6A22', glowColor: '#FFB958', hitVfx: 'spark_burst', cameraImpulse: 0 },
      hihat: { ...motifs.hihat, label: '六人组', primaryColor: '#73E4FF', cameraImpulse: 0 },
      ride: { ...motifs.ride, label: '六人组', primaryColor: '#75D9FF', cameraImpulse: 0 },
      crash: { ...motifs.crash, label: '六人组', primaryColor: '#B1F1FF', cameraImpulse: 0 },
      toms: { ...motifs.toms, label: '召唤兽通鼓', primaryColor: '#EFC371', cameraImpulse: 0 },
    },
    hud: { ...summerThemes[0].hud, badgeStyle: 'ink_seal' },
  },
  {
    id: LODOSS,
    name: '罗德岛战记 · 云海终幕', sourceIp: '罗德岛战记 / Record of Lodoss War',
    description: '白马载着两人驰过云海，金色巨龙从雾里缓缓昂首。五色魔龙标记鼓点，六位旅伴随镲声变换表情。',
    tags: ['云海终幕', '五色魔龙', '3D', '双骑'], scene3d: LODOSS_SCENE,
    palette: { bgBase: '#27212C', bgGradientTop: '#684935', bgGradientBottom: '#AB7670',
      railCore: '#FFF1CC', railGlow: '#F89550', staffInk: '#FFF1CC', staffBackdrop: 'rgba(25,19,34,.58)',
      playheadLaser: '#FFCE78', accentPrimary: '#FFCF83', accentSecondary: '#74D7C9' },
    backdrop: { ...summerThemes[0].backdrop, scenePreset: 'custom' },
    rails: { ...summerThemes[0].rails, trailStyle: 'ink_brush' },
    camera: { baseDriftIntensity: .26, chorusIntensityMultiplier: 1, speedLinesOnChorus: false },
    particles: { density: .42, ambientStyle: 'petals' },
    pieceMotifs: {
      kick: { ...motifs.kick, label: '金鳞龙王 · 迈先', flyingSvgPath: dragonCrest, glowColor: '#FFF1B5', primaryColor: '#FFBC38', hitVfx: 'spark_burst', cameraImpulse: 0 },
      snare: { ...motifs.snare, label: '赤龙 · 晨曦之星', flyingSvgPath: dragonCrest, glowColor: '#FFAE67', primaryColor: '#F94626', hitVfx: 'spark_burst', cameraImpulse: 0 },
      hihat: { ...motifs.hihat, label: '六位旅伴', primaryColor: '#FFCE78', cameraImpulse: 0 },
      ride: { ...motifs.ride, label: '六位旅伴', cameraImpulse: 0 },
      crash: { ...motifs.crash, label: '星光', cameraImpulse: 0 },
      toms: { ...motifs.toms, label: '布拉姆德 · 艾勃拉 · 那斯', flyingSvgPath: dragonCrest, primaryColor: '#30CFFF', cameraImpulse: 0 },
    },
    hud: { ...summerThemes[0].hud, badgeStyle: 'ink_seal' },
  },
];

export function getThemeById(id: string): ThemePackageJSON {
  const current = currentThemeId(id);
  return PRESET_THEMES.find(t => t.id === current) ?? PRESET_THEMES[0];
}
