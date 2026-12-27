/** Verify the screen-space contact point across all presets without starting a renderer. */
import assert from 'node:assert/strict';
import {
  CHAMPLOO, DMC, KONOHA, ZOE2, LION, SUMMER_GYM, DRUM_PIECES, PRESET_THEMES,
  getResolvedRhythmTheme, getResolvedScene3D, getThemeById,
} from '@kodo/shared';
import {
  RHYTHM_VISIBLE_AHEAD_BEATS, evaluateLanePoint, getBeatSpacing, offsetOnBeat,
  sampleRibbonCurve, sampleTrailPoints,
} from '../../../packages/remotion-engine/src/rhythm/RhythmPathMapping.js';
import {
  PLAYHEAD_X, STAGE_WIDTH, beatDeltaToX,
} from '../../../packages/remotion-engine/src/utils/staffGeometry.js';

// The score is a child of the perspective camera. Pixel x depends only on x/z and its projection.
const slots = new Set([...DRUM_PIECES.map(p => p.staffSlot), 0, 1.69, 4, 5.56, 9.95, 10.65, 11.15]);
const views = [[1280, 38.49], [1920, 40], [1920, 41], [3840, 60.1]];
const lifts = [[0, 0], [.028, .032], [.135, 0], [.008, 0], [.22, 0]]; // blade, face, ball, ripple, light
const pixelX = (p: { x: number; z: number }, width: number, fov: number) =>
  width * .5 * (1 + p.x / (-p.z * Math.tan(fov * Math.PI / 360) * (16 / 9)));

// The same song must travel the same distance in the weapon scenes as in the gym.
const gym = getResolvedRhythmTheme(getThemeById(SUMMER_GYM));
for (const [id, oldSpacing] of [[DMC, 2.25], [CHAMPLOO, 2.45], [KONOHA, 1], [ZOE2, 1], [LION, 1]] as const) {
  const preset = getResolvedRhythmTheme(getThemeById(id));
  for (const theme of [preset, { ...preset, beatSpacing: oldSpacing }, { ...preset, laneCurvature: 1.5 }]) {
    assert.equal(getBeatSpacing(theme), 1);
    for (const beats of [-1, -.25, 0, .25, .5, 1, 2, 3, 4, 4.75]) {
      const reference = pixelX(evaluateLanePoint(beats, 4, gym, 81).position, 1920, 40);
      for (const slot of [1.69, 5.56, 9.95]) {
        const x = pixelX(evaluateLanePoint(beats, slot, theme, 81).position, 1920, 40);
        assert(Math.abs(x - reference) < 1e-6, `${id} travel diverged at ${beats} beats`);
      }
    }
  }
  assert.equal(getBeatSpacing({ ...preset, beatSpacing: 1.2 }), 1.2);
}
assert.equal(PLAYHEAD_X, STAGE_WIDTH / 2);
assert(PRESET_THEMES.length > 0);
for (const preset of PRESET_THEMES) {
  const scene = getResolvedScene3D(preset);
  const theme = getResolvedRhythmTheme(scene);
  assert.equal(beatDeltaToX(0, preset.rails), STAGE_WIDTH / 2);
  assert(beatDeltaToX(-.25, preset.rails) < PLAYHEAD_X && beatDeltaToX(.25, preset.rails) > PLAYHEAD_X);

  for (const t of [0, 21.95, 210.83]) {
    for (const slot of slots) {
      const hit = evaluateLanePoint(0, slot, theme, t);
      const trail = sampleTrailPoints(0, slot, .5, 4, theme, t);
      assert(trail[0].position.equals(hit.position) && trail[1].position.x > hit.position.x);
      for (const [width, fov] of views) {
        for (const db of [-.25, 0, .25]) {
          const lane = evaluateLanePoint(db, slot, theme, t);
          const x = db === 0 ? width / 2 : pixelX(evaluateLanePoint(db, 4, theme, t).position, width, fov);
          assert(Math.sign(x - width / 2) === Math.sign(db));
          for (const [height, bias] of lifts) {
            const point = offsetOnBeat(lane.position, lane.normal, height, undefined, bias);
            assert(Math.abs(pixelX(point, width, fov) - x) < 1e-6, `${scene.sceneId} at slot ${slot}, beat ${db}`);
          }
        }
      }
    }
  }

  // The staff must still cover both edges at the widest camera angle.
  const extent = RHYTHM_VISIBLE_AHEAD_BEATS / getBeatSpacing(theme);
  const ribbon = sampleRibbonCurve(4, -extent, extent, 96, theme, 21.95);
  const xs = ribbon.map(p => pixelX(p.position, 1920, 60.1));
  assert(xs[0] < 0 && xs[48] === 960 && xs[xs.length - 1] > 1920);
  assert(xs.every((x, i) => i === 0 || x > xs[i - 1]));
  assert(ribbon[0].alphaFade < 1e-6 && ribbon[48].alphaFade > .99 && ribbon[96].alphaFade < 1e-6);
  console.log(scene.sceneId, 'OK');
}
console.log(`Centered hits: ${PRESET_THEMES.length} presets, ${slots.size} staff positions, ${views.length} projections, 2D fallback.`);
