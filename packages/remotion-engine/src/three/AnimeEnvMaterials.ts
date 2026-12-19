import * as THREE from 'three';
import type { AnimeStyleConfig, Scene3DId } from '@kodo/shared';

export type AnimeMaterialCategory =
  | 'sky'
  | 'glass'
  | 'floor'
  | 'roof_wood'
  | 'steel'
  | 'wainscot_teal'
  | 'upper_wall'
  | 'curtain'
  | 'wood_prop'
  | 'signage'
  | 'lamp_bulb'
  | 'piano'
  | 'accent_prop'
  // Outdoor coastal Kamakura Crossing categories
  | 'coastal_sky'
  | 'crossing_signal'
  | 'enoden_train'
  | 'coastal_road'
  | 'coastal_stone'
  | 'coastal_foliage'
  | 'coastal_house'
  | 'coastal_metal'
  | 'coastal_enoshima';

interface CategorySpec {
  albedoTint: string;
  albedoGain: number;
  albedoLift: number;
  albedoDesat: number;
  celStrength: number;
  painterlyMode: number; // 0=generic, 1=court_wood, 2=vertical_wall, 3=painted_steel, 4=roof_plank
  painterlyScale: number;
  preserveSharpDetail: number;
  floorSheen: number;
  plankCreaseBoost: number;
  wallSeamBoost: number;
  roughness: number;
  metalness: number;
  skyMode: number;
}

