import type { ThemePackageJSON } from '../types.js';

export type AnimeRenderMode = 'anime' | 'original';

/**
 * Unified 90s anime-film visual styling contract for the Three.js 3D gym,
 * cel/toon shading, dual-layer structural ink outlines, painterly brushwork,
 * warm sunlit atmosphere, and A/B comparison rendering ('anime' vs 'original').
 */
export interface AnimeStyleConfig {
  /** Render pipeline A/B switch ('anime' = 90s anime cel/painterly pass, 'original' = legacy PBR/AgX look) */
  renderMode: AnimeRenderMode;
  /** Primary silhouette & outer contour ink opacity/strength (0..2, default 1.0) */
  outlineStrength: number;
  /** Primary outer contour ink thickness in reference 1080p pixels (0.5..3.0, default 1.35 — 1-2px) */
  outlineWidth: number;
  /** Secondary internal structural/architectural crease line strength (0..2, default 0.85 — 0.5-1px) */
  internalEdgeStrength: number;
  /** Quantized soft cel-shading band count (3..5, default 4) */
  toonShadingLevels: number;
  /** Warm anime fill / bounce ambient light multiplier (0.3..2.2, default 1.15) */
  ambientLightIntensity: number;
  /** Key afternoon sunlight directional intensity (0.5..3.5, default 2.1) */
  sunlightIntensity: number;
  /** Normalized-style sunlight direction vector [x, y, z] (default [-0.32, 0.39, -0.86] — North clerestory afternoon sun clearing the balcony overhang) */
  sunlightDirection: [number, number, number];
  /** Shadow penumbra / cel-band terminator softness (0..1, default 0.45) */
  shadowSoftness: number;
  /** Contact & architectural crevice ambient occlusion weight (0..1.5, default 0.55) */
  ambientOcclusionStrength: number;
  /** High-frequency wood grain / court paint / architecture surface detail weight (0..1.5, default 0.72) */
  textureDetail: number;
  /** Hand-painted gouache / anime background brush texture overlay strength (0..1.5, default 0.62) */
  painterlyTextureStrength: number;
  /** Color temperature shift (-0.5 cool .. +0.5 golden sunset warmth, default 0.14) */
  colorWarmth: number;
  /** Overall anime palette saturation multiplier (0.5..1.6, default 1.08) */
  saturation: number;
  /** Subtle 90s 35mm cel-animation film grain amount (0..0.25, default 0.032) */
  filmGrain: number;
}

