import React, { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, KeyRound, Save, Server, Sparkles, X } from 'lucide-react';
import type { AIProviderConfig } from '@kodo/shared';
import { kodoApi, type ServerHealth } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { SpecularButton } from '../components/ui';

interface AISettingsModalProps {
  open: boolean;
  onClose: () => void;
  health: ServerHealth;
  onSaved?: (config: AIProviderConfig) => void;
}

const PROVIDER_PRESETS: Record<
  AIProviderConfig['provider'],
  { label: string; defaultUrl: string; vision: string; director: string }
> = {
  'openai-compatible': {
    label: 'OpenAI 兼容接口 (DeepSeek / OpenRouter / OneAPI)',
    defaultUrl: 'https://api.openai.com/v1',
    vision: 'gpt-4o',
    director: 'gpt-4o-mini',
  },
  gemini: {
    label: 'Google Gemini API',
    defaultUrl: 'https://generativelanguage.googleapis.com/v1beta',
    vision: 'gemini-2.5-flash',
    director: 'gemini-2.5-flash',
  },
  claude: {
    label: 'Anthropic Claude API',
    defaultUrl: 'https://api.anthropic.com/v1',
    vision: 'claude-3-7-sonnet-latest',
    director: 'claude-3-7-sonnet-latest',
  },
  ollama: {
    label: '本地 Ollama (无需 API Key)',
    defaultUrl: 'http://127.0.0.1:11434',
    vision: 'qwen2.5vl:7b',
    director: 'qwen2.5:14b',
  },
};

