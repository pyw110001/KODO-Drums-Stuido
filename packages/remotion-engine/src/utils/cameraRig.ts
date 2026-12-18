import type { ThemePackageJSON, TimedDrumHit } from '@kodo/shared';
import { clamp, seededFbm, seededNoise, smoothstep } from './deterministic';

export interface CameraRigInput {
  timeSec: number;
  frame: number;
  fps: number;
  timedHits: TimedDrumHit[];
  camera: ThemePackageJSON['camera'];
  sectionEnergy: number;
}

export interface CameraRigState {
  /** Backdrop scale (> 1.0 on kick zoom-punch) */
  scale: number;
  /** Backdrop horizontal offset in px */
  translateX: number;
  /** Backdrop vertical offset in px */
  translateY: number;
  /** Subtle backdrop roll in degrees */
  rotateDeg: number;
  /** Exponentially decaying Kick impulse (0..1) */
  kickEnergy: number;
  /** Exponentially decaying Snare snap impulse (0..1) */
  snareEnergy: number;
  /** Exponentially decaying Crash shimmer impulse (0..1) */
  crashEnergy: number;
  /** Combined playhead energy pulse (0..1) */
  playheadPulse: number;
  /** Brief flash opacity on high-velocity crash hits (velocity >= 0.92) */
  crashFlashOpacity: number;
  /** Chromatic split distance in px on climax crash hits */
  chromaticOffsetPx: number;
  /** Effective chorus multiplier (1.0 .. camera.chorusIntensityMultiplier) */
  chorusBoost: number;
}

