import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance } from 'fastify';
import { getThemeById, type DrumScoreJSON, type ProjectRecord } from '@kodo/shared';
import { ASSETS_DIR } from '../config.js';
import { store } from '../db/store.js';
import {
  createStarterTemplateScore,
  parseMidiBuffer,
  parseMusicXmlText,
  parseSheetImageOrPdf,
  type ScoreMetaOverrides,
} from '../services/scoreParser.js';
import { sanitizeAssetFilename } from './assets.js';

interface UploadedPartInfo {
  fieldname: string;
  filename: string;
  savedFilename: string;
  savedPath: string;
  assetUrl: string;
  mimetype: string;
}

async function collectMultipart(request: {
  parts: () => AsyncIterableIterator<{
    type: 'file' | 'field';
    fieldname: string;
    filename?: string;
    mimetype?: string;
    file?: NodeJS.ReadableStream;
    value?: unknown;
  }>;
}): Promise<{ fields: Record<string, string>; files: UploadedPartInfo[] }> {
  const fields: Record<string, string> = {};
  const files: UploadedPartInfo[] = [];

  for await (const part of request.parts()) {
    if (part.type === 'file' && part.file) {
      const savedFilename = sanitizeAssetFilename(part.filename || 'upload.bin');
      const savedPath = path.join(ASSETS_DIR, savedFilename);
      await pipeline(part.file, fs.createWriteStream(savedPath));
      files.push({
        fieldname: part.fieldname,
        filename: part.filename || savedFilename,
        savedFilename,
        savedPath,
        assetUrl: `/api/assets/${encodeURIComponent(savedFilename)}`,
        mimetype: part.mimetype || 'application/octet-stream',
      });
    } else if (part.type === 'field') {
      fields[part.fieldname] = String(part.value ?? '');
    }
  }

  return { fields, files };
}

function detectScoreSourceType(filename: string, mimeType: string): ProjectRecord['sourceType'] {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.mid' || ext === '.midi' || mimeType.includes('midi')) return 'midi';
  if (ext === '.xml' || ext === '.musicxml' || ext === '.mxl' || mimeType.includes('xml')) {
    return 'musicxml';
  }
  if (ext === '.pdf' || mimeType.includes('pdf')) return 'pdf';
  if (['.gp', '.gp3', '.gp4', '.gp5', '.gpx'].includes(ext)) return 'gp';
  return 'image';
}

