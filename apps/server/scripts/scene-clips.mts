// Exercise the real queue on a disposable database. No writes to the user's project list.
import { fullProject } from './summer-project.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { setTimeout as pause } from 'node:timers/promises';
import { SUMMER_COAST, SUMMER_GYM } from '@kodo/shared';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const output = path.join(root, 'data/renders/summer-qa/clips');
fs.mkdirSync(output, { recursive: true });
const tmp = fs.mkdtempSync(path.join(root, 'data/renders/summer-qa/queue-'));
process.env.KODO_DATA_DIR = tmp;
const raw = JSON.parse(fs.readFileSync(path.join(root, 'data/db.json'), 'utf8'));
fs.writeFileSync(
  path.join(tmp, 'db.json'),
  JSON.stringify({ ...raw, renderJobs: [], aiSettings: {} })
);
const { store } = await import('../src/db/store.js');
const { renderQueue } = await import('../src/services/renderQueue.js');
const projects = store.listProjects();
const list = [
  ['coast-chorus-4k', SUMMER_COAST, 75, 2, true],
  ['gym-chorus-4k', SUMMER_GYM, 64, 2, true],
  ['coast-avatar', SUMMER_COAST, 233, 3, false],
  ['gym-avatar', SUMMER_GYM, 175, 3, false],
  ['coast-verse', SUMMER_COAST, 36, 3, false],
  ['gym-chorus', SUMMER_GYM, 63, 4, false],
  ['coast-chorus', SUMMER_COAST, 74, 5, false],
  ['coast-intro', SUMMER_COAST, 1.5, 4, false],
  ['gym-intro', SUMMER_GYM, 2, 3, false],
  ['coast-preview', SUMMER_COAST, undefined, 10, false],
  ['gym-preview', SUMMER_GYM, undefined, 10, false],
  ['gym-bloom-low', SUMMER_GYM, 64.5, 1, false],
  ['gym-bloom-high', SUMMER_GYM, 64.5, 1, false],
] as const;
const started = Date.now();
const chosen = list.filter(
  ([name]) => process.argv.length < 3 || process.argv.slice(2).includes(name)
);
assert(chosen.length);
const jobs = chosen.map(([name, themeId, startSec, durationSec, uhd]) => {
  const coast = themeId === SUMMER_COAST;
  const p = fullProject(
    projects,
    coast,
    coast ? process.env.KODO_COAST_ID : process.env.KODO_GYM_ID
  );
  assert.equal(p.themeId, themeId);
  if (name.startsWith('gym-bloom-')) {
    const bloom = name.endsWith('-low') ? 0 : 1.4;
    const saved = store.getTheme(themeId)!;
    saved.scene3d!.camera3d.bloomStrength = bloom;
    saved.scene3d!.rhythmTheme!.bloomIntensity = bloom;
    store.upsertTheme(saved);
  }
  assert(fs.existsSync(p.score.audio.originalAudioPath!));
  const j = renderQueue.enqueue({
    projectId: p.id,
    themeId,
    mode: startSec === undefined ? 'chorus_preview_10s' : uhd ? 'full_4k60' : 'full_1080p60',
    startSec,
    durationSec: startSec === undefined ? undefined : durationSec,
  });
  if (startSec === undefined) {
    assert(Math.abs(j.startSec - (coast ? 75.7789 : 64.7545) + 1.5) < 1 / 30);
    assert.equal(j.fps, 30);
  }
  return { name, id: j.id, themeId, startSec: j.startSec, durationSec, uhd, fps: j.fps };
});
// Poison only the scratch copy *after* enqueue. Late reads would yield a missing
// arena or no audio. All videos must keep their original scene, score and mix.
for (const id of new Set(chosen.map((x) => x[1]))) {
  const theme = store.getTheme(id)!;
  theme.scene3d!.arenaModelUrl = '/models/fail-if-read-late.glb';
  store.upsertTheme(theme);
}
for (const project of projects) {
  const { score } = project;
  store.updateProject(project.id, {
    score: {
      ...score,
      hits: [],
      audio: {
        ...score.audio,
        mix: { ...score.audio.mix, originalGain: 0, synthDrumGain: 0, clickGain: 0 },
      },
    },
  });
}
let peak = 0,
  base = 0;
const results = [];
for (const job of jobs) {
  let status = '',
    t = Date.now(),
    high = 0;
  for (;;) {
    const curr = store.getRenderJob(job.id)!;
    if (curr.status !== status) {
      status = curr.status;
      console.log(job.name, status, Date.now() - started);
    }
    assert(curr.status !== 'failed' && curr.status !== 'cancelled', curr.errorMessage);
    try {
      const mb = parseInt(
        execFileSync('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits'], {
          encoding: 'utf8',
          windowsHide: true,
        })
      );
      base ||= mb;
      high = Math.max(high, mb);
      peak = Math.max(peak, mb);
    } catch {}
    if (status === 'completed') {
      const file = path.join(output, job.name + '.mp4');
      fs.copyFileSync(curr.outputPath!, file);
      const { streams } = JSON.parse(
        execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file], {
          encoding: 'utf8',
        })
      );
      const video = streams.find((s: any) => s.codec_type === 'video');
      const audio = streams.find((s: any) => s.codec_type === 'audio');
      assert.equal(video.width, job.uhd ? 3840 : 1920);
      assert.equal(video.height, job.uhd ? 2160 : 1080);
      assert.equal(video.avg_frame_rate, job.fps + '/1');
      assert.equal(Number(video.nb_frames), job.fps * job.durationSec);
      assert(audio && Math.abs(Number(audio.duration) - job.durationSec) < 0.04);
      const row = {
        ...job,
        frames: +video.nb_frames,
        size: [video.width, video.height],
        audio: audio.codec_name,
        audioSec: audio.duration,
        ms: Date.now() - t,
        highMiB: high,
      };
      console.log(JSON.stringify(row));
      results.push(row);
      fs.writeFileSync(
        path.join(output, 'queue-' + chosen[0][0] + '.json'),
        JSON.stringify({ base, peak, results }, null, 2)
      );
      break;
    }
    if (Date.now() - t > 20 * 60 * 1000) throw Error('Timeout');
    await pause(650);
  }
}

// Completed videos and metadata now live in clips/. Avoid keeping duplicate large files.
const qaRoot = path.dirname(output);
if (path.dirname(tmp) === qaRoot && path.basename(tmp).startsWith('queue-')) {
  fs.rmSync(tmp, { recursive: true, force: true });
}
