import { beatWindow } from '../utils/hitWindow.js';
import * as THREE from 'three';
import { continueRender, delayRender, staticFile } from 'remotion';
import { studioUrl, type DrumPiece, type HiHatVisualStyle, type RhythmThemeConfig, type TimedDrumHit } from '@kodo/shared';
import { eclipseAtlas, eclipseHeadHeights } from './EclipseAtlas.js';
import { ryuAtlas, ryuHeadHeights, devilsAtlas, champlooAtlas, konohaAtlas, lionAtlas, lodossAtlas, ff10Atlas } from './RyuAtlas.js';
import {
  RHYTHM_VISIBLE_AHEAD_BEATS,
  RHYTHM_VISIBLE_BEHIND_BEATS,
  RHYTHM_BEAT_WIDTH,
  projectedStaffAngle,
  evaluateLanePoint,
  getBeatSpacing,
  offsetOnBeat,
  getNoteState,
} from './RhythmPathMapping.js';
import { hashString, seededRandom, seededSigned, smoothstep } from '../utils/deterministic.js';

/**
 * Scene-aware Chibi Hi-Hat Atlas Registry:
 *
 *  - `shohoku` (`shohoku_chibi_atlas.png`, 1536×2560, 3 cols × 5 rows):
 *      Row 0: Sakuragi (樱木花道) | Row 1: Rukawa (流川枫) | Row 2: Akagi (赤木刚宪)
 *      Row 3: Mitsui (三井寿)     | Row 4: Miyagi (宫城良田)
 *
 *  - `kamakura` (`kamakura_chibi_atlas.png`, 1536×3072, 3 cols × 6 rows):
 *      Row 0: Haruko (赤木晴子)   | Row 1: Sendoh (仙道彰) | Row 2: Ryonan/Shonan Chibi
 *      Row 3: Maki (牧绅一)       | Row 4: Hanagata (花形透) | Row 5: Fujima (藤真健司)
 *
 *   Col 0: Default  |  Col 1: Hit  |  Col 2: Perfect Hit (with yellow star!)
 *
 * Per-cell heights measure the connected head silhouette in the 512px source cell.
 * Exclude the detached star and transparent padding when normalizing each expression.
 */
export type ChibiAtlasId = 'shohoku' | 'kamakura' | 'eclipse' | 'ryu' | 'champloo' | 'dmc' | 'konoha' | 'lion' | 'zoe2' | 'lodoss' | 'ff10';

export function chibiAtlasForStyle(style: HiHatVisualStyle): ChibiAtlasId | null {
  switch (style) {
    case 'chibi_eclipse': return 'eclipse';
    case 'chibi_dmc': return 'dmc';
    case 'chibi_champloo': return 'champloo';
    case 'chibi_konoha': return 'konoha';
    case 'chibi_lion': return 'lion';
    case 'chibi_lodoss': return 'lodoss';
    case 'chibi_zoe2': return 'zoe2';
    case 'chibi_ryu': return 'ryu';
    case 'chibi_kamakura': return 'kamakura';
    case 'chibi_shohoku': return 'shohoku';
    case 'chibi_ff10': return 'ff10';
    case 'tactical': return null;
  }
}

interface ChibiAtlasSpec {
  id: ChibiAtlasId;
  cols: number;
  rows: number;
  relativePath: string;
  prepareAtlas?: (source: HTMLImageElement) => HTMLCanvasElement;
  headAnchorXNorm: number;
  headAnchorYNorm: number;
  headHeights: ReadonlyArray<readonly [number, number, number]>;
  label: string;
}

const CHIBI_ATLAS_SPECS: Record<ChibiAtlasId, ChibiAtlasSpec> = {
  shohoku: {
    id: 'shohoku',
    cols: 3,
    rows: 5,
    relativePath: 'sprites/shohoku_chibi_atlas.png',
    headAnchorXNorm: 234 / 512,
    headAnchorYNorm: 256 / 512,
    headHeights: [
      [309, 309, 309],
      [314, 315, 314],
      [288, 288, 288],
      [302, 302, 302],
      [315, 315, 317],
    ],
    label: 'Shohoku 5',
  },
  kamakura: {
    id: 'kamakura',
    cols: 3,
    rows: 6,
    relativePath: 'sprites/kamakura_chibi_atlas.png',
    headAnchorXNorm: 234 / 512,
    headAnchorYNorm: 263.5 / 512,
    headHeights: [
      [359, 359, 359],
      [368, 368, 370],
      [318, 318, 320],
      [361, 361, 361],
      [345, 342, 345],
      [313, 313, 313],
    ],
    label: 'Kamakura 6',
  },
  eclipse: {
    id: 'eclipse',
    cols: 3,
    rows: 6,
    relativePath: 'sprites/eclipse_chibi.webp',
    prepareAtlas: eclipseAtlas,
    headAnchorXNorm: 234 / 512,
    headAnchorYNorm: 0.5,
    headHeights: eclipseHeadHeights,
    label: 'Eclipse 6',
  },
  dmc: {
    id: 'dmc', cols: 3, rows: 6, relativePath: 'sprites/dmc.png',
    prepareAtlas: devilsAtlas, headAnchorXNorm: 234 / 512, headAnchorYNorm: .5,
    headHeights: ryuHeadHeights, label: 'Devil May Cry 3',
  },
  champloo: {
    id: 'champloo', cols: 3, rows: 6, relativePath: 'sprites/champloo.png',
    prepareAtlas: champlooAtlas, headAnchorXNorm: 234 / 512, headAnchorYNorm: .5,
    headHeights: ryuHeadHeights, label: 'Champloo 6',
  },
  konoha: {
    id: 'konoha', cols: 3, rows: 6, relativePath: 'sprites/konoha.png',
    prepareAtlas: konohaAtlas, headAnchorXNorm: 234 / 512, headAnchorYNorm: .5,
    headHeights: ryuHeadHeights, label: 'Konoha 6',
  },
  ff10: {
    id: 'ff10', cols: 3, rows: 6, relativePath: 'sprites/ff10.png',
    prepareAtlas: ff10Atlas, headAnchorXNorm: 234 / 512, headAnchorYNorm: .5,
    headHeights: ryuHeadHeights, label: 'FF10 · Tidus, Yuna, Auron, Rikku, Lulu, Wakka',
  },
  lodoss: {
    id: 'lodoss', cols: 3, rows: 6, relativePath: 'sprites/lodoss.png',
    prepareAtlas: lodossAtlas, headAnchorXNorm: 234 / 512, headAnchorYNorm: .5,
    headHeights: ryuHeadHeights, label: 'Lodoss 6',
  },
  zoe2: {
    id: 'zoe2', cols: 3, rows: 6, relativePath: 'sprites/zoe2.png',
    // Prepacked RGBA cells, normalized to 154px of helmet per 256px cell.
    headAnchorXNorm: 124 / 256, headAnchorYNorm: .5,
    headHeights: Array.from({ length: 6 }, () => [308, 308, 308] as const),
    label: 'Orbital Frames',
  },
  lion: {
    id: 'lion', cols: 3, rows: 6, relativePath: 'sprites/lion.png',
    prepareAtlas: lionAtlas, headAnchorXNorm: 234 / 512, headAnchorYNorm: .5,
    headHeights: ryuHeadHeights, label: 'Lion 6',
  },
  ryu: {
    id: 'ryu',
    cols: 3,
    rows: 6,
    relativePath: 'sprites/ryu.png',
    prepareAtlas: ryuAtlas,
    headAnchorXNorm: 234 / 512,
    headAnchorYNorm: 0.5,
    headHeights: ryuHeadHeights,
    label: 'Ryu 6',
  },
};

