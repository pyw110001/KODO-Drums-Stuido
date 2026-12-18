import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { store } from '../db/store.js';

const updateAiSettingsSchema = z.object({
  provider: z.enum(['openai-compatible', 'gemini', 'claude', 'ollama']).optional(),
  baseUrl: z.string().max(300).optional(),
  apiKey: z.string().max(400).optional(),
  visionModel: z.string().max(120).optional(),
  directorModel: z.string().max(120).optional(),
  imageProvider: z.enum(['none', 'openai-compatible', 'gemini', 'comfyui']).optional(),
  imageBaseUrl: z.string().max(300).optional(),
  imageApiKey: z.string().max(400).optional(),
  imageModel: z.string().max(120).optional(),
  audioWorkerUrl: z.string().max(300).optional(),
  drumTranscriberMode: z.enum(['local_demucs_adt', 'external_api']).optional(),
  externalAudioApiKey: z.string().max(400).optional(),
});

export async function registerSettingsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/settings/ai', async () => {
    return store.getAISettings();
  });

  app.put('/api/settings/ai', async (request, reply) => {
    const parsed = updateAiSettingsSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: 'Invalid AI settings payload', details: parsed.error.flatten() });
    }
    return store.updateAISettings(parsed.data);
  });
}
