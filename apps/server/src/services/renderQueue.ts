import fs from 'node:fs';
import path from 'node:path';
import type { FastifyReply } from 'fastify';
import { nanoid } from 'nanoid';
import { bundle } from '@remotion/bundler';
import { makeCancelSignal, renderMedia, selectComposition } from '@remotion/renderer';
import {
  FORCES_PROJECT_ID,
  FORCES_AUDIO_FILE,
  DMC_AUDIO_FILE, DMC_PROJECT_ID,
  CHAMPLOO_AUDIO_FILE, CHAMPLOO_PROJECT_ID,
  KONOHA_AUDIO_FILE, KONOHA_PROJECT_ID,
  FF10_AUDIO_FILE, FF10_PROJECT_ID,
  LODOSS_AUDIO_FILE, LODOSS_PROJECT_ID,
  ZOE2_AUDIO_FILE, ZOE2_PROJECT_ID,
  LANGRESSIA_AUDIO_FILE, LANGRESSIA_PROJECT_ID,
  RYU_PROJECT_ID,
  RYU_AUDIO_FILE,
  getScenePreviewRange,
  getScoreDurationSec,
  stageTitle,
  type ProjectRecord,
  type DrumCompositionProps,
  type DrumScoreJSON,
  type RenderJobMode,
  type RenderJobRecord,
  type ThemePackageJSON,
} from '@kodo/shared';
import {
  ASSETS_DIR,
  KODO_COMPOSITION_ID,
  REMOTION_ENTRY,
  REMOTION_PUBLIC_DIR,
  RENDERS_DIR,
  SERVER_PUBLIC_URL,
  TEMP_DIR,
} from '../config.js';
import { store } from '../db/store.js';
import { muxAudioIntoVideo, renderDrumScoreToWav } from './synthWav.js';

export interface EnqueueRenderInput {
  projectId: string;
  themeId?: string;
  mode: RenderJobMode;
  startSec?: number;
  durationSec?: number;
}

interface ActiveCancel {
  jobId: string;
  cancel: () => void;
}

class RenderQueueService {
  private queue: string[] = [];
  private pendingInputs = new Map<
    string,
    { project: ProjectRecord; theme: ThemePackageJSON; assets: string }
  >();
  private bundleVersion = '';
  private isProcessing = false;
  private cachedBundleUrl: string | null = null;
  private activeCancel: ActiveCancel | null = null;
  private sseClients = new Map<FastifyReply, 'snapshot' | 'delta'>();

  // Full state on connect/reconnect and deletion. Opt-in players only need the
  // changed job for progress. Legacy clients still get the complete update.
  addSseClient(reply: FastifyReply, delta = false): void {
    this.sseClients.set(reply, delta ? 'delta' : 'snapshot');
    this.sendSseEvent(reply, 'snapshot', JSON.stringify({ jobs: store.listRenderJobs() }));
  }

  removeSseClient(reply: FastifyReply): void {
    this.sseClients.delete(reply);
  }

  private sendSseEvent(reply: FastifyReply, event: string, payload: string): void {
    try {
      reply.raw.write(`event: ${event}\ndata: ${payload}\n\n`);
    } catch {
      this.sseClients.delete(reply);
    }
  }

  private broadcastJob(job: RenderJobRecord): void {
    let delta: string | undefined;
    let full: string | undefined;
    for (const [client, mode] of this.sseClients) {
      const payload = mode === 'delta'
        ? (delta ??= JSON.stringify({ job }))
        : (full ??= JSON.stringify({ job, jobs: store.listRenderJobs() }));
      this.sendSseEvent(client, 'update', payload);
    }
  }

  private broadcastJobsSnapshot(): void {
    if (!this.sseClients.size) return;
    const payload = JSON.stringify({ jobs: store.listRenderJobs() });
    for (const client of this.sseClients.keys()) this.sendSseEvent(client, 'snapshot', payload);
  }