// Match the large reference faces in HD. Keep the head size independent of ball presets.
export const HEAD_HEIGHT_FRACTION = 75 / 1080;
// Resting armor widths in the six 256px cells (154px tall). Fit each silhouette
// in a 90 × 75 HD box, allowing for the outline between eighth notes. Use the
// same scale for every expression so a star appearing never shrinks the face.
const ZOE2_HEAD_FRACTIONS = [189, 177, 201, 217, 199, 187].map(width =>
  Math.min(HEAD_HEIGHT_FRACTION, (90 / 1080) * (154 / width))
);
const ROW_PITCH = 1.18;
// Wider than 42° the projected eighth-note spacing falls below a large face's width.
const WIDE_LENS_PROJECTION_Y = 1 / Math.tan(THREE.MathUtils.degToRad(42 / 2));
const MAX_CHIBI_POOL = 72;
const MAX_HALO_POOL = 36;
const MAX_STAR_INSTANCES = 240;

const TRIGGER_ONSET_SEC = -0.015;
const HALO_LIFE_SEC = 0.48;
const STAR_LIFE_SEC = 0.58;

export interface AllocatedChibiHit {
  hit: TimedDrumHit;
  castIndex: number;
  slot: number;
  stack: number;
  effectLife: number;
}

export function getChibiMinGapBeats(scrollRate: number, projectionY: number): number {
  const minGap = projectionY < WIDE_LENS_PROJECTION_Y ? 0.55 : 0.45;
  return minGap / scrollRate;
}

export function getChibiHeadHeightFraction(theme: RhythmThemeConfig): number {
  return theme.lionField ? HEAD_HEIGHT_FRACTION * 0.78 : HEAD_HEIGHT_FRACTION;
}

// Keep regular eighth notes on a single arc. Adjacent Lodoss silhouettes
// span at most 1.08 head heights between their two outer half-widths.
// Leave space for the gold outlines and the recording's timing variations.
export function lodossHeadLayout(spacing: number, projectionY: number) {
  const width = RHYTHM_BEAT_WIDTH * spacing;
  const heightPerDepth = Math.min(2 * HEAD_HEIGHT_FRACTION / projectionY, width * .46 / 1.17);
  return { heightPerDepth, minGapBeats: 1.17 * heightPerDepth / width };
}

// A high tom normally reaches over the upper edge. A simultaneous snare
// or mid tom already limits its radius to the space between the drums.
function lodossRimGap(hits: TimedDrumHit[], beat: number, spacing: number, scale: number) {
  const { first, end } = beatWindow(hits, beat - .32 / spacing, beat + .32 / spacing);
  for (let i = first; i < end; i++) {
    if (hits[i].piece !== 'tom_high') continue;
    let paired = false;
    for (let j = first; j < end; j++) {
      if ((hits[j].piece === 'snare' || hits[j].piece === 'tom_mid')
          && Math.abs(hits[i].globalBeat - hits[j].globalBeat) < 1e-6) paired = true;
    }
    if (!paired) return .61 * scale;
  }
  return .15;
}

export function getChibiRowPitch(theme: RhythmThemeConfig): number {
  const scrollRate = theme.noteScrollRate ?? 1;
  return theme.lionField ? 0.85 : scrollRate < 1 ? 1.04 : ROW_PITCH;
}

export function getChibiRowLift(theme: RhythmThemeConfig, atlasId: ChibiAtlasId): number {
  if (atlasId === 'zoe2' || atlasId === 'ff10') return 0.16;
  if (theme.lionField) return 0.02;
  if (atlasId === 'dmc' || atlasId === 'champloo' || atlasId === 'konoha' || atlasId === 'lion') return 0.07;
  return 0;
}

export function computeChibiHeadCenterY(
  anchorY: number,
  stack: number,
  rowHeight: number,
  rowPitch: number,
  rowLift: number
): number {
  return anchorY + stack * rowHeight * rowPitch + rowHeight * rowLift;
}

// Allocate across the whole score so entering or leaving the viewport and seeking
// never change a face's row. Hits in different rows keep the same horizontal timing.
// Strictly capped at 2 visual rows (stack <= 1.0): lastBeats tracks [row 0, row 0.5, row 1].
export function reserveChibiRow(
  lastBeats: number[],
  beat: number,
  minGapBeats: number,
  compact: boolean,
  allowHalfStep = compact
): number {
  // Near an eighth-note gap only the edges of the helmets meet. Allow a half
  // step there, keeping a whole head of clearance for sixteenths and chords.
  const clearance = minGapBeats * 0.82;
  const g0 = beat - (lastBeats[0] ?? -Infinity);
  const g05 = beat - (lastBeats[1] ?? -Infinity);
  const g1 = beat - (lastBeats[2] ?? -Infinity);

  if (g0 >= minGapBeats && (!compact || g05 >= clearance)) {
    lastBeats[0] = beat;
    return 0;
  }

  if (compact && allowHalfStep && g0 >= clearance && g05 >= minGapBeats && g1 >= clearance) {
    lastBeats[1] = beat;
    return 0.5;
  }

  if (g1 >= minGapBeats && (!compact || g05 >= clearance)) {
    lastBeats[2] = beat;
    return 1;
  }

  // Dense 16ths or chords fill both rows: alternate between row 0 and row 1
  // by choosing whichever has more horizontal breathing room (never stack > 1.0).
  if (g1 > g0) {
    lastBeats[2] = beat;
    return 1;
  }
  lastBeats[0] = beat;
  return 0;
}