const CATEGORY_SPECS: Record<AnimeMaterialCategory, CategorySpec> = {
  sky: {
    albedoTint: '#FFFDF5',
    albedoGain: 1.0,
    albedoLift: 0.0,
    albedoDesat: 0.0,
    celStrength: 0.0,
    painterlyMode: 0,
    painterlyScale: 0.0,
    preserveSharpDetail: 1.0,
    floorSheen: 0.0,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 1.0,
    metalness: 0.0,
    skyMode: 1.0,
  },
  glass: {
    albedoTint: '#EFF7FC',
    albedoGain: 1.0,
    albedoLift: 0.0,
    albedoDesat: 0.0,
    celStrength: 0.15,
    painterlyMode: 0,
    painterlyScale: 0.0,
    preserveSharpDetail: 1.0,
    floorSheen: 0.0,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.18,
    metalness: 0.0,
    skyMode: 0.0,
  },
  floor: {
    // Luminous warm honey-gold anime hardwood court with broad sunny afternoon satin sheen
    albedoTint: '#FFE3A8',
    albedoGain: 1.38,
    albedoLift: 0.042,
    albedoDesat: 0.0,
    celStrength: 0.58,
    painterlyMode: 1,
    painterlyScale: 0.72,
    preserveSharpDetail: 1.0, // Keep white court lines 100% crisp!
    floorSheen: 0.45,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.62,
    metalness: 0.0,
    skyMode: 0.0,
  },
  roof_wood: {
    // Airy lighter warm ochre-tan pitched timber ceiling (eased saturation vs orange-brown)
    albedoTint: '#F2E4CC',
    albedoGain: 1.52,
    albedoLift: 0.085,
    albedoDesat: 0.24,
    celStrength: 0.72,
    painterlyMode: 4,
    painterlyScale: 0.80,
    preserveSharpDetail: 0.35,
    floorSheen: 0.0,
    plankCreaseBoost: 0.26,
    wallSeamBoost: 0.0,
    roughness: 0.88,
    metalness: 0.0,
    skyMode: 0.0,
  },
  steel: {
    // Airy vintage 90s anime powder-slate blue steel trusses, railings & hoop cages (NOT dark navy!)
    albedoTint: '#E2EFF6',
    albedoGain: 1.62,
    albedoLift: 0.095,
    albedoDesat: 0.18,
    celStrength: 0.90,
    painterlyMode: 3,
    painterlyScale: 0.62,
    preserveSharpDetail: 0.25,
    floorSheen: 0.0,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.90,
    metalness: 0.0,
    skyMode: 0.0,
  },
  wainscot_teal: {
    // Fresh airy vintage mint-sage teal lower wall paneling with vertical watercolor brush wash
    albedoTint: '#E2F6EC',
    albedoGain: 1.34,
    albedoLift: 0.048,
    albedoDesat: 0.05,
    celStrength: 0.74,
    painterlyMode: 2,
    painterlyScale: 0.82,
    preserveSharpDetail: 0.3,
    floorSheen: 0.0,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.28,
    roughness: 0.88,
    metalness: 0.0,
    skyMode: 0.0,
  },
  upper_wall: {
    // Bright sunlit cream-ivory upper plaster walls, pilasters & balcony fascia
    albedoTint: '#FFF9EC',
    albedoGain: 1.26,
    albedoLift: 0.052,
    albedoDesat: 0.0,
    celStrength: 0.72,
    painterlyMode: 2,
    painterlyScale: 0.68,
    preserveSharpDetail: 0.25,
    floorSheen: 0.0,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.92,
    metalness: 0.0,
    skyMode: 0.0,
  },
  curtain: {
    // Desaturated vintage brick-red / crimson curtains (readable folds, never crushed black)
    albedoTint: '#F4C6B8',
    albedoGain: 1.72,
    albedoLift: 0.055,
    albedoDesat: 0.10,
    celStrength: 0.78,
    painterlyMode: 2,
    painterlyScale: 0.68,
    preserveSharpDetail: 0.35,
    floorSheen: 0.0,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.92,
    metalness: 0.0,
    skyMode: 0.0,
  },
  wood_prop: {
    // Warm sunlit honey-oak stage, steps, tables & stall bars
    albedoTint: '#FFE7C4',
    albedoGain: 1.28,
    albedoLift: 0.042,
    albedoDesat: 0.06,
    celStrength: 0.76,
    painterlyMode: 1,
    painterlyScale: 0.62,
    preserveSharpDetail: 0.4,
    floorSheen: 0.08,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.82,
    metalness: 0.0,
    skyMode: 0.0,
  },
  signage: {
    // Banner calligraphy, scoreboard LEDs, clock face & motto scroll — 100% sharp!
    albedoTint: '#FFFDF8',
    albedoGain: 1.15,
    albedoLift: 0.025,
    albedoDesat: 0.0,
    celStrength: 0.60,
    painterlyMode: 0,
    painterlyScale: 0.22,
    preserveSharpDetail: 1.0,
    floorSheen: 0.0,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.88,
    metalness: 0.0,
    skyMode: 0.0,
  },
  lamp_bulb: {
    // Restrained warm cream ceiling bulbs so natural afternoon window sunlight dominates
    albedoTint: '#FFF6DE',
    albedoGain: 1.0,
    albedoLift: 0.0,
    albedoDesat: 0.0,
    celStrength: 0.0,
    painterlyMode: 0,
    painterlyScale: 0.0,
    preserveSharpDetail: 1.0,
    floorSheen: 0.0,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.5,
    metalness: 0.0,
    skyMode: 0.0,
  },
  piano: {
    // Deep readable anime charcoal-slate ebony (not a pure black void)
    albedoTint: '#C8D2DC',
    albedoGain: 1.25,
    albedoLift: 0.024,
    albedoDesat: 0.0,
    celStrength: 0.82,
    painterlyMode: 0,
    painterlyScale: 0.20,
    preserveSharpDetail: 1.0,
    floorSheen: 0.16,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.42,
    metalness: 0.0,
    skyMode: 0.0,
  },
  accent_prop: {
    // Crimson backboard pad, orange rim, basketballs, folding chairs, trim
    albedoTint: '#FFF7EA',
    albedoGain: 1.28,
    albedoLift: 0.036,
    albedoDesat: 0.05,
    celStrength: 0.80,
    painterlyMode: 3,
    painterlyScale: 0.45,
    preserveSharpDetail: 0.5,
    floorSheen: 0.04,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.82,
    metalness: 0.0,
    skyMode: 0.0,
  },
  // --- Kamakura Crossing Outdoor Summer Anime Categories ---
  coastal_sky: {
    // Luminous summer cerulean sky dome + sunlit cumulus clouds (AgX-safe, never dull grey!)
    albedoTint: '#FFFFFF',
    albedoGain: 1.0,
    albedoLift: 0.0,
    albedoDesat: 0.0,
    celStrength: 0.0,
    painterlyMode: 0,
    painterlyScale: 0.0,
    preserveSharpDetail: 1.0,
    floorSheen: 0.0,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 1.0,
    metalness: 0.0,
    skyMode: 2.0,
  },
  crossing_signal: {
    // Dynamic flashing red crossing lamps & directional arrow box (preserves live HDR emissive!)
    albedoTint: '#FFFFFF',
    albedoGain: 1.05,
    albedoLift: 0.0,
    albedoDesat: 0.0,
    celStrength: 0.35,
    painterlyMode: 0,
    painterlyScale: 0.0,
    preserveSharpDetail: 1.0,
    floorSheen: 0.0,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.28,
    metalness: 0.0,
    skyMode: 0.0,
  },
  enoden_train: {
    // Heritage Enoden 356/305 green & sunlit cream painted tram body (crisp numbering + gentle painted sheen)
    albedoTint: '#FFFDF4',
    albedoGain: 1.18,
    albedoLift: 0.022,
    albedoDesat: 0.0,
    celStrength: 0.78,
    painterlyMode: 3,
    painterlyScale: 0.34,
    preserveSharpDetail: 0.94,
    floorSheen: 0.22,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.56,
    metalness: 0.0,
    skyMode: 0.0,
  },
  coastal_road: {
    // Weathered Japanese blue-grey asphalt slope + crisp zebra crosswalk & lane borders
    albedoTint: '#F4F7FC',
    albedoGain: 1.16,
    albedoLift: 0.028,
    albedoDesat: 0.04,
    celStrength: 0.64,
    painterlyMode: 1,
    painterlyScale: 0.56,
    preserveSharpDetail: 1.0,
    floorSheen: 0.08,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.88,
    metalness: 0.0,
    skyMode: 0.0,
  },
  coastal_stone: {
    // Sloped cut-stone retaining wall, concrete seawall, curbs & granite track ballast
    albedoTint: '#F9F6EE',
    albedoGain: 1.18,
    albedoLift: 0.032,
    albedoDesat: 0.04,
    celStrength: 0.74,
    painterlyMode: 2,
    painterlyScale: 0.64,
    preserveSharpDetail: 0.72,
    floorSheen: 0.0,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.9,
    metalness: 0.0,
    skyMode: 0.0,
  },
  coastal_foliage: {
    // Sunlit summer overhanging tree canopy & pastel lavender-blue hydrangea clusters
    albedoTint: '#FFFDF2',
    albedoGain: 1.24,
    albedoLift: 0.026,
    albedoDesat: 0.0,
    celStrength: 0.72,
    painterlyMode: 3,
    painterlyScale: 0.52,
    preserveSharpDetail: 0.85,
    floorSheen: 0.0,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.86,
    metalness: 0.0,
    skyMode: 0.0,
  },
  coastal_house: {
    // Traditional dark Japanese kawara roof tiles & warm coastal timber/plaster siding
    albedoTint: '#FAF6EE',
    albedoGain: 1.22,
    albedoLift: 0.03,
    albedoDesat: 0.04,
    celStrength: 0.76,
    painterlyMode: 2,
    painterlyScale: 0.52,
    preserveSharpDetail: 0.65,
    floorSheen: 0.06,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.84,
    metalness: 0.0,
    skyMode: 0.0,
  },
  coastal_metal: {
    // Crossing crossbucks, yellow-black gates, guardrails, utility poles, convex mirror, signs & rails
    albedoTint: '#FFFDF7',
    albedoGain: 1.18,
    albedoLift: 0.024,
    albedoDesat: 0.0,
    celStrength: 0.8,
    painterlyMode: 3,
    painterlyScale: 0.32,
    preserveSharpDetail: 0.95,
    floorSheen: 0.14,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.72,
    metalness: 0.0,
    skyMode: 0.0,
  },
  coastal_enoshima: {
    // Distant Enoshima forested peninsula & Sea Candle softened by coastal summer aerial perspective
    albedoTint: '#D8ECFA',
    albedoGain: 1.28,
    albedoLift: 0.085,
    albedoDesat: 0.16,
    celStrength: 0.45,
    painterlyMode: 0,
    painterlyScale: 0.25,
    preserveSharpDetail: 0.6,
    floorSheen: 0.0,
    plankCreaseBoost: 0.0,
    wallSeamBoost: 0.0,
    roughness: 0.94,
    metalness: 0.0,
    skyMode: 0.0,
  },
};

