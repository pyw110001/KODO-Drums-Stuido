import { MathUtils } from 'three';

export const GUARD_COUNT = 10;
export const ECHO_OPACITY = [.71, .44, .23] as const;
export const ECHO_STEP = .38;
const GALLOP_START = 2.47;
export const FIELD_WIDTH = 1672;
export const FIELD_HEIGHT = 941;
export const START_TURN = 6.54;
const TURN = 6.9;
export const FRONT = 944;
const SPEED = 424;
const { euclideanModulo: wrap, smoothstep: ease, lerp } = MathUtils;

export type RiderSheet = 'action' | 'gallop';
export interface Rider {
  x: number; y: number; scale: number; back: boolean; facing: number;
  sheet: RiderSheet; frame: number; lift: number; phase: number; stride: number;
}

// Beat, saddle x, velocity (design pixels per beat). Matching the endpoints
// gives a smooth path, including the 16-beat seam. The attack runs through
// the last shield before the rider makes the far turn onto the rear track.
// Vary the solo knight's run-up without moving the first sword contact.
// The first approach settles into the raised-sword pose before the pickup.
const approaches = [
  [[-2.94, -126, 220], [-1.55, 387, 340], [-.85, 532, 0], [.36, 532, 0], [1.63, 393, 0], [2.64, 430, 96]],
  [[-2.76, -75, 245], [-.65, 240, 75], [.62, 292, 0], [1.35, 266, 0]],
  [[-2.85, -104, 255], [-1.55, 288, 243], [.17, 464, 0], [1.35, 352, 0]],
  [[-2.71, -90, 165], [-1.25, 95, 87], [.8, 233, 65], [2.21, 336, 114]],
];
const paths = approaches.map(approach => [
  [-3.5, -190, 0], ...approach,
  [4, FRONT - 189, SPEED], [5.4, FRONT - 189 + 1.4 * SPEED, SPEED],
  [START_TURN, 1846, 362], [TURN, 1911, 0], [7.56, 1698, -458],
  [10.9, 190, -443], [12.5, -190, 0],
]);

function saddle(t: number, formation: number) {
  const path = paths[formation];
  let i = 1;
  while (i < path.length - 1 && t > path[i][0]) i++;
  const [a, x, u] = path[i - 1];
  const [b, y, v] = path[i];
  const dt = b - a;
  const q = (t - a) / dt;
  return lerp(x, y, q * q * (3 - 2 * q)) + dt * q * (1 - q) * (u * (1 - q) - v * q);
}

export function ride(beat: number): Rider {
  const t = wrap(beat + 3.5, 16) - 3.5;
  const approach = wrap(Math.floor((beat + 3.5) / 16), paths.length);
  const turnIn = ease(t, START_TURN, 7.88);
  const turnOut = 1 - ease(t, -3.5, -2.1);
  const far = turnIn + turnOut;
  const x = saddle(t, approach);
  const y = lerp(541, 443, far);
  const scale = lerp(1.09, .694, far);
  const facing = t >= TURN ? -1 : 1;
  const back = far >= .5;
  // Use distance along the path for the gait, independent of camera zoom.
  const stride = wrap(facing === 1 ? (x - 621) / 437 : (496 - x) / 499, 1);
  let frame = Math.floor(stride * 12);
  let sheet: RiderSheet = 'gallop';
  const lift = Math.max(0, Math.cos((stride + .055) * Math.PI * 2)) ** 2 * 21;
  if (approach !== 3 && t >= (approach === 0 ? -.85 : -.24) && t < (approach === 1 ? 1.98 : GALLOP_START)) {
    sheet = 'action';
    const rearUp = approach === 0 || approach === 2;
    frame = t < -.36 ? 0 : t < .03 ? 1 : t < .33 ? 0 : t < .68 ? 2 : t < 1.13 ? 1 :
      t < 1.83 ? (rearUp ? 3 : 2) : t < 2.28 ? 1 : 4;
  } else if (t >= 3.86 && t < 4.46) {
    sheet = 'action';
    frame = t < 3.97 ? 5 : t < 4.2 ? 6 : 7;
  } else if (t > START_TURN && t < TURN + .42) {
    sheet = 'action';
    frame = Math.abs(t - TURN) < .23 ? 9 : 8;
  } else if (t < -2.9 || t > 11.9) {
    sheet = 'action';
    frame = t < -3.26 || t > 12.26 ? 10 : 11;
  }
  return { x, y, scale, back, facing, sheet, frame, phase: t, stride,
    lift: sheet === 'gallop' ? lift : frame === 3 ? 7 * Math.sin((t - 1.13) * Math.PI / .7) : 0 };
}

// Re-evaluate past poses on the same beat clock. The trail thus survives a
// seek or out-of-order Remotion frames without recording any previous frames.
export function chargeEcho(beat: number, rider: Rider, layer: number) {
  const t = rider.phase;
  const delay = ECHO_STEP * (layer + 1);
  if (t <= GALLOP_START + delay || t >= START_TURN || rider.facing < 0) return null;
  const past = ride(beat - delay);
  const velocity = (rider.x - past.x) / delay;
  const fade = ease(past.phase, GALLOP_START, GALLOP_START + .24) * ease(velocity, 50, 164)
    * (1 - ease(t, 5.78, START_TURN));
  const opacity = ECHO_OPACITY[layer] * fade;
  return opacity > .005 ? { past, opacity } : null;
}

export function strikeBeat(rank: number) {
  return 4 + 53 * rank / SPEED;
}

export function guard(beat: number, rank: number) {
  const b = wrap(beat, 16);
  const formation = wrap(Math.floor(beat / 16), paths.length);
  const rear = rank % 2 === 1;
  const start = [.45, 1.12, .82, .18][formation] + rank * .045;
  const step = ease(b, start + (rear && formation === 2 ? .9 : 0), 3.71);
  const delta = b - strikeBeat(rank);
  // Only the original sword pass triggers knockback. Do not count echoes.
  const wake = 9.78 + (formation === 1 ? GUARD_COUNT - 1 - rank : rank) * .157;
  const rise = b - wake;
  const retreat = ease(b, wake + 1, wake + 3.25);
  const advance = step * (1 - retreat);
  const home = 1090 + 74 * rank;
  const contact = FRONT + 53 * rank;
  const knock = (rear ? 65 : 48) * ease(delta, 0, .91) * (1 - retreat);
  const x = lerp(home, contact, advance) + knock;
  const opening = formation === 1 ? -19 : formation === 3 ? 15 : 0;
  const y = (rear ? 486 + opening * advance : 543) + (rank % 3 - 1) * 6;
  const flight = Math.max(0, 1 - ((delta - .51) / .414) ** 2);
  const marching = (step > 0 && step < 1) || (retreat > 0 && retreat < 1);
  let frame = marching ? Math.floor(wrap((home - x) / 21 + rank * .35, 4)) : 4;
  if (delta >= -.45 && delta < 0) frame = 5;
  if (delta >= 0 && rise < 1.18) {
    frame = delta < .175 ? 6 : delta < .795 ? 7 :
      rise < 0 ? 8 : rise < .39 ? 9 : rise < .8 ? 10 : 11;
  }
  return {
    x, y, frame, delta, rear, scale: rear ? .565 : .68,
    down: delta >= .14 && rise < .8,
    lift: flight * ((rear ? 53 : 62) + (rank + formation) % 4 * 6) + (marching && frame % 2 === 1 ? 4 : 0),
    tilt: frame === 7 ? -.29 * (delta - .51) * 2.7 : 0,
  };
}
