/** Offline contract check for the supplied scene, score and local render assets. */
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BERSERK_ECLIPSE,
  FORCES_AUDIO_FILE,
  PRESET_THEMES,
  createForcesScore,
  computeTimedHits,
  getChorusPreviewRange,
  getResolvedScene3D,
  getScoreDurationSec,
  getVerificationCameraOptions,
  resolveScene3DId,
} from '@kodo/shared';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const preset = PRESET_THEMES.find(t => t.id === BERSERK_ECLIPSE);
assert(preset);
const scene = getResolvedScene3D(preset);
assert.equal(resolveScene3DId({ ...scene, sceneId: undefined }), 'berserk_eclipse');
assert.equal(resolveScene3DId({ ...preset, scene3d: undefined }), 'berserk_eclipse');
assert.equal(scene.hihatStyle, 'chibi_eclipse');
assert.equal(scene.noteStyle, 'behelit');
assert.equal(scene.lightmapUrl, '');
assert.equal(scene.noteModelUrl, undefined);
assert.equal(scene.verificationCamera, 'game_orbit');
assert.equal(new Set(getVerificationCameraOptions(scene.sceneId).map(c => c.id)).size, 5);

function same(a: string, b: string) {
  assert(readFileSync(resolve(root, a)).equals(readFileSync(resolve(root, b))), a + ' differs from ' + b);
}
for (const file of [scene.arenaModelUrl, '/sprites/eclipse_chibi.webp']) {
  same('apps/web/public' + file, 'packages/remotion-engine/public' + file);
}
assert(existsSync(resolve(root, 'apps/web/public/previews/' + preset.id + '.webp')));
const local = 'data/assets/' + FORCES_AUDIO_FILE;
const standalone = 'packages/remotion-engine/public/local-audio/' + FORCES_AUDIO_FILE;
if (existsSync(resolve(root, local)) && existsSync(resolve(root, standalone))) {
  same(local, standalone);
}

const score = createForcesScore();
const timed = computeTimedHits(score);
assert.equal(score.audio.mix.synthDrumGain, 0);
assert.equal(score.audio.mix.clickGain, 0);
assert.equal(score.audio.originalAudioUrl, '/api/assets/' + FORCES_AUDIO_FILE);
assert.equal(getScoreDurationSec(score), 243.945833);
assert.equal(getChorusPreviewRange(score, true).startSec, 115.23333333333333);
assert.equal(timed.length, 1424);
assert.equal(new Set(timed.map(hit => hit.id)).size, timed.length);
assert.equal(timed[0].timeSec, 0.752);
assert(Math.abs(timed[timed.length - 1].timeSec - 235.97014) < 0.0001);
for (const [i, hit] of timed.entries()) {
  assert(hit.timeSec >= (timed[i - 1]?.timeSec ?? 0));
  assert(hit.beat >= 1 && hit.beat < 5 && hit.velocity > 0 && hit.velocity <= 1);
}
let next = 1;
for (const s of score.sections) {
  assert.equal(s.startMeasure, next);
  next = s.endMeasure + 1;
}
assert.equal(next, score.meta.totalMeasures + 1);
console.log('Eclipse OK', timed.length, 'hits,', score.sections.length, 'sections,', getScoreDurationSec(score), 'sec');
