import type { ThemePackageJSON } from '@kodo/shared';
import { smoothstep } from './deterministic';

/** Canonical 16:9 composition canvas constants */
export const STAGE_WIDTH = 1920;
export const STAGE_HEIGHT = 1080;

/** Align the 2D fallback with the camera-space 3D trigger at NDC x=0. */
export const PLAYHEAD_X = STAGE_WIDTH / 2;
export const LEFT_STAFF_EDGE = 44;
export const RIGHT_RAIL_EDGE = 1960;

/**
 * Percussion 5-line staff vertical geometry.
 * Slot 0 = bottom line (E4)
 * Slot 2 = 2nd line (G4)
 * Slot 4 = middle line (B4)
 * Slot 6 = 4th line (D5)
 * Slot 8 = top line (F5)
 */
export const STAFF_CENTER_Y = 566;
export const STAFF_LINE_GAP = 32; // px between adjacent staff lines
export const STAFF_HALF_STEP = STAFF_LINE_GAP / 2; // 16px per staffSlot step
export const STAFF_BOTTOM_LINE_Y = STAFF_CENTER_Y + STAFF_LINE_GAP * 2; // 630
export const STAFF_TOP_LINE_Y = STAFF_CENTER_Y - STAFF_LINE_GAP * 2; // 502

export const STAFF_LINE_SLOTS = [0, 2, 4, 6, 8] as const;

export function staffSlotToBaseY(staffSlot: number): number {
  return STAFF_BOTTOM_LINE_Y - staffSlot * STAFF_HALF_STEP;
}

/**
 * Computes the horizontal screen X for a beat delta relative to the playhead.
 * beatDelta > 0 => upcoming hit (right of playhead, on undulating light-rails)
 * beatDelta <= 0 => passed hit (left of playhead, on crisp straight percussion staff)
 */
export function beatDeltaToX(beatDelta: number, rails: ThemePackageJSON['rails']): number {
  const lookAhead = Math.max(2, rails.lookAheadBeats || 8);
  const lookBehind = Math.max(2, rails.lookBehindBeats || 4.5);

  if (beatDelta >= 0) {
    const pxPerBeatRight = (RIGHT_RAIL_EDGE - PLAYHEAD_X) / lookAhead;
    return PLAYHEAD_X + beatDelta * pxPerBeatRight;
  }
  const pxPerBeatLeft = (PLAYHEAD_X - LEFT_STAFF_EDGE) / lookBehind;
  return PLAYHEAD_X + beatDelta * pxPerBeatLeft;
}

/**
 * Computes the ScoreLight undulating vertical displacement for a point (x, staffSlot)
 * to the right of the playhead. Smoothly ramps from 0 at PLAYHEAD_X for seamless
 * tangency with the straight left percussion staff!
 */
export function computeRailWaveOffsetY(
  x: number,
  staffSlot: number,
  timeSec: number,
  rails: ThemePackageJSON['rails'],
  sectionEnergy: number,
  kickEnergy: number
): number {
  const dx = x - PLAYHEAD_X;
  if (dx <= 0) {
    return 0;
  }

  // Smooth ramp-in envelope from playhead to full wave amplitude
  const rampIn = smoothstep(0, 175, dx);
  // Subtle perspective expansion toward the far right edge
  const farSpread = 1 + (dx / (STAGE_WIDTH - PLAYHEAD_X)) * 0.28;

  const baseAmp = Math.max(0, rails.waveAmplitudePx);
  const freq = Math.max(0.002, rails.waveFrequency);
  const energyBoost = 0.78 + sectionEnergy * 0.34 + kickEnergy * 0.22;

  // Slot-based harmonic phase gives the 5 ribbon lines rich 3D silk/flame undulation
  const slotPhase = (staffSlot - 4) * 0.22;
  const flowPhase = timeSec * 4.4;

  const primaryWave = Math.sin(dx * freq - flowPhase + slotPhase);
  const secondaryHarmonic = Math.sin(dx * freq * 1.92 - flowPhase * 1.38 - slotPhase * 0.7) * 0.32;

  // Gentle vertical fan-out of slots toward the right edge for ScoreLight depth
  const ribbonFan = (staffSlot - 4) * (dx / 1280) * 6.5 * rampIn;

  return (primaryWave + secondaryHarmonic) * baseAmp * energyBoost * rampIn * farSpread + ribbonFan;
}

/** Full Y coordinate for any beat position & staffSlot */
export function getSlotScreenY(
  x: number,
  staffSlot: number,
  timeSec: number,
  rails: ThemePackageJSON['rails'],
  sectionEnergy: number,
  kickEnergy: number
): number {
  return (
    staffSlotToBaseY(staffSlot) +
    computeRailWaveOffsetY(x, staffSlot, timeSec, rails, sectionEnergy, kickEnergy)
  );
}
