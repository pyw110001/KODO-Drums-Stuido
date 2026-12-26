/** Verify the local recording, timing and graphics without writing to the user's database. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CHAMPLOO, CHAMPLOO_AUDIO_FILE, CHAMPLOO_PROJECT_ID, createChamplooScore,
  getResolvedScene3D, getThemeById, resolveScene3DId, getVerificationCameraOptions,
  getChorusPreviewRange, getScoreDurationSec, computeTimedHits, timeSecToGlobalBeat,
} from '@kodo/shared';
import { KatanaNotes } from '../../../packages/remotion-engine/src/rhythm/KatanaNotes.js';
import { evaluateLanePoint } from '../../../packages/remotion-engine/src/rhythm/RhythmPathMapping.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const theme = getThemeById(CHAMPLOO);
const scene = getResolvedScene3D(theme);
assert.equal(theme.id, CHAMPLOO);
assert.equal(resolveScene3DId({ ...scene, sceneId: undefined }), 'champloo_sunset');
assert.equal(resolveScene3DId({ ...theme, scene3d: undefined }), 'champloo_sunset');
assert.equal(scene.noteStyle, 'dual_katana');
assert.equal(scene.hihatStyle, 'chibi_champloo');
assert.equal(new Set(getVerificationCameraOptions(scene.sceneId).map(c => c.id)).size, 5);
for (const file of [scene.arenaModelUrl, '/sprites/champloo.png']) {
  const web = fs.readFileSync(path.join(root, 'apps/web/public', file));
  const render = fs.readFileSync(path.join(root, 'packages/remotion-engine/public', file));
  assert(web.equals(render), 'Mismatched assets for ' + file);
}
for (const file of ['champloo-sunset.webp', 'katana.svg']) {
  assert(fs.statSync(path.join(root, 'apps/web/public/previews', file)).size > 0);
}
const recording = path.join(root, 'data/assets', CHAMPLOO_AUDIO_FILE);
const studio = path.join(root, 'packages/remotion-engine/public/local-audio', CHAMPLOO_AUDIO_FILE);
if (fs.existsSync(recording) || fs.existsSync(studio)) {
  assert(fs.readFileSync(recording).equals(fs.readFileSync(studio)), 'Recording differs between API and Studio');
}
const score = createChamplooScore();
assert.equal(score.audio.originalAudioUrl, '/api/assets/' + CHAMPLOO_AUDIO_FILE);
assert.deepEqual(score.audio.mix, { originalGain: 1, synthDrumGain: 0, clickGain: 0 });
assert.equal(getScoreDurationSec(score), 299.642);
assert.equal(score.sections.length, 15);
assert.equal(getChorusPreviewRange(score, true).startSec, 2337 / 30);
assert(Math.abs(getChorusPreviewRange(score).startSec - 210.803) < 0.002);
const hits = computeTimedHits(score);
assert.equal(hits.length, 1538);
assert.equal(new Set(hits.map(h => h.id)).size, hits.length);
assert.equal(hits.filter(h => h.piece === 'kick').length, 399);
assert.equal(hits.filter(h => h.piece === 'snare').length, 229);
assert.equal(hits.filter(h => h.piece === 'hihat_closed').length, 910);
assert(!hits.some(h => h.timeSec > 200.39 && h.timeSec < 210.78));
const original: [number,string,number][] = JSON.parse(fs.readFileSync(
  path.join(root, 'packages/shared/src/presets/luvSicAttacks.json'), 'utf8'
));
for (const [i, hit] of hits.entries()) {
  const [sec, piece] = original[Number(hit.id.slice(4))];
  assert.equal(hit.piece, piece);
  assert(Math.abs(hit.timeSec - sec) < 1e-6);
  assert(hit.timeSec >= (hits[i-1]?.timeSec ?? 0) && hit.timeSec < score.audio.durationSec!);
  assert(hit.beat >= 1 && hit.beat < 5 && hit.velocity > 0 && hit.velocity <= 1);
  assert(Math.abs(timeSecToGlobalBeat(hit.timeSec, score) - hit.globalBeat) < 1e-6);
}
const blades = new KatanaNotes();
assert.notEqual(blades.jin.attributes.position.count, blades.mugen.attributes.position.count);
for (const geometry of [blades.jin, blades.mugen]) {
  assert(geometry.index && geometry.index.count > 1000);
  for (let i=0; i<11; i++) assert.equal(geometry.attributes.position.getX(i), 0);
}
blades.dispose();
const wide = scene.rhythmTheme!;
for (const slot of [0, 4, 8]) {
  const contact = evaluateLanePoint(0, slot, wide).position;
  assert(contact.distanceTo(evaluateLanePoint(0, slot, {...wide, beatSpacing:1}).position) < .00001);
}

const tmp = fs.mkdtempSync(path.resolve(os.tmpdir(), 'kodo-champloo-'));
process.env.KODO_DATA_DIR = tmp;
try {
  const { LocalStore, store } = await import('../src/db/store.js');
  assert.equal(store.getProject(CHAMPLOO_PROJECT_ID), undefined);
  const asset = path.join(tmp, 'assets', CHAMPLOO_AUDIO_FILE);
  fs.writeFileSync(asset, 'test fixture for asset discovery');
  const first = new LocalStore();
  const project = first.getProject(CHAMPLOO_PROJECT_ID)!;
  assert.equal(project.themeId, CHAMPLOO);
  assert.equal(project.score.audio.originalAudioPath, asset);
  first.updateProject(CHAMPLOO_PROJECT_ID, { name: 'Edited title' });
  const reopened = new LocalStore();
  assert.equal(reopened.listProjects().filter(p => p.id === CHAMPLOO_PROJECT_ID).length, 1);
  assert.equal(reopened.getProject(CHAMPLOO_PROJECT_ID)?.name, 'Edited title');
  reopened.deleteProject(CHAMPLOO_PROJECT_ID);
  assert.equal(new LocalStore().getProject(CHAMPLOO_PROJECT_ID), undefined);
} finally {
  if (path.dirname(tmp) === path.resolve(os.tmpdir()) && path.basename(tmp).startsWith('kodo-champloo-')) {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
console.log('Champloo OK', hits.length, 'hits,', score.sections.length, 'sections,', getScoreDurationSec(score), 'sec');
