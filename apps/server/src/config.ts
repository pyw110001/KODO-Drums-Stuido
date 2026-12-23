import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const SERVER_ROOT = path.resolve(__dirname, '..');
export const STUDIO_ROOT = path.resolve(SERVER_ROOT, '../..');

export const DATA_DIR = path.resolve(process.env.KODO_DATA_DIR || path.join(STUDIO_ROOT, 'data'));
export const DB_FILE = path.join(DATA_DIR, 'db.json');
export const ASSETS_DIR = path.join(DATA_DIR, 'assets');
export const RENDERS_DIR = path.join(DATA_DIR, 'renders');
export const TEMP_DIR = path.join(DATA_DIR, 'tmp');

export const REMOTION_ENTRY = path.resolve(
  STUDIO_ROOT,
  'packages/remotion-engine/src/index.ts'
);
export const REMOTION_PUBLIC_DIR = path.resolve(
  STUDIO_ROOT,
  'packages/remotion-engine/public'
);

export const KODO_COMPOSITION_ID = 'KodoDrumScore16x9';

export const PORT = Number(process.env.KODO_SERVER_PORT || process.env.PORT || 3080);
export const HOST = process.env.KODO_SERVER_HOST || '127.0.0.1';
export const SERVER_PUBLIC_URL = `http://127.0.0.1:${PORT}`;
