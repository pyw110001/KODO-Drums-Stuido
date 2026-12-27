/** Check the music clock, metronome, stage, import and render handoff in isolation. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import multipart from '@fastify/multipart';
import {
  LION, LION_BEATS_PER_CYCLE, LION_DURATION, LION_PROJECT_ID,
  LANGRESSIA_AUDIO_FILE, LANGRESSIA_DURATION, LANGRESSIA_PROJECT_ID, createLangressiaScore,
  computeTimedHits, createLionClickTrack, createLionProject, createLionScore, getResolvedScene3D,
  getScenePreviewRange, getScoreDurationSec, getThemeById, getVerificationCameraOptions, globalBeatToTimeSec,
  projectSceneId, resolveScene3DId, timeSecToGlobalBeat, usesLionField,
} from '@kodo/shared';
import { synthesizeProceduralTheme } from '../src/services/aiDirector.js';
import { renderDrumScoreToWav } from '../src/services/synthWav.js';
import { HeraldryNotes } from '../../../packages/remotion-engine/src/rhythm/HeraldryNotes.js';
import { battleBeat } from '../../../packages/remotion-engine/src/three/LionPass.js';
import { LION_ART, LION_CELLS } from '../../../packages/remotion-engine/src/three/lion/atlas.js';
import {
  guard, ride, strikeBeat, GUARD_COUNT, START_TURN, chargeEcho, ECHO_OPACITY, ECHO_STEP,
} from '../../../packages/remotion-engine/src/three/lion/formation.js';
import { exerciseWindow } from '../../../packages/remotion-engine/src/utils/exerciseWindow.js';
import type { DatabaseSchema } from '../src/db/store.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const theme = getThemeById(LION);
const scene = getResolvedScene3D(theme);
assert.equal(theme.id, LION);
assert.equal(scene.sceneId, 'lion_charge');
assert.equal(scene.edition, 'lion');
assert.equal(resolveScene3DId({ ...theme, scene3d: undefined }), scene.sceneId);
assert.equal(resolveScene3DId({ ...scene, sceneId: undefined }), scene.sceneId);
assert.equal(scene.noteStyle, 'heraldry');
assert.equal(scene.hihatStyle, 'chibi_lion');
assert.equal(scene.verificationCamera, 'cam04_game_still');
assert.equal(new Set(getVerificationCameraOptions(scene.sceneId).map(c => c.id)).size, 5);
for (const keyword of ['狮骑', '林间冲锋', 'Lion Charge']) {
  assert.equal(synthesizeProceduralTheme(keyword).scene3d?.sceneId, scene.sceneId);
}
const props = new HeraldryNotes();
assert.notEqual(props.sword, props.shield);
for (const geo of [props.sword, props.shield]) {
  const { position, normal, color } = geo.attributes;
  assert(position.count > 30 && color.count === position.count && normal.count === position.count);
  assert(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite));
}
props.dispose();

const score = createLionScore();
assert.equal(usesLionField(scene, score), false, 'keep the classic practice stage');
const hits = computeTimedHits(score);
assert.equal(score.audio.originalAudioUrl, undefined);
assert.equal(getScoreDurationSec(score), LION_DURATION);
assert.equal(LION_DURATION, 64);
assert.equal(LION_BEATS_PER_CYCLE, 16);
assert.equal(score.sections.length, 8);
assert.equal(hits.length, 384);
assert.equal(new Set(hits.map(h => h.id)).size, hits.length);
const padded = exerciseWindow(score);
assert.equal(padded.marginBars, 4);
const relative = (beat: number) => padded.hits
  .filter(h => Math.abs(h.globalBeat - beat) <= 10)
  .map(h => [h.id, h.globalBeat - beat, h.timeSec - beat / 2]);
assert.deepEqual(relative(0), relative(128));
assert.equal(score.hits.length, hits.length);
for (const [i, hit] of hits.entries()) {
  const first = hits[i % 48];
  assert.equal(hit.timeSec, first.timeSec + 8 * Math.floor(i / 48));
  assert.equal(hit.piece, first.piece);
  assert.equal(timeSecToGlobalBeat(hit.timeSec, score), hit.globalBeat);
}
for (const bpm of [70, 96, 120, 165, 240]) {
  const shifted = createLionScore(bpm);
  assert.equal(getScoreDurationSec(shifted), 128 * 60 / bpm);
  shifted.audio.startOffsetSec = .73;
  shifted.audio.warpMarkers = [{ id: 'timing', measure: 5, beat: 1, audioTimeSec: 11.375 }];
  assert.equal(exerciseWindow(shifted).marginBars, 0);
  assert.equal(timeSecToGlobalBeat(.73, shifted), 0);
  assert.equal(timeSecToGlobalBeat(11.375, shifted), 16);
  for (const beat of [32, 4.5, 0, 16, 27.75, 32]) {
    const sec = globalBeatToTimeSec(beat, shifted);
    assert(Math.abs(timeSecToGlobalBeat(sec, shifted) - beat) < 1e-8);
  }
}
const click = createLionClickTrack(score);
const wav = Buffer.from(click.slice(click.indexOf(',') + 1), 'base64');
const hz = wav.readUInt32LE(24);
assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
assert.equal(wav.readUInt32LE(40), hz * 2 * LION_DURATION);
assert.equal(wav.length, wav.readUInt32LE(40) + 44);
for (let beat = 0; beat < 128; beat++) {
  const sample = 44 + beat * hz;
  assert(wav.readInt16LE(sample + 2) > 1000);
  assert.equal(wav.readInt16LE(sample + hz / 2), 0);
}
assert(wav.readInt16LE(46) > wav.readInt16LE(46 + hz));
assert.deepEqual(wav.subarray(44, 44 + hz * 16), wav.subarray(wav.length - hz * 16));

function checkField(phase: (seconds: number) => number) {
  // Sample the recording's real beat map, including the slowing final return.
  const column = Array.from({ length: GUARD_COUNT }, (_, i) => i);
  const opening = ride(phase(0));
  assert.equal(opening.sheet, 'action');
  assert.equal(opening.frame, 0);
  assert.equal(GUARD_COUNT, 10);
  assert.equal(ECHO_OPACITY.length, 3);

  let clearance = Infinity;
  function checkTurn(beat: number) {
    const r = ride(beat);
    // Use the full registered sprite, including the horse's tail and cape.
    const [left, , , , pivot, scale = 1] = LION_CELLS[r.sheet][r.frame];
    const tail = r.x + (left - pivot) * r.scale * scale;
    for (const j of column) {
      const s = guard(beat, j);
      assert(s.down, 'the shield wall rose before the knight passed');
      const [, , right, , origin] = LION_CELLS.guard[s.frame];
      clearance = Math.min(clearance, tail - s.x - (right - origin) * s.scale);
    }
  }

  const routes = new Set<number>();
  for (let lap = 0; lap < 44; lap++) {
    const start = lap * LION_BEATS_PER_CYCLE;
    routes.add(ride(start + 1).x);
    for (const i of column) {
      const impact = start + strikeBeat(i);
      const s = guard(impact, i);
      assert(Math.abs(ride(impact).x + 189 - s.x) < 1e-6, 'shield and sword diverge');
      assert.equal(s.frame, 6);
      assert(guard(start + 6.5, i).down && !guard(start + 13, i).down);
    }
    checkTurn(start + START_TURN - 1e-6);
    const attack = start + 4.5;
    for (const [i, alpha] of ECHO_OPACITY.entries()) {
      const echo = chargeEcho(attack, ride(attack), i);
      assert(echo, 'missing afterimage during the charge');
      assert.equal(echo.opacity, alpha);
      assert.deepEqual(echo.past, ride(attack - ECHO_STEP * (i + 1)));
    }
  }
  assert.equal(routes.size, 4);

  let last = opening;
  let turns = 0;
  for (let f = 1; f / 60 < LANGRESSIA_DURATION; f++) {
    const beat = phase(f / 60);
    const r = ride(beat);
    assert(Math.abs(r.x - last.x) < 45, 'rider position jumped at ' + f);
    if (r.facing === -1 && last.facing === 1) turns++;
    if (r.facing === 1 && r.phase >= START_TURN) checkTurn(beat);
    let x = r.x, alpha = 1;
    for (const i of ECHO_OPACITY.keys()) {
      const echo = chargeEcho(beat, r, i);
      if (!echo) {
        alpha = 0;
        continue;
      }
      assert(!r.back && r.phase > 2.8 && r.phase < START_TURN, 'trail outside the attack');
      assert(echo.past.facing === 1 && echo.past.x < x, 'echo ahead of its source');
      assert(echo.past.scale === r.scale && echo.past.y === r.y, 'echo on a separate path');
      assert(echo.opacity > 0 && echo.opacity < alpha, 'older echo is too bright');
      x = echo.past.x;
      alpha = echo.opacity;
    }
    last = r;
  }
  assert.equal(turns, 44, 'missed a mounted turn');
  assert(Number.isFinite(clearance) && clearance > 20, 'the knight turned inside the shield wall');
  const end = ride(phase(LANGRESSIA_DURATION));
  assert(Math.hypot(opening.x - end.x, opening.y - end.y) < 1e-6);
  assert.equal(opening.frame, end.frame);
  assert.equal(opening.sheet, end.sheet);
  console.log('HD-2D OK: single rider,', routes.size, 'approaches,', turns, 'turns,',
    ECHO_OPACITY.length, 'fading echoes,', Math.floor(clearance), 'px minimum clearance');
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kodo-lion-'));
process.env.KODO_DATA_DIR = tmp;
try {
  const { LocalStore, store } = await import('../src/db/store.js');
  // A new or upgraded library must not add the standalone metronome drill.
  assert.equal(store.getProject(LION_PROJECT_ID), undefined);
  assert.ok(store.getProject('slam-dunk-demo'));
  const db = path.join(tmp, 'db.json');
  const old: DatabaseSchema = JSON.parse(fs.readFileSync(db, 'utf8'));
  old.themes = old.themes.filter(t => t.id !== LION);
  fs.writeFileSync(db, JSON.stringify(old));
  const first = new LocalStore();
  assert.equal(first.getProject(LION_PROJECT_ID), undefined);
  assert.ok(first.getTheme(LION));
  // Explicitly saved drills still support edits, playback and export.
  const project = first.createProject(createLionProject(new Date().toISOString()));
  assert.equal(projectSceneId(project), LION);
  assert.deepEqual(project.score, score);
  first.updateProject(project.id, { name: 'Edited drill', score: createLionScore(96) });
  first.upsertTheme({ ...theme, scene3d: { ...scene, verificationCamera: 'cam03_baseline' } });
  const reopened = new LocalStore();
  assert.equal(reopened.listProjects().filter(p => p.id === project.id).length, 1);
  assert.equal(reopened.getProject(project.id)?.name, 'Edited drill');
  assert.equal(reopened.getProject(project.id)?.score.meta.bpm, 96);
  assert.equal(reopened.getTheme(LION)?.scene3d?.verificationCamera, 'cam03_baseline');
  reopened.deleteProject(project.id);
  assert.equal(new LocalStore().getProject(project.id), undefined);

  // The HTTP routes and render queue share this test store.
  store.createProject(project);
  // Import a one-hit percussion exercise with the new stage selected.
  const app = Fastify();
  await app.register(multipart);
  const { registerImportRoutes } = await import('../src/routes/imports.js');
  await app.register(registerImportRoutes);
  try {
    const reply = await app.inject({
      method: 'POST', url: '/api/import/score',
      headers: { 'content-type': 'multipart/form-data; boundary=fixture' },
      payload: Buffer.concat([
        Buffer.from('--fixture\r\nContent-Disposition: form-data; name="themeId"\r\n\r\n' + LION +
          '\r\n--fixture\r\nContent-Disposition: form-data; name="file"; filename="kick.mid"\r\n' +
          'Content-Type: audio/midi\r\n\r\n'),
        Buffer.from('4d546864000000060000000101e04d54726b0000000d00992460836089240000ff2f00', 'hex'),
        Buffer.from('\r\n--fixture--\r\n'),
      ]),
    });
    assert.equal(reply.statusCode, 201, reply.body.slice(0, 200));
    const imported = reply.json().project;
    assert.equal(imported.themeId, LION);
    assert.equal(imported.score.hits[0].piece, 'kick');
    assert.equal(new LocalStore().getProject(imported.id)?.themeId, LION);
  } finally {
    await app.close();
  }

  const out = path.join(tmp, 'click.wav');
  const result = renderDrumScoreToWav(score, out, { durationSec: 8 });
  assert.equal(result.renderedHits, 0);
  assert.equal(result.durationSec, 8);
  const audio = fs.readFileSync(out);
  assert(audio.readInt16LE(48) > 0 && audio.readInt16LE(44 + 44100) === 0);
  const { renderQueue } = await import('../src/services/renderQueue.js');
  const stop = new Error('Render snapshot inspected');
  store.createRenderJob = job => {
    assert.equal(job.themeId, LION);
    assert.equal(job.startSec, 0);
    assert.equal(job.totalFrames, job.mode === 'chorus_preview_10s' ? 300 : 3840);
    throw stop;
  };
  for (const mode of ['chorus_preview_10s', 'full_1080p60'] as const) {
    assert.throws(() => renderQueue.enqueue({ projectId: project.id, themeId: 'stale', mode }), e => e === stop);
  }

  // Installing the recording later must leave the independent metronome exercise intact.
  const song = createLangressiaScore();
  assert(usesLionField(scene, song));
  assert(!usesLionField({ ...scene, lionStyle: 'classic' }, song));
  assert(!usesLionField({ ...scene, enabled: false }, song));
  assert.equal(song.meta.title, 'Knights Errant');
  assert.equal(LANGRESSIA_AUDIO_FILE, 'knights-errant.m4a');
  assert.equal(LANGRESSIA_DURATION, 266.325);
  assert.equal(song.audio.originalAudioUrl, '/api/assets/' + LANGRESSIA_AUDIO_FILE);
  assert.deepEqual(song.audio.mix, { originalGain: 1, synthDrumGain: 0, clickGain: 0 });
  assert(!song.audio.metronomeExercise);
  assert.equal(getScoreDurationSec(song), LANGRESSIA_DURATION);
  const range = getScenePreviewRange(song, scene.edition);
  assert(Math.abs(range.startSec - 6.23) < .05);
  assert.equal(range.durationSec, 10);
  const phase = (seconds: number) => battleBeat(timeSecToGlobalBeat(seconds, song), song);
  assert(Math.abs(phase(LANGRESSIA_DURATION) - phase(0) - 44 * LION_BEATS_PER_CYCLE) < 1e-6);
  assert(Math.abs(phase(7.74) - 20) < .05);
  checkField(phase);
  for (let t = LANGRESSIA_DURATION - 10; t < LANGRESSIA_DURATION; t += 1/60) {
    assert(phase(t) > phase(t - 1/60));
  }
  const attacks: [number, string, number][] = JSON.parse(fs.readFileSync(
    path.join(root, 'packages/shared/src/presets/langressiaAttacks.json'), 'utf8',
  ));
  const performed = computeTimedHits(song);
  assert.equal(performed.length, attacks.length);
  assert.equal(new Set(performed.map(hit => hit.id)).size, attacks.length);
  for (const hit of performed) {
    const [time, piece, velocity] = attacks[Number(hit.id.slice('langressia-'.length))];
    assert(Math.abs(hit.timeSec - time) < 1e-6);
    assert.equal(hit.piece, piece);
    assert.equal(hit.velocity, velocity);
    assert(hit.timeSec >= 0 && hit.timeSec < LANGRESSIA_DURATION);
  }
  assert.equal(new LocalStore().getProject(LANGRESSIA_PROJECT_ID), undefined);
  const localFile = path.join(tmp, 'assets', LANGRESSIA_AUDIO_FILE);
  fs.writeFileSync(localFile, 'fixture for local recording discovery');
  const withAudio = new LocalStore();
  const recording = withAudio.getProject(LANGRESSIA_PROJECT_ID)!;
  assert.equal(projectSceneId(recording), LION);
  assert.equal(recording.score.audio.originalAudioPath, localFile);
  assert.deepEqual(withAudio.getProject(LION_PROJECT_ID)?.score, score);
  withAudio.updateProject(recording.id, { name: 'Edited title' });
  const saved = new LocalStore();
  assert.equal(saved.listProjects().filter(p => p.id === recording.id).length, 1);
  assert.equal(saved.getProject(recording.id)?.name, 'Edited title');
  saved.deleteProject(recording.id);
  assert.equal(new LocalStore().getProject(recording.id), undefined);

  // Existing users can continue working on their previous edits after the
  // new recording takes over the built-in URL. Never migrate without its M4A.
  const previous = structuredClone(recording);
  previous.name = 'My previous version';
  previous.score.meta.title = 'LANGRESSIA1';
  previous.score.audio.originalAudioUrl = '/api/assets/LANGRESSIA1.mp3';
  previous.score.audio.originalAudioPath = path.join(tmp, 'assets', 'LANGRESSIA1.mp3');
  previous.score.audio.mix.originalGain = .52;
  previous.score.hits[0].velocity = .33;
  const previousRecord = saved.createProject(previous);
  fs.unlinkSync(localFile);
  assert.deepEqual(new LocalStore().getProject(recording.id), previousRecord);
  fs.writeFileSync(localFile, 'new recording');
  const migrated = new LocalStore();
  assert.deepEqual(migrated.getProject(recording.id)?.score, recording.score);
  assert.equal(migrated.getProject(recording.id)?.createdAt, previousRecord.createdAt);
  const archived = migrated.listProjects().filter(p => p.name === previous.name);
  assert.equal(archived.length, 1);
  assert.notEqual(archived[0].id, recording.id);
  assert.deepEqual({ ...archived[0], id: recording.id }, previousRecord);
  assert.deepEqual(new LocalStore().listProjects(), migrated.listProjects());
  assert.deepEqual(migrated.getProject(LION_PROJECT_ID)?.score, score);
  const guard = Fastify();
  try {
    const { registerProjectRoutes } = await import('../src/routes/projects.js');
    await guard.register(registerProjectRoutes);
    store.createProject(recording);
    const res = await guard.inject({ method: 'PUT', url: '/api/projects/' + recording.id, payload: previous });
    assert.equal(res.statusCode, 409);
    assert.deepEqual(store.getProject(recording.id)?.score, recording.score);
  } finally {
    await guard.close();
  }

  recording.score.audio.originalAudioPath = path.join(tmp, 'moved', LANGRESSIA_AUDIO_FILE);
  store.updateProject(recording.id, { score: recording.score });
  store.createRenderJob = job => {
    assert.equal(job.themeId, LION);
    assert.equal(job.totalFrames, 300);
    assert.equal(job.startSec, range.startSec);
    throw stop;
  };
  const enqueueRecording = () => renderQueue.enqueue({
    projectId: recording.id, themeId: 'stale', mode: 'chorus_preview_10s',
  });
  assert.throws(enqueueRecording, e => e === stop);
  fs.unlinkSync(localFile);
  assert.throws(enqueueRecording, /knights-errant\.m4a/);
} finally {
  if (path.dirname(tmp) === path.resolve(os.tmpdir()) && path.basename(tmp).startsWith('kodo-lion-')) {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (!process.argv.includes('--logic-only')) {
  for (const file of [scene.arenaModelUrl, '/sprites/lion.png', ...LION_ART.map(k => '/sprites/lion-hd/' + k + '.png')]) {
    const web = fs.readFileSync(path.join(root, 'apps/web/public', file));
    const render = fs.readFileSync(path.join(root, 'packages/remotion-engine/public', file));
    assert(web.length > 0 && web.equals(render), 'Mismatched stage assets for ' + file);
    const name = path.parse(file).name;
    if (Object.hasOwn(LION_CELLS, name)) {
      for (const [x, y, x1, y1, pivot] of LION_CELLS[name as keyof typeof LION_CELLS]) {
        assert(x >= 0 && y >= 0 && x < pivot && pivot < x1 && y < y1);
        assert(x1 <= web.readUInt32BE(16) && y1 <= web.readUInt32BE(20), 'frame outside ' + file);
      }
    }
  }
  for (const file of [LION + '.webp', LION + '-hd.webp', 'heraldry.svg']) {
    assert(fs.statSync(path.join(root, 'apps/web/public/previews', file)).size > 0);
  }
  const original = path.join(root, 'data/assets', LANGRESSIA_AUDIO_FILE);
  const studio = path.join(root, 'packages/remotion-engine/public/local-audio', LANGRESSIA_AUDIO_FILE);
  if (fs.existsSync(original) || fs.existsSync(studio)) {
    assert(fs.readFileSync(original).equals(fs.readFileSync(studio)), 'Local recordings differ');
  }
}
console.log('Lion OK', score.sections.length, 'cycles,', hits.length, 'hits,', LION_DURATION, 'sec,',
  process.argv.includes('--logic-only') ? 'logic only' : 'assets matched');
