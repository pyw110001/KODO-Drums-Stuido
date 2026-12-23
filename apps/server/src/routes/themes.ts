import type { FastifyInstance } from 'fastify';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { currentThemeId, type ThemePackageJSON } from '@kodo/shared';
import { store } from '../db/store.js';
import { generateAnimeTheme } from '../services/aiDirector.js';

const generateThemeSchema = z.object({
  animeOrGame: z.string().min(1).max(120),
  moodPrompt: z.string().max(400).optional(),
  save: z.boolean().optional(),
});

export async function registerThemeRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/themes', async () => {
    return store.listThemes();
  });

  app.get<{ Params: { id: string } }>('/api/themes/:id', async (request, reply) => {
    const theme = store.getTheme(request.params.id);
    if (!theme) {
      return reply.code(404).send({ error: 'Theme not found' });
    }
    return theme;
  });

  app.post<{ Body: ThemePackageJSON }>('/api/themes', async (request, reply) => {
    const body = request.body;
    if (!body || typeof body !== 'object' || !body.name || !body.palette || !body.pieceMotifs) {
      return reply.code(400).send({ error: 'Invalid ThemePackageJSON payload' });
    }
    const theme: ThemePackageJSON = {
      ...body,
      id: body.id?.trim() || `theme-${nanoid(8)}`,
    };
    if (currentThemeId(theme.id) !== theme.id) {
      return reply.code(410).send({ error: '该场景已移除，请刷新工作台。' });
    }
    const saved = store.upsertTheme(theme);
    return reply.code(201).send(saved);
  });

  app.put<{ Params: { id: string }; Body: Partial<ThemePackageJSON> }>(
    '/api/themes/:id',
    async (request, reply) => {
      const existing = store.getTheme(request.params.id);
      if (!existing) {
        return reply.code(404).send({ error: 'Theme not found' });
      }
      const patch = request.body ?? {};
      const merged: ThemePackageJSON = {
        ...existing,
        ...patch,
        id: existing.id,
        palette: { ...existing.palette, ...(patch.palette ?? {}) },
        backdrop: { ...existing.backdrop, ...(patch.backdrop ?? {}) },
        rails: { ...existing.rails, ...(patch.rails ?? {}) },
        camera: { ...existing.camera, ...(patch.camera ?? {}) },
        particles: { ...existing.particles, ...(patch.particles ?? {}) },
        hud: { ...existing.hud, ...(patch.hud ?? {}) },
        pieceMotifs: {
          ...existing.pieceMotifs,
          ...(patch.pieceMotifs ?? {}),
        },
      };
      return store.upsertTheme(merged);
    }
  );

  app.delete<{ Params: { id: string } }>('/api/themes/:id', async (request, reply) => {
    const deleted = store.deleteTheme(request.params.id);
    if (!deleted) {
      return reply.code(404).send({ error: 'Theme not found' });
    }
    return { ok: true, id: request.params.id };
  });

  app.post('/api/themes/generate', async (request, reply) => {
    const parsed = generateThemeSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: 'Please provide animeOrGame', details: parsed.error.flatten() });
    }

    const aiConfig = store.getAISettings();
    const result = await generateAnimeTheme({
      animeOrGame: parsed.data.animeOrGame,
      moodPrompt: parsed.data.moodPrompt,
      config: aiConfig,
    });

    const shouldSave = parsed.data.save !== false;
    const savedTheme = shouldSave ? store.upsertTheme(result.theme) : result.theme;

    return {
      theme: savedTheme,
      mode: result.mode,
      warning: result.warning,
      notice:
        result.warning ||
        (result.mode === 'procedural'
          ? '已通过智能程序化动漫引擎生成专属光轨与 6 组鼓件 SVG 图标（配置 LLM API Key 后可启用大模型视觉导演）。'
          : undefined),
    };
  });
}