export function allocateChibiStackRows(
  timedHits: TimedDrumHit[],
  minGapBeats: number,
  compact: boolean
): AllocatedChibiHit[] {
  const hits = timedHits.filter((hit) => isChibiHihatPiece(hit.piece));
  const result: AllocatedChibiHit[] = [];
  // The practice score includes copies from both neighboring passes. Anchor
  // the cast to the original cymbal order so the seam keeps the same faces.
  const cast = new Map<string, number>();
  if (hits[0]?.globalBeat < 0) {
    for (const hit of hits) {
      if (hit.globalBeat >= 0 && !cast.has(hit.id)) cast.set(hit.id, cast.size);
    }
  }
  const upperRows: number[] = [];
  const pedalRows: number[] = [];
  // A half step works for a steady eighth-note run. Right before a fill, leave
  // the other full row free for the next close hit. A pedal never reserves space
  // above the staff. Look ahead once for the entire score, not on every frame.
  const nextOnLane = new Float64Array(hits.length);
  let nextUpper = Infinity;
  let nextPedal = Infinity;
  for (let i = hits.length - 1; i >= 0; i--) {
    const hit = hits[i];
    if (hit.piece === 'hihat_pedal') {
      nextOnLane[i] = nextPedal;
      nextPedal = hit.globalBeat;
    } else {
      nextOnLane[i] = nextUpper;
      nextUpper = hit.globalBeat;
    }
  }
  for (let i = 0; i < hits.length;) {
    // A simultaneous crash pair shares one horizontal anchor. The pedal
    // already has a separate lane below the staff, so stack it independently.
    let end = i + 1;
    while (end < hits.length && Math.abs(hits[end].globalBeat - hits[i].globalBeat) < 1e-6) {
      end++;
    }
    const effectLife = end < hits.length
      ? THREE.MathUtils.clamp((hits[end].timeSec - hits[i].timeSec) * 0.93, 0.105, HALO_LIFE_SEC)
      : HALO_LIFE_SEC;
    let upperCount = 0;
    let pedalCount = 0;
    for (let j = i; j < end; j++) {
      if (hits[j].piece === 'hihat_pedal') pedalCount++;
      else upperCount++;
    }
    let topSlot: number | undefined;
    for (let j = i; j < end; j++) {
      const hit = hits[j];
      const pedal = hit.piece === 'hihat_pedal';
      const slot = pedal
        ? resolveHihatSlot(hit.piece)
        : (topSlot ??= resolveHihatSlot(hit.piece));
      const sameLaneCount = pedal ? pedalCount : upperCount;
      const row = reserveChibiRow(
        pedal ? pedalRows : upperRows,
        hit.globalBeat,
        minGapBeats,
        compact,
        compact && sameLaneCount === 1 && nextOnLane[j] - hit.globalBeat >= minGapBeats * .82
      );
      result.push({
        hit,
        castIndex: cast.get(hit.id) ?? j,
        slot,
        stack: pedal ? -row : row,
        effectLife,
      });
    }
    i = end;
  }
  return result;
}

export function isChibiHihatPiece(piece: DrumPiece): boolean {
  return (
    piece === 'hihat_closed' ||
    piece === 'hihat_open' ||
    piece === 'hihat_pedal' ||
    piece === 'crash_1' ||
    piece === 'crash_2' ||
    piece === 'ride' ||
    piece === 'ride_bell'
  );
}

function resolveHihatSlot(piece: DrumPiece): number {
  switch (piece) {
    case 'crash_2':
      return 10.65;
    case 'crash_1':
      return 10.45;
    case 'hihat_open':
    case 'hihat_closed':
      return 9.95;
    case 'ride_bell':
    case 'ride':
      return 9.75;
    case 'hihat_pedal':
      return -1.05;
    default:
      return 9.95;
  }
}

function resolveSpriteAssetUrl(raw: string): string {
  if (!raw) return '';
  if (
    raw.startsWith('http://') ||
    raw.startsWith('https://') ||
    raw.startsWith('data:') ||
    raw.startsWith('blob:')
  ) {
    return raw;
  }
  try {
    const isRemotionBundle =
      typeof window !== 'undefined' &&
      Boolean((window as unknown as { remotion_staticBase?: string }).remotion_staticBase);
    if (isRemotionBundle) {
      return staticFile(raw.replace(/^\/+/, ''));
    }
  } catch {
    // Fallback to root-relative path below
  }
  return studioUrl(raw.startsWith('/') ? raw : `/${raw}`);
}

function isPerfectChibiHit(hit: TimedDrumHit): boolean {
  if (hit.articulation === 'accent') return true;
  if (
    hit.piece === 'crash_1' ||
    hit.piece === 'crash_2' ||
    hit.piece === 'ride_bell' ||
    hit.piece === 'hihat_open' ||
    hit.articulation === 'open'
  ) {
    return true;
  }
  if (hit.velocity >= 0.78) return true;
  // Strong downbeats (beat 1 or beat 3)
  if (Math.abs(hit.beat - 1) < 0.08 || Math.abs(hit.beat - 3) < 0.08) return true;
  return false;
}

