import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Play,
  Square,
  X,
  XCircle,
} from 'lucide-react';
import { DMC_PROJECT_ID, RYU_PROJECT_ID, type RenderJobRecord } from '@kodo/shared';
import { RollingCounter, SpecularButton } from '../components/ui';
import { cn } from '../lib/cn';
import { useI18n } from '../lib/i18n';

interface RenderQueueDrawerProps {
  open: boolean;
  onClose: () => void;
  jobs: RenderJobRecord[];
  onCancelJob: (id: string) => void;
}

const MODE_LABELS: Record<RenderJobRecord['mode'], { zh: string; en: string }> = {
  chorus_preview_10s: { zh: '10 秒副歌预览', en: '10s Chorus Preview' },
  full_1080p60: { zh: '1080p · 60fps 全曲', en: '1080p · 60fps Full' },
  full_4k60: { zh: '4K UHD · 60fps 全曲', en: '4K UHD · 60fps Full' },
};

const STATUS_STYLE: Record<RenderJobRecord['status'], { zh: string; en: string; color: string }> = {
  queued: { zh: '排队中', en: 'Queued', color: 'text-[#9A9AA8]' },
  bundling: { zh: '打包引擎', en: 'Bundling', color: 'text-sky-400' },
  rendering: { zh: '渲染帧序列', en: 'Rendering', color: 'text-amber-300' },
  muxing: { zh: '混音封装 MP4', en: 'Muxing MP4', color: 'text-purple-300' },
  completed: { zh: '已完成', en: 'Completed', color: 'text-emerald-400' },
  failed: { zh: '失败', en: 'Failed', color: 'text-red-400' },
  cancelled: { zh: '已取消', en: 'Cancelled', color: 'text-[#686876]' },
};