export interface AnimeSharedUniforms {
  uToonLevels: { value: number };
  uShadowSoftness: { value: number };
  uAmbientIntensity: { value: number };
  uAoStrength: { value: number };
  uTextureDetail: { value: number };
  uPainterlyStrength: { value: number };
  uInternalEdgeStrength: { value: number };
  uSunTint: { value: THREE.Color };
  uShadowColor: { value: THREE.Color };
  uFloorBounceColor: { value: THREE.Color };
}

export function classifyArenaMaterial(
  meshName: string,
  matName: string,
  sceneId: Scene3DId = 'shohoku_gym'
): AnimeMaterialCategory {
  const m = (matName || '').toLowerCase();
  const n = (meshName || '').toLowerCase();

  if (sceneId === 'kamakura_crossing') {
    if (n.includes('skydome') || n.includes('sky') || m.includes('sky')) {
      return 'coastal_sky';
    }
    if (
      n.includes('anim_signalred') ||
      n.includes('anim_signalarrow') ||
      m.includes('signalred') ||
      m.includes('signal_red') ||
      m.includes('signalarrow') ||
      m.includes('signal_arrow')
    ) {
      return 'crossing_signal';
    }
    if (
      (m.includes('glass') || n.includes('glass')) &&
      !n.includes('mirror')
    ) {
      return 'glass';
    }
    if (
      n.includes('enoden') ||
      n.includes('train') ||
      n.includes('pantograph') ||
      n.includes('bogie') ||
      m.includes('enoden') ||
      m.includes('train')
    ) {
      return 'enoden_train';
    }
    if (n.includes('enoshima') || m.includes('enoshima') || n.includes('seacandle')) {
      return 'coastal_enoshima';
    }
    if (
      n.includes('tree') ||
      n.includes('hydrangea') ||
      n.includes('shrub') ||
      n.includes('foliage') ||
      n.includes('leaf') ||
      n.includes('bush') ||
      m.includes('foliage') ||
      m.includes('tree') ||
      m.includes('hydrangea') ||
      m.includes('shrub')
    ) {
      return 'coastal_foliage';
    }
    if (
      n.includes('road') ||
      n.includes('asphalt') ||
      n.includes('crosswalk') ||
      n.includes('zebra') ||
      m.includes('asphalt') ||
      m.includes('road') ||
      m.includes('crosswalk')
    ) {
      return 'coastal_road';
    }
    if (
      n.includes('retainingwall') ||
      n.includes('stonewall') ||
      n.includes('seawall') ||
      n.includes('ballast') ||
      n.includes('curb') ||
      n.includes('sidewalk') ||
      m.includes('stone') ||
      m.includes('seawall') ||
      m.includes('concrete') ||
      m.includes('ballast')
    ) {
      return 'coastal_stone';
    }
    if (
      n.includes('house') ||
      n.includes('roof') ||
      n.includes('eave') ||
      n.includes('kawara') ||
      m.includes('house') ||
      m.includes('kawara') ||
      m.includes('roof')
    ) {
      return 'coastal_house';
    }
    return 'coastal_metal';
  }

  if (m.includes('exteriorsky') || n.includes('exteriorsky') || n.includes('sky')) {
    return 'sky';
  }
  if (m.includes('glass') || n.includes('windowglass') || n.includes('backboard_glass')) {
    return 'glass';
  }
  if (m.includes('lampbulb') || n.includes('lampbulb')) {
    return 'lamp_bulb';
  }
  if (m.includes('court') || n.includes('courtfloor')) {
    return 'floor';
  }
  if (m.includes('roofwood') || n.includes('roofdeck')) {
    return 'roof_wood';
  }
  if (
    m.includes('banner') ||
    m.includes('scoreboard') ||
    m.includes('clockface') ||
    m.includes('scroll') ||
    m.includes('exitsign') ||
    n.includes('banner_zenkoku_north') ||
    n.includes('scoreboard_face') ||
    n.includes('clock_face') ||
    n.includes('scroll_face')
  ) {
    return 'signage';
  }
  if (m.includes('curtain') || n.includes('curtain')) {
    return 'curtain';
  }
  if (
    m.includes('steeltruss') ||
    m.includes('balconyrail') ||
    m.includes('hooprig') ||
    m.includes('lampshade') ||
    m.includes('chairtube') ||
    m.includes('ventslat') ||
    n.includes('truss') ||
    n.includes('railing') ||
    n.includes('hoop_structure')
  ) {
    return 'steel';
  }
  if (
    m.includes('wallsage') ||
    m.includes('safetycushion') ||
    m.includes('gymdoor')
  ) {
    return 'wainscot_teal';
  }
  if (
    m.includes('wallupper') ||
    m.includes('pilaster') ||
    m.includes('balconyconcrete') ||
    m.includes('balconywalk') ||
    m.includes('windowmullion')
  ) {
    return 'upper_wall';
  }
  if (
    m.includes('stagetimber') ||
    m.includes('stageapron') ||
    m.includes('baseboard') ||
    m.includes('scorertable') ||
    m.includes('stallbar')
  ) {
    return 'wood_prop';
  }
  if (m.includes('piano') || m.includes('ebony')) {
    return 'piano';
  }
  return 'accent_prop';
}

