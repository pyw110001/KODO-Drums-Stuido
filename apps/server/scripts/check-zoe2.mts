// Check the supplied recording, scene selection and render handoff in an isolated store.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ZOE2, ZOE2_AUDIO_FILE, ZOE2_PROJECT_ID, ZOE2_DURATION, createZoe2Score,
  getResolvedScene3D, getThemeById, resolveScene3DId, getVerificationCameraOptions,
  getScenePreviewRange, getScoreDurationSec, computeTimedHits, timeSecToGlobalBeat,
} from '@kodo/shared';
import { synthesizeProceduralTheme } from '../src/services/aiDirector.js';
import { lightingAt } from '../../../packages/remotion-engine/src/three/Zoe2Motion.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const theme = getThemeById(ZOE2);
const scene = getResolvedScene3D(theme);
assert.equal(theme.id, ZOE2);
assert.equal(theme.name, 'ZONE OF THE ENDERS 2 · 橙光对峙');
assert.equal(scene.arenaLabel, theme.name);
assert.equal(scene.arenaModelUrl, '/models/zoe2.glb');
assert.equal(scene.verificationCamera, 'game_orbit');
assert.equal(scene.zoe2Motion, 'music');
const savedBeforeMotion = structuredClone(theme);
delete savedBeforeMotion.scene3d!.zoe2Motion;
assert.equal(getResolvedScene3D(savedBeforeMotion).zoe2Motion, 'music');
assert.deepEqual(getVerificationCameraOptions(scene.sceneId).map(c => [c.id, c.labelZh]), [
  ['game_orbit', '自动微移'], ['cam01_balcony', '左侧'], ['cam02_courtside', '右侧'],
  ['cam03_baseline', '高位'], ['cam04_game_still', '原画'],
]);
assert.equal(resolveScene3DId({ ...scene, sceneId: undefined }), 'zoe2_cockpit');
assert.equal(resolveScene3DId({ ...theme, scene3d: undefined }), 'zoe2_cockpit');
for (const name of ['ZONE OF THE ENDER2', 'Zone of the Enders 2', 'Z.O.E. 2', 'BeyondTheBounds', '橙光对峙', 'Amber Standoff']) {
  assert.equal(synthesizeProceduralTheme(name).scene3d?.sceneId, scene.sceneId);
}
assert.equal(scene.noteStyle, 'vector');
assert.equal(scene.hihatStyle, 'chibi_zoe2');
const score = createZoe2Score();
assert.equal(score.audio.originalAudioUrl, '/api/assets/' + ZOE2_AUDIO_FILE);
assert.deepEqual(score.audio.mix, { originalGain: 1, synthDrumGain: 0, clickGain: 0 });
assert.equal(getScoreDurationSec(score), ZOE2_DURATION);
const preview = getScenePreviewRange(score, scene.edition);
assert.equal(preview.durationSec, 10);
assert(Math.abs(preview.startSec - 105.9) < .05);

const hits = computeTimedHits(score);
const lights = (t: number, mode: 'music' | 'ambient' | 'subtle' = 'music') =>
  lightingAt(score, hits, mode, t, timeSecToGlobalBeat(t, score));
