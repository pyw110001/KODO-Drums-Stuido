/** Verify the local recording, timing and graphics without writing to the user's database. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DMC, DMC_AUDIO_FILE, DMC_PROJECT_ID, createDevilsScore,
  getResolvedScene3D, getThemeById, resolveScene3DId, getVerificationCameraOptions,
  getScenePreviewRange, getChorusPreviewRange, getScoreDurationSec, computeTimedHits, timeSecToGlobalBeat,
} from '@kodo/shared';
import { weaponFor, devilArms } from '../../../packages/remotion-engine/src/rhythm/DevilArms.js';
import { evaluateLanePoint } from '../../../packages/remotion-engine/src/rhythm/RhythmPathMapping.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const theme = getThemeById(DMC);
const scene = getResolvedScene3D(theme);
assert.equal(theme.id, DMC);
assert.equal(resolveScene3DId({ ...scene, sceneId: undefined }), 'dmc_office');
assert.equal(resolveScene3DId({ ...theme, scene3d: undefined }), 'dmc_office');
assert.equal(scene.noteStyle, 'devil_arms');
assert.equal(scene.hihatStyle, 'chibi_dmc');
assert.equal(new Set(getVerificationCameraOptions(scene.sceneId).map(c => c.id)).size, 5);
for (const file of [scene.arenaModelUrl, '/sprites/dmc.png', '/sprites/dmc-arsenal.png']) {
  const web = fs.readFileSync(path.join(root, 'apps/web/public', file));
  const render = fs.readFileSync(path.join(root, 'packages/remotion-engine/public', file));
  assert(web.equals(render), 'Mismatched assets for ' + file);
}
for (const file of ['dmc-office.webp']) {
  assert(fs.statSync(path.join(root, 'apps/web/public/previews', file)).size > 0);
}
const recording = path.join(root, 'data/assets', DMC_AUDIO_FILE);
const studio = path.join(root, 'packages/remotion-engine/public/local-audio', DMC_AUDIO_FILE);
if (fs.existsSync(recording) || fs.existsSync(studio)) {
  assert(fs.readFileSync(recording).equals(fs.readFileSync(studio)), 'Recording differs between API and Studio');
}
const score = createDevilsScore();
assert.equal(score.audio.originalAudioUrl, '/api/assets/' + DMC_AUDIO_FILE);
assert.deepEqual(score.audio.mix, { originalGain: 1, synthDrumGain: 0, clickGain: 0 });
assert.equal(getScoreDurationSec(score), 216.479);
assert.equal(score.sections.length, 15);
assert.equal(getChorusPreviewRange(score, true).startSec, 72.7);
assert.deepEqual(getScenePreviewRange(score, scene.edition), { startSec: 72.7, durationSec: 10 });
assert(Math.abs(getChorusPreviewRange(score).startSec - 74.2) < 0.002);
const hits = computeTimedHits(score);
assert.equal(hits.length, 1057);
assert.equal(new Set(hits.map(h => h.id)).size, hits.length);
assert.equal(hits.filter(h => h.piece === 'kick').length, 415);
assert.equal(hits.filter(h => h.piece === 'snare').length, 189);
assert.equal(hits.filter(h => h.piece === 'hihat_closed').length, 419);
assert(!hits.some(h => h.timeSec > 90 && h.timeSec < 128));
const original: [number,string,number][] = JSON.parse(fs.readFileSync(
  path.join(root, 'packages/shared/src/presets/devilsAttacks.json'), 'utf8'
));
for (const [i, hit] of hits.entries()) {
  const [sec, piece] = original[Number(hit.id.slice(8))];
  assert.equal(hit.piece, piece);
  assert(Math.abs(hit.timeSec - sec) < 1e-6);
  assert(hit.timeSec >= (hits[i-1]?.timeSec ?? 0) && hit.timeSec < score.audio.durationSec!);
  assert(hit.beat >= 1 && hit.beat < 5 && hit.velocity > 0 && hit.velocity <= 1);
  assert(Math.abs(timeSecToGlobalBeat(hit.timeSec, score) - hit.globalBeat) < 1e-6);
}
const next = [Infinity, Infinity];
const used: Record<string, number> = {};
const example: Record<string, number> = {};
for (const hit of [...hits].reverse()) {
  if (hit.piece === 'hihat_closed') continue;
  const lane = Number(hit.piece === 'snare');
  const name = devilArms[weaponFor(hit, next[lane] - hit.globalBeat, true)];
  assert.ok(name);
  if (hit.velocity >= .9 && (next[lane] - hit.globalBeat >= .39 || !(name in example))) example[name] = hit.timeSec;
  next[lane] = hit.globalBeat;
  used[name] = (used[name] ?? 0) + 1;
}
console.log('Weapons', used, 'strong attacks (seconds)', example);
assert.deepEqual(Object.keys(used).sort(), [...devilArms].sort());
assert.equal(Object.keys(used).length, 9);
assert.equal(Object.values(used).reduce((a,b)=>a+b,0), 638);
const wide = scene.rhythmTheme!;
for (const slot of [0, 4, 8]) {
  const contact = evaluateLanePoint(0, slot, wide).position;
  assert(contact.distanceTo(evaluateLanePoint(0, slot, {...wide, beatSpacing:1}).position) < .00001);
}

const tmp = fs.mkdtempSync(path.resolve(os.tmpdir(), 'kodo-dmc-'));
process.env.KODO_DATA_DIR = tmp;
try {
  const { LocalStore, store } = await import('../src/db/store.js');
  assert.equal(store.getProject(DMC_PROJECT_ID), undefined);
  const asset = path.join(tmp, 'assets', DMC_AUDIO_FILE);
  fs.writeFileSync(asset, 'test fixture for asset discovery');
  const first = new LocalStore();
  const project = first.getProject(DMC_PROJECT_ID)!;
  assert.equal(project.themeId, DMC);
  assert.equal(project.score.audio.originalAudioPath, asset);
  first.updateProject(DMC_PROJECT_ID, { name: 'Edited title' });
  const reopened = new LocalStore();
  assert.equal(reopened.listProjects().filter(p => p.id === DMC_PROJECT_ID).length, 1);
  assert.equal(reopened.getProject(DMC_PROJECT_ID)?.name, 'Edited title');
  reopened.deleteProject(DMC_PROJECT_ID);
  assert.equal(new LocalStore().getProject(DMC_PROJECT_ID), undefined);
} finally {
  if (path.dirname(tmp) === path.resolve(os.tmpdir()) && path.basename(tmp).startsWith('kodo-dmc-')) {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
console.log('Devils Never Cry OK', hits.length, 'hits,', score.sections.length, 'sections,', getScoreDurationSec(score), 'sec');