const ANIME_NOISE_AND_CEL_GLSL = /* glsl */ `
uniform float uToonLevels;
uniform float uShadowSoftness;
uniform float uAmbientIntensity;
uniform float uAoStrength;
uniform float uTextureDetail;
uniform float uPainterlyStrength;
uniform float uInternalEdgeStrength;
uniform vec3 uSunTint;
uniform vec3 uShadowColor;
uniform vec3 uFloorBounceColor;

uniform vec3 uAlbedoTint;
uniform float uAlbedoGain;
uniform float uAlbedoLift;
uniform float uAlbedoDesat;
uniform float uCelStrength;
uniform float uPainterlyMode;
uniform float uPainterlyScale;
uniform float uPreserveSharpDetail;
uniform float uFloorSheen;
uniform float uPlankCreaseBoost;
uniform float uWallSeamBoost;
uniform float uSkyMode;

varying vec3 vAnimeWorldPos;
varying vec3 vAnimeWorldNormal;

float gAnimeShadow = 1.0;

float animeHash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float animeValueNoise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = animeHash3(i + vec3(0.0, 0.0, 0.0));
  float n100 = animeHash3(i + vec3(1.0, 0.0, 0.0));
  float n010 = animeHash3(i + vec3(0.0, 1.0, 0.0));
  float n110 = animeHash3(i + vec3(1.0, 1.0, 0.0));
  float n001 = animeHash3(i + vec3(0.0, 0.0, 1.0));
  float n101 = animeHash3(i + vec3(1.0, 0.0, 1.0));
  float n011 = animeHash3(i + vec3(0.0, 1.0, 1.0));
  float n111 = animeHash3(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);

  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}

// World-space locked gouache / 90s anime background brush variation (zero camera swimming!)
vec2 animePainterlyBrush(vec3 wp, float mode) {
  vec3 q = wp;
  if (mode > 0.5 && mode < 1.5) {
    // Court & oak wood: stretched along X plank axis
    q = vec3(wp.x * 0.42, wp.y * 1.4, wp.z * 2.15);
  } else if (mode > 1.5 && mode < 2.5) {
    // Vertical wall & sage wainscoting gouache wash
    q = vec3(wp.x * 1.45, wp.y * 0.52, wp.z * 1.45);
  } else if (mode > 2.5 && mode < 3.5) {
    // Matte painted steel truss pigment mottling
    q = wp * 1.25;
  } else if (mode > 3.5) {
    // Pitched roof cedar plank wash
    q = vec3(wp.x * 0.55, wp.y * 1.35, wp.z * 1.85);
  } else {
    q = wp * 1.1;
  }

  float broad = animeValueNoise3(q * 0.85);
  float stroke = animeValueNoise3(q * 2.75 + vec3(11.3, 4.7, 8.1));
  float fine = animeValueNoise3(q * 6.4 + vec3(3.1, 17.9, 5.2));
  float valueVar = (broad * 0.50 + stroke * 0.35 + fine * 0.15) - 0.5;
  float warmVar = (broad - stroke);
  return vec2(valueVar, warmVar);
}

// Soft 3-5 level cel ramp (painterly smoothstep bands, never harsh binary cutout)
float animeCelRamp(float x, float levels, float softness) {
  float lv = clamp(floor(levels + 0.5), 3.0, 5.0);
  float clamped = clamp(x, 0.0, 0.9999);
  float scaled = clamped * lv;
  float idx = floor(scaled);
  float frac = fract(scaled);
  float feather = mix(0.14, 0.44, clamp(softness, 0.0, 1.0));
  float band = smoothstep(0.5 - feather, 0.5 + feather, frac);
  return (idx + band) / lv;
}
`;

const ANIME_RE_DIRECT_GLSL = /* glsl */ `
void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	float rawNdl = dot( geometryNormal, directLight.direction );
	float wrap = mix( 0.14, 0.30, clamp( uShadowSoftness, 0.0, 1.0 ) );
	float wrappedNdl = clamp( ( rawNdl + wrap ) / ( 1.0 + wrap ), 0.0, 1.0 );

	// Combine geometric facing with softly feathered PCF shadow mask (gentle shadow floor avoids harsh dark stripes)
	float softEdge = mix( 0.12, 0.30, clamp( uShadowSoftness, 0.0, 1.0 ) );
	float shadowRaw = smoothstep( 0.5 - softEdge - 0.30, 0.5 + softEdge + 0.30, gAnimeShadow );
	float shadowClean = mix( 0.16, 1.0, shadowRaw );
	float litScalar = wrappedNdl * shadowClean;

	// Soft 3-5 level anime cel ramp
	float celStepped = animeCelRamp( litScalar, uToonLevels, uShadowSoftness );
	float celFactor = mix( litScalar, celStepped, uCelStrength );

	// Subtle directional face separation on shadowed side so trusses & pilasters keep crisp 3D facets
	float planeSplit = smoothstep( -0.55, 0.55, rawNdl );
	vec3 warmDirect = directLight.color * uSunTint;
	reflectedLight.directDiffuse += warmDirect * celFactor * BRDF_Lambert( material.diffuseColor );

	// Airy cool-blue-grey anime shadow bounce on shadowed faces (keeps shadows luminous & colorful!)
	float inShadow = ( 1.0 - celFactor );
	vec3 shadowLift = uShadowColor * ( 0.085 + 0.065 * planeSplit ) * clamp( uAmbientIntensity, 0.3, 2.2 );
	reflectedLight.indirectDiffuse += shadowLift * inShadow * material.diffuseColor;

	// Suppress harsh plastic/metallic GGX specular; keep ONLY broad sunlit floor satin sheen or piano gloss
	if ( uFloorSheen > 0.001 ) {
		vec3 halfDir = normalize( directLight.direction + geometryViewDir );
		float nh = saturate( dot( geometryNormal, halfDir ) );
		float specBroad = pow( nh, 10.0 );
		float specSoft = smoothstep( 0.05, 0.68, specBroad ) * shadowRaw * smoothstep( 0.0, 0.30, rawNdl );
		reflectedLight.directSpecular += warmDirect * specSoft * uFloorSheen * vec3( 1.0, 0.91, 0.70 );
	}
}
`;