/** Binary search for the first hit with timeSec >= targetSec */
export function findFirstHitIndexAtOrAfter(
  timedHits: TimedDrumHit[],
  targetSec: number
): number {
  let lo = 0;
  let hi = timedHits.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (timedHits[mid].timeSec < targetSec) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/**
 * 100% deterministic virtual camera rig ("背景狂暴、谱面稳中带劲").
 * Kick drives crisp depth zoom-punch (exp(-dt * 12)),
 * Snare drives sharp vertical/tilt snap,
 * Crash drives seeded micro-shake + climax flash,
 * Chorus boosts drift and dynamic punch!
 */
export function computeCameraRig({
  timeSec,
  frame,
  fps,
  timedHits,
  camera,
  sectionEnergy,
}: CameraRigInput): CameraRigState {
  const chorusT = smoothstep(0.72, 0.94, sectionEnergy);
  const chorusBoost = 1 + (Math.max(1, camera.chorusIntensityMultiplier) - 1) * chorusT;

  let kickEnergy = 0;
  let snareEnergy = 0;
  let crashEnergy = 0;
  let playheadPulse = 0;
  let crashFlashOpacity = 0;
  let crashHighVelPulse = 0;

  // Only inspect hits within the last 0.85s for O(log N) performance per frame
  const windowStart = timeSec - 0.85;
  const startIdx = findFirstHitIndexAtOrAfter(timedHits, windowStart);

  for (let i = startIdx; i < timedHits.length; i++) {
    const hit = timedHits[i];
    const dt = timeSec - hit.timeSec;
    if (dt < -0.005) {
      break;
    }
    const clampedDt = Math.max(0, dt);
    const vel = clamp(hit.velocity, 0.15, 1.0);

    // Overall playhead energy slit pulse
    const hitPulse = Math.exp(-clampedDt * 14) * vel;
    if (hitPulse > playheadPulse) {
      playheadPulse = hitPulse;
    }

    if (hit.piece === 'kick') {
      const impulse = Math.exp(-clampedDt * 12) * vel;
      kickEnergy = Math.min(1.35, kickEnergy + impulse);
    } else if (hit.piece === 'snare') {
      const impulse = Math.exp(-clampedDt * 18) * vel;
      snareEnergy = Math.min(1.25, snareEnergy + impulse);
    } else if (hit.piece === 'crash_1' || hit.piece === 'crash_2') {
      const impulse = Math.exp(-clampedDt * 5.2) * vel;
      crashEnergy = Math.min(1.4, crashEnergy + impulse);

      if (hit.velocity >= 0.92 && clampedDt < 0.24) {
        const flash = Math.exp(-clampedDt * 22) * ((hit.velocity - 0.88) / 0.12);
        crashFlashOpacity = Math.max(crashFlashOpacity, clamp(flash, 0, 0.42));
        crashHighVelPulse = Math.max(crashHighVelPulse, Math.exp(-clampedDt * 14));
      }
    } else if (
      hit.piece === 'tom_high' ||
      hit.piece === 'tom_mid' ||
      hit.piece === 'tom_floor'
    ) {
      // Toms add subtle punch to kick/snare energy so fills feel weighty
      const tomImpulse = Math.exp(-clampedDt * 15) * vel * 0.42;
      kickEnergy = Math.min(1.35, kickEnergy + tomImpulse * 0.5);
      snareEnergy = Math.min(1.25, snareEnergy + tomImpulse * 0.5);
    }
  }

  // Normalize energies
  const normKick = clamp(kickEnergy, 0, 1.25);
  const normSnare = clamp(snareEnergy, 0, 1.15);
  const normCrash = clamp(crashEnergy, 0, 1.3);

  // Smooth deterministic Lissajous ambient drift
  const driftStrength = Math.max(0, camera.baseDriftIntensity) * chorusBoost;
  const driftX =
    (Math.sin(timeSec * 0.62) * 14 + Math.cos(timeSec * 1.15) * 6) * driftStrength;
  const driftY =
    (Math.cos(timeSec * 0.53) * 10 + Math.sin(timeSec * 0.97) * 5) * driftStrength;
  const driftRot = Math.sin(timeSec * 0.48) * 0.55 * driftStrength;

  // Deterministic seeded micro-shake on Crash & subtle snap on Snare
  const continuousFrame = timeSec * fps;
  const shakeFreq = continuousFrame * 0.85;
  const crashAmp = Math.max(0, camera.crashShakePx) * normCrash * chorusBoost;
  const shakeX = seededFbm(shakeFreq, 409) * crashAmp;
  const shakeY = seededFbm(shakeFreq + 37.2, 911) * crashAmp;
  const shakeRot = seededNoise(shakeFreq * 1.1, 1337) * normCrash * 0.9 * chorusBoost;

  // Crisp vertical & rotational snap on Snare
  const snareDir = seededNoise(Math.floor(continuousFrame / 2), 2027) >= 0 ? 1 : -1;
  const snareSnapY = -normSnare * 7.5 * chorusBoost;
  const snareSnapRot = snareDir * normSnare * 0.45 * chorusBoost;

  // Kick zoom-punch + subtle chorus breathing
  const baseBreathing = 1.02 + Math.sin(timeSec * 1.2) * 0.008 * chorusBoost;
  const kickPunchScale = normKick * Math.max(0, camera.kickZoomPunch) * chorusBoost;
  const snarePunchScale = normSnare * 0.012 * chorusBoost;
  const scale = clamp(baseBreathing + kickPunchScale + snarePunchScale, 1.0, 1.18);

  return {
    scale,
    translateX: clamp(driftX + shakeX, -48, 48),
    translateY: clamp(driftY + shakeY + snareSnapY, -40, 40),
    rotateDeg: clamp(driftRot + shakeRot + snareSnapRot, -3.2, 3.2),
    kickEnergy: clamp(normKick, 0, 1),
    snareEnergy: clamp(normSnare, 0, 1),
    crashEnergy: clamp(normCrash, 0, 1),
    playheadPulse: clamp(playheadPulse, 0, 1),
    crashFlashOpacity,
    chromaticOffsetPx: crashHighVelPulse * 9 * chorusBoost,
    chorusBoost,
  };
}