export const RenderQueueDrawer: React.FC<RenderQueueDrawerProps> = ({
  open,
  onClose,
  jobs,
  onCancelJob,
}) => {
  const { locale, tx } = useI18n();
  const [previewJobId, setPreviewJobId] = useState<string | null>(null);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
      {/* Click outside to dismiss */}
      <div className="flex-1" onClick={onClose} />

      <aside role="dialog" aria-modal="true" aria-labelledby="queue-title" className="relative flex h-full w-full max-w-[440px] flex-col border-l border-white/[0.1] bg-[#0A0A0F] shadow-[-24px_0_80px_rgba(0,0,0,0.9)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Film className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            <div>
              <h2 id="queue-title" className="text-sm font-semibold text-white">
                {tx('后台渲染队列 · RENDER QUEUE', 'RENDER QUEUE')}
              </h2>
              <p className="text-[11px] font-mono-num text-[#7A7A86]">
                H.264 MP4 · AAC
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label={tx('关闭渲染队列', 'Close render queue')}
            autoFocus
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#8A8A96] hover:bg-white/[0.06] hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Job List */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {jobs.length === 0 ? (
            <div className="flex h-60 flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.09] bg-[#07070B] p-6 text-center">
              <Film className="h-7 w-7 text-[#4E4E5C]" />
              <div className="mt-3 text-xs font-medium text-[#B8B8C4]">
                {tx('暂无渲染任务', 'No Render Jobs Yet')}
              </div>
              <p className="mt-1 text-[11px] text-[#6E6E7C]">
                {tx(
                  '在 16:9 光轨舞台底部的悬浮 Dock 中点击「10秒高潮极速预览」或「导出 1080p60」即可发起后台渲染。',
                  'Click "10s Chorus Preview" or "Export 1080p60" in the bottom Stage Dock to start a background render.'
                )}
              </p>
            </div>
          ) : (
            jobs.map((job) => {
              const st = STATUS_STYLE[job.status];
              const active =
                job.status === 'queued' ||
                job.status === 'bundling' ||
                job.status === 'rendering' ||
                job.status === 'muxing';
              const videoUrl = job.outputUrl || `/api/renders/${encodeURIComponent(job.id)}/file`;
              const showingPreview = previewJobId === job.id;

              return (
                <div
                  key={job.id}
                  className="rounded-2xl border border-white/[0.09] bg-[#0D0D14] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-white">
                        {job.projectName}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-[10px] font-mono-num text-[#8A8A96]">
                        <span>{job.projectId === DMC_PROJECT_ID && job.mode === 'chorus_preview_10s'
                          ? tx('10 秒双踩预览', '10s Double Kick Preview')
                          : job.projectId === RYU_PROJECT_ID && job.mode === 'chorus_preview_10s'
                          ? tx('10 秒主旋律预览', '10s Main Theme Preview') : MODE_LABELS[job.mode][locale]}</span>
                        <span>·</span>
                        <span>
                          {job.width}×{job.height}@{job.fps}
                        </span>
                      </div>
                    </div>

                    <div className={cn('inline-flex items-center gap-1 text-[11px] font-medium', st.color)}>
                      {active && <Loader2 className="h-3 w-3 animate-spin" />}
                      {job.status === 'completed' && <CheckCircle2 className="h-3.5 w-3.5" />}
                      {job.status === 'failed' && <XCircle className="h-3.5 w-3.5" />}
                      <span>{locale === 'en' ? st.en : st.zh}</span>
                    </div>
                  </div>

                  {/* Progress & Telemetry */}
                  <div className="space-y-1.5">
                    <div className="flex items-end justify-between font-mono-num">
                      <RollingCounter
                        value={Math.round(job.progress)}
                        suffix="%"
                        className="text-lg font-bold text-white"
                      />
                      <div className="flex items-center gap-2.5 text-[10px] text-[#8A8A96]">
                        <span>
                          <RollingCounter value={job.renderedFrames} /> / {job.totalFrames} F
                        </span>
                        {job.etaSec !== null && active && (
                          <span>ETA {Math.max(1, Math.round(job.etaSec))}s</span>
                        )}
                      </div>
                    </div>

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(0, Math.min(100, job.progress))}%`,
                          background:
                            job.status === 'failed'
                              ? '#EF4444'
                              : 'linear-gradient(90deg, var(--accent), var(--accent-secondary))',
                        }}
                      />
                    </div>
                  </div>

                  {job.errorMessage && (
                    <div className="rounded-lg border border-red-500/25 bg-red-500/10 px-2.5 py-2 text-[11px] leading-relaxed text-red-300">
                      {job.errorMessage}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex items-center justify-between pt-1">
                    {active ? (
                      <SpecularButton
                        variant="ghost"
                        size="sm"
                        icon={<Square className="h-3 w-3" />}
                        onClick={() => onCancelJob(job.id)}
                      >
                        {tx('取消任务', 'Cancel')}
                      </SpecularButton>
                    ) : job.status === 'completed' ? (
                      <div className="flex items-center gap-2">
                        <SpecularButton
                          variant="obsidian"
                          size="sm"
                          icon={<Play className="h-3 w-3" />}
                          onClick={() => setPreviewJobId(showingPreview ? null : job.id)}
                        >
                          {showingPreview ? tx('收起预览', 'Hide Preview') : tx('在线播放', 'Preview')}
                        </SpecularButton>
                        <a
                          href={videoUrl}
                          download={`${job.projectName}-${job.mode}.mp4`}
                          className="inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-black"
                          style={{
                            background:
                              'linear-gradient(135deg, var(--accent), var(--accent-secondary))',
                          }}
                        >
                          <Download className="h-3.5 w-3.5" /> {tx('下载 MP4', 'Download MP4')}
                        </a>
                      </div>
                    ) : (
                      <span className="font-mono-num text-[10px] text-[#5C5C6A]">ID: {job.id}</span>
                    )}
                  </div>

                  {showingPreview && job.status === 'completed' && (
                    <video
                      src={videoUrl}
                      controls
                      autoPlay
                      className="mt-2 aspect-video w-full rounded-xl border border-white/[0.1] bg-black"
                    />
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};
