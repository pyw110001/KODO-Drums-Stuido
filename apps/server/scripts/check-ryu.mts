/** Isolated regression for the Ryu preset, original recording and one-time project import. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RYU_SHRINE, RYU_PROJECT_ID, RYU_AUDIO_FILE, createRyuScore,
  getThemeById, getResolvedScene3D, getVerificationCameraOptions, resolveScene3DId,
  computeTimedHits, getScoreDurationSec, getChorusPreviewRange, timeSecToGlobalBeat,
} from '@kodo/shared';
import { evaluateLanePoint } from '../../../packages/remotion-engine/src/rhythm/RhythmPathMapping.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const theme = getThemeById(RYU_SHRINE);
assert.equal(theme.id, RYU_SHRINE);
const scene = getResolvedScene3D(theme);
assert.equal(resolveScene3DId({ ...scene, sceneId: undefined }), 'ryu_shrine');
assert.equal(resolveScene3DId({ ...theme, scene3d: undefined }), 'ryu_shrine');
assert.equal(scene.noteStyle, 'hadoken');
assert.equal(scene.hihatStyle, 'chibi_ryu');
assert.equal(scene.verificationCamera, 'game_orbit');
assert.equal(new Set(getVerificationCameraOptions(scene.sceneId).map(c => c.id)).size, 5);

for (const file of [scene.arenaModelUrl, '/sprites/ryu.png']) {
  const web = fs.readFileSync(path.join(root, 'apps/web/public', file));
  const render = fs.readFileSync(path.join(root, 'packages/remotion-engine/public', file));
  assert(web.equals(render), 'Mismatched assets for ' + file);
}
for (const file of ['ryu-shrine.webp', 'hadoken.png']) {
  assert(fs.statSync(path.join(root, 'apps/web/public/previews', file)).size > 0);
}
const local = path.join(root, 'data/assets', RYU_AUDIO_FILE);
const studio = path.join(root, 'packages/remotion-engine/public/local-audio', RYU_AUDIO_FILE);
if (fs.existsSync(local) || fs.existsSync(studio)) {
  assert(fs.readFileSync(local).equals(fs.readFileSync(studio)), 'Ryu audio differs between Studio and the API');
}

const score = createRyuScore();
assert.equal(score.audio.originalAudioUrl, '/api/assets/' + RYU_AUDIO_FILE);
assert.equal(score.audio.mix.originalGain, 1);
assert.equal(score.audio.mix.synthDrumGain, 0);
assert.equal(score.audio.mix.clickGain, 0);
assert.equal(getScoreDurationSec(score), 116.633605);
assert.equal(getChorusPreviewRange(score, true).startSec, 613 / 30);
const hits = computeTimedHits(score);
assert.equal(hits.length, 963);
assert.equal(new Set(hits.map(h => h.id)).size, hits.length);
assert.equal(hits[0].timeSec, 1.18);
assert(Math.abs(hits[hits.length - 1].timeSec - 106.49375) < 0.001);
for (const hit of hits) {
  assert(Math.abs(timeSecToGlobalBeat(hit.timeSec, score) - hit.globalBeat) < 1e-6);
}
// Extra room for fast hits must never move the contact point.
const wide = scene.rhythmTheme!;
const standard = { ...wide, beatSpacing: 1 };
assert.equal(wide.beatSpacing, 1.5);
for (const slot of [0, 4, 8]) {
  const center = evaluateLanePoint(0, slot, wide).position;
  assert(center.distanceTo(evaluateLanePoint(0, slot, standard).position) < 0.00001);
  assert(evaluateLanePoint(0.25, slot, wide).position.x > evaluateLanePoint(0.25, slot, standard).position.x);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kodo-ryu-'));
process.env.KODO_DATA_DIR = tmp;
try {
  const { LocalStore, store } = await import('../src/db/store.js');
  assert.equal(store.getProject(RYU_PROJECT_ID), undefined);
  const assets = path.join(tmp, 'assets', RYU_AUDIO_FILE);
  fs.writeFileSync(assets, 'test fixture for asset discovery');
  const first = new LocalStore();
  const project = first.getProject(RYU_PROJECT_ID)!;
  assert.equal(project.themeId, RYU_SHRINE);
  assert.equal(project.score.audio.originalAudioPath, assets);
  first.updateProject(RYU_PROJECT_ID, { name: 'Edited title' });
  const reopened = new LocalStore();
  assert.equal(reopened.listProjects().filter(p => p.id === RYU_PROJECT_ID).length, 1);
  assert.equal(reopened.getProject(RYU_PROJECT_ID)?.name, 'Edited title');
  reopened.deleteProject(RYU_PROJECT_ID);
  assert.equal(new LocalStore().getProject(RYU_PROJECT_ID), undefined);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('Ryu OK', hits.length, 'hits,', score.sections.length, 'sections,', getScoreDurationSec(score), 'sec');