  broadcastHeartbeat(): void {
    for (const client of this.sseClients.keys()) {
      try {
        client.raw.write(`: heartbeat ${Date.now()}\n\n`);
      } catch {
        this.sseClients.delete(client);
      }
    }
  }
  // --- Enqueue / Cancel / Delete ---
  enqueue(input: EnqueueRenderInput): RenderJobRecord {
    const project = store.getProject(input.projectId);
    if (!project) {
      throw new Error(`Project not found: ${input.projectId}`);
    }

    // A moved workspace can retain an absolute path from a different machine.
    const audio = project.score.audio;
    const localAudio = project.id === FORCES_PROJECT_ID
      ? FORCES_AUDIO_FILE
      : project.id === DMC_PROJECT_ID ? DMC_AUDIO_FILE
      : project.id === CHAMPLOO_PROJECT_ID ? CHAMPLOO_AUDIO_FILE
      : project.id === KONOHA_PROJECT_ID ? KONOHA_AUDIO_FILE
      : project.id === FF10_PROJECT_ID ? FF10_AUDIO_FILE
      : project.id === LODOSS_PROJECT_ID ? LODOSS_AUDIO_FILE
      : project.id === ZOE2_PROJECT_ID ? ZOE2_AUDIO_FILE
      : project.id === LANGRESSIA_PROJECT_ID ? LANGRESSIA_AUDIO_FILE
      : project.id === RYU_PROJECT_ID ? RYU_AUDIO_FILE : undefined;
    if (localAudio && audio.originalAudioUrl === '/api/assets/' + localAudio) {
      const localFile = path.join(ASSETS_DIR, localAudio);
      if (fs.existsSync(localFile)) audio.originalAudioPath = localFile;
      if (audio.mix.originalGain > 0 && (!audio.originalAudioPath || !fs.existsSync(audio.originalAudioPath))) {
        throw new Error('未找到 ' + project.score.meta.title + ' 原曲，请检查 data/assets/' + localAudio);
      }
    }

    // Never let a stale client override the song's scene for export.
    const themeId = project.themeId;
    const theme = store.getTheme(themeId);
    if (!theme) throw new Error('Unknown render theme ' + themeId);
    const mode: RenderJobMode = input.mode || 'chorus_preview_10s';

    let width = 1920;
    let height = 1080;
    let fps = 60;
    let startSec = 0;
    let durationSec = getScoreDurationSec(project.score);

    if (mode === 'chorus_preview_10s') {
      width = 1920;
      height = 1080;
      fps = 30;
      const edition = theme.scene3d?.edition;
      const chorus = getScenePreviewRange(project.score, edition);
      startSec = input.startSec ?? chorus.startSec;
      durationSec = input.durationSec ?? chorus.durationSec;
    } else if (mode === 'full_4k60') {
      width = 3840;
      height = 2160;
      fps = 60;
      startSec = input.startSec ?? 0;
      durationSec = input.durationSec ?? durationSec;
    } else {
      // full_1080p60
      width = 1920;
      height = 1080;
      fps = 60;
      startSec = input.startSec ?? 0;
      durationSec = input.durationSec ?? durationSec;
    }

    durationSec = Math.max(1, durationSec);
    startSec = Math.max(0, startSec);
    const totalFrames = Math.max(1, Math.round(durationSec * fps));

    const now = new Date().toISOString();
    const id = `rnd-${nanoid(8)}`;
    const record: RenderJobRecord = {
      id,
      projectId: project.id,
      projectName: stageTitle(project, theme.name),
      themeId,
      mode,
      status: 'queued',
      progress: 0,
      renderedFrames: 0,
      totalFrames,
      fps,
      width,
      height,
      startSec,
      durationSec,
      etaSec: null,
      createdAt: now,
      updatedAt: now,
    };

    // The store returns deep copies. Do not reread mutable projects when a job reaches the front.
    const assets = this.bundleSignature();
    const created = store.createRenderJob(record);
    this.pendingInputs.set(created.id, { project, theme, assets });
    this.queue.push(created.id);
    this.broadcastJob(created);
    void this.processNext();
    return created;
  }

  cancelOrDelete(id: string): boolean {
    this.pendingInputs.delete(id);
    // Remove from pending queue
    this.queue = this.queue.filter((qid) => qid !== id);

    // Cancel if currently rendering
    if (this.activeCancel && this.activeCancel.jobId === id) {
      try {
        this.activeCancel.cancel();
      } catch {
        // ignore
      }
      const updated = store.updateRenderJob(id, {
        status: 'cancelled',
        etaSec: null,
        errorMessage: 'Cancelled by user',
      });
      if (updated) {
        this.broadcastJob(updated);
      }
      return true;
    }

    const deleted = store.deleteRenderJob(id);
    if (deleted) {
      this.broadcastJobsSnapshot();
    }
    return deleted;
  }

  private bundleSignature(): string {
    const tree = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((item): string[] => {
        const name = path.join(dir, item.name);
        if (item.isDirectory()) return tree(name);
        const stat = fs.statSync(name);
        return [name + ':' + stat.size + ':' + stat.mtimeMs];
      });
    return [
      ...tree(REMOTION_PUBLIC_DIR),
      ...tree(path.dirname(REMOTION_ENTRY)),
      ...tree(path.resolve(REMOTION_PUBLIC_DIR, '../../shared/src')),
    ].join('|');
  }

