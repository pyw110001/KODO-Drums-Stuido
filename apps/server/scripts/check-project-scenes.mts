/** Exercise old song/scene overrides and stale editor/export requests in an isolated store. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import {
  BERSERK_ECLIPSE, CHAMPLOO, DMC, KONOHA, KIRAMEKU_TOKI_PROJECT_ID, RYU_SHRINE, SUMMER_COAST, SUMMER_GYM,
  createChamplooProject, createKonohaProject, createDevilsProject, createForcesProject, createRyuProject,
  createSlamDunkDemoScore, createSlamDunkFullScore, getThemeById, projectSceneId,
  LION, createLionProject,
  createLangressiaProject,
  ZOE2, createZoe2Project, LODOSS, createLodossProject, ZANARKAND, createFF10Project,
} from '@kodo/shared';
import type { DatabaseSchema } from '../src/db/store.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kodo-project-scenes-'));
process.env.KODO_DATA_DIR = tmp;

try {
  const { LocalStore, store } = await import('../src/db/store.js');
  const coast = store.getProject(KIRAMEKU_TOKI_PROJECT_ID)!;
  const short = createSlamDunkDemoScore();
  const demo = {
    ...coast, id: 'slam-dunk-demo', name: short.meta.title, animeOrGame: short.meta.animeOrGame, score: short,
  };
  const gym = { ...demo, id: 'local-gym', score: createSlamDunkFullScore() };
  assert.equal(store.getProject(demo.id), undefined);
  const now = new Date().toISOString();
  const devils = createDevilsProject(now);
  const originals = [
    [devils, DMC],
    [createChamplooProject(now), CHAMPLOO],
    [createKonohaProject(now), KONOHA],
    [createLodossProject(now), LODOSS],
    [createFF10Project(now), ZANARKAND],
    [createZoe2Project(now), ZOE2],
    [createLionProject(now), LION],
    [createLangressiaProject(now), LION],
    [createRyuProject(now), RYU_SHRINE],
    [createForcesProject(now), BERSERK_ECLIPSE],
    [coast, SUMMER_COAST],
    [gym, SUMMER_GYM],
  ] as const;

  // Simulate a workspace where every song was saved with another song's stage.
  const file = path.join(tmp, 'db.json');
  const stale: DatabaseSchema = JSON.parse(fs.readFileSync(file, 'utf8'));
  stale.projects = originals.map(([project, scene]) => {
    const themeId = scene === DMC ? RYU_SHRINE : DMC;
    return { ...project, themeId, thumbnailAccent: getThemeById(themeId).palette.accentPrimary };
  });
  stale.projects.push(demo, { ...demo, id: 'user-copy' });
  fs.writeFileSync(file, JSON.stringify(stale));
  const restored = new LocalStore();
  assert.equal(restored.getProject(demo.id), undefined);
  assert.equal(new LocalStore().getProject(demo.id), undefined);
  assert.deepEqual(restored.getProject('user-copy')?.score, short);
  const edited = structuredClone(demo);
  edited.score.hits[0].velocity = 0.47;
  restored.createProject(edited);
  assert.deepEqual(new LocalStore().getProject(demo.id)?.score, edited.score);
  for (const [project, scene] of originals) {
    const fixed = restored.getProject(project.id)!;
    assert.equal(projectSceneId(fixed), scene);
    assert.equal(fixed.themeId, scene);
    assert.equal(fixed.thumbnailAccent, getThemeById(scene).palette.accentPrimary);
    assert.equal(fixed.updatedAt, project.updatedAt);
    assert.deepEqual(fixed.score, JSON.parse(JSON.stringify(project.score)));
    const updated = restored.updateProject(project.id, { themeId: CHAMPLOO, thumbnailAccent: '#000000' })!;
    assert.equal(updated.themeId, scene);
    assert.equal(updated.thumbnailAccent, fixed.thumbnailAccent);
  }
  const imported = restored.createProject({ ...demo, id: 'user-import', sourceType: 'audio', themeId: RYU_SHRINE });
  assert.equal(new LocalStore().getProject(imported.id)?.themeId, RYU_SHRINE);
  for (const p of [imported, gym, coast]) {
    const before = restored.getProject(p.id)!;
    assert.equal(restored.changeProjectScene(p.id, 'missing'), null);
    const switched = restored.changeProjectScene(p.id, ZOE2)!;
    assert.equal(switched.originalThemeId, before.themeId);
    assert.equal(projectSceneId(switched), ZOE2);
    assert.deepEqual(switched.score, before.score);
    const onDisk = new LocalStore();
    const summary = onDisk.listProjectSummaries().find(s => s.id === p.id)!;
    assert.equal(projectSceneId(summary), ZOE2);
    assert.equal(onDisk.getProject(p.id)?.thumbnailAccent, getThemeById(ZOE2).palette.accentPrimary);
    restored.updateProject(p.id, { ...before, originalThemeId: 'stale' });
    assert.equal(new LocalStore().getProject(p.id)?.themeId, ZOE2);
    assert.equal(restored.changeProjectScene(p.id, before.themeId)?.originalThemeId, undefined);
    assert.equal(new LocalStore().getProject(p.id)?.themeId, before.themeId);
  }

  // Stop at the queue boundary. This checks the chosen scene without starting a video render.
  const { renderQueue } = await import('../src/services/renderQueue.js');
  const created = store.createProject({ ...devils, themeId: CHAMPLOO });
  assert.equal(created.themeId, DMC);
  const stop = new Error('Job inspected');
  store.createRenderJob = (job) => {
    assert.equal(job.themeId, DMC);
    throw stop;
  };
  assert.throws(
    () => renderQueue.enqueue({ projectId: devils.id, themeId: CHAMPLOO, mode: 'full_1080p60' }),
    error => error === stop
  );
  const api = Fastify();
  const { registerProjectRoutes } = await import('../src/routes/projects.js');
  await api.register(registerProjectRoutes);
  const scene = (id: string, themeId: string) => api.inject({
    method: 'PUT', url: '/api/projects/' + id + '/scene', payload: { themeId },
  });
  assert.equal((await scene('missing', KONOHA)).statusCode, 404);
  assert.equal((await scene(devils.id, 'missing')).statusCode, 400);
  assert.equal((await scene(devils.id, KONOHA)).json().themeId, KONOHA);
  store.createRenderJob = job => {
    assert.equal(job.themeId, KONOHA);
    assert.ok(job.projectName.includes(getThemeById(KONOHA).name));
    throw stop;
  };
  assert.throws(() => renderQueue.enqueue({ projectId: devils.id, themeId: DMC, mode: 'chorus_preview_10s' }), e => e === stop);
  await api.close();
  console.log('OK:', originals.length, 'original song pairings, imported scene, stale saves and render overrides');
} finally {
  const dir = path.resolve(tmp);
  if (path.dirname(dir) === path.resolve(os.tmpdir()) && path.basename(dir).startsWith('kodo-project-scenes-')) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