export interface AnimeEnvMaterialRig {
  setRenderMode: (mode: 'anime' | 'original') => void;
  updateFromStyle: (style: AnimeStyleConfig, lightmapIntensity: number) => void;
  rebindLightmap: (lightmapTex: THREE.Texture | null, lightmapIntensity: number) => void;
  getGlassAndHiddenPrepassMeshes: () => THREE.Mesh[];
  dispose: () => void;
}

/**
 * Builds dual Original + 90s Hand-Painted Anime material tables for a loaded GLB arena,
 * enabling instant zero-flicker A/B switching ('original' <-> 'anime') and live slider updates.
 */
export function buildAnimeEnvMaterialRig(
  arenaScene: THREE.Object3D,
  maxAniso: number,
  sceneId: Scene3DId = 'shohoku_gym'
): AnimeEnvMaterialRig {
  const isKamakura = sceneId === 'kamakura_crossing';
  const sharedUniforms: AnimeSharedUniforms = {
    uToonLevels: { value: 4.0 },
    uShadowSoftness: { value: isKamakura ? 0.38 : 0.45 },
    uAmbientIntensity: { value: isKamakura ? 1.12 : 1.15 },
    uAoStrength: { value: isKamakura ? 0.48 : 0.55 },
    uTextureDetail: { value: isKamakura ? 0.78 : 0.72 },
    uPainterlyStrength: { value: isKamakura ? 0.54 : 0.62 },
    uInternalEdgeStrength: { value: isKamakura ? 0.82 : 0.85 },
    uSunTint: { value: new THREE.Color(isKamakura ? '#FFF5DC' : '#FFF2D4') },
    uShadowColor: { value: new THREE.Color(isKamakura ? '#4E6E8A' : '#5B707D') },
    uFloorBounceColor: { value: new THREE.Color(isKamakura ? '#8EBAD8' : '#E3A857') },
  };

  interface MeshEntry {
    mesh: THREE.Mesh;
    originalMat: THREE.Material | THREE.Material[];
    animeMat: THREE.Material | THREE.Material[];
    hasUv2: boolean;
  }

  const meshEntries: MeshEntry[] = [];
  const createdAnimeMats: THREE.MeshStandardMaterial[] = [];
  const animeLightmappedMats: THREE.MeshStandardMaterial[] = [];
  const normalScaledEntries: Array<{ mat: THREE.MeshStandardMaterial; baseScale: THREE.Vector2 }> = [];
  const prepassExcludedMeshes: THREE.Mesh[] = [];

  // Cache per (originalMaterial + category + hasUv2) so identical materials share compiled shaders cleanly
  const cloneCache = new Map<string, THREE.MeshStandardMaterial>();

  const createAnimeVariant = (
    orig: THREE.Material,
    meshName: string,
    hasUv2: boolean
  ): THREE.Material => {
    const stdOrig = orig as THREE.MeshStandardMaterial;
    if (!stdOrig || !stdOrig.isMeshStandardMaterial) {
      return orig;
    }

    const category = classifyArenaMaterial(meshName, stdOrig.name || '', sceneId);
    // Keep crossing signals un-shared per mesh so Top/Bot flashing states never collide!
    const cacheKey =
      category === 'crossing_signal'
        ? `${stdOrig.uuid}|${meshName}|${category}`
        : `${stdOrig.uuid}|${category}|${hasUv2 ? 'uv2' : 'nouv2'}`;
    const cached = cloneCache.get(cacheKey);
    if (cached) return cached;

    const spec = CATEGORY_SPECS[category];
    const mat = stdOrig.clone();
    mat.name = `${stdOrig.name || 'ArenaMat'}_Anime`;

    // Enforce crisp texture filtering
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = maxAniso;
    }
    if (mat.normalMap) {
      mat.normalMap.colorSpace = THREE.NoColorSpace;
      mat.normalMap.anisotropy = maxAniso;
    }

    // Suppress plastic / metallic PBR reflection sheen completely (except convex mirror)
    const isConvexMirror =
      isKamakura &&
      (meshName.toLowerCase().includes('mirror') ||
        (stdOrig.name || '').toLowerCase().includes('mirror'));
    if (isConvexMirror && stdOrig.metalness > 0.5) {
      mat.metalness = 0.72;
      mat.roughness = 0.14;
      mat.envMap = stdOrig.envMap;
      mat.envMapIntensity = 0.95;
    } else {
      mat.metalness = spec.metalness;
      mat.metalnessMap = null;
      mat.roughness = spec.roughness;
      mat.roughnessMap = null;
      mat.envMap = null;
      mat.envMapIntensity = 0.0;
    }

    // Special category tuning matching Reference 2 / Kamakura Reference Figure 1
    if (category === 'sky') {
      // Bright luminous warm afternoon sky outside high windows (NEVER flat grey!)
      mat.color.set('#FFFDF6');
      mat.emissive.set('#FFF8E6');
      mat.emissiveMap = mat.map;
      mat.emissiveIntensity = 1.06;
    } else if (category === 'coastal_sky') {
      // Bright luminous 90s summer anime blue sky dome with cumulus clouds
      mat.color.set('#FFFFFF');
      mat.side = THREE.DoubleSide;
      mat.fog = false;
    } else if (category === 'coastal_foliage') {
      mat.side = THREE.DoubleSide;
      // Enforce clean alpha-cutout masking so alpha-card leaves never leave transparent quad fringes
      if (mat.transparent || mat.alphaMap || mat.alphaTest > 0) {
        mat.alphaTest = Math.max(mat.alphaTest || 0, 0.42);
        mat.transparent = false;
        mat.depthWrite = true;
      }
    } else if (category === 'crossing_signal') {
      // Keep dynamic emissive intact (driven live per frame by KamakuraCrossingAnimator)
      mat.roughness = 0.24;
    } else if (category === 'glass') {
      const isWindowGlass = (stdOrig.name || '').toLowerCase().includes('window');
      mat.transparent = true;
      mat.opacity = isKamakura ? 0.28 : isWindowGlass ? 0.07 : 0.19;
      mat.depthWrite = false;
      mat.color.set(isKamakura ? '#B8D8EE' : isWindowGlass ? '#F8FCFF' : '#EAF4FA');
      mat.roughness = 0.16;
    } else if (category === 'lamp_bulb') {
      // Soft restrained warm bulb so natural window sunlight carries the mood
      mat.color.set('#FFF6DD');
      mat.emissive.set('#FFECC0');
      mat.emissiveIntensity = 0.56;
    } else if (category === 'signage') {
      const mLower = (stdOrig.name || '').toLowerCase();
      if (mLower.includes('banner') && mat.map) {
        mat.emissiveMap = mat.map;
        mat.emissive.set('#FFF9EE');
        mat.emissiveIntensity = 0.16;
      } else if (mLower.includes('scoreboard')) {
        mat.emissiveIntensity = Math.min(0.48, Math.max(0.32, stdOrig.emissiveIntensity || 0.38));
      } else if (mLower.includes('exit')) {
        mat.emissiveIntensity = 0.48;
      }
    } else if (category === 'piano') {
      mat.color.set('#1C212A');
      mat.roughness = 0.38;
    }

    if (mat.normalMap) {
      normalScaledEntries.push({
        mat,
        baseScale: mat.normalScale.clone(),
      });
    }

    const tintColor = new THREE.Color(spec.albedoTint);
    const matKey = `anime_env_${category}_${hasUv2 ? 'uv2' : 'plain'}`;
    mat.customProgramCacheKey = () => matKey;

    mat.onBeforeCompile = (shader) => {
      // Attach shared live uniforms
      shader.uniforms.uToonLevels = sharedUniforms.uToonLevels;
      shader.uniforms.uShadowSoftness = sharedUniforms.uShadowSoftness;
      shader.uniforms.uAmbientIntensity = sharedUniforms.uAmbientIntensity;
      shader.uniforms.uAoStrength = sharedUniforms.uAoStrength;
      shader.uniforms.uTextureDetail = sharedUniforms.uTextureDetail;
      shader.uniforms.uPainterlyStrength = sharedUniforms.uPainterlyStrength;
      shader.uniforms.uInternalEdgeStrength = sharedUniforms.uInternalEdgeStrength;
      shader.uniforms.uSunTint = sharedUniforms.uSunTint;
      shader.uniforms.uShadowColor = sharedUniforms.uShadowColor;
      shader.uniforms.uFloorBounceColor = sharedUniforms.uFloorBounceColor;

      // Per-category constants
      shader.uniforms.uAlbedoTint = { value: tintColor };
      shader.uniforms.uAlbedoGain = { value: spec.albedoGain };
      shader.uniforms.uAlbedoLift = { value: spec.albedoLift };
      shader.uniforms.uAlbedoDesat = { value: spec.albedoDesat };
      shader.uniforms.uCelStrength = { value: spec.celStrength };
      shader.uniforms.uPainterlyMode = { value: spec.painterlyMode };
      shader.uniforms.uPainterlyScale = { value: spec.painterlyScale };
      shader.uniforms.uPreserveSharpDetail = { value: spec.preserveSharpDetail };
      shader.uniforms.uFloorSheen = { value: spec.floorSheen };
      shader.uniforms.uPlankCreaseBoost = { value: spec.plankCreaseBoost };
      shader.uniforms.uWallSeamBoost = { value: spec.wallSeamBoost };
      shader.uniforms.uSkyMode = { value: spec.skyMode };

      // 1. Vertex shader: pass world position & world normal for swimming-free painterly brush variation
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vAnimeWorldPos;
varying vec3 vAnimeWorldNormal;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vec4 animeWp4 = modelMatrix * vec4( transformed, 1.0 );
vAnimeWorldPos = animeWp4.xyz;
vAnimeWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );`
        );

      // 2. Fragment shader: inject uniforms, painterly wash, soft cel ramp & clean AO
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
${ANIME_NOISE_AND_CEL_GLSL}`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
if ( uSkyMode > 1.5 ) {
  // Luminous 90s anime summer coastal sky dome (calibrated in linear HDR for AgX: vivid cerulean + crisp sunlit clouds!)
  vec3 skyCol = diffuseColor.rgb;
  float skyLuma = dot( skyCol, vec3( 0.2126, 0.7152, 0.0722 ) );
  float blueness = clamp( skyCol.b - skyCol.r, 0.0, 1.0 );
  float cloudMask = smoothstep( 0.28, 0.72, skyLuma ) * ( 1.0 - smoothstep( 0.08, 0.34, blueness ) );
  // Keep cerulean rich and clouds luminous warm-white under AgX without clipping into flat grey
  skyCol = skyCol * mix( 1.24, 1.48, cloudMask ) + vec3( 0.012, 0.035, 0.068 ) * ( 1.0 - cloudMask );
  diffuseColor.rgb = skyCol;
} else if ( uSkyMode > 0.5 ) {
  // Radiant afternoon sunlit sky outside clerestory windows (calibrated in linear HDR for AgX -> #FFFDF5 + soft sky blue!)
  float skyH = clamp( ( vAnimeWorldPos.y - 4.7 ) / 2.2, 0.0, 1.0 );
  vec3 warmSunGlow = vec3( 6.6, 6.2, 5.1 );   // Luminous warm afternoon sun-white post-AgX (#FFFDF5)
  vec3 airySkyBlue = vec3( 3.3, 4.4, 5.5 );   // Bright pale sunlit afternoon sky blue post-AgX
  vec3 sunWash = mix( warmSunGlow, airySkyBlue, smoothstep( 0.35, 0.98, skyH ) * 0.44 );
  // Subtle sunlit cloud/foliage hint without ever dropping into dull grey
  float texL = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
  vec3 softExterior = mix( vec3( 3.2, 3.8, 3.0 ), sunWash, smoothstep( 0.08, 0.45, texL ) );
  diffuseColor.rgb = mix( sunWash, softExterior, 0.22 );
} else {
  // Texture Detail control: tame noisy photographic micro-contrast while keeping court lines & signage razor-sharp
  float texLuma = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
  float detailT = clamp( uTextureDetail, 0.0, 1.5 );
  if ( uPreserveSharpDetail < 0.85 ) {
    float flattenAmt = ( 1.0 - clamp( detailT, 0.0, 1.0 ) ) * 0.42 * ( 1.0 - uPreserveSharpDetail );
    vec3 softMid = mix( diffuseColor.rgb, vec3( texLuma * 0.85 + 0.15 ) * normalize( max( diffuseColor.rgb, vec3( 0.01 ) ) ) * max( texLuma, 0.22 ), flattenAmt );
    diffuseColor.rgb = mix( diffuseColor.rgb, softMid, 0.65 );
  }
  if ( detailT > 1.0 ) {
    float crispBoost = ( detailT - 1.0 ) * 0.24;
    diffuseColor.rgb = max( vec3( 0.0 ), diffuseColor.rgb + ( diffuseColor.rgb - vec3( texLuma ) ) * crispBoost );
  }

  // Optional per-category saturation easing (e.g. airy ochre-tan roof planks & powder-slate trusses)
  if ( uAlbedoDesat > 0.001 ) {
    float dLuma = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( dLuma ), uAlbedoDesat );
  }

  // Per-material 90s anime background color calibration
  diffuseColor.rgb = diffuseColor.rgb * uAlbedoTint * uAlbedoGain + vec3( uAlbedoLift );

  // Subtle hand-inked architectural seam reinforcement on roof wood planks & wainscoting vertical slats
  if ( uPlankCreaseBoost > 0.001 ) {
    float plankSeam = smoothstep( 0.28, 0.09, texLuma );
    float seamStr = plankSeam * uPlankCreaseBoost * clamp( uInternalEdgeStrength, 0.0, 2.0 );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.085, 0.062, 0.048 ), clamp( seamStr, 0.0, 0.58 ) );
  }
  if ( uWallSeamBoost > 0.001 ) {
    float wallSeam = smoothstep( 0.20, 0.08, texLuma );
    float seamStr = wallSeam * uWallSeamBoost * clamp( uInternalEdgeStrength, 0.0, 2.0 );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.055, 0.085, 0.092 ), clamp( seamStr, 0.0, 0.45 ) );
  }

  // World-space locked gouache / watercolor hand-painted tonal & hue variation
  if ( uPainterlyScale > 0.001 && uPainterlyStrength > 0.001 ) {
    vec2 brush = animePainterlyBrush( vAnimeWorldPos, uPainterlyMode );
    float pAmp = clamp( uPainterlyStrength, 0.0, 1.5 ) * uPainterlyScale;
    float valueMod = 1.0 + brush.x * 0.13 * pAmp;
    vec3 hueShift = vec3( 1.0 + brush.y * 0.045 * pAmp, 1.0 + brush.y * 0.012 * pAmp, 1.0 - brush.y * 0.055 * pAmp );
    diffuseColor.rgb = max( vec3( 0.0 ), diffuseColor.rgb * valueMod * hueShift );
  }
}`
        )
        .replace(
          '#include <lights_physical_pars_fragment>',
          THREE.ShaderChunk.lights_physical_pars_fragment.replace(
            /void RE_Direct_Physical\([\s\S]*?\n\}/,
            ANIME_RE_DIRECT_GLSL
          )
        )
        .replace(
          '#include <lights_fragment_begin>',
          THREE.ShaderChunk.lights_fragment_begin
            .replace(
              'getDirectionalLightInfo( directionalLight, directLight );',
              'getDirectionalLightInfo( directionalLight, directLight );\ngAnimeShadow = 1.0;'
            )
            .replace(
              'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;',
              'gAnimeShadow = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;'
            )
        )
        .replace(
          '#include <lights_fragment_maps>',
          `#if defined( RE_IndirectDiffuse )
  // Restrained, airy 90s anime ambient bounce (warm honey court bounce upward + cool sky downward)
  float upBounce = smoothstep( 0.15, -0.85, vAnimeWorldNormal.y );
  irradiance += uFloorBounceColor * upBounce * 0.16 * clamp( uAmbientIntensity, 0.3, 2.2 );

  #ifdef USE_LIGHTMAP
    vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
    float lmLuma = dot( lightMapTexel.rgb, vec3( 0.299, 0.587, 0.114 ) );
    // Clean, non-muddy architectural AO from baked Cycles GI (tints crevices cool slate, never black!)
    float aoMask = smoothstep( 0.04, 0.70, lmLuma );
    float aoW = clamp( uAoStrength, 0.0, 1.5 );
    float aoScalar = mix( 1.0, mix( 0.48, 1.05, aoMask ), min( aoW, 1.0 ) );
    if ( aoW > 1.0 ) {
      aoScalar *= mix( 1.0, mix( 0.62, 1.0, aoMask ), aoW - 1.0 );
    }
    vec3 aoColorTint = mix( uShadowColor * 1.18, vec3( 1.0 ), mix( 1.0, aoMask, min( aoW, 1.0 ) * 0.45 ) );
    irradiance *= aoScalar * aoColorTint;
    // Blend restrained warm Cycles indirect bounce so ceiling & walls glow with sunlit hardwood reflection
    irradiance += lightMapTexel.rgb * lightMapIntensity * 0.34;
  #endif