  private async ensureBundle(signature: string): Promise<string> {
    if (
      this.cachedBundleUrl &&
      this.bundleVersion === signature &&
      fs.existsSync(this.cachedBundleUrl)
    ) {
      return this.cachedBundleUrl;
    }
    if (!fs.existsSync(REMOTION_ENTRY)) {
      throw new Error(`Remotion entry file not found at ${REMOTION_ENTRY}`);
    }
    const serveUrl = await bundle({
      entryPoint: REMOTION_ENTRY,
      publicDir: REMOTION_PUBLIC_DIR,
      webpackOverride: (config) => ({
        ...config,
        resolve: {
          ...config.resolve,
          extensionAlias: {
            ...config.resolve?.extensionAlias,
            '.js': ['.ts', '.tsx', '.js'],
          },
        },
      }),
    });
    if (this.bundleSignature() !== signature) throw new Error('渲染资源已更改，请重新提交');
    this.bundleVersion = signature;
    this.cachedBundleUrl = serveUrl;
    return serveUrl;
  }

  private resolveThemeUrls(theme: ThemePackageJSON): ThemePackageJSON {
    const copy = JSON.parse(JSON.stringify(theme)) as ThemePackageJSON;
    const absolutize = (u?: string) => {
      if (!u) return u;
      if (u.startsWith('/api/')) return `${SERVER_PUBLIC_URL}${u}`;
      return u;
    };
    copy.backdrop.farLayerUrl = absolutize(copy.backdrop.farLayerUrl);
    copy.backdrop.midLayerUrl = absolutize(copy.backdrop.midLayerUrl);
    copy.backdrop.videoLoopUrl = absolutize(copy.backdrop.videoLoopUrl);
    if (copy.scene3d) {
      copy.scene3d.arenaModelUrl =
        absolutize(copy.scene3d.arenaModelUrl) || copy.scene3d.arenaModelUrl;
      copy.scene3d.lightmapUrl = absolutize(copy.scene3d.lightmapUrl);
      copy.scene3d.noteModelUrl = absolutize(copy.scene3d.noteModelUrl);
    }
    return copy;
  }

  private resolveScoreForRender(score: DrumScoreJSON): DrumScoreJSON {
    const copy = JSON.parse(JSON.stringify(score)) as DrumScoreJSON;
    // We mux audio deterministically with ffmpeg (original + synth drum WAV mix),
    // so strip originalAudioUrl during headless video frame rendering to avoid duplicate audio.
    copy.audio.originalAudioUrl = undefined;
    return copy;
  }

