/** Verify the screen-space contact point across all presets without starting a renderer. */
import assert from 'node:assert/strict';
import {
  CHAMPLOO, DMC, KONOHA, ZOE2, LION, SUMMER_GYM, DRUM_PIECES, PRESET_THEMES,
  createKonohaScore, createLangressiaScore, createLionScore, createZoe2Score,
  getNoteScrollRate, getPlaybackRhythmTheme, getResolvedRhythmTheme, getResolvedScene3D,
  getThemeById, resolveScene3DId, type RhythmThemeConfig,
} from '@kodo/shared';
import {
  RHYTHM_VISIBLE_AHEAD_BEATS, evaluateLanePoint, getBeatSpacing, getNoteState, offsetOnBeat,
  sampleRibbonCurve, sampleTrailPoints,
} from '../../../packages/remotion-engine/src/rhythm/RhythmPathMapping.js';
import { renderTiming } from '../../../packages/remotion-engine/src/utils/renderTiming.js';
import {
  PLAYHEAD_X, STAGE_WIDTH, beatDeltaToX,
} from '../../../packages/remotion-engine/src/utils/staffGeometry.js';

// The score is a child of the perspective camera. Pixel x depends only on x/z and its projection.
const slots = new Set([...DRUM_PIECES.map(p => p.staffSlot), 0, 1.69, 4, 5.56, 9.95, 10.65, 11.15]);
const views = [[1280, 38.49], [1920, 40], [1920, 41], [3840, 60.1]];
const lifts = [[0, 0], [.028, .032], [.135, 0], [.008, 0], [.22, 0]]; // blade, face, ball, ripple, light
const pixelX = (p: { x: number; z: number }, width: number, fov: number) =>
  width * .5 * (1 + p.x / (-p.z * Math.tan(fov * Math.PI / 360) * (16 / 9)));

// The unscaled presets must still match the gym at equal beat offsets.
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
// Measure travel in seconds using the recording clock, including the Lion warp
// markers. A speed reduction must never shift the frame of a hit or change the score.
const reference = createKonohaScore();
const referenceTheme = getResolvedRhythmTheme(getThemeById(KONOHA));
const position = (db: number, slot: number, theme: RhythmThemeConfig, sec: number) =>
  pixelX(evaluateLanePoint(db, slot, theme, sec).position, 1920, 40);
const step = 1 / 60;
const referenceSpeed = (position(step * reference.meta.bpm / 60, 4, referenceTheme, 1) - 960) / step;
for (const [id, score] of [[LION, createLangressiaScore()], [ZOE2, createZoe2Score()]] as const) {
  const preset = getThemeById(id);
  const sceneId = resolveScene3DId(preset);
  const original = getResolvedRhythmTheme(preset);
  const before = JSON.stringify([score, preset]);
  const theme = getPlaybackRhythmTheme(preset, sceneId, score);
  const field = { ...theme, lionField: true };
  if (id === LION) {
    const tan = Math.tan(40 * Math.PI / 360);
    for (let delta = -7; delta <= 7; delta += .125) {
      for (const slot of [0, 2, 4, 6, 8]) {
        const a = evaluateLanePoint(delta, slot, field).position;
        const y = (1 - a.y / (-a.z * tan)) * .5;
        assert(y > .76 && y < .95, 'line outside the lower music panel');
        assert(Math.abs(position(delta, slot, field, 0) - position(delta, slot, theme, 0)) < 1e-6);
      }
    }
  }
  const rate = reference.meta.bpm / score.meta.bpm;
  assert.equal(theme.noteScrollRate, rate);
  assert.equal(getBeatSpacing(theme), rate);
  assert.deepEqual(getPlaybackRhythmTheme(preset, sceneId, score), theme);
  const { hits, clock } = renderTiming(score);
  assert.equal(hits.length, score.hits.length);
  let total = 0;
  for (const hit of hits) {
    const x = (offset: number, style: RhythmThemeConfig) => {
      const t = hit.timeSec + offset;
      return position(hit.globalBeat - clock.toBeat(t), 9.95, style, t);
    };
    assert(Math.abs(x(0, theme) - 960) < 1e-6, hit.id + ' left the playhead');
    if (id === LION) {
      for (const offset of [-step, 0, step]) assert(Math.abs(x(offset, theme) - x(offset, field)) < 1e-6);
    }
    const speed = (x(-step, theme) - x(step, theme)) / (2 * step);
    assert(Math.abs(speed / referenceSpeed - 1) < .01, hit.id + ' differs from Konoha');
    assert(x(-step, original) > x(-step, theme) && x(step, theme) < 960);
    total += speed;
  }
  for (const age of [-1, -.4, 0, .5, 1.2]) {
    const state = getNoteState(age, -age * score.meta.bpm / 60, rate);
    const target = getNoteState(age, -age * reference.meta.bpm / 60);
    assert.equal(state.state, target.state);
    assert(Math.abs(state.approachT - target.approachT) < 1e-9);
    assert(Math.abs(state.releaseFade - target.releaseFade) < 1e-9);
    if (age === 0) assert.equal(state.triggerGlow, 1);
  }
  const manual = (value: number) => getPlaybackRhythmTheme({
    ...preset, scene3d: { ...getResolvedScene3D(preset), rhythmTheme: { ...original, noteScrollRate: value } },
  }, sceneId, score);
  assert.equal(getBeatSpacing(manual(.72)), .72);
  assert.equal(getBeatSpacing(manual(0)), .6);
  assert.equal(getBeatSpacing(manual(1)), 1);
  assert.equal(getBeatSpacing(manual(NaN)), rate);
  assert(position(RHYTHM_VISIBLE_AHEAD_BEATS, 4, manual(.6), 0) > 1920);
  let previousGlow = 0;
  for (let ms = -75; ms <= 0; ms++) {
    const glow = getNoteState(ms / 1000, -ms * score.meta.bpm / 60000, rate).triggerGlow;
    assert(glow >= previousGlow && glow - previousGlow < .025);
    previousGlow = glow;
  }
  assert.equal(previousGlow, 1);
  assert.equal(JSON.stringify([score, preset]), before);
  console.log(id, hits.length, 'centered,', (total / hits.length).toFixed(2), 'px/s at 1080p');
}
assert.equal(getNoteScrollRate('lion_charge', createLionScore(), .6), 1);
assert.equal(getNoteScrollRate('konoha_village', createLangressiaScore(), .6), 1);
assert.equal(getNoteScrollRate('zoe2_cockpit', reference), 1);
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
