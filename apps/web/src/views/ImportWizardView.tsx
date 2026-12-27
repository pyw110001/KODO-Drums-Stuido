import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Cpu,
  FileAudio,
  FileMusic,
  Music2,
  Sparkles,
  Upload,
} from 'lucide-react';
import { PRESET_THEMES, SUMMER_GYM, type ProjectRecord } from '@kodo/shared';
import { kodoApi } from '../lib/api';
import { themeName } from '../lib/scenePoster';
import {
  BorderGlow,
  ScrambleStatus,
  SpecularButton,
  SpotlightCard,
  Stepper,
} from '../components/ui';
import { cn } from '../lib/cn';
import { useI18n } from '../lib/i18n';

interface ImportWizardViewProps {
  onImported: (project: ProjectRecord, notice?: string) => void;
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
  const [themeId, setThemeId] = useState(SUMMER_GYM);

  const [logIndex, setLogIndex] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  const logs =
    mode === 'sheet'
      ? [
          'INITIALIZING KODO SHEET INGESTION PIPELINE...',
          'PREPROCESSING PDF WATERMARK & CROPPING APP SIDEBAR...',
          'SLICING HORIZONTAL 5-LINE PERCUSSION STAFF SYSTEMS...',
          'MAPPING DRUM NOTEHEADS -> CANONICAL 12-PIECE KIT...',
          'BUILDING 16TH-NOTE MEASURE GRID & SECTION ENERGY...',
        ]
      : [
          'CONNECTING LOCAL RTX 5080 CUDA AUDIO WORKER...',
          'DEMUCS V4 HTDEMUCS DRUM STEM SEPARATION (CUDA)...',
          'TRACKING TEMPO & MEASURE DOWNBEAT WARP MARKERS...',
          'MULTI-BAND TRANSIENT 5-PIECE DRUM CLASSIFICATION...',
          'QUANTIZING DRUM HITS -> KODO SCORE JSON...',
        ];

