import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { RENDERS_DIR } from '../config.js';
import { store } from '../db/store.js';
import { renderQueue } from '../services/renderQueue.js';
import { streamFileWithRange } from '../utils/streamRange.js';

const createRenderSchema = z.object({
  projectId: z.string().min(1),
  themeId: z.string().optional(),
  mode: z.enum(['chorus_preview_10s', 'full_1080p60', 'full_4k60']).default('chorus_preview_10s'),
  startSec: z.number().min(0).optional(),
  durationSec: z.number().min(1).max(1800).optional(),
});

export async function registerRenderRoutes(app: FastifyInstance): Promise<void> {
  // Periodic SSE keepalive
  const heartbeatInterval = setInterval(() => {
    renderQueue.broadcastHeartbeat();
  }, 15_000);
  heartbeatInterval.unref();

  app.addHook('onClose', async () => {
    clearInterval(heartbeatInterval);
  });

  app.get('/api/renders', async () => {
    return store.listRenderJobs();
  });

  // SSE stream must be registered before parameterized /:id routes for clarity
  app.get<{ Querystring: { updates?: string } }>('/api/renders/stream', async (request, reply) => {
    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': request.headers.origin || '*',
      'X-Accel-Buffering': 'no',
    });

    renderQueue.addSseClient(reply, request.query.updates === 'delta');

    // The GET request can complete while the event stream is still open.
    reply.raw.once('close', () => {
      renderQueue.removeSseClient(reply);
    });
  });

  app.post('/api/renders', async (request, reply) => {
    const parsed = createRenderSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: 'Invalid render request', details: parsed.error.flatten() });
    }

    try {
      const job = renderQueue.enqueue(parsed.data);
      return reply.code(202).send(job);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(404).send({ error: msg });
    }
  });

  app.get<{ Params: { id: string } }>('/api/renders/:id', async (request, reply) => {
    const job = store.getRenderJob(request.params.id);
    if (!job) {
      return reply.code(404).send({ error: 'Render job not found' });
    }
    return job;
  });

  app.delete<{ Params: { id: string } }>('/api/renders/:id', async (request, reply) => {
    const ok = renderQueue.cancelOrDelete(request.params.id);
    if (!ok) {
      return reply.code(404).send({ error: 'Render job not found' });
    }
    return { ok: true, id: request.params.id };
  });

  app.get<{ Params: { id: string }; Querystring: { download?: string } }>(
    '/api/renders/:id/file',
    async (request, reply) => {
      const job = store.getRenderJob(request.params.id);
      const fallbackPath = path.join(RENDERS_DIR, `${path.basename(request.params.id)}.mp4`);
      const filePath = job?.outputPath && fs.existsSync(job.outputPath) ? job.outputPath : fallbackPath;

      if (!fs.existsSync(filePath)) {
        return reply.code(404).send({ error: 'Rendered video file not available yet' });
      }

      const wantDownload = request.query.download === '1' || request.query.download === 'true';
      const downloadName = wantDownload
        ? `${(job?.projectName || request.params.id).replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5]/g, '_')}_${job?.mode || 'video'}.mp4`
        : undefined;

      return streamFileWithRange(request, reply, filePath, { downloadName });
    }
  );
}