const chorus = lights(109);
assert(chorus.power > lights(6.3).power && chorus.chorus > .9);
assert(lights(163.5).hush > .4);
const crash = hits.find(h => h.piece === 'crash_1')!.timeSec + .16;
assert(lights(crash).flare > .1 && lights(crash).crashAge < .17);
assert.equal(lights(crash, 'ambient').flare, 0);
assert.equal(lights(crash, 'subtle').gain, 0);
assert.deepEqual(lights(109), chorus);
const original: [number,string,number][] = JSON.parse(fs.readFileSync(
  path.join(root, 'packages/shared/src/presets/boundsAttacks.json'), 'utf8'
));
assert.equal(hits.length, original.length);
assert.equal(hits.length, 2169);
assert.equal(score.sections.length, 24);
assert.equal(score.meta.totalMeasures, 183);
for (const [piece, count] of Object.entries({kick:464, snare:303, hihat_closed:1019, hihat_open:338, crash_1:45})) {
  assert.equal(hits.filter(h => h.piece === piece).length, count);
}
assert.equal(new Set(hits.map(h => h.id)).size, hits.length);
for (const [i, hit] of hits.entries()) {
  const [sec, piece] = original[Number(hit.id.slice('zoe2-'.length))];
  assert.equal(hit.piece, piece);
  assert(Math.abs(hit.timeSec - sec) < 1e-6);
  assert(hit.timeSec >= (hits[i-1]?.timeSec ?? 0) && hit.timeSec < ZOE2_DURATION);
  assert(hit.beat >= 1 && hit.beat < 5 && hit.velocity > 0 && hit.velocity <= 1);
  assert(Math.abs(timeSecToGlobalBeat(hit.timeSec, score) - hit.globalBeat) < 1e-6);
}
assert.equal(hits[0].measure, 23);
assert(Math.abs(hits[0].timeSec - 40.975) < .000001);
assert.equal(hits.at(-1)?.measure, 178);
assert(!hits.some(h => h.measure === 89 || h.measure === 124));
assert.equal(score.sections[0].startMeasure, 1);
assert.equal(score.sections.at(-1)?.endMeasure, score.meta.totalMeasures);
for (const [i, section] of score.sections.slice(1).entries()) {
  assert.equal(section.startMeasure, score.sections[i].endMeasure + 1);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kodo-zoe2-'));
process.env.KODO_DATA_DIR = tmp;
try {
  const { LocalStore, store } = await import('../src/db/store.js');
  assert.equal(store.getProject(ZOE2_PROJECT_ID), undefined);
  const asset = path.join(tmp, 'assets', ZOE2_AUDIO_FILE);
  fs.writeFileSync(asset, 'fixture for asset discovery');
  const first = new LocalStore();
  const project = first.getProject(ZOE2_PROJECT_ID)!;
  assert.equal(project.themeId, ZOE2);
  assert.equal(project.score.audio.originalAudioPath, asset);
  assert.equal(project.name, 'Beyond the Bounds · ZOE2 橙光对峙');
  const oldName = 'ZONE OF THE ENDERS 2 · 驾驶舱';
  const oldScore = structuredClone(project.score);
  oldScore.sections.find(s => s.startMeasure === 39)!.label = '峡谷追击';
  first.updateProject(ZOE2_PROJECT_ID, { name: 'Beyond the Bounds · ZOE2 驾驶舱', score: oldScore });
  first.upsertTheme({
    ...theme, name: oldName, scene3d: { ...scene, arenaLabel: oldName },
    description: '驾驶舱里，锁定环追踪夕阳下的机甲。底鼓和军鼓射出红、青两色的飞翼弹，六台机甲随镲声切换表情。',
    tags: ['驾驶舱', '机甲', '3D', 'Beyond the Bounds'],
  });
  const cached = fs.readFileSync(path.join(tmp, 'db.json'), 'utf8');
  assert.equal(first.listProjects().find(p => p.id === ZOE2_PROJECT_ID)?.name, project.name);
  assert.deepEqual(first.getProject(ZOE2_PROJECT_ID)?.score, project.score);
  assert.equal(first.listThemes().find(t => t.id === ZOE2)?.name, theme.name);
  assert.equal(first.getTheme(ZOE2)?.scene3d?.arenaLabel, theme.name);
  assert.equal(first.getTheme(ZOE2)?.description, theme.description);
  assert.deepEqual(first.getTheme(ZOE2)?.tags, theme.tags);
  assert.equal(fs.readFileSync(path.join(tmp, 'db.json'), 'utf8'), cached);
  first.updateProject(ZOE2_PROJECT_ID, { name: 'Edited title' });
  first.upsertTheme({
    ...theme, name: 'Custom standoff', tags: ['Night'], description: 'Custom lighting',
    scene3d: { ...scene, verificationCamera: 'cam03_baseline', zoe2Motion: 'ambient' },
  });
  const reopened = new LocalStore();
  assert.equal(reopened.listProjects().filter(p => p.id === ZOE2_PROJECT_ID).length, 1);
  assert.equal(reopened.getProject(ZOE2_PROJECT_ID)?.name, 'Edited title');
  assert.equal(reopened.getTheme(ZOE2)?.scene3d?.verificationCamera, 'cam03_baseline');
  assert.equal(reopened.getTheme(ZOE2)?.scene3d?.zoe2Motion, 'ambient');
  assert.equal(reopened.getTheme(ZOE2)?.name, 'Custom standoff');
  assert.equal(reopened.getTheme(ZOE2)?.description, 'Custom lighting');
  assert.deepEqual(reopened.getTheme(ZOE2)?.tags, ['Night']);
  reopened.deleteProject(ZOE2_PROJECT_ID);
  assert.equal(new LocalStore().getProject(ZOE2_PROJECT_ID), undefined);
  // Stop before starting an export, after the queue has checked the moved asset.
  project.score.audio.originalAudioPath = path.join(tmp, 'old', ZOE2_AUDIO_FILE);
  store.createProject(project);
  const { renderQueue } = await import('../src/services/renderQueue.js');
  const stop = new Error('record inspected');
  store.createRenderJob = job => {
    assert.equal(job.themeId, ZOE2);
    assert.equal(job.totalFrames, 300);
    assert.equal(job.startSec, preview.startSec);
    throw stop;
  };
  assert.throws(
    () => renderQueue.enqueue({projectId: project.id, themeId: 'wrong', mode: 'chorus_preview_10s'}),
    error => error === stop
  );
} finally {
  if (path.dirname(tmp) === path.resolve(os.tmpdir()) && path.basename(tmp).startsWith('kodo-zoe2-')) {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

console.log('ZOE2 timing, project seeding, camera persistence and queue handoff OK');
for (const file of [scene.arenaModelUrl, '/sprites/zoe2.png']) {
  const web = fs.readFileSync(path.join(root, 'apps/web/public', file));
  const render = fs.readFileSync(path.join(root, 'packages/remotion-engine/public', file));
  assert(web.equals(render), 'Mismatched assets for ' + file);
}
for (const file of [ZOE2 + '.webp', 'vector.svg']) {
  assert(fs.statSync(path.join(root, 'apps/web/public/previews', file)).size > 0);
}
const recording = path.join(root, 'data/assets', ZOE2_AUDIO_FILE);
const studio = path.join(root, 'packages/remotion-engine/public/local-audio', ZOE2_AUDIO_FILE);
if (fs.existsSync(recording) || fs.existsSync(studio)) {
  const original = fs.readFileSync(recording);
  assert.equal(createHash('sha256').update(original).digest('hex'),
    'f7c644f061255aa0666739a4ea2670ff4390b9e7dbbe2015dcbcc5d2a78ca16d');
  assert(original.equals(fs.readFileSync(studio)), 'Recording differs between API and Studio');
}
console.log('Zoe2 OK', hits.length, 'hits,', score.sections.length, 'sections,', getScoreDurationSec(score), 'sec');
