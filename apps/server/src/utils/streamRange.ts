import fs from 'node:fs';
import path from 'node:path';
import type { FastifyReply, FastifyRequest } from 'fastify';

const MIME_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.mid': 'audio/midi',
  '.midi': 'audio/midi',
  '.xml': 'application/xml',
  '.musicxml': 'application/vnd.recordare.musicxml+xml',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
};

export function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] ?? 'application/octet-stream';
}

/**
 * Streams a local file with full HTTP Byte-Range (206 Partial Content) support
 * so HTML5 <audio>, <video>, and Remotion can seek effortlessly.
 */
export function streamFileWithRange(
  request: FastifyRequest,
  reply: FastifyReply,
  filePath: string,
  options?: { downloadName?: string }
) {
  if (!fs.existsSync(filePath)) {
    return reply.code(404).send({ error: 'File not found' });
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const contentType = getMimeType(filePath);
  const rangeHeader = request.headers.range;

  reply.header('Accept-Ranges', 'bytes');
  reply.header('Content-Type', contentType);
  reply.header('Cache-Control', 'no-cache');

  if (options?.downloadName) {
    const safeName = options.downloadName.replace(/["\r\n]/g, '_');
    reply.header('Content-Disposition', `attachment; filename="${safeName}"`);
  }

  if (rangeHeader) {
    const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
    if (!match) {
      return reply.code(416).header('Content-Range', `bytes */${fileSize}`).send();
    }

    const start = match[1] ? Number.parseInt(match[1], 10) : 0;
    const end = match[2] ? Math.min(fileSize - 1, Number.parseInt(match[2], 10)) : fileSize - 1;

    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= fileSize) {
      return reply.code(416).header('Content-Range', `bytes */${fileSize}`).send();
    }

    const chunkSize = end - start + 1;
    reply
      .code(206)
      .header('Content-Range', `bytes ${start}-${end}/${fileSize}`)
      .header('Content-Length', chunkSize);

    return reply.send(fs.createReadStream(filePath, { start, end }));
  }

  reply.code(200).header('Content-Length', fileSize);
  return reply.send(fs.createReadStream(filePath));
}