export interface AnimeStyleControlRange {
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

export type AnimeStyleNumericKey = Exclude<
  keyof AnimeStyleConfig,
  'renderMode' | 'sunlightDirection'
>;

export const DEFAULT_ANIME_STYLE: AnimeStyleConfig = {
  renderMode: 'anime',
  outlineStrength: 1.0,
  outlineWidth: 1.35,
  internalEdgeStrength: 0.85,
  toonShadingLevels: 4,
  ambientLightIntensity: 1.15,
  sunlightIntensity: 2.1,
  sunlightDirection: [-0.32, 0.39, -0.86],
  shadowSoftness: 0.45,
  ambientOcclusionStrength: 0.55,
  textureDetail: 0.72,
  painterlyTextureStrength: 0.62,
  colorWarmth: 0.14,
  saturation: 1.08,
  filmGrain: 0.032,
};

/**
 * 90s coastal summer anime daylight preset for Slam Dunk Kamakura Crossing (镰仓高校前):
 * crisp high summer sun casting dappled tree shadows across the sloped asphalt,
 * cerulean sky & turquoise Shonan sea, clean architectural ink, and vibrant yet natural gouache warmth.
 */
export const KAMAKURA_ANIME_STYLE: AnimeStyleConfig = {
  renderMode: 'anime',
  outlineStrength: 0.95,
  outlineWidth: 1.25,
  internalEdgeStrength: 0.82,
  toonShadingLevels: 4,
  ambientLightIntensity: 1.12,
  sunlightIntensity: 2.25,
  sunlightDirection: [0.261, 0.6826, -0.6826],
  shadowSoftness: 0.38,
  ambientOcclusionStrength: 0.48,
  textureDetail: 0.78,
  painterlyTextureStrength: 0.54,
  colorWarmth: 0.08,
  saturation: 1.12,
  filmGrain: 0.024,
};

export const ANIME_STYLE_RANGES: Record<AnimeStyleNumericKey, AnimeStyleControlRange> = {
  outlineStrength: { min: 0, max: 2, step: 0.05, defaultValue: DEFAULT_ANIME_STYLE.outlineStrength },
  outlineWidth: { min: 0.5, max: 3.0, step: 0.05, defaultValue: DEFAULT_ANIME_STYLE.outlineWidth },
  internalEdgeStrength: { min: 0, max: 2, step: 0.05, defaultValue: DEFAULT_ANIME_STYLE.internalEdgeStrength },
  toonShadingLevels: { min: 3, max: 5, step: 1, defaultValue: DEFAULT_ANIME_STYLE.toonShadingLevels },
  ambientLightIntensity: { min: 0.3, max: 2.2, step: 0.05, defaultValue: DEFAULT_ANIME_STYLE.ambientLightIntensity },
  sunlightIntensity: { min: 0.5, max: 3.5, step: 0.05, defaultValue: DEFAULT_ANIME_STYLE.sunlightIntensity },
  shadowSoftness: { min: 0, max: 1, step: 0.05, defaultValue: DEFAULT_ANIME_STYLE.shadowSoftness },
  ambientOcclusionStrength: { min: 0, max: 1.5, step: 0.05, defaultValue: DEFAULT_ANIME_STYLE.ambientOcclusionStrength },
  textureDetail: { min: 0, max: 1.5, step: 0.05, defaultValue: DEFAULT_ANIME_STYLE.textureDetail },
  painterlyTextureStrength: { min: 0, max: 1.5, step: 0.05, defaultValue: DEFAULT_ANIME_STYLE.painterlyTextureStrength },
  colorWarmth: { min: -0.5, max: 0.5, step: 0.02, defaultValue: DEFAULT_ANIME_STYLE.colorWarmth },
  saturation: { min: 0.5, max: 1.6, step: 0.02, defaultValue: DEFAULT_ANIME_STYLE.saturation },
  filmGrain: { min: 0, max: 0.25, step: 0.005, defaultValue: DEFAULT_ANIME_STYLE.filmGrain },
};

function stripUndefined<T extends object>(source?: Partial<T> | null): Partial<T> {
  if (!source) return {};
  const cleaned: Partial<T> = {};
  for (const key of Object.keys(source) as Array<keyof T>) {
    if (source[key] !== undefined) {
      cleaned[key] = source[key];
    }
  }
  return cleaned;
}

/**
 * Returns the default AnimeStyleConfig for a given theme/scene (so UI reset buttons
 * restore Kamakura's coastal daylight defaults on Kamakura scenes and Shohoku defaults on gym scenes).
 */
export function getDefaultAnimeStyleForTheme(theme?: ThemePackageJSON | null): AnimeStyleConfig {
  const isKamakura =
    theme?.scene3d?.sceneId === 'kamakura_crossing' ||
    theme?.id === 'slam-dunk-kamakura' ||
    Boolean(theme?.scene3d?.arenaModelUrl?.toLowerCase().includes('kamakura'));
  const base = isKamakura ? KAMAKURA_ANIME_STYLE : DEFAULT_ANIME_STYLE;
  return {
    ...base,
    sunlightDirection: [base.sunlightDirection[0], base.sunlightDirection[1], base.sunlightDirection[2]],
  };
}

/**
 * Resolves a complete AnimeStyleConfig.
 * Priority: override -> theme.scene3d.animeStyle -> scene-appropriate default (KAMAKURA_ANIME_STYLE or DEFAULT_ANIME_STYLE).
 */
export function getResolvedAnimeStyle(
  theme?: ThemePackageJSON | null,
  override?: Partial<AnimeStyleConfig> | null
): AnimeStyleConfig {
  const baseDefault = getDefaultAnimeStyleForTheme(theme);
  const fromTheme = stripUndefined(theme?.scene3d?.animeStyle);
  const fromOverride = stripUndefined(override);

  const rawDir =
    fromOverride.sunlightDirection ??
    fromTheme.sunlightDirection ??
    baseDefault.sunlightDirection;

  return {
    ...baseDefault,
    ...fromTheme,
    ...fromOverride,
    sunlightDirection: [rawDir[0], rawDir[1], rawDir[2]],
  };
}
