import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clapperboard,
  Cpu,
  FileAudio,
  FileMusic,
  Loader2,
  Music2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { PRESET_THEMES, SUMMER_GYM, type ProjectRecord } from '@kodo/shared';
import { kodoApi } from '../lib/api';
import { sceneLabels, scenePoster, themeName } from '../lib/scenePoster';
import {
  BorderGlow,
  SpecularButton,
  SpotlightCard,
  Stepper,
} from '../components/ui';
import { cn } from '../lib/cn';
import { useI18n } from '../lib/i18n';

interface ImportWizardViewProps {
  onImported: (project: ProjectRecord, notice?: string, background?: boolean) => void;
  onCancel: () => void;
}

type SourceMode = 'sheet' | 'audio';

export const ImportWizardView: React.FC<ImportWizardViewProps> = ({
  onImported,
  onCancel,
}) => {
  const { locale, tx } = useI18n();
  const [step, setStep] = useState(0);
  const steps = [
    { id: 'source', title: tx('选择素材来源', 'Select Source'), subtitle: tx('鼓谱文件或纯音频', 'Drum sheet or audio') },
    { id: 'meta', title: tx('曲目与 IP 设定', 'Track & IP Setup'), subtitle: tx('BPM / 原曲伴奏挂载', 'BPM & audio pairing') },
    { id: 'process', title: tx('AI 提取与构谱', 'AI Extraction'), subtitle: tx('自动化解析管线', 'Automated pipeline') },
  ];
  const [mode, setMode] = useState<SourceMode>('sheet');
  const [primaryFile, setPrimaryFile] = useState<File | null>(null);
  const [pairedAudioFile, setPairedAudioFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [animeOrGame, setAnimeOrGame] = useState('');
  const [bpm, setBpm] = useState(140);
  const [bpmDraft, setBpmDraft] = useState('140');
  const [themeId, setThemeId] = useState(SUMMER_GYM);

  const [elapsed, setElapsed] = useState(0);
  const mounted = useRef(true);
  const attemptRef = useRef(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const wizardRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  React.useLayoutEffect(() => {
    if (wizardRef.current) wizardRef.current.scrollTop = 0;
  }, [step]);

  useEffect(() => {
    if (!processing) return;
    const started = performance.now();
    const timer = window.setInterval(
      () => setElapsed(Math.floor((performance.now() - started) / 1000)),
      1000
    );
    return () => window.clearInterval(timer);
  }, [processing]);

  const commitBpm = (raw: string): number => {
    const trimmed = raw.trim();
    const parsed = Number(trimmed);
    const next =
      trimmed !== '' && Number.isFinite(parsed)
        ? Math.max(40, Math.min(260, Math.round(parsed)))
        : bpm;
    setBpm(next);
    setBpmDraft(String(next));
    return next;
  };

  const acceptPrimaryFile = (file: File) => {
    setPrimaryFile(file);
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (['mp3', 'wav', 'flac', 'm4a', 'ogg'].includes(ext)) {
      setMode('audio');
    } else {
      setMode('sheet');
    }
    if (!title) {
      setTitle(file.name.replace(/\.[^.]+$/, ''));
    }
  };

  const removePrimaryFile = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    setPrimaryFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) acceptPrimaryFile(file);
  };

  const handleCancelProcessing = () => {
    attemptRef.current += 1;
    setProcessing(false);
    setErrorMsg(null);
    setStep(1);
  };

  const startExtraction = async () => {
    const committedBpm = commitBpm(bpmDraft);
    const attemptId = ++attemptRef.current;
    setStep(2);
    setProcessing(true);
    setErrorMsg(null);
    setElapsed(0);

    try {
      const fd = new FormData();
      if (primaryFile) fd.append('file', primaryFile);
      if (mode === 'sheet' && pairedAudioFile) {
        fd.append('audioFile', pairedAudioFile);
      }
      fd.append('title', title.trim() || primaryFile?.name.replace(/\.[^.]+$/, '') || '未命名鼓谱');
      fd.append('artist', artist.trim() || 'Unknown Artist');
      fd.append('animeOrGame', animeOrGame.trim() || '原创动漫主题');
      fd.append('bpm', String(committedBpm));
      fd.append('themeId', themeId);

      const res = await kodoApi.importSource(mode, fd);
      if (attemptRef.current !== attemptId) return;
      onImported(res.project, res.notice, !mounted.current);
    } catch (err) {
      if (!mounted.current || attemptRef.current !== attemptId) return;
      setProcessing(false);
      setErrorMsg(err instanceof Error ? err.message : tx('导入解析失败', 'Import extraction failed'));
    }
  };

  const processPhases = [
    { id: 'upload', label: tx('上传素材', 'Upload Source') },
    { id: 'extract', label: tx('解析鼓点', 'Parse Drum Beats') },
    { id: 'build', label: tx('生成工程', 'Build Project') },
  ];
  const activePhaseIndex = !primaryFile ? 2 : elapsed < 2 ? 0 : elapsed < 7 ? 1 : 2;

  return (
    <div ref={wizardRef} className="h-full overflow-y-auto px-3 py-4 sm:px-8 sm:py-7">
      <div className="mx-auto max-w-4xl space-y-4 pb-8 sm:space-y-8 sm:pb-12">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="hidden text-[10px] font-mono-num uppercase tracking-[0.18em] text-[#8A8A96] sm:block">
              IMPORT &amp; AUDIO EXTRACTION WIZARD
            </div>
            <h1 className="mt-1 font-display text-lg sm:text-2xl font-bold text-[#F4F4F6]">
              <span className="hidden sm:inline">{tx('导入鼓谱 / 音频提鼓', 'Import Drum Sheet / Audio Extraction')}</span>
              <span className="sm:hidden">{tx('导入鼓谱 / 音频', 'Import a track')}</span>
            </h1>
          </div>
          <SpecularButton variant="ghost" size="sm" className="shrink-0 whitespace-nowrap" icon={<ArrowLeft className="h-3.5 w-3.5" />} onClick={onCancel}>
            {tx('返回工作台', 'Back to Hub')}
          </SpecularButton>
        </div>

        {/* Stepper */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B0B10] px-3 py-3 sm:px-6 sm:py-4">
          <Stepper
            steps={steps}
            currentIndex={step}
            onStepClick={(idx) => {
              if (!processing) setStep(idx);
            }}
          />
        </div>

        {/* Step 0: Source Selection */}
        {step === 0 && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <BorderGlow active={mode === 'sheet'}>
                <SpotlightCard
                  onClick={() => setMode('sheet')}
                  className="cursor-pointer border-0 p-5"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] text-white">
                      <FileMusic className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                    </div>
                    <span className="rounded-full border border-white/[0.1] px-2 py-0.5 text-[10px] font-mono-num text-[#9A9AA8]">
                      SCORE INPUT
                    </span>
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-white">
                    {tx('导入鼓谱文件', 'Import Drum Score')}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#8A8A96]">
                    {tx(
                      '支持 PDF / PNG 扫描鼓谱（自动去水印与切行）、MIDI (.mid)、MusicXML (.xml/.mxl) 或 Guitar Pro。',
                      'Supports PDF / PNG scanned sheets (auto watermark cleanup), MIDI (.mid), MusicXML (.xml/.mxl), and Guitar Pro.'
                    )}
                  </p>
                </SpotlightCard>
              </BorderGlow>

              <BorderGlow active={mode === 'audio'}>
                <SpotlightCard
                  onClick={() => setMode('audio')}
                  className="cursor-pointer border-0 p-5"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] text-white">
                      <FileAudio className="h-5 w-5" style={{ color: 'var(--accent-secondary)' }} />
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] px-2 py-0.5 text-[10px] font-mono-num text-[#9A9AA8]">
                      <Cpu className="h-3 w-3" /> LOCAL DEMUCS
                    </span>
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-white">
                    {tx('无谱原曲音频提鼓', 'Extract Drums from Audio')}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#8A8A96]">
                    {tx(
                      '直接上传 MP3 / WAV / FLAC 原曲，本地 CUDA Demucs 自动分轨提取纯鼓声并识别五件套鼓点与节拍网格。',
                      'Upload MP3 / WAV / FLAC / M4A audio for local Demucs stem separation, 5-piece drum transcription, and beat tracking.'
                    )}
                  </p>
                </SpotlightCard>
              </BorderGlow>
            </div>

            {/* Dropzone */}
            <div
              role="button"
              tabIndex={0}
              aria-label={
                mode === 'sheet'
                  ? tx('选择鼓谱文件', 'Select drum score file')
                  : tx('选择音频文件', 'Select audio file')
              }
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={cn(
                'group relative flex min-h-[220px] cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed p-8 text-center transition-all duration-300',
                dragOver
                  ? 'border-white/50 bg-white/[0.06]'
                  : 'border-white/[0.14] bg-[#0A0A0F] hover:border-white/[0.28] hover:bg-[#0D0D14]'
              )}
            >
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept={
                  mode === 'sheet'
                    ? '.pdf,.png,.jpg,.jpeg,.mid,.midi,.xml,.musicxml,.mxl,.gp,.gp5,.gpx'
                    : '.mp3,.wav,.flac,.m4a,.ogg'
                }
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) acceptPrimaryFile(f);
                }}
              />

              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/[0.1] bg-[#12121A] shadow-xl transition-transform duration-300 group-hover:scale-105">
                <Upload className="h-6 w-6" style={{ color: 'var(--accent)' }} />
              </div>

              {primaryFile ? (
                <div className="mt-4 flex flex-col items-center gap-2">
                  <div className="text-sm font-semibold text-white">{primaryFile.name}</div>
                  <div className="text-xs font-mono-num text-[#8A8A96]">
                    {(primaryFile.size / 1024 / 1024).toFixed(2)} MB · {tx('点击可替换文件', 'Click to replace file')}
                  </div>
                  <button
                    type="button"
                    onClick={removePrimaryFile}
                    onKeyDown={(e) => e.stopPropagation()}
                    className="mt-1 inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-[#C8C8D4] transition-colors hover:border-red-400/40 hover:bg-red-500/15 hover:text-red-200 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                    {tx('移除文件', 'Remove')}
                  </button>
                </div>
              ) : (
                <div className="mt-4 space-y-1.5">
                  <div className="text-sm font-medium text-[#F4F4F6]">
                    {mode === 'sheet'
                      ? tx('拖拽鼓谱文件 (PDF / PNG / MIDI / MusicXML)至此，或点击选择', 'Drop drum sheet (PDF / PNG / MIDI / MusicXML) here, or click to browse')
                      : tx('拖拽音频文件 (MP3 / WAV / FLAC)至此，或点击选择', 'Drop audio file (MP3 / WAV / FLAC / M4A) here, or click to browse')}
                  </div>
                  <div className="text-xs text-[#747482]">
                    {tx('也可跳过上传，从模板创建鼓谱', 'Or skip the upload to start from a template')}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <SpecularButton
                variant="accent"
                size="md"
                onClick={() => setStep(1)}
                icon={<ArrowRight className="h-4 w-4" />}
              >
                {tx('下一步：填写曲目与 IP 信息', 'Next: Track & IP Metadata')}
              </SpecularButton>
            </div>
          </div>
        )}

        {/* Step 1: Metadata & IP */}
        {step === 1 && (
          <div className="space-y-5 rounded-2xl border border-white/[0.08] bg-[#0B0B10] p-3 sm:p-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="space-y-1.5">
                <span className="text-xs text-[#9A9AA8]">{tx('曲目标题 *', 'Track Title *')}</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={tx('例如：好想大声说爱你 / 红莲华', 'e.g. Kimi ga Suki da to Sakebitai / Gurenge')}
                  className="w-full rounded-xl border border-white/[0.1] bg-[#060609] px-3.5 py-2.5 text-sm text-white placeholder:text-[#525260] focus:border-white/30 focus:outline-none"
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-xs text-[#9A9AA8]">{tx('演唱 / 乐队', 'Artist / Band')}</span>
                <input
                  type="text"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  placeholder={tx('例如：BAAD / LiSA', 'e.g. BAAD / LiSA')}
                  className="w-full rounded-xl border border-white/[0.1] bg-[#060609] px-3.5 py-2.5 text-sm text-white placeholder:text-[#525260] focus:border-white/30 focus:outline-none"
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-xs text-[#9A9AA8] flex items-center gap-1.5">
                  <Sparkles className="h-3 w-3" style={{ color: 'var(--accent)' }} />
                  {tx('关联动漫 / 游戏 IP', 'Anime / Game IP')}
                </span>
                <input
                  type="text"
                  value={animeOrGame}
                  onChange={(e) => setAnimeOrGame(e.target.value)}
                  placeholder={tx('例如：灌篮高手 / 鬼灭之刃 / 赛博朋克边缘行者', 'e.g. Slam Dunk / Demon Slayer / Cyberpunk')}
                  className="w-full rounded-xl border border-white/[0.1] bg-[#060609] px-3.5 py-2.5 text-sm text-white placeholder:text-[#525260] focus:border-white/30 focus:outline-none"
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-xs text-[#9A9AA8]">{tx('初始速度 (BPM · 40–260)', 'Initial Tempo (BPM · 40–260)')}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={bpmDraft}
                  onChange={(e) => setBpmDraft(e.target.value)}
                  onBlur={() => commitBpm(bpmDraft)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitBpm(bpmDraft);
                    }
                  }}
                  className="w-full rounded-xl border border-white/[0.1] bg-[#060609] px-3.5 py-2.5 font-mono-num text-sm text-white focus:border-white/30 focus:outline-none"
                />
              </label>

              {/* Visual 3D Scene Thumbnail Grid */}
              <div className="space-y-2 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#9A9AA8]">{tx('演奏场景', 'Stage')}</span>
                  <span className="text-[11px] font-mono-num text-[#747482]">
                    {tx(`共 ${PRESET_THEMES.length} 个 3D 场景`, `${PRESET_THEMES.length} 3D scenes`)}
                  </span>
                </div>
                <div
                  role="radiogroup"
                  aria-label={tx('选择演奏场景', 'Choose 3D Stage')}
                  className="grid grid-cols-2 gap-2.5 sm:grid-cols-3"
                >
                  {PRESET_THEMES.map((theme) => {
                    const selected = theme.id === themeId;
                    const poster = scenePoster(theme);
                    const [series, place] = sceneLabels(theme, locale);
                    const accent = theme.palette.accentPrimary;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        title={themeName(theme, locale)}
                        onClick={() => setThemeId(theme.id)}
                        className={cn(
                          'group relative flex flex-col overflow-hidden rounded-xl border bg-[#07070B] text-left transition-all cursor-pointer',
                          selected
                            ? 'ring-1 ring-white/25'
                            : 'border-white/[0.09] hover:border-white/[0.24]'
                        )}
                        style={
                          selected
                            ? {
                                borderColor: accent,
                                boxShadow: `0 0 22px -8px ${accent}99`,
                              }
                            : undefined
                        }
                      >
                        <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#101016]">
                          {poster ? (
                            <img
                              src={poster}
                              alt=""
                              loading="lazy"
                              draggable={false}
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <span
                              className="flex h-full w-full items-center justify-center"
                              style={{ background: accent }}
                            >
                              <Clapperboard className="h-5 w-5 text-black/80" />
                            </span>
                          )}
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#07070B]/90 via-transparent to-black/20" />
                          {selected && (
                            <span
                              className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full text-black shadow-lg"
                              style={{ background: accent }}
                            >
                              <Check className="h-3 w-3 stroke-[2.8]" />
                            </span>
                          )}
                        </div>
                        <div className="px-2.5 py-2">
                          <div className="truncate text-[11px] font-semibold text-[#F4F4F6]">
                            {themeName(theme, locale)}
                          </div>
                          <div className="truncate text-[10px] text-[#8A8A96]">
                            {series} · {place}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {mode === 'sheet' && (
              <div className="rounded-xl border border-white/[0.08] bg-[#08080C] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/[0.05] text-[#B8B8C4]">
                      <Music2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white">
                        {tx('配对原曲音频（可选 · MP3 / WAV）', 'Pair Original Audio (Optional · MP3 / WAV / M4A)')}
                      </div>
                      <div className="truncate text-[11px] text-[#787886]">
                        {pairedAudioFile
                          ? `${tx('已挂载：', 'Attached: ')}${pairedAudioFile.name}`
                          : tx('无原曲时也会自动使用高质感内置鼓组合成器伴奏', 'Built-in drum synthesizer automatically provides playback if no audio is attached')}
                      </div>
                    </div>
                  </div>
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept=".mp3,.wav,.flac,.m4a,.ogg"
                    className="hidden"
                    onChange={(e) => setPairedAudioFile(e.target.files?.[0] ?? null)}
                  />
                  <div className="flex items-center gap-2">
                    {pairedAudioFile && (
                      <SpecularButton
                        variant="ghost"
                        size="sm"
                        icon={<X className="h-3 w-3" />}
                        onClick={() => {
                          setPairedAudioFile(null);
                          if (audioInputRef.current) audioInputRef.current.value = '';
                        }}
                      >
                        {tx('移除', 'Remove')}
                      </SpecularButton>
                    )}
                    <SpecularButton
                      variant="obsidian"
                      size="sm"
                      onClick={() => audioInputRef.current?.click()}
                    >
                      {pairedAudioFile ? tx('更换音频', 'Change Audio') : tx('选择原曲音频', 'Select Audio')}
                    </SpecularButton>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <SpecularButton
                variant="obsidian"
                size="md"
                icon={<ArrowLeft className="h-3.5 w-3.5" />}
                onClick={() => setStep(0)}
              >
                {tx('上一步', 'Back')}
              </SpecularButton>
              <SpecularButton
                variant="accent"
                size="md"
                onClick={startExtraction}
                icon={<Sparkles className="h-4 w-4" />}
              >
                {primaryFile
                  ? tx('解析并进入编辑器', 'Import & Open Editor')
                  : tx('从模板创建鼓谱', 'Create from Template')}
              </SpecularButton>
            </div>
          </div>
        )}

        {/* Step 2: Processing */}
        {step === 2 && (
          <BorderGlow active glowColor="var(--accent)">
            <div className="space-y-5 rounded-2xl bg-[#09090D] p-4 sm:p-8">
              <div role="status" className="flex items-center justify-between gap-3 text-sm text-white">
                {processing && (
                  <span className="size-4 shrink-0 animate-spin rounded-full border-2 border-white/20 border-t-[var(--accent)]" />
                )}
                <span className="flex-1 font-medium">
                  {errorMsg
                    ? tx('导入失败', 'Import failed')
                    : primaryFile
                      ? tx('正在导入素材', 'Importing source')
                      : tx('正在创建鼓谱', 'Creating score')}
                </span>
                <span className="font-mono-num text-xs text-[#B8B8C4]">{elapsed} s</span>
              </div>

              <div className="truncate text-xs text-[#B8B8C4]">{primaryFile?.name || title || tx('模板鼓谱', 'Template Score')}</div>

              {/* Subtle 3-Phase Indicator */}
              <div className="grid grid-cols-3 gap-2 rounded-xl border border-white/[0.07] bg-[#06060A] p-3">
                {processPhases.map((phase, idx) => {
                  const done = !errorMsg && idx < activePhaseIndex;
                  const active = processing && !errorMsg && idx === activePhaseIndex;
                  return (
                    <div
                      key={phase.id}
                      className={cn(
                        'flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs transition-colors',
                        active
                          ? 'bg-white/[0.06] text-white'
                          : done
                            ? 'text-emerald-400/90'
                            : 'text-[#6A6A78]'
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-mono-num',
                          done
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : active
                              ? 'bg-white/[0.1] text-white'
                              : 'border border-white/[0.12] text-[#6A6A78]'
                        )}
                      >
                        {done ? (
                          <Check className="h-2.5 w-2.5" />
                        ) : active ? (
                          <Loader2 className="h-2.5 w-2.5 animate-spin" style={{ color: 'var(--accent)' }} />
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <span className="truncate font-medium">{phase.label}</span>
                    </div>
                  );
                })}
              </div>

              {errorMsg ? (
                <div className="flex flex-wrap items-center justify-between gap-2 break-words rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
                  <span>{errorMsg}</span>
                  <SpecularButton variant="obsidian" size="sm" onClick={handleCancelProcessing}>
                    {tx('返回重试', 'Back & Retry')}
                  </SpecularButton>
                </div>
              ) : (
                <div className="flex justify-end">
                  <SpecularButton
                    variant="ghost"
                    size="sm"
                    icon={<ArrowLeft className="h-3.5 w-3.5" />}
                    onClick={handleCancelProcessing}
                  >
                    {tx('取消并返回', 'Cancel & Back')}
                  </SpecularButton>
                </div>
              )}
            </div>
          </BorderGlow>
        )}
      </div>
    </div>
  );
};
