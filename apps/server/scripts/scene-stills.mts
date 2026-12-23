import { fullProject } from './summer-project.js';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition, openBrowser } from '@remotion/renderer';
import { PRESET_THEMES, SUMMER_COAST, SUMMER_GYM } from '@kodo/shared';
import {
  DB_FILE,
  REMOTION_ENTRY,
  REMOTION_PUBLIC_DIR,
  KODO_COMPOSITION_ID,
  RENDERS_DIR,
} from '../src/config.js';

const [
  version = 'summer',
  list = 'k210,k2220,k2267,k4547,k9620,g3886,g210,k210a,k210b,k210c,g210a,g210b,g210c',
  scale = '1',
] = process.argv.slice(2);
const db = JSON.parse(fs.readFileSync(process.env.KODO_QA_DB || DB_FILE, 'utf8'));
assert(
  /^[a-z0-9][a-z0-9_-]*$/i.test(version) &&
    !['before', 'classic', 'avatar-before'].includes(version.toLowerCase()),
  'Use a new folder name to preserve the reference frames.'
);
const dir = path.join(RENDERS_DIR, 'summer-qa', version);
fs.mkdirSync(dir, { recursive: true });
const serveUrl = await bundle({
  entryPoint: REMOTION_ENTRY,
  publicDir: REMOTION_PUBLIC_DIR,
  webpackOverride: (c) => ({
    ...c,
    resolve: {
      ...c.resolve,
      extensionAlias: { '.js': ['.ts', '.tsx', '.js'], '.jsx': ['.tsx', '.jsx'] },
    },
  }),
});
const chromiumOptions = { gl: 'angle' as const };
const browser = await openBrowser('chrome', { chromiumOptions });
try {
  for (const name of list.split(',')) {
    const [, id, f, cam, clip] = /^([kg])(\d+)([abcdABCDe]?)(?:-(\d+))?$/.exec(name)!;
    // Windows filesystems ignore case. Keep the score and environment captures distinct.
    const file = /[A-D]/.test(cam) ? name.toLowerCase() + '-play' : name;
    const k = id === 'k';
    const { score, id: projectId } = fullProject(
      db.projects,
      k,
      k ? process.env.KODO_COAST_ID : process.env.KODO_GYM_ID
    );
    const themeId = k ? SUMMER_COAST : SUMMER_GYM;
    const theme =
      db.themes.find((t: any) => t.id === themeId) ?? PRESET_THEMES.find((t) => t.id === themeId);
    assert(theme, themeId);
    const camera =
      ['cam01_balcony', 'cam02_courtside', 'cam03_baseline', 'cam04_game_still'][
        cam ? 'abcd'.indexOf(cam.toLowerCase()) : -1
      ] ?? 'game_orbit';
    const inputProps = {
      score: { ...score, audio: { ...score.audio, originalAudioUrl: '' } },
      theme: {
        ...theme,
        scene3d: {
          ...theme.scene3d,
          environmentPreviewMode: !!cam && cam === cam.toLowerCase(),
          verificationCamera: camera,
        },
      },
      qualityMode: 'production',
      renderScale: Number(scale) === 2 ? 2 : 1,
      clipStartSec: Number(clip || 0) / 60,
    };
    let error = '';
    const start = Date.now();
    const composition = await selectComposition({
      serveUrl,
      id: KODO_COMPOSITION_ID,
      inputProps,
      chromiumOptions,
      puppeteerInstance: browser,
    });
    await renderStill({
      serveUrl,
      composition,
      inputProps,
      output: path.join(dir, file + '.png'),
      imageFormat: 'png',
      puppeteerInstance: browser,
      chromiumOptions,
      frame: Number(f) - Number(clip || 0),
      scale: Number(scale),
      timeoutInMilliseconds: 90000,
      onBrowserLog: (log) => {
        if (log.type === 'error') error ||= log.text;
        if (log.text.includes('[Kodo]')) console.log(log.text.slice(0, 600));
      },
    });
    assert(!error, error);
    const result = {
      name,
      file,
      projectId,
      themeId,
      camera,
      frame: Number(f),
      timeSec: Number(f) / 60,
      ms: Date.now() - start,
    };
    fs.appendFileSync(path.join(dir, 'frames.jsonl'), JSON.stringify(result) + '\n');
    console.log(result);
  }
} finally {
  await browser.close({ silent: true });
}
