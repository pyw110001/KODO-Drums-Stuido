import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance } from 'fastify';
import { nanoid } from 'nanoid';
import { ASSETS_DIR } from '../config.js';
import { streamFileWithRange } from '../utils/streamRange.js';

export function sanitizeAssetFilename(originalName: string): string {
  const ext = path.extname(originalName).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
  const base = path
    .basename(originalName, path.extname(originalName))
    .replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5]/g, '_')
    .slice(0, 40) || 'asset';
  return `${base}_${nanoid(8)}${ext}`;
}

export async function registerAssetRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/upload/asset', async (request, reply) => {
    const file = await request.file();
    if (!file) {
      return reply.code(400).send({ error: 'No file uploaded' });
    }

    const filename = sanitizeAssetFilename(file.filename || 'upload.bin');
    const destPath = path.join(ASSETS_DIR, filename);

    await pipeline(file.file, fs.createWriteStream(destPath));
    const stat = fs.statSync(destPath);

    return reply.code(201).send({
      filename,
      originalName: file.filename,
      mimeType: file.mimetype,
      size: stat.size,
      url: `/api/assets/${encodeURIComponent(filename)}`,
      path: destPath,
    });
  });

  app.get<{ Params: { filename: string } }>('/api/assets/:filename', async (request, reply) => {
    const safeName = path.basename(request.params.filename);
    const fullPath = path.resolve(ASSETS_DIR, safeName);
    if (!fullPath.startsWith(path.resolve(ASSETS_DIR))) {
      return reply.code(403).send({ error: 'Forbidden path' });
    }
    return streamFileWithRange(request, reply, fullPath);
  });
}
