import * as THREE from 'three';
import type { RhythmThemeConfig } from '@kodo/shared';
import type { ReadingTheme } from './readingLayout.js';

/**
 * Unified deterministic 3D curve & lane coordinate mapping for the Rhythm Flow engine.
 *
 * Coordinate Convention (Camera-Local / Identity Rig-Local Space):
 * - Designed to sit inside `scoreRig` attached directly to `camera` at identity transform
 *   (position = (0,0,0), rotation = (0,0,0), scale = 1).
 * - Camera looks along `-Z`, `+X` is screen right, `+Y` is screen up, `-Z` is depth into the gym.
 * - `deltaBeat = hit.globalBeat - currentBeat`:
 *   - `deltaBeat > 0`: upcoming notes entering from lower-right foreground (larger perspective).
 *   - `deltaBeat = 0`: The contact point is on the horizontal midpoint for every staff slot.
 *   - `deltaBeat < 0`: released/past notes sweeping gracefully into upper-left background and fading out.
 * - Orthonormal ribbon frame at every point:
 *   - `tangent`  (T): unit vector along +deltaBeat (past upper-left -> upcoming lower-right).
 *                     Note travel direction is `-tangent`; historical wake/trail extends along `+tangent` (+deltaBeat).
 *   - `binormal` (B): unit vector across the ribbon toward higher `staffSlot` (up-and-slightly-back),
 *                     keeping all 5 staff lines & chord stacks strictly equidistant with zero crossing.
 *   - `normal`   (N): unit vector perpendicular to the ribbon plane pointing upward/toward-camera (+Y/+Z),
 *                     so hit ripples lie flat on the ribbon and basketballs rest cleanly above it.
 */

export const RHYTHM_STAFF_LINE_SLOTS = [0, 2, 4, 6, 8] as const;
export const RHYTHM_STAFF_CENTER_SLOT = 4;
export const RHYTHM_BASE_SLOT_STEP = 0.132;
export const RHYTHM_TRIGGER_DEPTH = 6.3;
export const RHYTHM_VISIBLE_BEHIND_BEATS = 4.2;
export const RHYTHM_VISIBLE_AHEAD_BEATS = 8.8;

// Use the same positive scale for the lane and its inverse (visible beat range).
export function getBeatSpacing(theme: RhythmThemeConfig): number {
  const scale = theme.beatSpacing ?? 1;
  // Saved projects can still contain the original, stretched weapon presets.
  // Accept those values on load without rewriting the user's other settings.
  if ((theme.id === 'DMC' && scale === 2.25) || (theme.id === 'CHAMPLOO' && scale === 2.45)) return 1;
  return Number.isFinite(scale) && scale > 0 ? scale : 1;
}

const REF_FOV_DEG = 40;
const REF_ASPECT = 16 / 9;
const REF_TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(REF_FOV_DEG * 0.5));

// Reference ribbon surface normal tilt (up + toward camera ~44°) for authentic perspective foreshortening
const RIBBON_REF_NORMAL = new THREE.Vector3(0.0, 0.72, 0.694).normalize();
const TANGENT_EPS = 0.015;
const HORIZONTAL_STEP = 0.205;
// Camera plane distance x / -z between beats, excluding the small sine ripple.
export const RHYTHM_BEAT_WIDTH = HORIZONTAL_STEP * REF_ASPECT * REF_TAN_HALF_FOV;

export interface LanePointSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
  binormal: THREE.Vector3;
  /** Depth-normalized perspective scale (1.0 at trigger zone deltaBeat=0, >1 in foreground, <1 in background) */
  perspectiveScale: number;
  /** Smooth visibility envelope (1.0 across active playfield, smoothly 0.0 at far upper-left & far lower-right edges) */
  alphaFade: number;
}

export interface RibbonCurveSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
  binormal: THREE.Vector3;
  deltaBeat: number;
  alphaFade: number;
}

export interface TrailPointSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
  binormal: THREE.Vector3;
  deltaBeat: number;
  /** Normalized progress along trail: 0.0 at note head -> 1.0 at tail tip */
  t: number;
  /** Combined curve-edge alpha and smooth head-to-tail falloff */
  alphaFade: number;
}

export type RhythmNoteLifecycleState = 'upcoming' | 'approaching' | 'triggered' | 'released';