#endif`
        );

      // For bright exterior sky, output calibrated linear HDR sky directly (for AgX!)
      if (category === 'sky' || category === 'coastal_sky') {
        shader.fragmentShader = shader.fragmentShader.replace(
          'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;',
          'vec3 outgoingLight = diffuseColor.rgb;'
        );
      }
    };

    mat.needsUpdate = true;
    cloneCache.set(cacheKey, mat);
    createdAnimeMats.push(mat);
    if (hasUv2) {
      animeLightmappedMats.push(mat);
    }
    return mat;
  };

  // Traverse arena meshes once, snapshot original materials, and build paired anime materials
  arenaScene.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const lower = (mesh.name || '').toLowerCase();
    const hasUv2 = Boolean(mesh.geometry?.attributes?.uv1);

    // Exclude transparent window/backboard glass, lamp bulbs, woven nets & coastal sky/ocean/catenary wires/alpha-card foliage
    // from the Normal+Depth edge prepass so crisp architectural structure behind/around them outlines cleanly
    // and alpha-cutout foliage cards NEVER draw stray quad outlines across the sky!
    const origMatsCheck = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const hasAlphaCutout = origMatsCheck.some((mt) => {
      const std = mt as THREE.MeshStandardMaterial | undefined;
      return Boolean(std && (std.alphaTest > 0 || std.alphaMap || std.transparent));
    });
    if (
      lower.includes('windowglass') ||
      lower.includes('backboard_glass') ||
      lower.includes('lampbulb') ||
      lower.includes('woven_net') ||
      lower.includes('banner_zenkoku_ropes') ||
      (isKamakura &&
        (lower.includes('anim_skydome') ||
          lower.includes('skydome') ||
          lower.includes('anim_oceanwater') ||
          lower.includes('ocean_water') ||
          lower.includes('catenary') ||
          lower.includes('wire') ||
          lower.includes('glass') ||
          lower.includes('anim_signalred') ||
          lower.includes('tree') ||
          lower.includes('hydrangea') ||
          lower.includes('shrub') ||
          lower.includes('foliage') ||
          lower.includes('leaf') ||
          lower.includes('flower') ||
          hasAlphaCutout))
    ) {
      prepassExcludedMeshes.push(mesh);
    }

    // Leave Anim_OceanWater untouched (driven by KamakuraCrossingAnimator's custom Shonan ocean shader!)
    if (isKamakura && (lower.includes('anim_oceanwater') || lower.includes('ocean_water'))) {
      return;
    }

    const origMat = mesh.material;
    if (!origMat) return;

    const animeMat = Array.isArray(origMat)
      ? origMat.map((m) => createAnimeVariant(m, mesh.name || '', hasUv2))
      : createAnimeVariant(origMat, mesh.name || '', hasUv2);

    meshEntries.push({
      mesh,
      originalMat: origMat,
      animeMat,
      hasUv2,
    });
  });

  let activeMode: 'anime' | 'original' | null = null;

  return {
    setRenderMode(mode: 'anime' | 'original') {
      if (activeMode === mode) return;
      activeMode = mode;
      for (let i = 0; i < meshEntries.length; i++) {
        const entry = meshEntries[i];
        entry.mesh.material = mode === 'anime' ? entry.animeMat : entry.originalMat;
      }
    },

    updateFromStyle(style: AnimeStyleConfig, lightmapIntensity: number) {
      sharedUniforms.uToonLevels.value = THREE.MathUtils.clamp(style.toonShadingLevels, 3, 5);
      sharedUniforms.uShadowSoftness.value = THREE.MathUtils.clamp(style.shadowSoftness, 0, 1);
      sharedUniforms.uAmbientIntensity.value = THREE.MathUtils.clamp(style.ambientLightIntensity, 0.3, 2.2);
      sharedUniforms.uAoStrength.value = THREE.MathUtils.clamp(style.ambientOcclusionStrength, 0, 1.5);
      sharedUniforms.uTextureDetail.value = THREE.MathUtils.clamp(style.textureDetail, 0, 1.5);
      sharedUniforms.uPainterlyStrength.value = THREE.MathUtils.clamp(style.painterlyTextureStrength, 0, 1.5);
      sharedUniforms.uInternalEdgeStrength.value = THREE.MathUtils.clamp(style.internalEdgeStrength, 0, 2.0);

      // Shift sun tint slightly warmer/cooler with colorWarmth while preserving classic 90s afternoon gold
      const warmth = THREE.MathUtils.clamp(style.colorWarmth, -0.5, 0.5);
      if (isKamakura) {
        sharedUniforms.uSunTint.value.setRGB(
          1.0 + Math.max(0, warmth) * 0.12,
          0.97 + warmth * 0.04,
          0.88 - warmth * 0.16
        );
      } else {
        sharedUniforms.uSunTint.value.setRGB(
          1.0 + Math.max(0, warmth) * 0.14,
          0.95 + warmth * 0.04,
          0.83 - warmth * 0.18
        );
      }

      // Scale normal maps smoothly by textureDetail so photo-grit softens cleanly into hand-painted planes
      const normFactor = THREE.MathUtils.lerp(0.16, 1.05, THREE.MathUtils.clamp(style.textureDetail / 1.2, 0, 1));
      for (let i = 0; i < normalScaledEntries.length; i++) {
        const e = normalScaledEntries[i];
        e.mat.normalScale.set(e.baseScale.x * normFactor, e.baseScale.y * normFactor);
      }

      for (let i = 0; i < animeLightmappedMats.length; i++) {
        animeLightmappedMats[i].lightMapIntensity = lightmapIntensity;
      }
    },

    rebindLightmap(lightmapTex: THREE.Texture | null, lightmapIntensity: number) {
      for (let i = 0; i < animeLightmappedMats.length; i++) {
        const m = animeLightmappedMats[i];
        m.lightMap = lightmapTex;
        m.lightMapIntensity = lightmapTex ? lightmapIntensity : 0.0;
        m.needsUpdate = true;
      }
    },

    getGlassAndHiddenPrepassMeshes() {
      return prepassExcludedMeshes;
    },

    dispose() {
      // Restore original materials before disposing clones
      for (let i = 0; i < meshEntries.length; i++) {
        meshEntries[i].mesh.material = meshEntries[i].originalMat;
      }
      for (let i = 0; i < createdAnimeMats.length; i++) {
        createdAnimeMats[i].dispose();
      }
    },
  };
}
