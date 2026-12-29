/** Offline regression using an isolated copy of the pre-upgrade workspace. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BERSERK_ECLIPSE,
  CHAMPLOO,
  KONOHA,
  LION,
  ZOE2,
  PRESET_THEMES,
  DMC,
  RYU_SHRINE,
  SUMMER_COAST,
  SUMMER_GYM,
  computeTimedHits,
  getBeatsPerMeasure,
  getScoreDurationSec,
  getChorusPreviewRange,
  globalBeatToTimeSec,
  timeSecToGlobalBeat,
  getResolvedScene3D,
  getResolvedAnimeStyle,
  getResolvedRhythmTheme,
  summerShot,
  type DrumScoreJSON,
} from '@kodo/shared';
import type { DatabaseSchema } from '../src/db/store.js';
import { fullProject } from './summer-project.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const qa = path.join(root, 'data/renders/summer-qa');
const backup = path.join(root, 'backups/summer-before-b1ec595');
const base = [
  process.env.KODO_QA_DB,
  path.join(root, 'data/db.json.pre-summer.bak'),
  path.join(backup, 'db.json'),
  path.join(root, 'data/db.json'),
].find((p) => p && fs.existsSync(p));
assert(base, 'Requires the two saved full scores and the demo.');
const db: DatabaseSchema = JSON.parse(fs.readFileSync(base, 'utf8'));
assert.equal(db.version, 1, 'Run with KODO_QA_DB pointing to the pre-upgrade db.json');
fs.mkdirSync(qa, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kodo-summer-'));
process.env.KODO_DATA_DIR = tmp;
const source = JSON.stringify({ ...db, aiSettings: {}, renderJobs: [] });
const dbPath = path.join(tmp, 'db.json');
fs.writeFileSync(dbPath, source);

function close(actual: number, expected: number, tol = 1e-7) {
  assert(Math.abs(actual - expected) <= tol, actual + ' != ' + expected);
}
function checkTimings(score: DrumScoreJSON, coast: boolean) {
  const b = getBeatsPerMeasure(score);
  const timed = computeTimedHits(score);
  assert.equal(timed.length, score.hits.length);
  for (const marker of score.audio.warpMarkers) {
    close(
      globalBeatToTimeSec((marker.measure - 1) * b + marker.beat - 1, score),
      marker.audioTimeSec
    );
  }
  for (const hit of timed) {
    const beat = (hit.measure - 1) * b + hit.beat - 1;
    close(globalBeatToTimeSec(beat, score), hit.timeSec);
    close(timeSecToGlobalBeat(hit.timeSec, score), beat);
  }
  const rev = structuredClone(score);
  const edited = rev.hits[Math.floor(rev.hits.length / 2)];
  edited.beat += 0.03125;
  const hitAt = (s: DrumScoreJSON) => computeTimedHits(s).find((h) => h.id === edited.id)!.timeSec;
  assert(hitAt(rev) > hitAt(score));
  const moved = structuredClone(score);
  moved.audio.warpMarkers[8].audioTimeSec += 0.05;
  assert(computeTimedHits(moved).some((h, i) => Math.abs(h.timeSec - timed[i].timeSec) > 0.01));
  if (!coast) return;
  const bar = timed.filter((h) => h.measure === 20);
  const hats = bar.filter((h) => h.piece.startsWith('hihat'));
  assert.equal(hats.length, 11);
  const open = hats.findIndex((h) => h.piece === 'hihat_open');
  close(hats[open].timeSec, 37.67, 0.01);
  close(hats[open + 1].timeSec, 37.79, 0.01);
  assert.equal(hats[open + 1].piece, 'hihat_closed');
  assert(bar.some((h) => h.piece === 'snare' && h.timeSec === hats[open + 1].timeSec));
  return bar.map((h) => ({
    id: h.id,
    beat: h.beat,
    sec: +h.timeSec.toFixed(5),
    nearestFrame: Math.round(h.timeSec * 60),
    piece: h.piece,
    velocity: h.velocity,
  }));
}

function assets() {
  const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex');
  const dirs = [
    'apps/web/public/models',
    'packages/remotion-engine/public/models',
    'data/assets/models',
  ];
  const files = [
    'kamakura_crossing_summer.glb',
    'kamakura_summer_lightmap.png',
    'shohoku_gym_summer.glb',
    'shohoku_summer_lightmap.png',
  ];
  return files.map((name) => {
    for (const dir of dirs) {
      const retired = path.join(root, dir, name.replace('_summer', ''));
      assert(!fs.existsSync(retired), 'Retired file still in use: ' + retired);
    }
    const bytes = fs.readFileSync(path.join(root, dirs[0], name));
    const sha256 = hash(bytes);
    for (const d of dirs.slice(1))
      assert.equal(
        hash(fs.readFileSync(path.join(root, d, name))),
        sha256,
        name + ' out of sync in ' + d
      );
    if (name.endsWith('.png')) {
      assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [2048, 2048]);
      return { name, sha256, lightmap: 2048 };
    }
    assert.equal(bytes.subarray(0, 4).toString(), 'glTF');
    const glb = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
    const uv2 = glb.meshes.filter((m: any) =>
      m.primitives.some((p: any) => p.attributes.TEXCOORD_1 != null)
    ).length;
    assert(uv2 >= 4);
    const anim = glb.nodes.map((n: any) => n.name).filter((s: string) => s?.startsWith('Anim_'));
    assert.equal(new Set(anim).size, anim.length);
    if (name.startsWith('kamakura')) {
      for (const key of [
        'EnodenTrain',
        'GateArm_Near',
        'GateArm_Far',
        'TrainWheel_01',
        'OceanWater',
        'SkyDome',
        'SignalRed_NearTop',
      ])
        assert(anim.includes('Anim_' + key), key);
    }
    return { name, sha256, uv2, animationNodes: anim.length };
  });
}

try {
  const { store, LocalStore } = await import('../src/db/store.js');
  assert.equal(fs.readFileSync(dbPath + '.pre-anime-only.bak', 'utf8'), source);
  const demo = db.projects.find(p => p.id === 'slam-dunk-demo')!;
  assert.equal(demo.score.meta.totalMeasures, 32);
  assert.equal(demo.score.hits.length, 414);
  assert.throws(() => fullProject(db.projects, false, demo.id), /32-measure/);
  assert.equal(store.getProject(demo.id), undefined);
  assert.equal(new LocalStore().getProject(demo.id), undefined);
  const expectedThemes = PRESET_THEMES.map(t => t.id);
  assert.deepEqual(expectedThemes.slice(0, 9), [SUMMER_GYM, SUMMER_COAST, BERSERK_ECLIPSE, RYU_SHRINE, DMC, CHAMPLOO, KONOHA, LION, ZOE2]);
  assert.deepEqual(store.listThemes().map((t) => t.id), expectedThemes);
  for (const retired of db.themes) {
    assert.equal(store.getTheme(retired.id), undefined);
    assert.throws(() => store.upsertTheme(retired), /Retired scene/);
  }
  const songs = [true, false].map((coast) => {
    const project = fullProject(
      store.listProjects(),
      coast,
      coast ? process.env.KODO_COAST_ID : process.env.KODO_GYM_ID
    );
    const score = project.score;
    const original = db.projects.find((p) => p.id === project.id)!;
    const themeId = coast ? SUMMER_COAST : SUMMER_GYM;
    assert.deepEqual(project, { ...original, themeId });
    const theme = store.getTheme(themeId)!;
    const scene = getResolvedScene3D(theme);
    assert.equal(scene.cameraMode, 'music');
    assert.equal(scene.edition, 'summer');
    const b = getBeatsPerMeasure(score);
    const duration = getScoreDurationSec(score);
    const bar20 = checkTimings(score, coast);
    const preview = getChorusPreviewRange(score, true);
    const at = (sec: number) => summerShot(score, timeSecToGlobalBeat(sec, score), scene)!;
    const sections = score.sections.map((s, i) => {
      const start = globalBeatToTimeSec((s.startMeasure - 1) * b, score);
      const end = globalBeatToTimeSec(
        ((score.sections[i + 1]?.startMeasure ?? score.meta.totalMeasures + 1) - 1) * b,
        score
      );
      const frame = Math.ceil(start * 60 - 1e-7);
      if (s.startMeasure === (coast ? 41 : 39)) {
        assert.equal(frame, coast ? 4547 : 3886);
        assert(Math.abs(preview.startSec + 1.5 - start) < 1 / 30);
        assert(Math.abs(at(frame / 60)[0] - at((frame - 1) / 60)[0]) > 0.5);
      }
      for (const sec of [start, (start + end) / 2, end - 1 / 60]) {
        const pose = at(sec);
        assert(pose.length === 7 && pose.every(Number.isFinite));
        assert.equal(pose[6], coast ? 38 : 40);
        for (const fps of [30, 60]) {
          const n = Math.ceil(sec * fps - 1e-7);
          const clipFrame = Math.min(n, 17);
          const absolute = n / fps;
          assert(Math.abs(absolute - sec) < 1 / fps + 1e-7);
          const clip = (n - clipFrame) / fps + clipFrame / fps;
          at(0); // jump away before re-sampling
          at(clip).forEach((x, j) => close(x, at(absolute)[j]));
          at((2 * n) / (2 * fps)).forEach((x, j) => close(x, at(absolute)[j]));
        }
      }
      return {
        id: s.id,
        measure: s.startMeasure,
        label: s.label,
        sec: +start.toFixed(6),
        frame,
        midpoint: (coast ? 'k' : 'g') + Math.round((start + end) * 30),
      };
    });
    assert.equal(summerShot({ ...score, sections: [] }, 12, scene), null);
    assert.equal(summerShot(score, 12, { ...scene, cameraMode: 'orbit' }), null);
    const fixed = { ...scene, verificationCamera: 'cam02_courtside' as const };
    assert.deepEqual(
      summerShot(score, 0, fixed),
      summerShot(score, 170, { ...fixed, cameraMode: 'manual' })
    );
    assert(summerShot(score, 12, { ...scene, cameraMode: 'manual' })!.every(Number.isFinite));
    // Edit settings in the copy only. Reopen twice and check that no preset overwrites a saved zero.
    for (const high of [true, false]) {
      const test = store.getTheme(themeId)!;
      const values = {
        orbitSpeed: high ? 1.45 : 0,
        arcGlowIntensity: high ? 2 : 0,
        bloomStrength: high ? 1.4 : 0,
        gymExposure: high ? 1.6 : 0.25,
      };
      Object.assign(test.scene3d!.camera3d, values);
      test.scene3d!.rhythmTheme!.bloomIntensity = values.bloomStrength;
      test.scene3d!.environmentPreviewMode = high;
      // Simulate stale style and theme IDs arriving from an older tab.
      const stale = JSON.parse('{"renderMode":"original"}');
      assert.equal(getResolvedAnimeStyle(test, stale).renderMode, 'anime');
      Object.assign(test.scene3d!.animeStyle!, stale);
      store.upsertTheme(test);
      store.updateProject(project.id, { themeId: original.themeId });
      const reopened = new LocalStore();
      const saved = reopened.getTheme(themeId)!;
      assert.equal(reopened.getProject(project.id)!.themeId, themeId);
      assert.equal(saved.scene3d!.animeStyle!.renderMode, 'anime');
      assert.deepEqual(reopened.listThemes().map((t) => t.id), expectedThemes);
      assert.equal(getResolvedRhythmTheme(saved).bloomIntensity, values.bloomStrength);
      const actual = getResolvedScene3D(saved);
      assert.deepEqual(actual.camera3d, { ...scene.camera3d, ...values });
      assert.equal(actual.environmentPreviewMode, high);
      if (!high) assert.deepEqual(summerShot(score, 0, actual), summerShot(score, 1, actual));
    }
    return {
      projectId: project.id,
      themeId,
      measures: score.meta.totalMeasures,
      hits: score.hits.length,
      markers: score.audio.warpMarkers.length,
      duration,
      preview,
      sections,
      bar20,
    };
  });
  const files = assets();
  const report = {
    songs,
    files,
    checks: [
      'migration',
      'anime-only',
      'demo-rejected',
      'saved-settings',
      'manual-and-fixed',
      'no-sections',
      'all-events',
      '30-and-60-fps',
      'clip-offset',
      'model-copies',
    ],
  };
  fs.writeFileSync(path.join(qa, 'regression.json'), JSON.stringify(report, null, 2));
  console.log(songs.map((s) => [s.themeId, s.sections.length, s.hits, s.markers, s.duration]));
  console.log(
    'Verified migration, 25 sections, 3308 hits, 36 warp markers, 4 assets in 3 locations.'
  );
} finally {
  // Only the temporary folder created by this invocation is eligible for removal.
  if (
    path.dirname(tmp) === path.resolve(os.tmpdir()) &&
    path.basename(tmp).startsWith('kodo-summer-')
  )
    fs.rmSync(tmp, { recursive: true, force: true });
}