export async function registerImportRoutes(app: FastifyInstance): Promise<void> {
  // POST /api/import/score — MIDI / MusicXML / PDF / Image / GP (+ optional paired audio)
  app.post('/api/import/score', async (request, reply) => {
    const { fields, files } = await collectMultipart(
      request as unknown as Parameters<typeof collectMultipart>[0]
    );

    const scoreFile =
      files.find((f) => f.fieldname === 'file' || f.fieldname === 'score') ?? files[0];
    const audioFile = files.find(
      (f) => f !== scoreFile && (f.fieldname === 'audio' || f.mimetype.startsWith('audio/'))
    );

    if (!scoreFile) {
      return reply.code(400).send({ error: 'Please upload a score file (MIDI / MusicXML / PDF / PNG)' });
    }

    const overrides: ScoreMetaOverrides = {
      title: fields.title?.trim() || undefined,
      artist: fields.artist?.trim() || undefined,
      animeOrGame: fields.animeOrGame?.trim() || undefined,
      bpm: fields.bpm ? Number(fields.bpm) : undefined,
    };

    const sourceType = detectScoreSourceType(scoreFile.filename, scoreFile.mimetype);
    let score: DrumScoreJSON;
    let notice: string | undefined;
    let preprocessing: unknown = undefined;
    let usedVision = false;

    if (sourceType === 'midi') {
      const buf = fs.readFileSync(scoreFile.savedPath);
      score = parseMidiBuffer(buf, overrides);
      notice = `MIDI 解析完成：提取 ${score.hits.length} 个鼓点，${score.meta.totalMeasures} 小节，BPM=${score.meta.bpm}。`;
    } else if (sourceType === 'musicxml') {
      const xml = fs.readFileSync(scoreFile.savedPath, 'utf-8');
      score = parseMusicXmlText(xml, overrides);
      notice = `MusicXML 解析完成：提取 ${score.hits.length} 个鼓点，${score.meta.totalMeasures} 小节，BPM=${score.meta.bpm}。`;
    } else if (sourceType === 'pdf' || sourceType === 'image') {
      const aiConfig = store.getAISettings();
      const sheetResult = await parseSheetImageOrPdf({
        filePath: scoreFile.savedPath,
        originalFilename: scoreFile.filename,
        mimeType: scoreFile.mimetype,
        assetUrl: scoreFile.assetUrl,
        overrides,
        aiConfig,
      });
      score = sheetResult.score;
      notice = sheetResult.notice;
      preprocessing = sheetResult.preprocessing;
      usedVision = sheetResult.usedVision;
    } else {
      // Guitar Pro fallback template preserving file
      score = createStarterTemplateScore({
        title:
          overrides.title ||
          path.basename(scoreFile.filename, path.extname(scoreFile.filename)),
        artist: overrides.artist,
        animeOrGame: overrides.animeOrGame,
        bpm: overrides.bpm,
      });
      notice = `已保存 Guitar Pro 文件 (${scoreFile.assetUrl}) 并创建可编辑鼓谱模板（推荐导出为 MIDI 或 MusicXML 可全自动 100% 精准导入）。`;
    }

    // Attach optional paired original song audio
    if (audioFile) {
      score.audio.originalAudioUrl = audioFile.assetUrl;
      score.audio.originalAudioPath = audioFile.savedPath;
    }

    const themeId = fields.themeId?.trim() || 'slam-dunk-shohoku';
    const theme = store.getTheme(themeId) ?? getThemeById(themeId);
    const shouldCreateProject = fields.createProject !== 'false';

    let project: ProjectRecord | undefined;
    if (shouldCreateProject) {
      project = store.createProject({
        name: score.meta.title,
        animeOrGame: score.meta.animeOrGame,
        themeId: theme.id,
        score,
        sourceType,
        thumbnailAccent: theme.palette.accentPrimary,
      });
    }

    return reply.code(201).send({
      project,
      score,
      sourceType,
      sheetAssetUrl: scoreFile.assetUrl,
      audioAssetUrl: audioFile?.assetUrl,
      usedVision,
      preprocessing,
      notice,
    });
  });

  // POST /api/import/audio — MP3 / WAV / FLAC -> Local RTX 5080 Python Worker `/transcribe`
  app.post('/api/import/audio', async (request, reply) => {
    const { fields, files } = await collectMultipart(
      request as unknown as Parameters<typeof collectMultipart>[0]
    );

    const audioFile =
      files.find((f) => f.fieldname === 'file' || f.fieldname === 'audio') ?? files[0];
    if (!audioFile) {
      return reply.code(400).send({ error: 'Please upload an audio file (MP3 / WAV / FLAC)' });
    }

    const aiConfig = store.getAISettings();
    const workerUrl = (aiConfig.audioWorkerUrl || 'http://127.0.0.1:3081').replace(/\/+$/, '');
    const title =
      fields.title?.trim() ||
      path.basename(audioFile.filename, path.extname(audioFile.filename));
    const artist = fields.artist?.trim() || 'Unknown Artist';
    const animeOrGame = fields.animeOrGame?.trim() || 'Anime / Game';
    const bpmHint = fields.bpm ? Number(fields.bpm) : undefined;
    const mode = fields.mode || aiConfig.drumTranscriberMode || 'local_demucs_adt';

    let score: DrumScoreJSON | null = null;
    let workerUsed = false;
    let engineUsed = 'fallback_template';
    let device = 'cpu';
    let notice: string | undefined;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 300_000); // up to 5 min for Demucs separation

    try {
      const res = await fetch(`${workerUrl}/transcribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioPath: audioFile.savedPath,
          title,
          artist,
          animeOrGame,
          mode,
          externalApiKey: aiConfig.externalAudioApiKey || undefined,
        }),
        signal: controller.signal,
      });

      if (res.ok) {
        const data = (await res.json()) as {
          score?: DrumScoreJSON;
          engineUsed?: string;
          device?: string;
        };
        if (data.score && Array.isArray(data.score.hits)) {
          score = data.score;
          workerUsed = true;
          engineUsed = data.engineUsed || 'local_demucs_adt';
          device = data.device || 'cuda';
          notice = `本地音频扒谱完成（${engineUsed} @ ${device}）：检测到 ${score.hits.length} 个鼓点，BPM=${score.meta.bpm}。`;
        }
      } else {
        const errTxt = await res.text().catch(() => '');
        notice = `Python 音频扒谱服务返回错误 (${res.status}: ${errTxt.slice(0, 120)})，已保留原曲音频并创建可编辑模板。`;
      }
    } catch {
      notice = `本地 Python 音频扒谱服务 (${workerUrl}) 当前未启动；已保存原曲音频并创建可编辑工程，启动 workers/audio-py 后即可使用 RTX 5080 Demucs 自动扒谱。`;
    } finally {
      clearTimeout(timer);
    }

    if (!score) {
      score = createStarterTemplateScore({
        title,
        artist,
        animeOrGame,
        bpm: bpmHint || 132,
        totalMeasures: 16,
      });
    }

    // Ensure audio URL & path always point to our stored asset
    score.audio.originalAudioUrl = audioFile.assetUrl;
    score.audio.originalAudioPath = audioFile.savedPath;

    const themeId = fields.themeId?.trim() || 'slam-dunk-shohoku';
    const theme = store.getTheme(themeId) ?? getThemeById(themeId);
    const shouldCreateProject = fields.createProject !== 'false';

    let project: ProjectRecord | undefined;
    if (shouldCreateProject) {
      project = store.createProject({
        name: score.meta.title || title,
        animeOrGame: score.meta.animeOrGame || animeOrGame,
        themeId: theme.id,
        score,
        sourceType: 'audio',
        thumbnailAccent: theme.palette.accentPrimary,
      });
    }

    return reply.code(201).send({
      project,
      score,
      audioAssetUrl: audioFile.assetUrl,
      workerUsed,
      engineUsed,
      device,
      notice,
    });
  });
}