export interface NoteStateResult {
  state: RhythmNoteLifecycleState;
  /** 0.0 far upcoming -> 1.0 right at trigger zone (drives anticipation rim & trail ramp) */
  approachT: number;
  /** 0.0 -> 1.0 localized trigger highlight envelope peaking at ageSec = 0 */
  triggerGlow: number;
  /** 1.0 before/at trigger -> 0.0 smoothly faded out past trigger zone */
  releaseFade: number;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (Math.abs(edge1 - edge0) < 1e-6) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Lateral offset from the middle staff line (slot 4), before projection correction.
 */
export function getStaffSlotOffset(staffSlot: number, theme: RhythmThemeConfig): number {
  const spacing = THREE.MathUtils.clamp(theme.laneSpacing ?? 1.0, 0.5, 1.8);
  return (staffSlot - RHYTHM_STAFF_CENTER_SLOT) * RHYTHM_BASE_SLOT_STEP * spacing;
}

/**
 * Fade the past side more softly than the incoming side. Both ends extend
 * beyond the left and right edges even on the wide verification cameras.
 */
export function computeRibbonAlphaFade(deltaBeat: number, spacing = 1): number {
  const distance = deltaBeat * spacing;
  const leftFade = smoothstep(-8.75, -2.4, distance);
  const rightFade = 1.0 - smoothstep(6.35, 8.75, distance);
  return clamp01(leftFade * rightFade);
}

/** Fit whole oscillations into a practice loop, preserving the original speed on normal scores. */
export function rhythmPhase(timeSec: number, speed: number, loopSec?: number): number {
  if (!loopSec || loopSec <= 0) return timeSec * speed;
  const tau = 2 * Math.PI;
  const cycles = Math.max(1, Math.round(loopSec * speed / tau));
  return (timeSec % loopSec) / loopSec * tau * cycles;
}

/**
 * Pure deterministic parametric S-ribbon spine in camera-local 3D space.
 * Monotonic in screen-X and depth-Z (never folds or crosses the camera near plane).
 */
function evaluateSpinePosition(
  deltaBeat: number,
  curvature: number,
  breezePhase: number,
  target = new THREE.Vector3(),
  sunset = false,
  cockpit = false,
  lionField = false
): THREE.Vector3 {
  const k = THREE.MathUtils.clamp(curvature, 0, 2.0);
  const u = deltaBeat;

  // Smooth C∞ monotonic depth:
  // u=-3.5 -> d≈8.73 (far upper-left), u=0 -> d=6.30 (trigger zone), u=+7.5 -> d≈3.80 (near lower-right)
  const clampedExpArg = THREE.MathUtils.clamp(-0.14 * u, -4.0, 2.5);
  const depth = sunset ? 6.3 - .126 * u : 2.45 + 3.85 * Math.exp(clampedExpArg);

  const halfH = depth * REF_TAN_HALF_FOV;
  const halfW = halfH * REF_ASPECT;

  // Keep beat zero on the midline. Curvature bends the staff vertically
  // without speeding up or slowing down its horizontal travel.
  const ndcX = HORIZONTAL_STEP * u + 0.012 * Math.sin(u * 0.34);

  const envelope = Math.exp(-Math.pow((u - 0.6) / 4.8, 2));
  const sWave = -0.085 * Math.sin(u * 0.56) * envelope;
  // Trace a shallow arc along the control console below the target window.
  const ndcY = lionField ? -.769 + .072 * k * (1 - Math.cos(.46*u))
    : cockpit ? -.638 + .06 * k * (1 - Math.cos(.39*u)) - .004*u : sunset
    ? -.465 - .034 * u - .13 * k * Math.sin(.41 * u)
    : -0.26 - 0.08 * u + k * sWave;

  // Ultra-subtle deterministic silk breeze (chord-preserving, dampened at trigger zone u=0)
  const breezeDamp = smoothstep(0.0, 1.5, Math.abs(u));
  const breezeY = Math.sin(breezePhase + u * 0.24) * 0.012 * Math.min(1.2, k) * breezeDamp;

  const x = ndcX * halfW;
  const y = ndcY * halfH + (lionField ? 0 : breezeY);
  const z = -depth;

  return target.set(x, y, z);
}

/**
 * Move across or above the staff while keeping the same projected x.
 * A raw 3D offset changes x/z and makes simultaneous hits fan out across
 * the screen. Keep the orthonormal frame for the orientation of the artwork.
 */
export function offsetOnBeat(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  distance: number,
  target = new THREE.Vector3(),
  depthBias = 0
): THREE.Vector3 {
  const z = origin.z + direction.z * distance + depthBias;
  return target.set(origin.x * (z / origin.z), origin.y + direction.y * distance, z);
}

/**
 * Evaluates exact 3D position, orthonormal ribbon frame (tangent, normal, binormal),
 * perspective scale, and alpha fade for any `(deltaBeat, staffSlot)` at `timeSec`.
 * 100% pure & Remotion frame-deterministic.
 */
export function evaluateLanePoint(
  deltaBeat: number,
  staffSlot: number,
  theme: ReadingTheme,
  timeSec = 0
): LanePointSample {
  const curvature = theme.laneCurvature ?? 1.0;
  // Reparameterize along the same curve, preserving chord alignment and normals.
  deltaBeat = theme.readingDelta?.(deltaBeat) ?? deltaBeat;

  const spacing = getBeatSpacing(theme);
  const cockpit = theme.id === 'ZOE2' || theme.id === 'LODOSS' || theme.id === 'ZANARKAND';
  const sunset = cockpit || theme.id === 'CHAMPLOO' || theme.id === 'DMC' || theme.id === 'KONOHA' || theme.id === 'LION';
  const breeze = rhythmPhase(timeSec, .55, theme.loopDurationSec);
  const center = evaluateSpinePosition(deltaBeat * spacing, curvature, breeze, new THREE.Vector3(), sunset, cockpit, theme.lionField);
  const prev = evaluateSpinePosition((deltaBeat - TANGENT_EPS) * spacing, curvature, breeze, new THREE.Vector3(), sunset, cockpit, theme.lionField);
  const next = evaluateSpinePosition((deltaBeat + TANGENT_EPS) * spacing, curvature, breeze, new THREE.Vector3(), sunset, cockpit, theme.lionField);

  const tangent = next.sub(prev).normalize();

  // Parallel ribbon frame: binormal points cleanly toward higher staffSlot (up-and-slightly-back),
  // normal points perpendicular out of the ribbon surface (up & toward camera)
  const binormal = new THREE.Vector3().crossVectors(RIBBON_REF_NORMAL, tangent).normalize();
  const normal = new THREE.Vector3().crossVectors(tangent, binormal).normalize();

  const slotOffset = getStaffSlotOffset(staffSlot, theme);
  // Project the five lines into the fixed lower panel. X and the original
  // seconds-to-beats mapping remain shared with every other stage.
  const centerSlope = center.y / -center.z;
  const position = offsetOnBeat(center, binormal, slotOffset, center);
  if (theme.lionField) {
    position.y = (-position.z) * (centerSlope + slotOffset * REF_TAN_HALF_FOV * .231);
  }

  const depth = Math.max(1.5, -position.z);
  const perspectiveScale = RHYTHM_TRIGGER_DEPTH / depth;
  const alphaFade = computeRibbonAlphaFade(deltaBeat, spacing) * (theme.scoreOpacity ?? 1);

  return {
    position,
    tangent,
    normal,
    binormal,
    perspectiveScale,
    alphaFade,
  };
}

/**
 * Angle of the visible staff edge in camera space. The spine tangent alone
 * ignores perspective and the spacing between lines. Take the difference
 * after projection, including the live reading layout and the moving ribbon.
 */
export function projectedStaffAngle(deltaBeat: number, staffSlot: number, theme: ReadingTheme, timeSec: number): number {
  const a = evaluateLanePoint(deltaBeat - TANGENT_EPS, staffSlot, theme, timeSec).position;
  const b = evaluateLanePoint(deltaBeat + TANGENT_EPS, staffSlot, theme, timeSec).position;
  return Math.atan2(b.y / -b.z - a.y / -a.z, b.x / -b.z - a.x / -a.z);
}

/**
 * Convenience helper returning the ribbon frame centered at the Trigger Zone (`deltaBeat = 0`, middle staff line).
 */
export function evaluateTriggerZoneFrame(
  theme: RhythmThemeConfig,
  timeSec = 0
): LanePointSample {
  return evaluateLanePoint(0, RHYTHM_STAFF_CENTER_SLOT, theme, timeSec);
}

/**
 * Samples a continuous ribbon curve for a given `staffSlot` over `[minBeat, maxBeat]`
 * with `segments` subdivisions (returning `segments + 1` ordered samples).
 */
export function sampleRibbonCurve(
  staffSlot: number,
  minBeat: number,
  maxBeat: number,
  segments: number,
  theme: RhythmThemeConfig,
  timeSec = 0
): RibbonCurveSample[] {
  const count = Math.max(1, Math.floor(segments));
  const out: RibbonCurveSample[] = new Array(count + 1);

  for (let i = 0; i <= count; i++) {
    const frac = i / count;
    const deltaBeat = minBeat + (maxBeat - minBeat) * frac;
    const sample = evaluateLanePoint(deltaBeat, staffSlot, theme, timeSec);
    out[i] = {
      position: sample.position,
      tangent: sample.tangent,
      normal: sample.normal,
      binormal: sample.binormal,
      deltaBeat,
      alphaFade: sample.alphaFade,
    };
  }

  return out;
}

/**
 * Pure deterministic historical-time trail sampler (ZERO previous-frame state caching!).
 *
 * Since notes travel in the direction of decreasing `deltaBeat` (from lower-right `+deltaBeat`
 * toward upper-left `-deltaBeat`), where the note was `offsetBeats` ago in historical time
 * is strictly `hitDeltaBeat + offsetBeats` along the exact same lane curve.
 *
 * Returns `samples` ordered points from note head (`t = 0`) to tail tip (`t = 1`).
 */
export function sampleTrailPoints(
  hitDeltaBeat: number,
  staffSlot: number,
  trailLengthBeats: number,
  samples: number,
  theme: RhythmThemeConfig,
  timeSec = 0
): TrailPointSample[] {
  const count = Math.max(2, Math.floor(samples));
  const length = Math.max(0.02, trailLengthBeats);
  const out: TrailPointSample[] = new Array(count);

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const deltaBeat = hitDeltaBeat + t * length;
    const pt = evaluateLanePoint(deltaBeat, staffSlot, theme, timeSec);
    const tailFalloff = Math.pow(1.0 - t, 1.65);

    out[i] = {
      position: pt.position,
      tangent: pt.tangent,
      normal: pt.normal,
      binormal: pt.binormal,
      deltaBeat,
      t,
      alphaFade: pt.alphaFade * tailFalloff,
    };
  }