  private async processNext(): Promise<void> {
    if (this.isProcessing) return;
    const jobId = this.queue.shift();
    if (!jobId) return;

    this.isProcessing = true;
    const startWallMs = Date.now();
    let silentVideoPath: string | null = null;
    let synthWavPath: string | null = null;

    try {
      const job = store.getRenderJob(jobId);
      if (!job || job.status === 'cancelled') {
        return;
      }

      const snapshot = this.pendingInputs.get(jobId);
      if (!snapshot) throw new Error('Missing render snapshot');
      const { project, assets } = snapshot;
      if (this.bundleSignature() !== assets) throw new Error('排队期间渲染资源已更新，请重新提交');
      const theme = this.resolveThemeUrls(snapshot.theme);

      // 1. Bundling
      const bundlingJob = store.updateRenderJob(jobId, { status: 'bundling', progress: 2 });
      if (bundlingJob) this.broadcastJob(bundlingJob);

      const serveUrl = await this.ensureBundle(assets);

      // Re-check cancellation
      if (!this.pendingInputs.has(jobId) || store.getRenderJob(jobId)?.status === 'cancelled')
        return;

      const inputProps: DrumCompositionProps = {
        score: this.resolveScoreForRender(project.score),
        theme,
        showSceneName: !!project.originalThemeId,
        qualityMode: job.mode === 'chorus_preview_10s' ? 'preview' : 'production',
        clipStartSec: job.startSec,
        renderScale: job.mode === 'full_4k60' ? 2 : 1,
      };

      const composition = await selectComposition({
        serveUrl,
        id: KODO_COMPOSITION_ID,
        inputProps: inputProps as unknown as Record<string, unknown>,
        chromiumOptions: {
          gl: 'angle',
        },
      });

      if (!this.pendingInputs.has(jobId)) return;
      // Override FPS & duration to match job mode cleanly
      const targetFrames = Math.max(1, Math.round(job.durationSec * job.fps));
      const scale = job.mode === 'full_4k60' ? 2 : 1;

      const resolvedComposition = {
        ...composition,
        fps: job.fps,
        durationInFrames: targetFrames,
      };

      const renderingJob = store.updateRenderJob(jobId, {
        status: 'rendering',
        totalFrames: targetFrames,
        progress: 5,
      });
      if (renderingJob) this.broadcastJob(renderingJob);

      const { cancelSignal, cancel } = makeCancelSignal();
      this.activeCancel = { jobId, cancel };

      silentVideoPath = path.join(TEMP_DIR, `${jobId}-video.mp4`);
      const finalOutputPath = path.join(RENDERS_DIR, `${jobId}.mp4`);

      let lastBroadcastMs = 0;

      await renderMedia({
        composition: resolvedComposition,
        serveUrl,
        codec: 'h264',
        outputLocation: silentVideoPath,
        inputProps: inputProps as unknown as Record<string, unknown>,
        scale,
        concurrency: scale === 2 ? 1 : 2,
        timeoutInMilliseconds: 90000,
        onBrowserLog: (log) => {
          if (log.text.includes('[Kodo]') || log.type === 'error')
            console.log(log.text.slice(0, 800));
        },
        crf: job.mode === 'chorus_preview_10s' ? 21 : 17,
        pixelFormat: 'yuv420p',
        muted: true,
        overwrite: true,
        cancelSignal,
        chromiumOptions: {
          gl: 'angle',
        },
        onProgress: (p) => {
          if (!this.pendingInputs.has(jobId)) return;
          const nowMs = Date.now();
          if (nowMs - lastBroadcastMs < 250 && p.progress < 1) return;
          lastBroadcastMs = nowMs;

          const overallPct = Math.min(92, Math.round(5 + p.progress * 87));
          const elapsedSec = Math.max(0.1, (nowMs - startWallMs) / 1000);
          const estRemaining =
            p.renderEstimatedTime > 0
              ? Math.round(p.renderEstimatedTime / 1000)
              : p.progress > 0.02
                ? Math.round((elapsedSec / p.progress) * (1 - p.progress))
                : null;

          const updated = store.updateRenderJob(
            jobId,
            {
              status: 'rendering',
              progress: overallPct,
              renderedFrames: p.renderedFrames,
              totalFrames: targetFrames,
              etaSec: estRemaining,
            },
            false
          );
          if (updated) this.broadcastJob(updated);
        },
      });

      this.activeCancel = null;
      if (!this.pendingInputs.has(jobId) || store.getRenderJob(jobId)?.status === 'cancelled')
        return;

      // 2. Synthesize Drum WAV + Mux Audio via ffmpeg
      const muxingJob = store.updateRenderJob(jobId, {
        status: 'muxing',
        progress: 94,
        etaSec: 2,
      });
      if (muxingJob) this.broadcastJob(muxingJob);

      const origAudioPath = project.score.audio.originalAudioPath;
      const hasOrigFile = Boolean(origAudioPath && fs.existsSync(origAudioPath));
      const origGain = hasOrigFile ? project.score.audio.mix.originalGain : 0;
      // A metronome exercise intentionally allows click-only or silent practice.
      const synthGain =
        !hasOrigFile && !project.score.audio.metronomeExercise && (project.score.audio.mix.synthDrumGain ?? 0) <= 0.01
          ? 0.95
          : (project.score.audio.mix.synthDrumGain ?? 0.95);
      const clickGain = project.score.audio.mix.clickGain ?? 0;

      if (synthGain > 0.01 || clickGain > 0.01) {
        synthWavPath = path.join(TEMP_DIR, `${jobId}-drums.wav`);
        renderDrumScoreToWav(project.score, synthWavPath, {
          startSec: job.startSec,
          durationSec: job.durationSec,
          synthGain,
          clickGain,
        });
      }

      await muxAudioIntoVideo({
        videoPath: silentVideoPath,
        outputPath: finalOutputPath,
        originalAudioPath: hasOrigFile ? origAudioPath : undefined,
        synthWavPath: synthWavPath ?? undefined,
        startSec: job.startSec,
        durationSec: job.durationSec,
        originalGain: origGain,
        synthGain: Math.max(synthGain, clickGain),
      });

      const completed = store.updateRenderJob(jobId, {
        status: 'completed',
        progress: 100,
        renderedFrames: targetFrames,
        etaSec: 0,
        outputPath: finalOutputPath,
        outputUrl: `/api/renders/${jobId}/file`,
      });
      if (completed) this.broadcastJob(completed);
    } catch (err) {
      const current = store.getRenderJob(jobId);
      if (current && current.status !== 'cancelled') {
        const msg = err instanceof Error ? err.message : String(err);
        const failed = store.updateRenderJob(jobId, {
          status: 'failed',
          etaSec: null,
          errorMessage: msg.slice(0, 500),
        });
        if (failed) this.broadcastJob(failed);
      }
    } finally {
      this.activeCancel = null;
      this.pendingInputs.delete(jobId);
      // Clean up temp artifacts
      for (const tmp of [silentVideoPath, synthWavPath]) {
        if (tmp && fs.existsSync(tmp)) {
          try {
            fs.unlinkSync(tmp);
          } catch {
            // ignore
          }
        }
      }
      this.isProcessing = false;
      if (this.queue.length > 0) {
        void this.processNext();
      }
    }
  }
}

export const renderQueue = new RenderQueueService();