export const AISettingsModal: React.FC<AISettingsModalProps> = ({
  open,
  onClose,
  health,
  onSaved,
}) => {
  const { tx } = useI18n();
  const [config, setConfig] = useState<AIProviderConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [failure, setFailure] = useState<'load' | 'save'>();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setFailure(undefined);
    kodoApi.getAISettings().then((cfg) => {
      if (active) setConfig(cfg);
    }).catch(() => {
      if (active) setFailure('load');
    });
    return () => {
      active = false;
    };
  }, [open, retry]);

  if (!open) return null;
  if (!config) return (
    <div role="dialog" aria-modal="true" aria-label={tx('引擎配置', 'Engine settings')}
      className="fixed inset-0 z-50 flex items-center justify-center gap-3 bg-black/80 p-4 text-sm">
      {failure === 'load' ? (
        <button type="button" className="hub-btn" onClick={() => setRetry(n => n + 1)}>
          {tx('配置读取失败，点击重试', 'Could not load settings. Retry')}
        </button>
      ) : <span role="status">{tx('正在读取配置…', 'Loading settings…')}</span>}
      <button autoFocus type="button" onClick={onClose}>{tx('关闭', 'Close')}</button>
    </div>
  );

  const update = <K extends keyof AIProviderConfig>(key: K, val: AIProviderConfig[K]) => {
    setConfig((prev) => (prev ? { ...prev, [key]: val } : prev));
    setSavedFlag(false);
  };

  const handleProviderChange = (provider: AIProviderConfig['provider']) => {
    const preset = PROVIDER_PRESETS[provider];
    setConfig((prev) =>
      prev
        ? {
            ...prev,
            provider,
            baseUrl: preset.defaultUrl,
            visionModel: preset.vision,
            directorModel: preset.director,
          }
        : prev
    );
    setSavedFlag(false);
  };

  const handleSave = async () => {
    setSaving(true);
    setFailure(undefined);
    setSavedFlag(false);
    try {
      const saved = await kodoApi.saveAISettings(config);
      setConfig(current => current === config ? saved : current);
      setSavedFlag(true);
      onSaved?.(saved);
    } catch {
      setFailure('save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="settings-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0B0B10] shadow-[0_32px_90px_-12px_rgba(0,0,0,0.95)]">
        {/* Top glowing line */}
        <div
          className="h-[2px] w-full"
          style={{
            background: 'linear-gradient(90deg, transparent, var(--accent), var(--accent-secondary), transparent)',
          }}
        />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            <div>
              <h2 id="settings-title" className="text-sm font-semibold text-white">
                {tx('AI 引擎与本地工作节点配置', 'AI Engine & Local Worker Settings')}
              </h2>
              <p className="text-[11px] text-[#8A8A96]">
                {tx(
                  '配置大模型 Vision 识谱、AI 主题导演与 RTX 5080 Python 提鼓服务',
                  'Configure LLM Vision OCR, AI Theme Director, and local Python audio extraction worker'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            autoFocus
            aria-label={tx('关闭引擎配置', 'Close engine settings')}
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#8A8A96] transition-colors hover:bg-white/[0.06] hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <div inert={saving} className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Live Health Bar */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#07070A] px-3.5 py-2.5 text-xs">
              <span className="flex items-center gap-2 text-[#9A9AA8]">
                <Server className="h-3.5 w-3.5" /> Node Render Server (:3080)
              </span>
              <span
                className={
                  health.ok && !health.offline
                    ? 'font-mono-num text-emerald-400'
                    : 'font-mono-num text-amber-400'
                }
              >
                {health.ok && !health.offline ? 'ONLINE' : 'OFFLINE DEMO'}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#07070A] px-3.5 py-2.5 text-xs">
              <span className="flex items-center gap-2 text-[#9A9AA8]">
                <Cpu className="h-3.5 w-3.5" /> Python Audio Worker (:3081)
              </span>
              <span
                className={
                  health.audioWorker?.ok
                    ? 'font-mono-num text-emerald-400'
                    : 'font-mono-num text-[#747482]'
                }
              >
                {health.audioWorker?.ok
                  ? health.audioWorker.cuda
                    ? 'CUDA READY'
                    : 'CPU READY'
                  : 'STANDBY'}
              </span>
            </div>
          </div>

          {/* LLM Provider Section */}
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#B8B8C4]">
              <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              LLM / VISION PROVIDER
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(Object.keys(PROVIDER_PRESETS) as AIProviderConfig['provider'][]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handleProviderChange(p)}
                  className={`rounded-xl border px-3 py-2 text-xs font-medium transition-all cursor-pointer ${
                    config.provider === p
                      ? 'border-white/30 bg-white/[0.09] text-white'
                      : 'border-white/[0.07] bg-[#08080C] text-[#8A8A96] hover:text-white'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[#8A8A96]">Endpoint Base URL</span>
                <input
                  type="text"
                  value={config.baseUrl}
                  onChange={(e) => update('baseUrl', e.target.value)}
                  className="w-full rounded-xl border border-white/[0.1] bg-[#060609] px-3 py-2 font-mono-num text-xs text-white focus:border-white/30 focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#8A8A96]">
                  {tx('API Key（留空仍可用内置程序化主题）', 'API Key (optional — built-in procedural themes work offline)')}
                </span>
                <input
                  type="password"
                  value={config.apiKey}
                  onChange={(e) => update('apiKey', e.target.value)}
                  placeholder="sk-..."
                  className="w-full rounded-xl border border-white/[0.1] bg-[#060609] px-3 py-2 font-mono-num text-xs text-white placeholder:text-[#4E4E5C] focus:border-white/30 focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#8A8A96]">{tx('Vision 识谱模型', 'Vision OCR Model')}</span>
                <input
                  type="text"
                  value={config.visionModel}
                  onChange={(e) => update('visionModel', e.target.value)}
                  className="w-full rounded-xl border border-white/[0.1] bg-[#060609] px-3 py-2 font-mono-num text-xs text-white focus:border-white/30 focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#8A8A96]">{tx('AI 主题导演模型', 'AI Theme Director Model')}</span>
                <input
                  type="text"
                  value={config.directorModel}
                  onChange={(e) => update('directorModel', e.target.value)}
                  className="w-full rounded-xl border border-white/[0.1] bg-[#060609] px-3 py-2 font-mono-num text-xs text-white focus:border-white/30 focus:outline-none"
                />
              </label>
            </div>
          </div>

          {/* Image Generator Section */}
          <div className="space-y-3 border-t border-white/[0.07] pt-5">
            <div className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#B8B8C4]">
              BACKDROP IMAGE GENERATOR
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[#8A8A96]">{tx('生图引擎', 'Image Provider')}</span>
                <select
                  value={config.imageProvider}
                  onChange={(e) =>
                    update('imageProvider', e.target.value as AIProviderConfig['imageProvider'])
                  }
                  className="w-full rounded-xl border border-white/[0.1] bg-[#060609] px-3 py-2 text-xs text-white focus:border-white/30 focus:outline-none"
                >
                  <option value="none">
                    {tx('none（使用高燃程序化 16:9 背景 / 手动上传）', 'none (use 3D scene / manual upload)')}
                  </option>
                  <option value="openai-compatible">openai-compatible</option>
                  <option value="gemini">gemini</option>
                  <option value="comfyui">{tx('comfyui (本地)', 'comfyui (local)')}</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-[#8A8A96]">{tx('生图模型 / Endpoint', 'Image Model / Endpoint')}</span>
                <input
                  type="text"
                  value={config.imageModel}
                  onChange={(e) => update('imageModel', e.target.value)}
                  placeholder="dall-e-3 / flux-pro"
                  className="w-full rounded-xl border border-white/[0.1] bg-[#060609] px-3 py-2 font-mono-num text-xs text-white focus:border-white/30 focus:outline-none"
                />
              </label>
            </div>
          </div>

          {/* Audio Worker Section */}
          <div className="space-y-3 border-t border-white/[0.07] pt-5">
            <div className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#B8B8C4]">
              LOCAL RTX 5080 PYTHON AUDIO WORKER
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[#8A8A96]">Audio Worker URL</span>
                <input
                  type="text"
                  value={config.audioWorkerUrl}
                  onChange={(e) => update('audioWorkerUrl', e.target.value)}
                  className="w-full rounded-xl border border-white/[0.1] bg-[#060609] px-3 py-2 font-mono-num text-xs text-white focus:border-white/30 focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#8A8A96]">{tx('提鼓模式', 'Drum Transcription Mode')}</span>
                <select
                  value={config.drumTranscriberMode}
                  onChange={(e) =>
                    update(
                      'drumTranscriberMode',
                      e.target.value as AIProviderConfig['drumTranscriberMode']
                    )
                  }
                  className="w-full rounded-xl border border-white/[0.1] bg-[#060609] px-3 py-2 text-xs text-white focus:border-white/30 focus:outline-none"
                >
                  <option value="local_demucs_adt">
                    {tx('本地 RTX 5080 Demucs + 5件套 ADT', 'Local CUDA Demucs + 5-Piece ADT')}
                  </option>
                  <option value="external_api">
                    {tx('外部商业 API (Klangio / Moises)', 'External Commercial API (Klangio / Moises)')}
                  </option>
                </select>
              </label>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#08080C] px-6 py-3.5">
          <div className="flex items-center gap-2 text-xs">
            {failure === 'save' && <span role="alert" className="text-amber-200">
              {tx('保存失败，已保留输入。', 'Save failed. Your input is still here.')}
            </span>}
            {savedFlag && (
              <span className="inline-flex items-center gap-1.5 text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" /> {tx('已保存配置', 'Settings Saved')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <SpecularButton variant="ghost" size="sm" onClick={onClose}>
              {tx('关闭', 'Close')}
            </SpecularButton>
            <SpecularButton
              variant="accent"
              size="sm"
              disabled={saving}
              icon={<Save className="h-3.5 w-3.5" />}
              onClick={handleSave}
            >
              {saving ? tx('保存中...', 'Saving...') : tx('保存配置', 'Save Settings')}
            </SpecularButton>
          </div>
        </div>
      </div>
    </div>
  );
};