  return out;
}

/**
 * Deterministic 4-state note lifecycle classifier used by BasketballNoteLayer,
 * TacticalMarkerLayer, NoteTrail, and HitEffectsLayer.
 *
 * @param ageSec    `currentTimeSec - hit.timeSec` (< 0 before trigger, 0 at exact trigger, > 0 after trigger)
 * @param deltaBeat `hit.globalBeat - currentBeat` (> 0 upcoming, 0 at trigger, < 0 past)
 * @param scrollRate Adjust approach and fade distances. Hit timing stays in seconds.
 */
export function getNoteState(ageSec: number, deltaBeat: number, scrollRate = 1): NoteStateResult {
  const distance = deltaBeat * scrollRate;
  const APPROACH_WINDOW_BEATS = 2.6;
  const TRIGGER_LEAD_SEC = -0.025;
  const TRIGGER_HOLD_SEC = 0.38;
  // One continuous ramp through the approach / trigger boundary, peaking at contact.
  const softAttack = scrollRate < 1 ? smoothstep(-0.07, 0, ageSec) : undefined;

  if (ageSec < TRIGGER_LEAD_SEC) {
    if (distance > APPROACH_WINDOW_BEATS) {
      return {
        state: 'upcoming',
        approachT: 0,
        triggerGlow: 0,
        releaseFade: 1,
      };
    }

    const approachT = smoothstep(APPROACH_WINDOW_BEATS, 0.0, distance);
    const preGlow = softAttack ?? smoothstep(-0.075, 0.0, ageSec) * 0.35;
    return {
      state: 'approaching',
      approachT,
      triggerGlow: preGlow,
      releaseFade: 1,
    };
  }

  if (ageSec <= TRIGGER_HOLD_SEC) {
    const attack = softAttack ?? clamp01(1.0 + ageSec / Math.abs(TRIGGER_LEAD_SEC));
    const decay = ageSec > 0 ? Math.exp(-ageSec * 5.2) : attack;
    return {
      state: 'triggered',
      approachT: 1,
      triggerGlow: clamp01(decay),
      releaseFade: 1,
    };
  }

  // Released: smooth fade-out & trail decay past trigger zone
  const residualGlow = Math.exp(-ageSec * 5.2);
  const timeFade = 1.0 - smoothstep(TRIGGER_HOLD_SEC, 1.45, ageSec);
  const beatFade = smoothstep(-3.65, -0.75, distance);
  const releaseFade = clamp01(Math.min(timeFade, beatFade));

  return {
    state: 'released',
    approachT: 0,
    triggerGlow: clamp01(residualGlow),
    releaseFade,
  };
}