// ---------------------------------------------------------------------------
// 1. Alpha-Cutout Chibi Sprite Shader with Silhouette-Hugging Golden Contour
//    - ZERO rectangular card backing!
//    - 16-tap dual-radius alpha dilation computes a crisp thin warm-golden
//      contour (#FFE39E / #E9BA73) hugging hair spikes, ears, chin, and star.
//    - Clamped strictly inside each 512×512 atlas cell to prevent neighbor bleed.
// ---------------------------------------------------------------------------
const CHIBI_SPRITE_VERT = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CHIBI_SPRITE_FRAG = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform vec2 uCellMin;        // Bottom-left UV of active atlas cell
  uniform vec2 uCellSize;       // (1/3, 1/5)
  uniform vec3 uRimInnerColor;  // #FFE39E warm luminous gold
  uniform vec3 uRimOuterColor;  // #E9BA73 champagne gold
  uniform float uTriggerGlow;   // 0..1 trigger peak envelope
  uniform float uApproachT;     // 0..1 approach anticipation
  uniform float uIsPerfect;     // 1.0 for Perfect Hit (Col 2), 0.0 otherwise
  uniform float uOpacity;       // visibility * releaseFade

  varying vec2 vUv;

  float sampleCellAlpha(vec2 localUv) {
    // Hard-clip outside [0, 1] cell bounds so dilation NEVER samples adjacent cells
    if (localUv.x <= 0.002 || localUv.x >= 0.998 || localUv.y <= 0.002 || localUv.y >= 0.998) {
      return 0.0;
    }
    vec2 atlasUv = uCellMin + localUv * uCellSize;
    return texture2D(uAtlas, atlasUv).a;
  }

  void main() {
    if (uOpacity < 0.005) discard;

    vec2 atlasUv = uCellMin + clamp(vUv, vec2(0.002), vec2(0.998)) * uCellSize;
    vec4 tex = texture2D(uAtlas, atlasUv);
    float spriteAlpha = tex.a;

    // 16-tap circular dilation strictly in local cell UV space (symmetric on 512x512 cell)
    // Inner radius: thin crisp silhouette-hugging golden contour (~7-10px in 512px cell)
    // Outer radius: delicate warm golden aura halo (~16-22px in 512px cell)
    float rInner = mix(0.0155, 0.0215, clamp(uTriggerGlow + uIsPerfect * 0.35, 0.0, 1.0));
    float rOuter = mix(0.0320, 0.0440, clamp(uTriggerGlow + uIsPerfect * 0.40, 0.0, 1.0));

    float maxInner = spriteAlpha;
    float sumOuter = spriteAlpha * 0.25;

    // 16-tap circular dilation for tight, smooth silhouette-hugging golden contour (GLSL ES 1.00 safe!)
    for (int i = 0; i < 16; i++) {
      float ang = float(i) * 0.3926990817; // 2 * PI / 16
      vec2 dir = vec2(cos(ang), sin(ang));
      maxInner = max(maxInner, sampleCellAlpha(vUv + dir * rInner));
    }

    // 8-tap outer ring for delicate warm champagne aura halo
    for (int i = 0; i < 8; i++) {
      float ang = float(i) * 0.7853981634; // 2 * PI / 8
      vec2 dir = vec2(cos(ang), sin(ang));
      sumOuter += sampleCellAlpha(vUv + dir * rOuter);
    }

    // Crisp silhouette-hugging golden rim & soft exterior halo
    float rimMask = smoothstep(0.18, 0.72, maxInner);
    float auraMask = clamp(sumOuter / 5.2, 0.0, 1.0);
    auraMask = smoothstep(0.03, 0.82, auraMask);

    // Subtle warm golden lift on chibi artwork during trigger (strictly < 1.15 linear so faces stay crisp & vibrant!)
    vec3 spriteRgb = tex.rgb * (1.0 + uApproachT * 0.04 + uTriggerGlow * (0.09 + uIsPerfect * 0.05));
    spriteRgb += vec3(0.055, 0.038, 0.012) * uTriggerGlow * (0.5 + uIsPerfect * 0.5);

    // Golden contour color: bright champagne-gold hugging edge, softly crossing selective bloom (1.26) on trigger!
    float rimIntensity = 0.96 + uApproachT * 0.14 + uTriggerGlow * (0.48 + uIsPerfect * 0.30);
    vec3 rimRgb = mix(uRimOuterColor, uRimInnerColor, smoothstep(0.15, 0.90, rimMask)) * rimIntensity;

    float rimAlpha = clamp(
      rimMask * (0.88 + uTriggerGlow * 0.12) +
      auraMask * (0.24 + uApproachT * 0.10 + uTriggerGlow * (0.28 + uIsPerfect * 0.14)),
      0.0,
      0.96
    );

    // Porter-Duff straight-alpha compositing: crisp chibi sprite OVER silhouette golden rim
    float outAlpha = spriteAlpha + rimAlpha * (1.0 - spriteAlpha);
    if (outAlpha < 0.008) discard;

    vec3 outRgb = (spriteRgb * spriteAlpha + rimRgb * rimAlpha * (1.0 - spriteAlpha)) / max(outAlpha, 1e-4);
    gl_FragColor = vec4(outRgb, outAlpha * uOpacity);
  }
`;

// ---------------------------------------------------------------------------
// 2. Expanding Golden Halo Ring Shader (behind chibi head on trigger)
//    - Warm #FFE8A3 -> #FFAD55 additive halo ring with crisp inner echo on Perfect Hit
// ---------------------------------------------------------------------------
const CHIBI_HALO_VERT = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CHIBI_HALO_FRAG = /* glsl */ `
  uniform vec3 uCoreColor;    // #FFE8A3
  uniform vec3 uOuterColor;   // #FFAD55
  uniform float uProgress;    // 0 -> 1 over halo life
  uniform float uIsPerfect;   // 1.0 for Perfect Hit, 0.0 for Hit
  uniform float uAlpha;

  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    float ease = 1.0 - pow(1.0 - clamp(uProgress, 0.0, 1.0), 2.5);
    float ringR = mix(0.32, 0.90, ease);
    float ringW = mix(0.055, 0.032, ease) * (1.0 + uIsPerfect * 0.25);
    float mainRing = exp(-pow((r - ringR) / ringW, 2.0));

    // Crisp secondary trailing inner ring on Perfect Hit
    float innerR = mix(0.18, 0.64, ease);
    float innerRing = exp(-pow((r - innerR) / 0.030, 2.0)) * (0.42 + uIsPerfect * 0.45);

    // Soft golden flash disc directly behind the chibi head at onset
    float flash = exp(-r * r * mix(4.2, 8.5, ease)) * pow(max(0.0, 1.0 - uProgress), 2.2) * (0.48 + uIsPerfect * 0.24);

    float fade = pow(max(0.0, 1.0 - uProgress), 1.45);

    // AdditiveBlending multiplies RGB by SrcAlpha -> single-alpha output vec4(col, alpha)
    vec3 col = uOuterColor * (flash * 0.85 + mainRing * 0.72 + innerRing * 0.55);
    col += uCoreColor * (mainRing * 0.92 + innerRing * 0.68 + flash * 0.42);
    float hdrGain = 1.06 + uIsPerfect * 0.28;

    float a = clamp((mainRing * 0.90 + innerRing * 0.62 + flash * 0.50) * fade * uAlpha, 0.0, 0.94);
    if (a < 0.004) discard;

    gl_FragColor = vec4(col * hdrGain, a);
  }
