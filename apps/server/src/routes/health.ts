import type { FastifyInstance } from 'fastify';
import { store } from '../db/store.js';
import { checkFfmpegAvailable } from '../services/synthWav.js';

interface AudioWorkerHealth {
  reachable: boolean;
  url: string;
  cuda?: boolean;
  device?: string;
  demucsAvailable?: boolean;
  librosaAvailable?: boolean;
  pymupdfAvailable?: boolean;
}

async function probeAudioWorker(workerUrl: string): Promise<AudioWorkerHealth> {
  const url = (workerUrl || 'http://127.0.0.1:3081').replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const res = await fetch(`${url}/health`, { signal: controller.signal });
    if (!res.ok) {
      return { reachable: false, url };
    }
    const data = (await res.json()) as Record<string, unknown>;
    return {
      reachable: true,
      url,
      cuda: Boolean(data.cuda),
      device: typeof data.device === 'string' ? data.device : undefined,
      demucsAvailable: Boolean(data.demucsAvailable),
      librosaAvailable: Boolean(data.librosaAvailable),
      pymupdfAvailable: Boolean(data.pymupdfAvailable),
    };
  } catch {
    return { reachable: false, url };
  } finally {
    clearTimeout(timer);
  }
}

export async function registerHealthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/health', async () => {
    const aiConfig = store.getAISettings();
    const [ffmpeg, audioWorker] = await Promise.all([
      checkFfmpegAvailable(),
      probeAudioWorker(aiConfig.audioWorkerUrl),
    ]);

    return {
      ok: true,
      service: '@kodo/server',
      nodeVersion: process.version,
      timestamp: new Date().toISOString(),
      ffmpegAvailable: ffmpeg.available,
      ffmpeg,
      audioWorker: {
        ok: audioWorker.reachable,
        ...audioWorker,
      },
      counts: {
        projects: store.listProjects().length,
        themes: store.listThemes().length,
        renderJobs: store.listRenderJobs().length,
      },
    };
  });
}
