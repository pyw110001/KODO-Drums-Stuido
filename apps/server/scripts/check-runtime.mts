/** Runtime contracts tested against a throwaway library. No audio or video output required. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyReply } from 'fastify';
import {
  countPlayedHits, createLionProject, createScoreClock, createSlamDunkFullScore,
  findFirstHitIndexAtOrAfter, getBeatsPerMeasure, globalBeatToTimeSec, projectSceneId,
  timeSecToGlobalBeat, type ProjectRecord, type ProjectSummary, type RenderJobRecord,
} from '@kodo/shared';
import { createBuiltinDemoProjects } from '../../web/src/lib/builtinProjects.js';
import { createWriteQueue } from '../../web/src/lib/writeQueue.js';
import { beatWindow } from '../../../packages/remotion-engine/src/utils/hitWindow.js';
import { renderTiming } from '../../../packages/remotion-engine/src/utils/renderTiming.js';
import { exerciseWindow } from '../../../packages/remotion-engine/src/utils/exerciseWindow.js';

function checkTimelines(projects: ProjectRecord[]) {
  let candidates = 0;
  let all = 0;
  for (const { score, id } of projects) {
    const revision = renderTiming(score);
    assert.strictEqual(revision, renderTiming(score));
    const { clock, hits } = revision;
    const span = getBeatsPerMeasure(score) * score.meta.totalMeasures;
    const cues = hits.map(hit => ({ hit }));
    for (let i = -2; i <= 202; i++) {
      const beat = i * span / 200;
      const time = clock.toTime(beat);
      assert.equal(time, globalBeatToTimeSec(beat, score), id);
      assert.equal(clock.toBeat(time), timeSecToGlobalBeat(time, score), id);
      assert.ok(Math.abs(clock.toBeat(time) - beat) < 1e-5, id);
      const left = beat - 3.5;
      const right = beat + 8.25;
      const holds = i % 2 === 0;
      const range = beatWindow(i % 3 ? hits : cues, left, right, holds);
      assert.ok(range.first <= range.end && range.end <= hits.length);
      let before = 0;
      let played = 0;
      for (let j = 0; j < hits.length; j++) {
        const hit = hits[j];
        if (hit.timeSec < time) before++;
        if (hit.timeSec <= time) played++;
        const tail = hit.globalBeat + (holds ? hit.durationBeats ?? 0.5 : 0);
        if (tail >= left && hit.globalBeat <= right) {
          assert.ok(j >= range.first && j < range.end, id + ' lost hit ' + j);
        }
      }
      assert.equal(findFirstHitIndexAtOrAfter(hits, time), before);
      assert.equal(countPlayedHits(hits, time), played);
      candidates += range.end - range.first;
      all += hits.length;
    }
  }
  assert.ok(candidates < all / 5, 'visible window should skip most hits');
  const score = projects[0].score;
  const hit = renderTiming(score).hits[0];
  const chord = [hit, hit, hit];
  assert.equal(findFirstHitIndexAtOrAfter(chord, hit.timeSec), 0);
  assert.equal(countPlayedHits(chord, hit.timeSec), chord.length);
  const hold = { ...hit, globalBeat: 0, durationBeats: 18 };
  const next = { ...hit, globalBeat: 2 };
  assert.deepEqual(beatWindow([hold, next], 18, 19, true), { first: 0, end: 2 });
  assert.deepEqual(beatWindow([next, hold], 20, 22), { first: 0, end: 2 });
  assert.deepEqual(beatWindow([], 0, 1), { first: 0, end: 0 });

  const changed = structuredClone(score);
  changed.audio.startOffsetSec = -0.33;
  changed.meta.timeSignature = [3, 4];
  changed.audio.warpMarkers = [
    { id: 'b', measure: 6, beat: 1, audioTimeSec: 7.4 },
    { id: 'a', measure: 3, beat: 1, audioTimeSec: 3.5 },
  ];
  const clock = createScoreClock(changed);
  changed.audio.warpMarkers[1].audioTimeSec = 3.8;
  assert.equal(clock.toTime(6), 3.5);
  assert.ok(Math.abs(renderTiming(changed).clock.toTime(6) - 3.8) < 1e-8);
  const practice = createLionProject(new Date().toISOString()).score;
  const loop = exerciseWindow(practice);
  assert.ok(loop.marginBars > 0 && loop.hits[0].globalBeat < 0);
  assert.ok(loop.hits.at(-1)!.timeSec >= renderTiming(practice).duration);
  console.log('Timing, indexed hits, held notes and loop boundaries:', { candidates, all });
}

async function checkWriteQueue() {
  const enqueue = createWriteQueue();
  const calls: string[] = [];
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  const write = (label: string, key?: string) => enqueue(async () => { calls.push(label); }, key);
  const initial = enqueue(async () => { calls.push('in flight'); await blocked; }, 'A');
  await Promise.resolve();
  const first = write('intermediate', 'A');
  const last = write('before render', 'A');
  assert.equal(first, last);
  const barrier = write('render');
  const later = write('after render', 'A');
  const another = write('other scene', 'B');
  assert.deepEqual(calls, ['in flight']);
  release();
  await Promise.all([initial, first, last, barrier, later, another]);
  assert.deepEqual(calls, ['in flight', 'before render', 'render', 'after render', 'other scene']);
  await assert.rejects(enqueue(async () => { throw new Error('offline'); }, 'A'), /offline/);
  await write('retry', 'A');
  assert.equal(calls.at(-1), 'retry');
}

function eventClient() {
  const messages: Array<{ job?: RenderJobRecord; jobs?: RenderJobRecord[] }> = [];
  const reply = {
    raw: { write: (s: string) => messages.push(JSON.parse(s.split('data: ')[1])) },
  } as unknown as FastifyReply;
  return { reply, messages };
}

const projects = createBuiltinDemoProjects();
checkTimelines(projects);
await checkWriteQueue();
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kodo-runtime-'));
process.env.KODO_DATA_DIR = temp;
const app = Fastify();
try {
  const { store } = await import('../src/db/store.js');
  const { registerProjectRoutes } = await import('../src/routes/projects.js');
  const { renderQueue } = await import('../src/services/renderQueue.js');
  await registerProjectRoutes(app);
  for (const project of projects) {
    if (!store.getProject(project.id)) store.createProject(project);
  }
  store.createProject({ ...projects[0], id: 'legacy-gym', score: createSlamDunkFullScore() });
  const full = await app.inject('/api/projects');
  const summary = await app.inject('/api/projects?view=summary');
  assert.equal(full.statusCode, 200);
  assert.equal(summary.statusCode, 200);
  const records = full.json<ProjectRecord[]>();
  const list = summary.json<ProjectSummary[]>();
  assert.equal(list.length, store.getCounts().projects);
  assert.deepEqual(list.map(p => p.id), records.map(p => p.id));
  assert.ok(summary.rawPayload.length < full.rawPayload.length / 10);
  for (const [idx, item] of list.entries()) {
    const record = records[idx];
    assert.equal(item.hitCount, record.score.hits.length);
    assert.equal(projectSceneId(item), projectSceneId(record));
    assert.deepEqual(item.score, { meta: record.score.meta, sections: record.score.sections });
    const detail = await app.inject('/api/projects/' + encodeURIComponent(item.id));
    assert.deepEqual(detail.json(), record);
  }
  const detached = store.listProjectSummaries()[0];
  detached.score.meta.title = 'unsaved';
  assert.notEqual(store.getProject(detached.id)?.score.meta.title, 'unsaved');
  const db = path.join(temp, 'db.json');
  const theme = store.upsertTheme(store.listThemes()[0]);
  fs.utimesSync(db, 10000, 10000);
  const mtime = fs.statSync(db).mtimeMs;
  store.upsertTheme(structuredClone(theme));
  assert.equal(fs.statSync(db).mtimeMs, mtime, 'identical theme wrote the library');

  // Reproduce a locked database file without modifying any real project.
  const saved = fs.readFileSync(db);
  const before = store.getProject('legacy-gym')!;
  const rename = fs.renameSync;
  try {
    fs.renameSync = (from, to) => {
      if (to === db) throw Object.assign(new Error('locked file'), { code: 'EPERM' });
      return rename(from, to);
    };
    assert.throws(() => store.updateProject(before.id, { name: 'failed save' }), /locked file/);
    assert.throws(() => store.deleteProject(before.id), /locked file/);
    assert.throws(() => store.upsertTheme({ ...theme, name: 'failed theme' }), /locked file/);
    assert.equal(store.getProject(before.id)?.name, before.name);
    assert.equal(store.getTheme(theme.id)?.name, theme.name);
    assert.deepEqual(fs.readFileSync(db), saved);
    assert.ok(!fs.readdirSync(temp).some(name => name.endsWith('.tmp')));
  } finally {
    fs.renameSync = rename;
  }
  store.updateProject(before.id, { name: 'retried' });
  assert.equal(store.getProject(before.id)?.name, 'retried');

  const when = new Date().toISOString();
  const job = store.createRenderJob({
    id: 'mock', status: 'rendering', projectId: records[0].id, projectName: 'Test',
    mode: 'chorus_preview_10s', themeId: theme.id, progress: 1, fps: 60, width: 1920,
    height: 1080, renderedFrames: 6, totalFrames: 600, startSec: 0, durationSec: 10,
    etaSec: null, createdAt: when, updatedAt: when,
  });
  const legacy = eventClient();
  const delta = eventClient();
  renderQueue.addSseClient(legacy.reply);
  renderQueue.addSseClient(delta.reply, true);
  assert.deepEqual(delta.messages[0].jobs, [job]);
  assert.deepEqual(legacy.messages, delta.messages);
  // Exercise the actual cancellation path without spawning a renderer.
  let cancelled = false;
  renderQueue['activeCancel'] = { jobId: job.id, cancel: () => { cancelled = true; } };
  assert.ok(renderQueue.cancelOrDelete(job.id) && cancelled);
  renderQueue['activeCancel'] = null;
  assert.equal(delta.messages[1].job?.status, 'cancelled');
  assert.ok(!('jobs' in delta.messages[1]));
  assert.deepEqual(legacy.messages[1].jobs, [delta.messages[1].job]);
  renderQueue.removeSseClient(delta.reply);
  renderQueue.addSseClient(delta.reply, true);
  assert.deepEqual(delta.messages[2].jobs, legacy.messages[1].jobs);
  assert.ok(renderQueue.cancelOrDelete(job.id));
  assert.deepEqual(delta.messages[3].jobs, []);
  renderQueue.removeSseClient(legacy.reply);
  renderQueue.removeSseClient(delta.reply);
  assert.equal((await app.inject({ method: 'DELETE', url: '/api/projects/legacy-gym' })).statusCode, 200);
  assert.equal((await app.inject('/api/projects/legacy-gym')).statusCode, 404);
  console.log('PASS library, ordered writes, queue deltas and reconnect', {
    records: records.length, full: full.rawPayload.length, summary: summary.rawPayload.length,
  });
} finally {
  await app.close();
  const dir = path.resolve(temp);
  if (path.dirname(dir) === path.resolve(os.tmpdir()) && path.basename(dir).startsWith('kodo-runtime-')) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
