import poses from './presets/summerCameras.json';
import { getBeatsPerMeasure } from './timing.js';
import type { DrumScoreJSON, Scene3DConfig } from './types.js';

type Take = [view: number, truck: number, push: number, rise: number, pan: number];
// Each entry starts at a score section. All distances in metres, in Three.js coordinates.
const coastTakes: Record<number, Take> = {
  1: [0, 0.17, 0.83, -0.12, 0.1],
  17: [1, 0.32, 0.26, 0, 0.12],
  25: [3, -0.95, 0.51, 0.08, -0.36],
  33: [1, 0.26, 1.26, -0.12, 0.09],
  41: [2, -0.43, 0.56, 0.13, 0.39],
  58: [2, 0.64, -0.33, 0.06, 0.15],
  62: [0, -0.37, 1.42, -0.24, -0.11],
  70: [1, -0.62, -0.4, 0.08, -0.22],
  78: [2, 0.36, 0.66, 0, -0.26],
  86: [3, -0.52, -1.83, 0.53, 0.21],
  102: [1, 1.33, 0.24, -0.13, 0.48],
  114: [2, -0.61, -1.07, 0.27, 0.68],
  129: [0, 0.18, -1.35, 0.32, -0.15],
};
const gymTakes: Record<number, Take> = {
  1: [0, -1.4, 0.18, -0.52, 0.4],
  8: [3, -1.83, 1.35, -1.48, 0.15],
  15: [1, 2.6, -0.76, 0.23, -1.56],
  31: [1, 1.54, -1.82, -0.44, 1.24],
  39: [2, -0.69, 0.39, 0.27, 0.21],
  56: [1, -2.28, -0.45, 0.15, -0.59],
  72: [3, 1.54, -0.82, -1.29, 0.23],
  80: [2, 1.56, 1.11, 0.72, 0.54],
  97: [3, -2.51, 2.18, 0.77, 0.62],
  105: [0, -0.48, 0.05, -0.12, 0.36],
  113: [1, 2.26, -1.27, -0.38, 1.58],
  126: [0, 0.67, 0.74, 0.53, -0.72],
};

export function summerShot(score: DrumScoreJSON, beat: number, scene: Scene3DConfig) {
  const k = scene.sceneId === 'kamakura_crossing';
  const cameras = k ? poses.kamakura : poses.shohoku;
  const fixed = ['cam01_balcony', 'cam02_courtside', 'cam03_baseline', 'cam04_game_still'].indexOf(
    scene.verificationCamera ?? ''
  );
  if (fixed >= 0) return cameras[fixed];
  if (scene.cameraMode === 'manual') {
    const { pitchDeg, yawDeg, distance, preset } = scene.camera3d;
    const [x, y, z, tx, ty, tz] =
      cameras[preset === 'high_overview' ? 0 : preset === 'macro_graze' ? 2 : 3];
    const angle = ((yawDeg + (k ? 18 : 26)) * Math.PI) / 180;
    const reach = Math.min(1.24, Math.max(0.67, distance / 7.8));
    const dy = Math.tan(((pitchDeg - (k ? 24 : 28)) * Math.PI) / 180);
    return [
      x,
      y,
      z,
      x + ((tx - x) * Math.cos(angle) - (tz - z) * Math.sin(angle)),
      ty - dy * Math.hypot(tx - x, tz - z),
      z + ((tx - x) * Math.sin(angle) + (tz - z) * Math.cos(angle)),
      (k ? 38 : 40) * reach,
    ];
  }
  if (scene.cameraMode !== 'music' || !score.sections.length) return null;
  const bar = 1 + Math.max(0, beat) / getBeatsPerMeasure(score);
  const sections = score.sections;
  let i = sections.length - 1;
  while (i > 0 && sections[i].startMeasure > bar + 1e-8) i--;
  const section = sections[i];
  const end = sections[i + 1]?.startMeasure ?? score.meta.totalMeasures + 1;
  const t = Math.min(
    1,
    Math.max(0, (bar - section.startMeasure) / Math.max(1, end - section.startMeasure))
  );
  const energy = Math.min(1, Math.max(0, section.energy));
  const u =
    (t * t * (3 - 2 * t) - 0.5) *
    Math.min(1.45, scene.camera3d.orbitSpeed ?? 1) *
    (0.72 + 0.28 * energy);
  const fallback =
    section.moodTag === 'explosive_chorus'
      ? 2
      : section.moodTag === 'groove'
        ? 1
        : section.moodTag === 'drum_solo'
          ? 3
          : 0;
  const matchingSong = k
    ? score.meta.totalMeasures === 138 && sections[0].id === 'kt-intro'
    : score.meta.totalMeasures === 133 && sections[0].id === 'sec-intro';
  const [view, dx, dz, dy, pan] = (matchingSong &&
    (k ? coastTakes : gymTakes)[section.startMeasure]) || [fallback, 0.37, 0.65, 0.05, 0.13];
  const [x, y, z, tx, ty, tz] = cameras[view];
  // Pan around the action while the sheet stays locked to a single projection.
  return [x + dx * u, y + dy * u, z - dz * u, tx + pan * u, ty + dy * u * 0.32, tz, k ? 38 : 40];
}
