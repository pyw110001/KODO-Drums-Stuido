/** Exercise old song/scene overrides and stale editor/export requests in an isolated store. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BERSERK_ECLIPSE, CHAMPLOO, DMC, KONOHA, KIRAMEKU_TOKI_PROJECT_ID, RYU_SHRINE, SUMMER_COAST, SUMMER_GYM,
  createChamplooProject, createKonohaProject, createDevilsProject, createForcesProject, createRyuProject,
  createSlamDunkFullScore, getThemeById, projectSceneId,
  LION, createLionProject,
  createLangressiaProject,
  ZOE2, createZoe2Project,
} from '@kodo/shared';
import type { DatabaseSchema } from '../src/db/store.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kodo-project-scenes-'));
process.env.KODO_DATA_DIR = tmp;

try {
  const { LocalStore, store } = await import('../src/db/store.js');
  const demo = store.getProject('slam-dunk-demo')!;
  const gym = { ...demo, id: 'local-gym', score: createSlamDunkFullScore() };
  const now = new Date().toISOString();
  const devils = createDevilsProject(now);
  const originals = [
    [devils, DMC],
    [createChamplooProject(now), CHAMPLOO],
    [createKonohaProject(now), KONOHA],
    [createZoe2Project(now), ZOE2],
    [createLionProject(now), LION],
    [createLangressiaProject(now), LION],
    [createRyuProject(now), RYU_SHRINE],
    [createForcesProject(now), BERSERK_ECLIPSE],
    [store.getProject(KIRAMEKU_TOKI_PROJECT_ID)!, SUMMER_COAST],
    [demo, SUMMER_COAST],
    [gym, SUMMER_GYM],
  ] as const;

  // Simulate a workspace where every song was saved with another song's stage.
  const file = path.join(tmp, 'db.json');
  const stale: DatabaseSchema = JSON.parse(fs.readFileSync(file, 'utf8'));
  stale.projects = originals.map(([project, scene]) => {
    const themeId = scene === DMC ? RYU_SHRINE : DMC;
    return { ...project, themeId, thumbnailAccent: getThemeById(themeId).palette.accentPrimary };
  });
  fs.writeFileSync(file, JSON.stringify(stale));
  const restored = new LocalStore();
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
  console.log('OK:', originals.length, 'original song pairings, imported scene, stale saves and render overrides');
} finally {
  const dir = path.resolve(tmp);
  if (path.dirname(dir) === path.resolve(os.tmpdir()) && path.basename(dir).startsWith('kodo-project-scenes-')) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