`;

// ---------------------------------------------------------------------------
// 3. Instanced Procedural 4-Point & 5-Point Golden Anime Star Particle Shader
//    - Single draw call for up to 192 crisp spinning anime stars!
//    - #FFF3B0 luminous core -> #FFD166 warm golden rays
// ---------------------------------------------------------------------------
const STAR_PARTICLE_VERT = /* glsl */ `
  attribute float aAlpha;
  attribute float aStarKind;   // 0.0 = 4-point diamond star, 1.0 = 5-point anime star
  attribute float aHdrGain;

  varying vec2 vUv;
  varying float vAlpha;
  varying float vStarKind;
  varying float vHdrGain;

  void main() {
    vUv = uv;
    vAlpha = aAlpha;
    vStarKind = aStarKind;
    vHdrGain = aHdrGain;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const STAR_PARTICLE_FRAG = /* glsl */ `
  uniform vec3 uCoreColor;   // #FFF3B0
  uniform vec3 uRayColor;    // #FFD166

  varying vec2 vUv;
  varying float vAlpha;
  varying float vStarKind;
  varying float vHdrGain;

  // Signed distance to a crisp 5-point star (Inigo Quilez exact polygon star SDF)
  float sdStar5(vec2 p, float r, float rf) {
    const vec2 k1 = vec2(0.809016994375, -0.587785252292);
    const vec2 k2 = vec2(-k1.x, k1.y);
    p.x = abs(p.x);
    p -= 2.0 * max(dot(k1, p), 0.0) * k1;
    p -= 2.0 * max(dot(k2, p), 0.0) * k2;
    p.x = abs(p.x);
    p.y -= r;
    vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
    float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
    return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
  }

  // Crisp 4-point anime sparkle star (concave astroid diamond)
  float sdStar4(vec2 p, float r) {
    vec2 q = abs(p);
    // Rotate 45 deg check for crisp pointed rays
    float dAxis = (q.x + q.y) - r * 0.72;
    float rays = max(
      min(q.x * 2.55 + q.y * 0.55, q.y * 2.55 + q.x * 0.55) - r * 0.72,
      max(q.x, q.y) - r
    );
    return min(dAxis * 0.55 + rays * 0.45, rays);
  }

  void main() {
    if (vAlpha < 0.005) discard;
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    float d4 = sdStar4(p, 0.78);
    float d5 = sdStar5(p, 0.78, 0.44);
    float d = mix(d4, d5, step(0.5, vStarKind));

    // Crisp anime star fill + warm soft glow aura
    float body = 1.0 - smoothstep(-0.04, 0.06, d);
    float core = 1.0 - smoothstep(-0.22, 0.02, d + 0.14);
    float halo = exp(-max(0.0, d) * 6.5) * smoothstep(1.0, 0.25, r) * 0.48;

    vec3 col = mix(uRayColor, uCoreColor, clamp(core * 0.85 + 0.15, 0.0, 1.0));
    float alpha = clamp((body * 0.96 + halo * 0.55) * vAlpha, 0.0, 0.96);
    if (alpha < 0.004) discard;

    gl_FragColor = vec4(col * vHdrGain, alpha);
  }
`;

interface ChibiSpriteSlot {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
}

interface ChibiHaloSlot {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
}

export class ChibiHihatLayer {
  public readonly group = new THREE.Group();

  private quadGeo: THREE.PlaneGeometry;
  private atlasTextures = new Map<ChibiAtlasId, THREE.Texture>();
  private atlasPromises = new Map<ChibiAtlasId, Promise<void>>();
  private loadingAtlases = new Set<ChibiAtlasId>();
  private failedAtlases = new Set<ChibiAtlasId>();
  private delayHandles = new Map<ChibiAtlasId, number>();
  private disposed = false;

  private spritePool: ChibiSpriteSlot[] = [];
  private haloPool: ChibiHaloSlot[] = [];

  private starMesh: THREE.InstancedMesh;
  private starMaterial: THREE.ShaderMaterial;
  private starAlphaAttr: THREE.InstancedBufferAttribute;
  private starKindAttr: THREE.InstancedBufferAttribute;
  private starHdrAttr: THREE.InstancedBufferAttribute;
  private starAlphas = new Float32Array(MAX_STAR_INSTANCES);
  private starKinds = new Float32Array(MAX_STAR_INSTANCES);
  private starHdrs = new Float32Array(MAX_STAR_INSTANCES);

  // Keep the cast order independent of the seek position and the visible window.
  private cachedHitsRef: TimedDrumHit[] | null = null;
  private cachedMinGapBeats = 0;
  private cachedCompact = false;
  private cymbalHits: AllocatedChibiHit[] = [];

  private rimInnerColor = new THREE.Color('#FFE39E');
  private rimOuterColor = new THREE.Color('#E9BA73');
  private haloCoreColor = new THREE.Color('#FFE8A3');
  private haloOuterColor = new THREE.Color('#FFAD55');
  private starCoreColor = new THREE.Color('#FFF3B0');
  private starRayColor = new THREE.Color('#FFD166');

  private tmpMatrix = new THREE.Matrix4();
  private tmpPos = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();
  private tmpScale = new THREE.Vector3();
  private tmpZAxis = new THREE.Vector3(0, 0, 1);

  constructor() {
    this.group.name = 'ChibiHihatLayer';
    this.quadGeo = new THREE.PlaneGeometry(1, 1);

    this.initSpritePool();
    this.initHaloPool();

    const starInit = this.initStarParticles();
    this.starMesh = starInit.mesh;
    this.starMaterial = starInit.material;
    this.starAlphaAttr = starInit.alphaAttr;
    this.starKindAttr = starInit.kindAttr;
    this.starHdrAttr = starInit.hdrAttr;
    this.group.add(this.starMesh);

  }

  private initSpritePool(): void {
    const defaultSpec = CHIBI_ATLAS_SPECS.shohoku;
    const cellSize = new THREE.Vector2(1 / defaultSpec.cols, 1 / defaultSpec.rows);

    for (let i = 0; i < MAX_CHIBI_POOL; i++) {
      const material = new THREE.ShaderMaterial({
        vertexShader: CHIBI_SPRITE_VERT,
        fragmentShader: CHIBI_SPRITE_FRAG,
        uniforms: {
          uAtlas: { value: null },
          uCellMin: { value: new THREE.Vector2(0, 1 - 1 / defaultSpec.rows) },
          uCellSize: { value: cellSize.clone() },
          uRimInnerColor: { value: this.rimInnerColor.clone() },
          uRimOuterColor: { value: this.rimOuterColor.clone() },
          uTriggerGlow: { value: 0 },
          uApproachT: { value: 0 },
          uIsPerfect: { value: 0 },
          uOpacity: { value: 1 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(this.quadGeo, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      this.group.add(mesh);
      this.spritePool.push({ mesh, material });
    }
  }

  private initHaloPool(): void {
    for (let i = 0; i < MAX_HALO_POOL; i++) {
      const material = new THREE.ShaderMaterial({
        vertexShader: CHIBI_HALO_VERT,
        fragmentShader: CHIBI_HALO_FRAG,
        uniforms: {
          uCoreColor: { value: this.haloCoreColor.clone() },
          uOuterColor: { value: this.haloOuterColor.clone() },
          uProgress: { value: 0 },
          uIsPerfect: { value: 0 },
          uAlpha: { value: 0.9 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(this.quadGeo, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 5;
      this.group.add(mesh);
      this.haloPool.push({ mesh, material });
    }
  }

  private initStarParticles(): {
    mesh: THREE.InstancedMesh;
    material: THREE.ShaderMaterial;
    alphaAttr: THREE.InstancedBufferAttribute;
    kindAttr: THREE.InstancedBufferAttribute;
    hdrAttr: THREE.InstancedBufferAttribute;
  } {
    const starGeo = new THREE.PlaneGeometry(1, 1);
    const alphaAttr = new THREE.InstancedBufferAttribute(this.starAlphas, 1);
    const kindAttr = new THREE.InstancedBufferAttribute(this.starKinds, 1);
    const hdrAttr = new THREE.InstancedBufferAttribute(this.starHdrs, 1);
    alphaAttr.setUsage(THREE.DynamicDrawUsage);
    kindAttr.setUsage(THREE.DynamicDrawUsage);
    hdrAttr.setUsage(THREE.DynamicDrawUsage);
    starGeo.setAttribute('aAlpha', alphaAttr);
    starGeo.setAttribute('aStarKind', kindAttr);
    starGeo.setAttribute('aHdrGain', hdrAttr);

    const material = new THREE.ShaderMaterial({
      vertexShader: STAR_PARTICLE_VERT,
      fragmentShader: STAR_PARTICLE_FRAG,
      uniforms: {
        uCoreColor: { value: this.starCoreColor.clone() },
        uRayColor: { value: this.starRayColor.clone() },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.InstancedMesh(starGeo, material, MAX_STAR_INSTANCES);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 8;

    return { mesh, material, alphaAttr, kindAttr, hdrAttr };
  }

  private releaseDelayHandle(atlasId: ChibiAtlasId): void {
    const handle = this.delayHandles.get(atlasId);
    if (handle !== undefined) {
      this.delayHandles.delete(atlasId);
      try {
        continueRender(handle);
      } catch {
        // Ignore if already continued or outside Remotion runtime
      }
    }
  }

  public preloadAtlas(atlasId: ChibiAtlasId, url?: string): Promise<void> {
    if (typeof window === 'undefined' || this.disposed) return Promise.resolve();
    if (this.atlasTextures.has(atlasId) || this.failedAtlases.has(atlasId)) {
      return Promise.resolve();
    }
    const inflight = this.atlasPromises.get(atlasId);
    if (inflight) return inflight;

    const spec = CHIBI_ATLAS_SPECS[atlasId];
    this.loadingAtlases.add(atlasId);

    // Guarantee Remotion CLI/Player waits for the chibi atlas before frame capture
    try {
      const handle = delayRender(`Loading ${spec.label} chibi hi-hat sprite atlas`, {
        timeoutInMilliseconds: 15000,
      });
      this.delayHandles.set(atlasId, handle);
    } catch {
      // Outside Remotion render runtime
    }

    const promise = new Promise<void>((resolve) => {
      const loader = new THREE.TextureLoader();
      const primaryUrl = url ?? resolveSpriteAssetUrl(`/${spec.relativePath}`);
      const fallbackUrl = `/${spec.relativePath}`;

      const finish = () => {
        this.loadingAtlases.delete(atlasId);
        this.releaseDelayHandle(atlasId);
        resolve();
      };

      const applyTexture = (tex: THREE.Texture) => {
        if (this.disposed) {
          tex.dispose();
          finish();
          return;
        }
        if (spec.prepareAtlas) {
          try {
            tex.image = spec.prepareAtlas(tex.image as HTMLImageElement);
          } catch (error) {
            tex.dispose();
            console.error('[Kodo] ' + spec.label + ' sprite loading failed', error);
            handleFailure();
            return;
          }
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = 4;
        tex.generateMipmaps = true;
        tex.needsUpdate = true;

        const prev = this.atlasTextures.get(atlasId);
        if (prev) prev.dispose();
        this.atlasTextures.set(atlasId, tex);
        finish();
      };

      const handleFailure = () => {
        this.failedAtlases.add(atlasId);
        finish();
      };

      loader.load(
        primaryUrl,
        applyTexture,
        undefined,
        () => {
          if (this.disposed || primaryUrl === fallbackUrl) {
            handleFailure();
            return;
          }
          loader.load(fallbackUrl, applyTexture, undefined, handleFailure);
        }
      );
    });

    this.atlasPromises.set(atlasId, promise);
    return promise;
  }

  private ensureAtlasLoaded(atlasId: ChibiAtlasId): void {
    void this.preloadAtlas(atlasId);
  }

  private cacheCymbals(timedHits: TimedDrumHit[], minGapBeats: number, compact: boolean): void {
    if (timedHits === this.cachedHitsRef && this.cachedMinGapBeats === minGapBeats && this.cachedCompact === compact) return;
    this.cachedHitsRef = timedHits;
    this.cachedMinGapBeats = minGapBeats;
    this.cachedCompact = compact;
    this.cymbalHits = allocateChibiStackRows(timedHits, minGapBeats, compact);
  }

  public hideAll(): void {
    for (let i = 0; i < this.spritePool.length; i++) {
      this.spritePool[i].mesh.visible = false;
    }
    for (let i = 0; i < this.haloPool.length; i++) {
      this.haloPool[i].mesh.visible = false;
    }
    this.starMesh.count = 0;
    this.starMesh.visible = false;
  }

  public update(
    timedHits: TimedDrumHit[],
    currentBeat: number,
    currentTimeSec: number,
    theme: RhythmThemeConfig,
    atlasId: ChibiAtlasId,
    projectionY: number
  ): void {
    this.ensureAtlasLoaded(atlasId);
    const atlasTexture = this.atlasTextures.get(atlasId);
    if (!atlasTexture) {
      this.hideAll();
      return;
    }

    const spec = CHIBI_ATLAS_SPECS[atlasId];
    const cellW = 1 / spec.cols;
    const cellH = 1 / spec.rows;

    // Reserve the same on-screen footprint at slower scroll rates. Assign across
    // the whole song so a seek or a new note entering the view cannot move a row.
    const scrollRate = theme.noteScrollRate ?? 1;
    const rowPitch = getChibiRowPitch(theme);
    const spacing = getBeatSpacing(theme);
    const followStaff = atlasId === 'lodoss';
    const layout = followStaff ? lodossHeadLayout(spacing, projectionY) : undefined;
    this.cacheCymbals(timedHits, layout?.minGapBeats ?? getChibiMinGapBeats(spacing, projectionY), spacing < 1);

    const noteScale = THREE.MathUtils.clamp(theme.noteScale ?? 1.0, 0.6, 1.5);
    const cockpit = atlasId === 'zoe2';
    const heightPerDepth = layout?.heightPerDepth ?? (2 * getChibiHeadHeightFraction(theme)) / projectionY;
    const rowLift = getChibiRowLift(theme, atlasId);
    const accentCol = new THREE.Color(theme.accentColor || '#E9BA73');
    const haloCol = new THREE.Color(theme.cymbalGlow || theme.haloColor || '#FFAD55');
    this.rimOuterColor.copy(accentCol);
    this.haloOuterColor.copy(haloCol);
    this.rimInnerColor.setHex(cockpit ? 0xcafdef : 0xffe39e);
    this.haloCoreColor.setHex(cockpit ? 0xdcfff7 : 0xffe8a3);

    let spriteIdx = 0;
    let haloIdx = 0;
    let starIdx = 0;

    const range = beatWindow(
      this.cymbalHits, currentBeat - RHYTHM_VISIBLE_BEHIND_BEATS,
      currentBeat + RHYTHM_VISIBLE_AHEAD_BEATS
    );
    for (let i = range.first; i < range.end; i++) {
      const { hit, castIndex, slot: cardSlot, stack, effectLife: maxLife } = this.cymbalHits[i];

      const deltaBeat = hit.globalBeat - currentBeat;
      if (deltaBeat < -RHYTHM_VISIBLE_BEHIND_BEATS || deltaBeat > RHYTHM_VISIBLE_AHEAD_BEATS) {
        continue;
      }

      const dt = currentTimeSec - hit.timeSec;
      const stateInfo = getNoteState(dt, deltaBeat, scrollRate);

      // Keep every face on its hit's horizontal position, including the upper row.
      const pedal = hit.piece === 'hihat_pedal';
      const slotOnStaff = followStaff ? (pedal ? 0 : 8) : cardSlot;
      const sample = evaluateLanePoint(deltaBeat, slotOnStaff, theme, currentTimeSec);
      const visibility = sample.alphaFade * stateInfo.releaseFade;
      if (visibility < 0.01) continue;

      // Deterministic chibi cast rotation across the active atlas rows
      const characterRow = castIndex % spec.rows;

      // Deterministic 3-expression switching purely from dt & musical attributes
      const onset = atlasId === 'ff10' ? -1e-7 : TRIGGER_ONSET_SEC;
      const isTriggered = dt >= onset;
      const isPerfect = isPerfectChibiHit(hit);
      const expressionCol = !isTriggered ? 0 : isPerfect ? 2 : 1;

      const hitHash = hashString(hit.id);

      // Density controls the lifetime of the accents, never the size of a head.
      const effectLife = theme.adaptiveSpacing
        ? Math.min(HALO_LIFE_SEC, maxLife / scrollRate)
        : HALO_LIFE_SEC;

      // The score is in camera space. Counter perspective at this exact depth
      // and compensate for the atlas padding without stretching the artwork.
      const angle = followStaff ? projectedStaffAngle(deltaBeat, slotOnStaff, theme, currentTimeSec) : 0;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const laneY = sample.position.y / sample.position.z;
      const anchor = offsetOnBeat(sample.position, sample.normal, 0.028, sample.position, 0.032);
      const headCenterX = anchor.x;
      const headCenterZ = anchor.z;
      // Row pitch and baseline stay fixed even for the broad-shouldered frames.
      const rowHeight = -headCenterZ * heightPerDepth;
      const headHeight = cockpit ? -headCenterZ * 2 * ZOE2_HEAD_FRACTIONS[characterRow] / projectionY : rowHeight;
      let headCenterY = computeChibiHeadCenterY(anchor.y, stack, rowHeight, rowPitch, rowLift);
      if (followStaff) {
        // Keep the lower edge parallel to the top line. The normal distance
        // is constant, while the x coordinate remains locked to the hit.
        const gap = pedal ? .15 : lodossRimGap(timedHits, hit.globalBeat, spacing, noteScale);
        const rise = (.5 + gap) * (pedal ? -1 : 1) + stack * rowPitch;
        headCenterY = laneY * headCenterZ + rise * rowHeight / cos;
      }
      if (spriteIdx < MAX_CHIBI_POOL) {
        const slot = this.spritePool[spriteIdx++];
        const quadSize = (headHeight * 512) / spec.headHeights[characterRow][expressionCol];
        // Rotate the atlas padding with the image, around the actual face
        // (not the center of the cell that includes the detached star).
        const dx = (0.5 - spec.headAnchorXNorm) * quadSize;
        const dy = (spec.headAnchorYNorm - 0.5) * quadSize;
        slot.mesh.position.set(headCenterX + dx * cos - dy * sin, headCenterY + dx * sin + dy * cos, headCenterZ);
        slot.mesh.rotation.z = angle; // Reset reused slots when switching atlases.
        slot.mesh.scale.set(quadSize, quadSize, 1);

        const uMin = expressionCol * cellW;
        const vMin = 1.0 - (characterRow + 1) * cellH;
        const u = slot.material.uniforms;
        u.uAtlas.value = atlasTexture;
        (u.uCellMin.value as THREE.Vector2).set(uMin, vMin);
        (u.uCellSize.value as THREE.Vector2).set(cellW, cellH);
        (u.uRimInnerColor.value as THREE.Color).copy(this.rimInnerColor);
        (u.uRimOuterColor.value as THREE.Color).copy(this.rimOuterColor);
        u.uTriggerGlow.value = stateInfo.triggerGlow;
        u.uApproachT.value = stateInfo.approachT;
        u.uIsPerfect.value = isTriggered && isPerfect ? 1.0 : 0.0;
        u.uOpacity.value = Math.min(1.0, visibility);
        slot.mesh.visible = true;
      }

      // 2. Expanding Golden Halo Ring behind the chibi head on trigger
      if (isTriggered && dt <= effectLife && haloIdx < MAX_HALO_POOL) {
        const tHalo = THREE.MathUtils.clamp((dt - onset) / (effectLife - onset), 0, 1);
        const haloSlot = this.haloPool[haloIdx++];
        const haloSize = headHeight * (isPerfect ? 2.4 : 2.0);

        haloSlot.mesh.position.set(headCenterX, headCenterY, headCenterZ - 0.016);
        haloSlot.mesh.quaternion.identity();
        haloSlot.mesh.scale.set(haloSize, haloSize, 1);

        const hu = haloSlot.material.uniforms;
        (hu.uCoreColor.value as THREE.Color).copy(this.haloCoreColor);
        (hu.uOuterColor.value as THREE.Color).copy(this.haloOuterColor);
        hu.uProgress.value = tHalo;
        hu.uIsPerfect.value = isPerfect ? 1.0 : 0.0;
        hu.uAlpha.value = Math.min(0.95, visibility * (isPerfect ? 0.96 : 0.78));
        haloSlot.mesh.visible = true;
      }

      // 3. Deterministic 4-Point & 5-Point Golden Anime Star Particle Burst
      if (isTriggered && dt <= STAR_LIFE_SEC && starIdx < MAX_STAR_INSTANCES) {
        const tStar = Math.max(0, dt - onset);
        const starLife = STAR_LIFE_SEC - onset;
        const lifeNorm = THREE.MathUtils.clamp(tStar / starLife, 0, 1);
        const dense = theme.adaptiveSpacing && maxLife < 0.24;
        const starCount = dense ? (isPerfect ? 5 : 2) : isPerfect ? 10 : 6;
        const burstScale = (isPerfect ? 1.24 : 0.88) * noteScale * (dense ? 0.65 : 1) * (cockpit ? .55 : 1);

        // Smooth air-drag radial travel integral: (1 - exp(-k*t)) / k
        const dragK = 3.6;
        const dragDisp = (1.0 - Math.exp(-dragK * tStar)) / dragK;

        for (let k = 0; k < starCount && starIdx < MAX_STAR_INSTANCES; k++) {
          const pSeed = hitHash + k * 7919;
          const baseAngle = (k / starCount) * Math.PI * 2 + seededSigned(pSeed + 11) * 0.34;
          const speed = (0.58 + seededRandom(pSeed + 23) * 0.56) * burstScale;
          const startR = headHeight * (0.32 + seededRandom(pSeed + 37) * 0.2);

          const travelR = startR + speed * dragDisp;
          const gravityY = -0.38 * tStar * tStar;

          const sx = headCenterX + Math.cos(baseAngle) * travelR;
          const sy = headCenterY + Math.sin(baseAngle) * travelR + gravityY;
          const sz = headCenterZ + 0.022 + seededSigned(pSeed + 41) * 0.012;

          const spinSpeed = seededSigned(pSeed + 53) * 5.2;
          const angle = seededRandom(pSeed + 67) * Math.PI * 2 + spinSpeed * tStar;

          // Snappy pop-in + playful anime twinkle + smooth fade-out
          const popIn = smoothstep(0.0, 0.055, lifeNorm);
          const fadeOut = Math.pow(Math.max(0, 1.0 - lifeNorm), 1.45);
          const twinkle = 0.78 + 0.22 * Math.sin(tStar * 28.0 + seededRandom(pSeed + 79) * 6.283);

          const baseStarSize =
            (isPerfect ? 0.072 : 0.054) *
            (0.68 + seededRandom(pSeed + 83) * 0.65) *
            noteScale;
          const curStarSize = baseStarSize * popIn * (0.55 + 0.45 * (1.0 - lifeNorm * 0.65));

          this.tmpPos.set(sx, sy, sz);
          this.tmpQuat.setFromAxisAngle(this.tmpZAxis, angle);
          this.tmpScale.set(curStarSize, curStarSize, 1);
          this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          this.starMesh.setMatrixAt(starIdx, this.tmpMatrix);

          this.starAlphas[starIdx] = Math.min(0.96, popIn * fadeOut * twinkle * visibility);
          this.starKinds[starIdx] = (k + (hitHash & 1)) % 2 === 0 ? 1.0 : 0.0; // Mix 5-pt & 4-pt stars!
          this.starHdrs[starIdx] = (isPerfect ? 1.46 : 1.24) * (0.85 + 0.25 * (1.0 - lifeNorm));
          starIdx++;
        }
      }
    }

    for (let i = spriteIdx; i < MAX_CHIBI_POOL; i++) {
      this.spritePool[i].mesh.visible = false;
    }
    for (let i = haloIdx; i < MAX_HALO_POOL; i++) {
      this.haloPool[i].mesh.visible = false;
    }

    this.starMesh.count = starIdx;
    this.starMesh.visible = starIdx > 0;
    if (starIdx > 0) {
      this.starMesh.instanceMatrix.needsUpdate = true;
      this.starAlphaAttr.needsUpdate = true;
      this.starKindAttr.needsUpdate = true;
      this.starHdrAttr.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const id of Array.from(this.delayHandles.keys())) {
      this.releaseDelayHandle(id);
    }
    this.quadGeo.dispose();
    for (const tex of this.atlasTextures.values()) {
      tex.dispose();
    }
    this.atlasTextures.clear();
    this.atlasPromises.clear();
    this.loadingAtlases.clear();
    this.failedAtlases.clear();
    for (const slot of this.spritePool) {
      slot.material.dispose();
    }
    for (const slot of this.haloPool) {
      slot.material.dispose();
    }
    this.starMesh.geometry.dispose();
    this.starMaterial.dispose();
  }
}