  useEffect(() => {
    if (!processing) return;
    const timer = window.setInterval(() => {
      setLogIndex((prev) => (prev < logs.length - 1 ? prev + 1 : prev));
    }, 850);
    return () => window.clearInterval(timer);
  }, [processing, logs.length]);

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

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) acceptPrimaryFile(file);
  };

  const startExtraction = async () => {
    setStep(2);
    setProcessing(true);
    setErrorMsg(null);
    setLogIndex(0);

    try {
      const fd = new FormData();
      if (primaryFile) fd.append('file', primaryFile);
      if (mode === 'sheet' && pairedAudioFile) {
        fd.append('audioFile', pairedAudioFile);
      }
      fd.append('title', title.trim() || primaryFile?.name.replace(/\.[^.]+$/, '') || '未命名鼓谱');
      fd.append('artist', artist.trim() || 'Unknown Artist');
      fd.append('animeOrGame', animeOrGame.trim() || '原创动漫主题');
      fd.append('bpm', String(bpm));
      fd.append('themeId', themeId);

      const minDelay = new Promise((r) => setTimeout(r, 1500));
      const [res] = await Promise.all([
        mode === 'sheet' ? kodoApi.importScore(fd) : kodoApi.importAudio(fd),
        minDelay,
      ]);

      setLogIndex(logs.length - 1);
      window.setTimeout(() => {
        setProcessing(false);
        onImported(res.project, res.notice);
      }, 480);
    } catch (err) {
      setProcessing(false);
      setErrorMsg(err instanceof Error ? err.message : tx('导入解析失败', 'Import extraction failed'));
    }
  };

  return (
    <div className="h-full overflow-y-auto px-8 py-7">
      <div className="mx-auto max-w-4xl space-y-8 pb-12">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[10px] font-mono-num uppercase tracking-[0.18em] text-[#8A8A96]">
              IMPORT &amp; AUDIO EXTRACTION WIZARD
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold text-[#F4F4F6]">
              {tx('导入鼓谱 / RTX 5080 音频提鼓', 'Import Drum Sheet / Audio Extraction')}
            </h1>
          </div>
          <SpecularButton variant="ghost" size="sm" icon={<ArrowLeft className="h-3.5 w-3.5" />} onClick={onCancel}>
            {tx('返回工作台', 'Back to Hub')}
          </SpecularButton>
        </div>

        {/* Stepper */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B0B10] px-6 py-4">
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
                      <Cpu className="h-3 w-3" /> RTX 5080 DEMUCS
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
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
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
                <div className="mt-4 space-y-1">
                  <div className="text-sm font-semibold text-white">{primaryFile.name}</div>
                  <div className="text-xs font-mono-num text-[#8A8A96]">
                    {(primaryFile.size / 1024 / 1024).toFixed(2)} MB · {tx('点击可替换文件', 'Click to replace file')}
                  </div>
                </div>
              ) : (
                <div className="mt-4 space-y-1.5">
                  <div className="text-sm font-medium text-[#F4F4F6]">
                    {mode === 'sheet'
                      ? tx('拖拽鼓谱文件 (PDF / PNG / MIDI / MusicXML)至此，或点击选择', 'Drop drum sheet (PDF / PNG / MIDI / MusicXML) here, or click to browse')
                      : tx('拖拽音频文件 (MP3 / WAV / FLAC)至此，或点击选择', 'Drop audio file (MP3 / WAV / FLAC / M4A) here, or click to browse')}
                  </div>
                  <div className="text-xs text-[#747482]">
                    {tx('也可跳过文件上传，直接创建空白或模板鼓谱进入编辑器', 'Or skip file upload to start with a blank/template score in the editor')}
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
          <div className="space-y-5 rounded-2xl border border-white/[0.08] bg-[#0B0B10] p-6">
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
                <span className="text-xs text-[#9A9AA8]">{tx('初始速度 (BPM)', 'Initial Tempo (BPM)')}</span>
                <input
                  type="number"
                  min={40}
                  max={260}
                  value={bpm}
                  onChange={(e) => setBpm(Number(e.target.value) || 120)}
                  className="w-full rounded-xl border border-white/[0.1] bg-[#060609] px-3.5 py-2.5 font-mono-num text-sm text-white focus:border-white/30 focus:outline-none"
                />
              </label>
              <label className="space-y-1.5 sm:col-span-2">
                <span className="text-xs text-[#9A9AA8]">{tx('演奏场景', 'Stage')}</span>
                <select
                  value={themeId}
                  onChange={e => setThemeId(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.1] bg-[#060609] px-3.5 py-2.5 text-sm text-white focus:border-white/30 focus:outline-none"
                >
                  {PRESET_THEMES.map(theme =>
                    <option key={theme.id} value={theme.id}>{themeName(theme, locale)}</option>
                  )}
                </select>
              </label>
            </div>

            {mode === 'sheet' && (
              <div className="rounded-xl border border-white/[0.08] bg-[#08080C] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/[0.05] text-[#B8B8C4]">
                      <Music2 className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-xs font-medium text-white">
                        {tx('配对原曲音频（可选 · MP3 / WAV）', 'Pair Original Audio (Optional · MP3 / WAV / M4A)')}
                      </div>
                      <div className="text-[11px] text-[#787886]">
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
                  <SpecularButton
                    variant="obsidian"
                    size="sm"
                    onClick={() => audioInputRef.current?.click()}
                  >
                    {pairedAudioFile ? tx('更换音频', 'Change Audio') : tx('选择原曲音频', 'Select Audio')}
                  </SpecularButton>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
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
                {tx('启动解析管线并进入编辑器', 'Run Pipeline & Open Editor')}
              </SpecularButton>
            </div>
          </div>
        )}

        {/* Step 2: ScrambleStatus Live Processing */}
        {step === 2 && (
          <BorderGlow active glowColor="var(--accent)">
            <div className="space-y-6 rounded-2xl bg-[#09090D] p-8">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span
                    className="h-2.5 w-2.5 rounded-full animate-kodo-pulse"
                    style={{ background: 'var(--accent)', boxShadow: '0 0 12px var(--accent)' }}
                  />
                  <span className="font-mono-num text-xs uppercase tracking-[0.18em] text-white">
                    {errorMsg ? 'PIPELINE INTERRUPTED' : 'EXECUTING EXTRACTION PIPELINE'}
                  </span>
                </div>
                <span className="font-mono-num text-xs text-[#8A8A96]">
                  STEP {Math.min(logIndex + 1, logs.length)} / {logs.length}
                </span>
              </div>

              <div className="space-y-2.5 rounded-xl border border-white/[0.07] bg-black/70 p-5 font-mono-num text-xs">
                {logs.slice(0, logIndex + 1).map((line, i) => (
                  <div key={line} className="flex items-center gap-3">
                    <span className="text-[#565664]">[{String(i + 1).padStart(2, '0')}]</span>
                    <ScrambleStatus
                      text={line}
                      active={i === logIndex && processing}
                      className={i === logIndex ? 'text-white' : 'text-[#8A8A96]'}
                    />
                  </div>
                ))}
              </div>

              {errorMsg && (
                <div className="flex items-center justify-between rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
                  <span>{errorMsg}</span>
                  <SpecularButton variant="obsidian" size="sm" onClick={() => setStep(1)}>
                    {tx('返回重试', 'Back & Retry')}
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
