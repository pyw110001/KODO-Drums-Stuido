import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  getThemeById, LANGRESSIA_AUDIO_FILE, LANGRESSIA_PROJECT_ID, SUMMER_GYM,
  type DrumScoreJSON, type ProjectRecord,
} from '@kodo/shared';
import { store } from '../db/store.js';
import { createStarterTemplateScore } from '../services/scoreParser.js';

const createProjectSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(120).optional(),
  animeOrGame: z.string().max(120).optional(),
  themeId: z.string().optional(),
  sourceType: z
    .enum(['demo', 'pdf', 'image', 'midi', 'musicxml', 'gp', 'audio'])
    .optional(),
  thumbnailAccent: z.string().optional(),
  bpm: z.number().min(40).max(260).optional(),
  artist: z.string().max(120).optional(),
  score: z.any().optional(),
});

export async function registerProjectRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Querystring: { view?: string } }>('/api/projects', async (request) => {
    return request.query.view === 'summary' ? store.listProjectSummaries() : store.listProjects();
  });

  app.get<{ Params: { id: string } }>('/api/projects/:id', async (request, reply) => {
    const project = store.getProject(request.params.id);
    if (!project) {
      return reply.code(404).send({ error: 'Project not found' });
    }
    return project;
  });

  app.post('/api/projects', async (request, reply) => {
    const parsed = createProjectSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid project payload', details: parsed.error.flatten() });
    }
    const body = parsed.data;
    const themeId = body.themeId || SUMMER_GYM;
    const theme = store.getTheme(themeId) ?? getThemeById(themeId);

    const score: DrumScoreJSON =
      body.score && typeof body.score === 'object' && body.score.version === '1.0'
        ? (body.score as DrumScoreJSON)
        : createStarterTemplateScore({
            title: body.name || '新建鼓谱工程',
            artist: body.artist || 'Unknown Artist',
            animeOrGame: body.animeOrGame || theme.sourceIp,
            bpm: body.bpm || 132,
          });

    const created = store.createProject({
      id: body.id,
      name: body.name || score.meta.title || '新建鼓谱工程',
      animeOrGame: body.animeOrGame || score.meta.animeOrGame || theme.sourceIp,
      themeId: theme.id,
      score,
      sourceType: body.sourceType || 'demo',
      thumbnailAccent: body.thumbnailAccent || theme.palette.accentPrimary,
    });

    return reply.code(201).send(created);
  });

  app.put<{ Params: { id: string }; Body: Partial<ProjectRecord> }>(
    '/api/projects/:id',
    async (request, reply) => {
      const patch = request.body ?? {};
      // A tab left open during the preset change still contains the previous score.
      if (request.params.id === LANGRESSIA_PROJECT_ID &&
          patch.score?.audio?.originalAudioUrl === '/api/assets/LANGRESSIA1.mp3' &&
          store.getProject(request.params.id)?.score.audio.originalAudioUrl === '/api/assets/' + LANGRESSIA_AUDIO_FILE) {
        return reply.code(409).send({ error: '原曲工程已更新，请刷新页面后再保存。' });
      }
      const updated = store.updateProject(request.params.id, patch);
      if (!updated) {
        return reply.code(404).send({ error: 'Project not found' });
      }
      return updated;
    }
  );

  app.delete<{ Params: { id: string } }>('/api/projects/:id', async (request, reply) => {
    const deleted = store.deleteProject(request.params.id);
    if (!deleted) {
      return reply.code(404).send({ error: 'Project not found' });
    }
    return { ok: true, id: request.params.id };
  });
}
