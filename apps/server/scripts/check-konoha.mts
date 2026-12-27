// Check the supplied recording, scene selection and render handoff in an isolated store.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  KONOHA, KONOHA_AUDIO_FILE, KONOHA_PROJECT_ID, KONOHA_DURATION, createKonohaScore,
  getResolvedScene3D, getThemeById, resolveScene3DId, getVerificationCameraOptions,
  getScenePreviewRange, getScoreDurationSec, computeTimedHits, timeSecToGlobalBeat,
} from '@kodo/shared';
import { ShurikenNotes } from '../../../packages/remotion-engine/src/rhythm/ShurikenNotes.js';
import { konohaScoreOpacity } from '../../../packages/remotion-engine/src/utils/konohaScoreOpacity.js';
import { synthesizeProceduralTheme } from '../src/services/aiDirector.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const theme = getThemeById(KONOHA);
const scene = getResolvedScene3D(theme);
assert.equal(theme.id, KONOHA);
assert.equal(resolveScene3DId({ ...scene, sceneId: undefined }), 'konoha_village');
assert.equal(resolveScene3DId({ ...theme, scene3d: undefined }), 'konoha_village');
for (const name of ['木叶村', '火影忍者', 'HerosComeBack', 'Naruto Shippuden']) {
  assert.equal(synthesizeProceduralTheme(name).scene3d?.sceneId, scene.sceneId);
}
assert.equal(scene.noteStyle, 'shuriken');
assert.equal(scene.hihatStyle, 'chibi_konoha');
assert.equal(new Set(getVerificationCameraOptions(scene.sceneId).map(c => c.id)).size, 5);
const score = createKonohaScore();
assert.equal(score.audio.originalAudioUrl, '/api/assets/' + KONOHA_AUDIO_FILE);
assert.deepEqual(score.audio.mix, { originalGain: 1, synthDrumGain: 0, clickGain: 0 });
assert.equal(getScoreDurationSec(score), KONOHA_DURATION);
const preview = getScenePreviewRange(score, scene.edition);
assert.equal(preview.durationSec, 10);
assert(Math.abs(preview.startSec - 26.9) < .05);

const hits = computeTimedHits(score);
const original: [number,string,number][] = JSON.parse(fs.readFileSync(
  path.join(root, 'packages/shared/src/presets/herosAttacks.json'), 'utf8'
));
assert.equal(hits.length, original.length);
assert.equal(hits.length, 1652);
assert.equal(score.sections.length, 19);
assert.equal(score.meta.totalMeasures, 118);
for (const [piece, count] of Object.entries({kick:374, snare:209, hihat_closed:917, hihat_open:103, crash_1:49})) {
  assert.equal(hits.filter(h => h.piece === piece).length, count);
}
assert.equal(new Set(hits.map(h => h.id)).size, hits.length);
for (const [i, hit] of hits.entries()) {
  const [sec, piece] = original[Number(hit.id.slice('konoha-'.length))];
  assert.equal(hit.piece, piece);
  assert(Math.abs(hit.timeSec - sec) < 1e-6);
  assert(hit.timeSec >= (hits[i-1]?.timeSec ?? 0) && hit.timeSec < KONOHA_DURATION);
  assert(hit.beat >= 1 && hit.beat < 5 && hit.velocity > 0 && hit.velocity <= 1);
  assert(Math.abs(timeSecToGlobalBeat(hit.timeSec, score) - hit.globalBeat) < 1e-6);
  assert.equal(konohaScoreOpacity(hits, hit.timeSec), 1);
}
assert.equal(konohaScoreOpacity(hits, 143), 1);  // Cymbals under the guitar.
assert.equal(konohaScoreOpacity(hits, 207), 0);  // Vocal break.
assert.equal(konohaScoreOpacity(hits, 212), 1);
assert.equal(konohaScoreOpacity(hits, 273), 0);
const shuriken = new ShurikenNotes();
const pos = shuriken.steel.attributes.position;
const tips = new Set<number>();
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i), y = pos.getY(i);
  const radius = Math.hypot(x, y);
  assert(radius > .14, 'solid hub');
  if (radius > .98) tips.add(Math.round(Math.atan2(y, x) * 2 / Math.PI));
}
assert.equal(tips.size, 4);
shuriken.dispose();

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kodo-konoha-'));
process.env.KODO_DATA_DIR = tmp;
try {
  const { LocalStore, store } = await import('../src/db/store.js');
  assert.equal(store.getProject(KONOHA_PROJECT_ID), undefined);
  const asset = path.join(tmp, 'assets', KONOHA_AUDIO_FILE);
  fs.writeFileSync(asset, 'fixture for asset discovery');
  const first = new LocalStore();
  const project = first.getProject(KONOHA_PROJECT_ID)!;
  assert.equal(project.themeId, KONOHA);
  assert.equal(project.score.audio.originalAudioPath, asset);
  first.updateProject(KONOHA_PROJECT_ID, { name: 'Edited title' });
  first.upsertTheme({ ...theme, scene3d: { ...scene, verificationCamera: 'cam03_baseline' } });
  const reopened = new LocalStore();
  assert.equal(reopened.listProjects().filter(p => p.id === KONOHA_PROJECT_ID).length, 1);
  assert.equal(reopened.getProject(KONOHA_PROJECT_ID)?.name, 'Edited title');
  assert.equal(reopened.getTheme(KONOHA)?.scene3d?.verificationCamera, 'cam03_baseline');
  reopened.deleteProject(KONOHA_PROJECT_ID);
  assert.equal(new LocalStore().getProject(KONOHA_PROJECT_ID), undefined);
  // Stop before starting an export, after the queue has checked the moved asset.
  project.score.audio.originalAudioPath = path.join(tmp, 'old', KONOHA_AUDIO_FILE);
  store.createProject(project);
  const { renderQueue } = await import('../src/services/renderQueue.js');
  const stop = new Error('record inspected');
  store.createRenderJob = job => {
    assert.equal(job.themeId, KONOHA);
    assert.equal(job.totalFrames, 300);
    assert.equal(job.startSec, preview.startSec);
    throw stop;
  };
  assert.throws(
    () => renderQueue.enqueue({projectId: project.id, themeId: 'wrong', mode: 'chorus_preview_10s'}),
    error => error === stop
  );
} finally {
  if (path.dirname(tmp) === path.resolve(os.tmpdir()) && path.basename(tmp).startsWith('kodo-konoha-')) {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

for (const file of [scene.arenaModelUrl, '/sprites/konoha.png']) {
  const web = fs.readFileSync(path.join(root, 'apps/web/public', file));
  const render = fs.readFileSync(path.join(root, 'packages/remotion-engine/public', file));
  assert(web.equals(render), 'Mismatched assets for ' + file);
}
for (const file of [KONOHA + '.webp', 'shuriken.svg']) {
  assert(fs.statSync(path.join(root, 'apps/web/public/previews', file)).size > 0);
}
const recording = path.join(root, 'data/assets', KONOHA_AUDIO_FILE);
const studio = path.join(root, 'packages/remotion-engine/public/local-audio', KONOHA_AUDIO_FILE);
if (fs.existsSync(recording) || fs.existsSync(studio)) {
  assert(fs.readFileSync(recording).equals(fs.readFileSync(studio)), 'Recording differs between API and Studio');
}
console.log('Konoha OK', hits.length, 'hits,', score.sections.length, 'sections,', getScoreDurationSec(score), 'sec');
