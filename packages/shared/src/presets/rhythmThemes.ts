import type {
  RhythmThemeConfig,
  RhythmVisualPreset,
  Scene3DConfig,
  ThemePackageJSON,
} from '../types.js';

/**
 * Default SLAM DUNK Golden Flow RhythmTheme matching the warm golden-hour
 * Shohoku Gymnasium reference aesthetic (CINEMATIC preset).
 */
export const SLAM_DUNK_GOLDEN_FLOW: RhythmThemeConfig = {
  id: 'SLAM_DUNK_GOLDEN_FLOW',
  preset: 'CINEMATIC',
  primaryColor: '#FFF0CE',
  accentColor: '#E9BA73',
  haloColor: '#FFAD55',
  coreLineWidth: 0.014,
  laneWidth: 0.115,
  laneOpacity: 0.78,
  laneCurvature: 1.0,
  laneSpacing: 1.0,
  ribbonOpacity: 0.24,
  noteScale: 1.0,
  noteRimIntensity: 1.15,
  noteRotationSpeed: 1.65,
  trailLength: 0.85,
  trailOpacity: 0.68,
  pulseIntensity: 0.72,
  rippleRadius: 1.0,
  particleCount: 16,
  bloomIntensity: 0.48,
  environmentBlend: 0.88,
  showTacticalMarkers: true,
  measureEndShakeIntensity: 1.0,
};

type RhythmPresetProfile = Pick<
  RhythmThemeConfig,
  | 'coreLineWidth'
  | 'laneWidth'
  | 'laneOpacity'
  | 'laneCurvature'
  | 'laneSpacing'
  | 'ribbonOpacity'
  | 'noteScale'
  | 'noteRimIntensity'
  | 'noteRotationSpeed'
  | 'trailLength'
  | 'trailOpacity'
  | 'pulseIntensity'
  | 'rippleRadius'
  | 'particleCount'
  | 'bloomIntensity'
  | 'environmentBlend'
  | 'measureEndShakeIntensity'
>;

export const RHYTHM_PRESET_PROFILES: Record<RhythmVisualPreset, RhythmPresetProfile> = {
  CLEAN: {
    coreLineWidth: 0.012,
    laneWidth: 0.085,
    laneOpacity: 0.66,
    laneCurvature: 0.65,
    laneSpacing: 1.04,
    ribbonOpacity: 0.12,
    noteScale: 0.96,
    noteRimIntensity: 0.82,
    noteRotationSpeed: 0.95,
    trailLength: 0.42,
    trailOpacity: 0.4,
    pulseIntensity: 0.42,
    rippleRadius: 0.72,
    particleCount: 6,
    bloomIntensity: 0.32,
    environmentBlend: 0.94,
    measureEndShakeIntensity: 0.45,
  },
  CINEMATIC: {
    coreLineWidth: 0.014,
    laneWidth: 0.115,
    laneOpacity: 0.78,
    laneCurvature: 1.0,
    laneSpacing: 1.0,
    ribbonOpacity: 0.24,
    noteScale: 1.0,
    noteRimIntensity: 1.15,
    noteRotationSpeed: 1.65,
    trailLength: 0.85,
    trailOpacity: 0.68,
    pulseIntensity: 0.72,
    rippleRadius: 1.0,
    particleCount: 16,
    bloomIntensity: 0.48,
    environmentBlend: 0.88,
    measureEndShakeIntensity: 1.0,
  },
  ENERGETIC: {
    coreLineWidth: 0.017,
    laneWidth: 0.145,
    laneOpacity: 0.9,
    laneCurvature: 1.22,
    laneSpacing: 1.0,
    ribbonOpacity: 0.34,
    noteScale: 1.06,
    noteRimIntensity: 1.5,
    noteRotationSpeed: 2.45,
    trailLength: 1.35,
    trailOpacity: 0.86,
    pulseIntensity: 1.15,
    rippleRadius: 1.38,
    particleCount: 28,
    bloomIntensity: 0.68,
    environmentBlend: 0.8,
    measureEndShakeIntensity: 1.35,
  },
};

export const RHYTHM_VISUAL_PRESETS: readonly RhythmVisualPreset[] = [
  'CLEAN',
  'CINEMATIC',
  'ENERGETIC',
] as const;

/**
 * Applies a visual preset ('CLEAN' | 'CINEMATIC' | 'ENERGETIC') onto any base
 * RhythmThemeConfig while preserving its palette identity and tactical marker toggle.
 * Strictly visual — never modifies musical note count or timing.
 */
export function applyRhythmPreset(
  base: RhythmThemeConfig,
  preset: RhythmVisualPreset
): RhythmThemeConfig {
  const profile = RHYTHM_PRESET_PROFILES[preset] ?? RHYTHM_PRESET_PROFILES.CINEMATIC;
  return {
    ...SLAM_DUNK_GOLDEN_FLOW,
    ...base,
    ...profile,
    preset,
  };
}

/**
 * Resolves a complete RhythmThemeConfig from either a ThemePackageJSON or a Scene3DConfig.
 * Priority: theme.scene3d.rhythmTheme -> theme.rhythmTheme -> SLAM_DUNK_GOLDEN_FLOW.
 */
export function getResolvedRhythmTheme(
  themeOrScene3d?: ThemePackageJSON | Scene3DConfig | null
): RhythmThemeConfig {
  if (!themeOrScene3d) {
    return { ...SLAM_DUNK_GOLDEN_FLOW };
  }

  let raw: Partial<RhythmThemeConfig> | undefined;
  if ('scene3d' in themeOrScene3d || 'palette' in themeOrScene3d) {
    const pkg = themeOrScene3d as ThemePackageJSON;
    raw = pkg.scene3d?.rhythmTheme ?? pkg.rhythmTheme;
  } else {
    const sc = themeOrScene3d as Scene3DConfig;
    raw = sc.rhythmTheme;
  }

  if (!raw) {
    return { ...SLAM_DUNK_GOLDEN_FLOW };
  }

  return {
    ...SLAM_DUNK_GOLDEN_FLOW,
    ...raw,
  };
}
