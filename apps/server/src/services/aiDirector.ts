import { nanoid } from 'nanoid';
import {
  PRESET_THEMES,
  type AIProviderConfig,
  type DrumMotifGroup,
  type HitVfxType,
  type PieceMotifSpec,
  type RailTrailStyle,
  type ThemePackageJSON,
} from '@kodo/shared';

export interface VisionImageInput {
  mimeType: string;
  base64: string;
}

export interface CompletionOptions {
  systemPrompt: string;
  userPrompt: string;
  model?: string;
  jsonMode?: boolean;
  images?: VisionImageInput[];
  timeoutMs?: number;
}

export function isLLMConfigured(config: AIProviderConfig): boolean {
  if (config.provider === 'ollama') {
    return Boolean(config.baseUrl?.trim());
  }
  return Boolean(config.apiKey?.trim());
}

export async function callAICompletion(
  config: AIProviderConfig,
  opts: CompletionOptions
): Promise<string> {
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (config.provider === 'gemini') {
      return await callGemini(config, opts, controller.signal);
    }
    if (config.provider === 'claude') {
      return await callClaude(config, opts, controller.signal);
    }
    if (config.provider === 'ollama') {
      return await callOllama(config, opts, controller.signal);
    }
    return await callOpenAICompatible(config, opts, controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenAICompatible(
  config: AIProviderConfig,
  opts: CompletionOptions,
  signal: AbortSignal
): Promise<string> {
  const baseUrl = (config.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = opts.model || config.directorModel || 'gpt-4o-mini';

  const userContent: unknown =
    opts.images && opts.images.length > 0
      ? [
          { type: 'text', text: opts.userPrompt },
          ...opts.images.map((img) => ({
            type: 'image_url',
            image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
          })),
        ]
      : opts.userPrompt;

  const body: Record<string, unknown> = {
    model,
    temperature: 0.7,
    messages: [
      { role: 'system', content: opts.systemPrompt },
      { role: 'user', content: userContent },
    ],
  };
  if (opts.jsonMode) {
    body.response_format = { type: 'json_object' };
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OpenAI-compatible API error ${res.status}: ${errText.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('Empty completion response from OpenAI-compatible provider');
  return content;
}

async function callGemini(
  config: AIProviderConfig,
  opts: CompletionOptions,
  signal: AbortSignal
): Promise<string> {
  const baseUrl = (
    config.baseUrl || 'https://generativelanguage.googleapis.com/v1beta'
  ).replace(/\/+$/, '');
  const model = opts.model || config.directorModel || 'gemini-2.5-flash';

  const parts: unknown[] = [{ text: opts.userPrompt }];
  if (opts.images && opts.images.length > 0) {
    for (const img of opts.images) {
      parts.push({
        inline_data: {
          mime_type: img.mimeType,
          data: img.base64,
        },
      });
    }
  }

  const payload: Record<string, unknown> = {
    system_instruction: { parts: [{ text: opts.systemPrompt }] },
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.7,
      ...(opts.jsonMode ? { responseMimeType: 'application/json' } : {}),
    },
  };

  const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API error ${res.status}: ${errText.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!text) throw new Error('Empty completion response from Gemini');
  return text;
}

async function callClaude(
  config: AIProviderConfig,
  opts: CompletionOptions,
  signal: AbortSignal
): Promise<string> {
  const baseUrl = (config.baseUrl || 'https://api.anthropic.com/v1').replace(/\/+$/, '');
  const model = opts.model || config.directorModel || 'claude-3-5-sonnet-latest';

  const contentBlocks: unknown[] = [];
  if (opts.images && opts.images.length > 0) {
    for (const img of opts.images) {
      contentBlocks.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: img.mimeType,
          data: img.base64,
        },
      });
    }
  }
  contentBlocks.push({ type: 'text', text: opts.userPrompt });

  const res = await fetch(`${baseUrl}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      system: opts.systemPrompt,
      messages: [{ role: 'user', content: contentBlocks }],
    }),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Claude API error ${res.status}: ${errText.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const text = data.content?.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('') ?? '';
  if (!text) throw new Error('Empty completion response from Claude');
  return text;
}

async function callOllama(
  config: AIProviderConfig,
  opts: CompletionOptions,
  signal: AbortSignal
): Promise<string> {
  const baseUrl = (config.baseUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const model = opts.model || config.directorModel || 'llama3.2';

  const message: Record<string, unknown> = {
    role: 'user',
    content: opts.userPrompt,
  };
  if (opts.images && opts.images.length > 0) {
    message.images = opts.images.map((i) => i.base64);
  }

  const res = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      format: opts.jsonMode ? 'json' : undefined,
      messages: [{ role: 'system', content: opts.systemPrompt }, message],
    }),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Ollama API error ${res.status}: ${errText.slice(0, 240)}`);
  }

  const data = (await res.json()) as { message?: { content?: string } };
  const text = data.message?.content ?? '';
  if (!text) throw new Error('Empty completion response from Ollama');
  return text;
}

export function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('No JSON object found in AI response');
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
}

const VALID_VFX: HitVfxType[] = [
  'shockwave_ring',
  'spark_burst',
  'slash_streak',
  'flare_bloom',
  'ember_nova',
];
const VALID_TRAILS: RailTrailStyle[] = [
  'neon_laser',
  'flame_ribbon',
  'ink_brush',
  'electric_arc',
];
const VALID_AMBIENT = ['embers', 'cyber_rain', 'petals', 'starlight'] as const;
const VALID_BADGES = ['jersey_tag', 'cyber_frame', 'ink_seal', 'minimal_pill'] as const;
const VALID_PRESETS = ['shohoku_sunset', 'hinokami_eclipse', 'nightcity_grid', 'custom'] as const;
const MOTIF_GROUPS: DrumMotifGroup[] = ['kick', 'snare', 'hihat', 'crash', 'ride', 'toms'];

function isValidSvgPath(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const s = val.trim();
  return s.length >= 6 && s.length <= 1200 && /^[Mm]\s*-?\d/.test(s);
}

function isColor(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  return /^(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\))$/.test(val.trim());
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeThemePackage(
  raw: Record<string, unknown>,
  fallback: ThemePackageJSON,
  animeOrGame: string
): ThemePackageJSON {
  const palRaw = (raw.palette ?? {}) as Record<string, unknown>;
  const bdRaw = (raw.backdrop ?? {}) as Record<string, unknown>;
  const railsRaw = (raw.rails ?? {}) as Record<string, unknown>;
  const camRaw = (raw.camera ?? {}) as Record<string, unknown>;
  const partRaw = (raw.particles ?? {}) as Record<string, unknown>;
  const hudRaw = (raw.hud ?? {}) as Record<string, unknown>;
  const motifsRaw = (raw.pieceMotifs ?? {}) as Record<string, Record<string, unknown>>;

  const pieceMotifs = {} as Record<DrumMotifGroup, PieceMotifSpec>;
  for (const grp of MOTIF_GROUPS) {
    const fb = fallback.pieceMotifs[grp];
    const m = motifsRaw[grp] ?? {};
    pieceMotifs[grp] = {
      label: typeof m.label === 'string' && m.label.trim() ? m.label.trim().slice(0, 28) : fb.label,
      flyingSvgPath: isValidSvgPath(m.flyingSvgPath) ? m.flyingSvgPath.trim() : fb.flyingSvgPath,
      accentSvgPath: isValidSvgPath(m.accentSvgPath) ? m.accentSvgPath.trim() : fb.accentSvgPath,
      primaryColor: isColor(m.primaryColor) ? m.primaryColor.trim() : fb.primaryColor,
      glowColor: isColor(m.glowColor) ? m.glowColor.trim() : fb.glowColor,
      hitVfx: VALID_VFX.includes(m.hitVfx as HitVfxType) ? (m.hitVfx as HitVfxType) : fb.hitVfx,
      hitScale: clampNum(m.hitScale, 0.5, 2.5, fb.hitScale),
      cameraImpulse: clampNum(m.cameraImpulse, 0, 1, fb.cameraImpulse),
      rotationSpeed: clampNum(m.rotationSpeed, -360, 360, fb.rotationSpeed),
    };
  }

  const tags = Array.isArray(raw.tags)
    ? raw.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 6)
    : fallback.tags;

  return {
    id: `theme-${nanoid(8)}`,
    name:
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 48)
        : fallback.name,
    sourceIp:
      typeof raw.sourceIp === 'string' && raw.sourceIp.trim()
        ? raw.sourceIp.trim().slice(0, 48)
        : animeOrGame || fallback.sourceIp,
    description:
      typeof raw.description === 'string' && raw.description.trim()
        ? raw.description.trim().slice(0, 180)
        : fallback.description,
    tags: tags.length > 0 ? tags : fallback.tags,
    palette: {
      bgBase: isColor(palRaw.bgBase) ? palRaw.bgBase.trim() : fallback.palette.bgBase,
      bgGradientTop: isColor(palRaw.bgGradientTop)
        ? palRaw.bgGradientTop.trim()
        : fallback.palette.bgGradientTop,
      bgGradientBottom: isColor(palRaw.bgGradientBottom)
        ? palRaw.bgGradientBottom.trim()
        : fallback.palette.bgGradientBottom,
      railCore: isColor(palRaw.railCore) ? palRaw.railCore.trim() : fallback.palette.railCore,
      railGlow: isColor(palRaw.railGlow) ? palRaw.railGlow.trim() : fallback.palette.railGlow,
      staffInk: isColor(palRaw.staffInk) ? palRaw.staffInk.trim() : fallback.palette.staffInk,
      staffBackdrop: isColor(palRaw.staffBackdrop)
        ? palRaw.staffBackdrop.trim()
        : fallback.palette.staffBackdrop,
      playheadLaser: isColor(palRaw.playheadLaser)
        ? palRaw.playheadLaser.trim()
        : fallback.palette.playheadLaser,
      accentPrimary: isColor(palRaw.accentPrimary)
        ? palRaw.accentPrimary.trim()
        : fallback.palette.accentPrimary,
      accentSecondary: isColor(palRaw.accentSecondary)
        ? palRaw.accentSecondary.trim()
        : fallback.palette.accentSecondary,
    },
    backdrop: {
      type: 'shader_procedural',
      scenePreset: VALID_PRESETS.includes(bdRaw.scenePreset as (typeof VALID_PRESETS)[number])
        ? (bdRaw.scenePreset as ThemePackageJSON['backdrop']['scenePreset'])
        : fallback.backdrop.scenePreset,
      colorGradeFilter:
        typeof bdRaw.colorGradeFilter === 'string' && bdRaw.colorGradeFilter.length < 80
          ? bdRaw.colorGradeFilter
          : fallback.backdrop.colorGradeFilter,
      horizonGlowOpacity: clampNum(
        bdRaw.horizonGlowOpacity,
        0.2,
        1,
        fallback.backdrop.horizonGlowOpacity
      ),
    },
    rails: {
      waveAmplitudePx: clampNum(railsRaw.waveAmplitudePx, 8, 60, fallback.rails.waveAmplitudePx),
      waveFrequency: clampNum(railsRaw.waveFrequency, 0.004, 0.02, fallback.rails.waveFrequency),
      glowBlurPx: clampNum(railsRaw.glowBlurPx, 6, 36, fallback.rails.glowBlurPx),
      trailStyle: VALID_TRAILS.includes(railsRaw.trailStyle as RailTrailStyle)
        ? (railsRaw.trailStyle as RailTrailStyle)
        : fallback.rails.trailStyle,
      tiltAngleDeg: clampNum(railsRaw.tiltAngleDeg, -12, 12, fallback.rails.tiltAngleDeg),
      lookAheadBeats: clampNum(railsRaw.lookAheadBeats, 4, 12, fallback.rails.lookAheadBeats),
      lookBehindBeats: clampNum(railsRaw.lookBehindBeats, 2, 8, fallback.rails.lookBehindBeats),
    },
    camera: {
      baseDriftIntensity: clampNum(
        camRaw.baseDriftIntensity,
        0.1,
        1.5,
        fallback.camera.baseDriftIntensity
      ),
      kickZoomPunch: clampNum(camRaw.kickZoomPunch, 0.01, 0.12, fallback.camera.kickZoomPunch),
      crashShakePx: clampNum(camRaw.crashShakePx, 2, 32, fallback.camera.crashShakePx),
      chorusIntensityMultiplier: clampNum(
        camRaw.chorusIntensityMultiplier,
        1.0,
        2.2,
        fallback.camera.chorusIntensityMultiplier
      ),
      speedLinesOnChorus:
        typeof camRaw.speedLinesOnChorus === 'boolean'
          ? camRaw.speedLinesOnChorus
          : fallback.camera.speedLinesOnChorus,
    },
    particles: {
      density: clampNum(partRaw.density, 0.2, 2.0, fallback.particles.density),
      ambientStyle: VALID_AMBIENT.includes(partRaw.ambientStyle as (typeof VALID_AMBIENT)[number])
        ? (partRaw.ambientStyle as ThemePackageJSON['particles']['ambientStyle'])
        : fallback.particles.ambientStyle,
    },
    pieceMotifs,
    hud: {
      fontFamily:
        typeof hudRaw.fontFamily === 'string' && hudRaw.fontFamily.length < 80
          ? hudRaw.fontFamily
          : fallback.hud.fontFamily,
      badgeStyle: VALID_BADGES.includes(hudRaw.badgeStyle as (typeof VALID_BADGES)[number])
        ? (hudRaw.badgeStyle as ThemePackageJSON['hud']['badgeStyle'])
        : fallback.hud.badgeStyle,
      showSectionBanner:
        typeof hudRaw.showSectionBanner === 'boolean' ? hudRaw.showSectionBanner : true,
      showBpmMeter: typeof hudRaw.showBpmMeter === 'boolean' ? hudRaw.showBpmMeter : true,
    },
  };
}

// --- Smart Procedural Anime Theme Synthesizer (Zero-API-Key Deterministic Engine) ---
function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hslToHex(h: number, s: number, l: number): string {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0,
    g = 0,
    b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const hex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`.toUpperCase();
}

interface IPArchetype {
  keywords: RegExp;
  nameSuffix: string;
  description: string;
  tags: string[];
  accentPrimary: string;
  accentSecondary: string;
  bgTop: string;
  bgBottom: string;
  railCore: string;
  railGlow: string;
  scenePreset: ThemePackageJSON['backdrop']['scenePreset'];
  trailStyle: RailTrailStyle;
  ambientStyle: ThemePackageJSON['particles']['ambientStyle'];
  badgeStyle: ThemePackageJSON['hud']['badgeStyle'];
  motifs: Record<DrumMotifGroup, PieceMotifSpec>;
}

const IP_ARCHETYPES: IPArchetype[] = [
  {
    keywords: /火影|naruto|木叶|konoha|螺旋丸|九尾/i,
    nameSuffix: '螺旋疾风查克拉光轨',
    description: '木叶炽橙与九尾金红查克拉流转，螺旋丸重拍底鼓与风魔手里剑吊镲爆发。',
    tags: ['火影忍者', '查克拉光轨', '热血疾风', '手里剑特效'],
    accentPrimary: '#FF6B00',
    accentSecondary: '#38BDF8',
    bgTop: '#160B06',
    bgBottom: '#0A1224',
    railCore: '#FF9E2C',
    railGlow: '#FF4500',
    scenePreset: 'shohoku_sunset',
    trailStyle: 'flame_ribbon',
    ambientStyle: 'embers',
    badgeStyle: 'ink_seal',
    motifs: {
      kick: {
        label: '螺旋丸查克拉核',
        flyingSvgPath:
          'M32 6 A26 26 0 1 0 32 58 A26 26 0 1 0 32 6 Z M32 16 A16 16 0 1 1 18 38 M32 22 A10 10 0 1 0 42 32',
        primaryColor: '#38BDF8',
        glowColor: '#0EA5E9',
        hitVfx: 'shockwave_ring',
        hitScale: 1.95,
        cameraImpulse: 0.92,
        rotationSpeed: 320,
      },
      snare: {
        label: '飞雷神苦无刃',
        flyingSvgPath: 'M56 12 L34 26 L24 36 L14 46 A4 4 0 1 0 18 50 L28 40 L38 30 Z',
        primaryColor: '#FF8C00',
        glowColor: '#FDE047',
        hitVfx: 'slash_streak',
        hitScale: 1.55,
        cameraImpulse: 0.5,
        rotationSpeed: 40,
      },
      hihat: {
        label: '木叶疾风叶刃',
        flyingSvgPath: 'M10 38 C20 14 42 10 56 22 C44 36 28 48 10 38 Z',
        primaryColor: '#FDBA74',
        glowColor: '#FF6B00',
        hitVfx: 'spark_burst',
        hitScale: 0.95,
        cameraImpulse: 0.12,
        rotationSpeed: 90,
      },
      crash: {
        label: '风魔手里剑爆发',
        flyingSvgPath:
          'M32 4 L40 24 L60 32 L40 40 L32 60 L24 40 L4 32 L24 24 Z M32 24 A8 8 0 1 0 32 40 A8 8 0 1 0 32 24 Z',
        primaryColor: '#FF4500',
        glowColor: '#FDE047',
        hitVfx: 'ember_nova',
        hitScale: 2.35,
        cameraImpulse: 1.0,
        rotationSpeed: 280,
      },
      ride: {
        label: '勾玉流光环',
        flyingSvgPath: 'M32 10 A22 22 0 1 0 32 54 A22 22 0 1 0 32 10 Z M32 20 A12 12 0 1 0 32 44',
        primaryColor: '#EF4444',
        glowColor: '#F97316',
        hitVfx: 'flare_bloom',
        hitScale: 1.15,
        cameraImpulse: 0.2,
        rotationSpeed: 120,
      },
      toms: {
        label: '尾兽玉赤球',
        flyingSvgPath: 'M32 8 L48 18 L54 36 L42 54 L22 54 L10 36 L16 18 Z',
        primaryColor: '#A855F7',
        glowColor: '#EF4444',
        hitVfx: 'ember_nova',
        hitScale: 1.4,
        cameraImpulse: 0.55,
        rotationSpeed: 200,
      },
    },
  },
  {
    keywords: /进击|巨人|attack on titan|aot|自由之翼|利威尔/i,
    nameSuffix: '自由之翼立体机动光轨',
    description: '冷峻翡翠披风与钢铁双刃交锋，雷枪闪电撕裂暗红高墙，副歌触发兵团冲锋速度线。',
    tags: ['进击的巨人', '自由之翼', '钢铁刀光', '悲壮史诗'],
    accentPrimary: '#10B981',
    accentSecondary: '#F43F5E',
    bgTop: '#081310',
    bgBottom: '#1C0A0E',
    railCore: '#34D399',
    railGlow: '#DC2626',
    scenePreset: 'hinokami_eclipse',
    trailStyle: 'ink_brush',
    ambientStyle: 'embers',
    badgeStyle: 'ink_seal',
    motifs: {
      kick: {
        label: '巨人雷霆核',
        flyingSvgPath: 'M36 4 L14 34 H30 L24 60 L50 28 H34 Z',
        primaryColor: '#FACC15',
        glowColor: '#F97316',
        hitVfx: 'shockwave_ring',
        hitScale: 1.95,
        cameraImpulse: 0.96,
        rotationSpeed: 0,
      },
      snare: {
        label: '超硬质双刃斩',
        flyingSvgPath: 'M6 48 L48 10 L58 18 L18 54 Z',
        primaryColor: '#E2E8F0',
        glowColor: '#34D399',
        hitVfx: 'slash_streak',
        hitScale: 1.65,
        cameraImpulse: 0.55,
        rotationSpeed: 25,
      },
      hihat: {
        label: '立体机动钩索',
        flyingSvgPath: 'M10 32 L36 18 L56 32 L36 46 L42 32 Z',
        primaryColor: '#94A3B8',
        glowColor: '#10B981',
        hitVfx: 'spark_burst',
        hitScale: 0.95,
        cameraImpulse: 0.15,
        rotationSpeed: 0,
      },
      crash: {
        label: '自由之翼双羽',
        flyingSvgPath:
          'M32 54 C18 42 8 28 10 12 C20 18 28 28 32 38 C36 28 44 18 54 12 C56 28 46 42 32 54 Z',
        primaryColor: '#38BDF8',
        glowColor: '#F8FAFC',
        hitVfx: 'flare_bloom',
        hitScale: 2.35,
        cameraImpulse: 1.0,
        rotationSpeed: 30,
      },
      ride: {
        label: '调查兵团盾徽',
        flyingSvgPath: 'M14 10 H50 V34 C50 46 32 56 32 56 C32 56 14 46 14 34 Z',
        primaryColor: '#10B981',
        glowColor: '#34D399',
        hitVfx: 'shockwave_ring',
        hitScale: 1.15,
        cameraImpulse: 0.22,
        rotationSpeed: 0,
      },
      toms: {
        label: '雷枪穿甲弹',
        flyingSvgPath: 'M32 6 L46 28 L38 56 H26 L18 28 Z',
        primaryColor: '#F43F5E',
        glowColor: '#FACC15',
        hitVfx: 'ember_nova',
        hitScale: 1.4,
        cameraImpulse: 0.6,
        rotationSpeed: 140,
      },
    },
  },
  {
    keywords: /原神|genshin|提瓦特|星穹铁道|崩坏|honkai/i,
    nameSuffix: '星穹原石圣光轨',
    description: '提瓦特星海与璀璨原石星芒流淌，七元素神之眼共鸣脉冲，高潮触发金色星爆。',
    tags: ['二次元幻想', '原石星芒', '星海光轨', '元素共鸣'],
    accentPrimary: '#FBBF24',
    accentSecondary: '#38BDF8',
    bgTop: '#0B1026',
    bgBottom: '#1B1130',
    railCore: '#FDE68A',
    railGlow: '#38BDF8',
    scenePreset: 'nightcity_grid',
    trailStyle: 'neon_laser',
    ambientStyle: 'starlight',
    badgeStyle: 'minimal_pill',
    motifs: {
      kick: {
        label: '神之眼元素核',
        flyingSvgPath:
          'M32 6 L52 18 L52 46 L32 58 L12 46 L12 18 Z M32 18 A14 14 0 1 0 32 46 A14 14 0 1 0 32 18 Z',
        primaryColor: '#38BDF8',
        glowColor: '#FBBF24',
        hitVfx: 'shockwave_ring',
        hitScale: 1.88,
        cameraImpulse: 0.9,
        rotationSpeed: 90,
      },
      snare: {
        label: '苍穹圣剑光斩',
        flyingSvgPath: 'M32 4 L40 28 L58 32 L40 36 L32 60 L24 36 L6 32 L24 28 Z',
        primaryColor: '#FEF3C7',
        glowColor: '#FBBF24',
        hitVfx: 'flare_bloom',
        hitScale: 1.5,
        cameraImpulse: 0.48,
        rotationSpeed: 60,
      },
      hihat: {
        label: '风之翼光羽',
        flyingSvgPath: 'M8 38 C22 18 40 12 58 20 C44 30 34 42 18 46 Z',
        primaryColor: '#5EEAD4',
        glowColor: '#38BDF8',
        hitVfx: 'spark_burst',
        hitScale: 0.95,
        cameraImpulse: 0.12,
        rotationSpeed: 20,
      },
      crash: {
        label: '金光原石四芒星',
        flyingSvgPath:
          'M32 2 C35 22 42 29 62 32 C42 35 35 42 32 62 C29 42 22 35 2 32 C22 29 29 22 32 2 Z',
        primaryColor: '#FDE047',
        glowColor: '#F59E0B',
        hitVfx: 'flare_bloom',
        hitScale: 2.4,
        cameraImpulse: 1.0,
        rotationSpeed: 100,
      },
      ride: {
        label: '星轨罗盘棱晶',
        flyingSvgPath: 'M32 8 L56 32 L32 56 L8 32 Z M32 20 L44 32 L32 44 L20 32 Z',
        primaryColor: '#A78BFA',
        glowColor: '#38BDF8',
        hitVfx: 'flare_bloom',
        hitScale: 1.15,
        cameraImpulse: 0.2,
        rotationSpeed: 80,
      },
      toms: {
        label: '雷元素星轮',
        flyingSvgPath: 'M32 8 L46 20 L54 36 L32 56 L10 36 L18 20 Z',
        primaryColor: '#C084FC',
        glowColor: '#818CF8',
        hitVfx: 'spark_burst',
        hitScale: 1.35,
        cameraImpulse: 0.5,
        rotationSpeed: 160,
      },
    },
  },
  {
    keywords: /初音|miku|vocaloid|v家|镜音|巡音/i,
    nameSuffix: '苍绿全息音波轨',
    description: '标志性苍绿与霓虹品红全息舞台光轨，电子脉冲音符高速穿梭，节奏精准闪耀。',
    tags: ['Vocaloid', '初音未来', '苍绿全息', '电子舞台'],
    accentPrimary: '#39C5BB',
    accentSecondary: '#FF2E93',
    bgTop: '#051519',
    bgBottom: '#19081A',
    railCore: '#39C5BB',
    railGlow: '#FF2E93',
    scenePreset: 'nightcity_grid',
    trailStyle: 'electric_arc',
    ambientStyle: 'cyber_rain',
    badgeStyle: 'cyber_frame',
    motifs: {
      kick: {
        label: '全息低频脉冲环',
        flyingSvgPath:
          'M32 6 A26 26 0 1 0 32 58 A26 26 0 1 0 32 6 Z M20 32 H44 M32 20 V44',
        primaryColor: '#39C5BB',
        glowColor: '#00F5D4',
        hitVfx: 'shockwave_ring',
        hitScale: 1.9,
        cameraImpulse: 0.9,
        rotationSpeed: 140,
      },
      snare: {
        label: '霓虹品红电音棱',
        flyingSvgPath: 'M8 32 L32 10 L56 32 L32 54 Z',
        primaryColor: '#FF2E93',
        glowColor: '#F472B6',
        hitVfx: 'slash_streak',
        hitScale: 1.5,
        cameraImpulse: 0.5,
        rotationSpeed: 90,
      },
      hihat: {
        label: '电子节拍飞羽',
        flyingSvgPath: 'M10 32 L32 20 L56 32 L32 44 Z',
        primaryColor: '#A5F3FC',
        glowColor: '#39C5BB',
        hitVfx: 'spark_burst',
        hitScale: 0.95,
        cameraImpulse: 0.12,
        rotationSpeed: 0,
      },
      crash: {
        label: '全息星爆音符',
        flyingSvgPath:
          'M32 4 L40 22 L60 22 L44 34 L50 54 L32 42 L14 54 L20 34 L4 22 L24 22 Z',
        primaryColor: '#FF2E93',
        glowColor: '#39C5BB',
        hitVfx: 'flare_bloom',
        hitScale: 2.35,
        cameraImpulse: 1.0,
        rotationSpeed: 150,
      },
      ride: {
        label: '双马尾光带环',
        flyingSvgPath: 'M12 32 C20 12 44 12 52 32 C44 52 20 52 12 32 Z',
        primaryColor: '#67E8F9',
        glowColor: '#39C5BB',
        hitVfx: 'flare_bloom',
        hitScale: 1.15,
        cameraImpulse: 0.2,
        rotationSpeed: 70,
      },
      toms: {
        label: '合成器频率柱',
        flyingSvgPath: 'M18 14 H46 V50 H18 Z',
        primaryColor: '#C084FC',
        glowColor: '#FF2E93',
        hitVfx: 'spark_burst',
        hitScale: 1.32,
        cameraImpulse: 0.48,
        rotationSpeed: 180,
      },
    },
  },
  {
    keywords: /eva|新世纪福音战士|初号机|使徒|evangelion/i,
    nameSuffix: '初号机暴走AT力场轨',
    description: '紫绿警戒工业美学与蜂巢 AT 力场八角光盾，朗基努斯之枪刺穿节拍临界点。',
    tags: ['EVA', '初号机紫绿', 'AT力场', '暴走警戒'],
    accentPrimary: '#A855F7',
    accentSecondary: '#39FF14',
    bgTop: '#130720',
    bgBottom: '#08180A',
    railCore: '#39FF14',
    railGlow: '#A855F7',
    scenePreset: 'nightcity_grid',
    trailStyle: 'electric_arc',
    ambientStyle: 'cyber_rain',
    badgeStyle: 'cyber_frame',
    motifs: {
      kick: {
        label: 'AT力场八角盾',
        flyingSvgPath:
          'M22 6 H42 L58 22 V42 L42 58 H22 L6 42 V22 Z M26 16 H38 L48 26 V38 L38 48 H26 L16 38 V26 Z',
        primaryColor: '#FF6B00',
        glowColor: '#FACC15',
        hitVfx: 'shockwave_ring',
        hitScale: 2.0,
        cameraImpulse: 0.96,
        rotationSpeed: 60,
      },
      snare: {
        label: '高振动粒子刀',
        flyingSvgPath: 'M8 44 L44 10 L56 16 L24 52 Z',
        primaryColor: '#39FF14',
        glowColor: '#A855F7',
        hitVfx: 'slash_streak',
        hitScale: 1.6,
        cameraImpulse: 0.55,
        rotationSpeed: 0,
      },
      hihat: {
        label: 'NERV警戒三角',
        flyingSvgPath: 'M32 10 L54 50 H10 Z',
        primaryColor: '#FACC15',
        glowColor: '#FF4500',
        hitVfx: 'spark_burst',
        hitScale: 0.95,
        cameraImpulse: 0.14,
        rotationSpeed: 90,
      },
      crash: {
        label: '朗基努斯双叉枪',
        flyingSvgPath: 'M8 52 L34 26 L26 10 L40 20 L56 8 L46 28 L58 34 L38 34 L14 58 Z',
        primaryColor: '#EF4444',
        glowColor: '#FF0055',
        hitVfx: 'ember_nova',
        hitScale: 2.4,
        cameraImpulse: 1.0,
        rotationSpeed: 80,
      },
      ride: {
        label: '同步率菱形核',
        flyingSvgPath: 'M32 8 L52 32 L32 56 L12 32 Z',
        primaryColor: '#39FF14',
        glowColor: '#00F5D4',
        hitVfx: 'flare_bloom',
        hitScale: 1.15,
        cameraImpulse: 0.22,
        rotationSpeed: 100,
      },
      toms: {
        label: '使徒核心红球',
        flyingSvgPath: 'M32 10 A22 22 0 1 0 32 54 A22 22 0 1 0 32 10 Z',
        primaryColor: '#DC2626',
        glowColor: '#A855F7',
        hitVfx: 'ember_nova',
        hitScale: 1.4,
        cameraImpulse: 0.55,
        rotationSpeed: 150,
      },
    },
  },
  {
    keywords: /海贼|航海王|one piece|路飞|草帽|索隆/i,
    nameSuffix: '伟大航路烈阳霸气轨',
    description: '绯红霸王色霸气与黄金航线交织，解放之鼓底鼓轰鸣，三刀流斩击划破海平线。',
    tags: ['海贼王', '霸王色霸气', '烈阳航线', '热血冒险'],
    accentPrimary: '#EF4444',
    accentSecondary: '#FACC15',
    bgTop: '#1A080C',
    bgBottom: '#081829',
    railCore: '#FACC15',
    railGlow: '#EF4444',
    scenePreset: 'shohoku_sunset',
    trailStyle: 'flame_ribbon',
    ambientStyle: 'embers',
    badgeStyle: 'jersey_tag',
    motifs: {
      kick: {
        label: '解放之鼓太阳核',
        flyingSvgPath: 'M32 8 A24 24 0 1 0 32 56 A24 24 0 1 0 32 8 Z M14 32 H50',
        primaryColor: '#FACC15',
        glowColor: '#EF4444',
        hitVfx: 'shockwave_ring',
        hitScale: 1.95,
        cameraImpulse: 0.94,
        rotationSpeed: 180,
      },
      snare: {
        label: '三刀流青龙斩',
        flyingSvgPath: 'M8 46 C22 14 44 10 58 24 C44 28 28 38 14 54 Z',
        primaryColor: '#34D399',
        glowColor: '#A7F3D0',
        hitVfx: 'slash_streak',
        hitScale: 1.6,
        cameraImpulse: 0.52,
        rotationSpeed: 30,
      },
      hihat: {
        label: '海浪飞沫箭羽',
        flyingSvgPath: 'M10 36 C24 18 42 16 56 26 C42 38 26 42 10 36 Z',
        primaryColor: '#38BDF8',
        glowColor: '#FACC15',
        hitVfx: 'spark_burst',
        hitScale: 0.95,
        cameraImpulse: 0.12,
        rotationSpeed: 20,
      },
      crash: {
        label: '霸王色赤金爆裂',
        flyingSvgPath:
          'M32 4 L40 22 L60 16 L46 32 L60 48 L40 42 L32 60 L24 42 L4 48 L18 32 L4 16 L24 22 Z',
        primaryColor: '#DC2626',
        glowColor: '#FDE047',
        hitVfx: 'ember_nova',
        hitScale: 2.4,
        cameraImpulse: 1.0,
        rotationSpeed: 160,
      },
      ride: {
        label: '记录指针金环',
        flyingSvgPath: 'M32 10 L54 32 L32 54 L10 32 Z M32 22 A10 10 0 1 0 32 42 A10 10 0 1 0 32 22 Z',
        primaryColor: '#FBBF24',
        glowColor: '#38BDF8',
        hitVfx: 'flare_bloom',
        hitScale: 1.15,
        cameraImpulse: 0.2,
        rotationSpeed: 90,
      },
      toms: {
        label: '橡胶火焰拳球',
        flyingSvgPath: 'M32 6 C46 18 52 30 50 42 A18 18 0 1 1 14 42 C12 30 18 18 32 6 Z',
        primaryColor: '#FB923C',
        glowColor: '#EF4444',
        hitVfx: 'ember_nova',
        hitScale: 1.4,
        cameraImpulse: 0.56,
        rotationSpeed: 210,
      },
    },
  },
];

export function synthesizeProceduralTheme(
  animeOrGame: string,
  moodPrompt = ''
): ThemePackageJSON {
  const combined = `${animeOrGame} ${moodPrompt}`.trim();

  // Direct match for built-in showcase IPs with fresh variant ID
  if (/灌篮|slam dunk|湘北/i.test(combined)) {
    const base = JSON.parse(JSON.stringify(PRESET_THEMES[0])) as ThemePackageJSON;
    base.id = `theme-${nanoid(8)}`;
    if (moodPrompt.trim()) {
      base.name = `${animeOrGame} · ${moodPrompt.trim().slice(0, 14)}`;
    }
    return base;
  }
  if (/鬼灭|demon slayer|炭治郎|火之神/i.test(combined)) {
    const base = JSON.parse(JSON.stringify(PRESET_THEMES[1])) as ThemePackageJSON;
    base.id = `theme-${nanoid(8)}`;
    if (moodPrompt.trim()) {
      base.name = `${animeOrGame} · ${moodPrompt.trim().slice(0, 14)}`;
    }
    return base;
  }
  if (/赛博|cyberpunk|夜之城|2077/i.test(combined)) {
    const base = JSON.parse(JSON.stringify(PRESET_THEMES[2])) as ThemePackageJSON;
    base.id = `theme-${nanoid(8)}`;
    if (moodPrompt.trim()) {
      base.name = `${animeOrGame} · ${moodPrompt.trim().slice(0, 14)}`;
    }
    return base;
  }

  for (const arch of IP_ARCHETYPES) {
    if (arch.keywords.test(combined)) {
      return {
        id: `theme-${nanoid(8)}`,
        name: `${animeOrGame || '定制动漫'} · ${arch.nameSuffix}`,
        sourceIp: animeOrGame || arch.tags[0],
        description: moodPrompt ? `${arch.description}（氛围：${moodPrompt.slice(0, 48)}）` : arch.description,
        tags: arch.tags,
        palette: {
          bgBase: '#06060A',
          bgGradientTop: arch.bgTop,
          bgGradientBottom: arch.bgBottom,
          railCore: arch.railCore,
          railGlow: arch.railGlow,
          staffInk: '#F4F4F8',
          staffBackdrop: 'rgba(8, 8, 14, 0.76)',
          playheadLaser: arch.accentSecondary,
          accentPrimary: arch.accentPrimary,
          accentSecondary: arch.accentSecondary,
        },
        backdrop: {
          type: 'shader_procedural',
          scenePreset: arch.scenePreset,
          colorGradeFilter: 'contrast(1.1) saturate(1.2)',
          horizonGlowOpacity: 0.9,
        },
        rails: {
          waveAmplitudePx: 30,
          waveFrequency: 0.009,
          glowBlurPx: 20,
          trailStyle: arch.trailStyle,
          tiltAngleDeg: -4.2,
          lookAheadBeats: 8,
          lookBehindBeats: 4.5,
        },
        camera: {
          baseDriftIntensity: 0.72,
          kickZoomPunch: 0.052,
          crashShakePx: 16,
          chorusIntensityMultiplier: 1.6,
          speedLinesOnChorus: true,
        },
        particles: {
          density: 1.3,
          ambientStyle: arch.ambientStyle,
        },
        pieceMotifs: arch.motifs,
        hud: {
          fontFamily: 'Syne, Noto Sans SC, sans-serif',
          badgeStyle: arch.badgeStyle,
          showSectionBanner: true,
          showBpmMeter: true,
        },
      };
    }
  }

  // Deterministic hash-driven bespoke dark-mode anime synthesizer for ANY title!
  const h = hashString(combined || 'Kodo Studio');
  const hue1 = h % 360;
  const hue2 = (hue1 + 145 + (h % 55)) % 360;
  const accentPrimary = hslToHex(hue1, 88, 58);
  const accentSecondary = hslToHex(hue2, 92, 62);
  const railCore = hslToHex((hue1 + 18) % 360, 95, 68);
  const bgTop = hslToHex(hue1, 45, 7);
  const bgBottom = hslToHex(hue2, 42, 9);

  const trailStyle = VALID_TRAILS[h % VALID_TRAILS.length];
  const ambientStyle = VALID_AMBIENT[(h >> 3) % VALID_AMBIENT.length];
  const badgeStyle = VALID_BADGES[(h >> 5) % VALID_BADGES.length];
  const scenePreset = (['shohoku_sunset', 'hinokami_eclipse', 'nightcity_grid'] as const)[
    (h >> 7) % 3
  ];

  const kickShapes = [
    'M32 6 A26 26 0 1 0 32 58 A26 26 0 1 0 32 6 Z M32 16 L46 32 L32 48 L18 32 Z',
    'M32 6 L55 19 L55 45 L32 58 L9 45 L9 19 Z M32 18 A14 14 0 1 0 32 46 A14 14 0 1 0 32 18 Z',
    'M22 6 H42 L58 22 V42 L42 58 H22 L6 42 V22 Z',
  ];
  const snareShapes = [
    'M32 4 L40 24 L60 32 L40 40 L32 60 L24 40 L4 32 L24 24 Z',
    'M8 46 C22 14 44 10 58 24 C44 28 28 38 14 54 Z',
    'M6 34 L36 10 L58 26 L28 54 Z',
  ];
  const crashShapes = [
    'M32 4 L40 20 L58 14 L46 30 L60 44 L40 42 L32 60 L24 42 L4 44 L18 30 L6 14 L24 20 Z',
    'M32 2 C35 22 42 29 62 32 C42 35 35 42 32 62 C29 42 22 35 2 32 C22 29 29 22 32 2 Z',
  ];

  return {
    id: `theme-${nanoid(8)}`,
    name: `${animeOrGame || '暗夜律动'} · 专属光轨主题`,
    sourceIp: animeOrGame || 'Custom Anime/Game',
    description: moodPrompt
      ? `基于「${animeOrGame}」与氛围词「${moodPrompt}」生成的定制光轨与鼓件视觉系统。`
      : `为「${animeOrGame}」定制的高能暗黑光轨主题，融合双色流光与鼓点镜头脉冲。`,
    tags: [animeOrGame.slice(0, 12) || '定制主题', 'AI光轨', '高能鼓谱'],
    palette: {
      bgBase: '#06060A',
      bgGradientTop: bgTop,
      bgGradientBottom: bgBottom,
      railCore,
      railGlow: accentPrimary,
      staffInk: '#F4F4F6',
      staffBackdrop: 'rgba(8, 8, 14, 0.76)',
      playheadLaser: accentSecondary,
      accentPrimary,
      accentSecondary,
    },
    backdrop: {
      type: 'shader_procedural',
      scenePreset,
      colorGradeFilter: 'contrast(1.1) saturate(1.2)',
      horizonGlowOpacity: 0.88,
    },
    rails: {
      waveAmplitudePx: 26 + (h % 12),
      waveFrequency: 0.0085 + ((h % 5) * 0.0006),
      glowBlurPx: 18 + (h % 8),
      trailStyle,
      tiltAngleDeg: -4.0,
      lookAheadBeats: 8,
      lookBehindBeats: 4.5,
    },
    camera: {
      baseDriftIntensity: 0.7,
      kickZoomPunch: 0.05,
      crashShakePx: 15,
      chorusIntensityMultiplier: 1.58,
      speedLinesOnChorus: true,
    },
    particles: {
      density: 1.25,
      ambientStyle,
    },
    pieceMotifs: {
      kick: {
        label: '核心重拍徽章',
        flyingSvgPath: kickShapes[h % kickShapes.length],
        primaryColor: accentPrimary,
        glowColor: railCore,
        hitVfx: 'shockwave_ring',
        hitScale: 1.9,
        cameraImpulse: 0.92,
        rotationSpeed: 150,
      },
      snare: {
        label: '疾光刃芒',
        flyingSvgPath: snareShapes[(h >> 2) % snareShapes.length],
        primaryColor: '#F8FAFC',
        glowColor: accentSecondary,
        hitVfx: 'slash_streak',
        hitScale: 1.5,
        cameraImpulse: 0.5,
        rotationSpeed: 60,
      },
      hihat: {
        label: '疾速光羽',
        flyingSvgPath: 'M8 34 L34 20 L58 32 L34 44 Z',
        primaryColor: accentSecondary,
        glowColor: railCore,
        hitVfx: 'spark_burst',
        hitScale: 0.95,
        cameraImpulse: 0.12,
        rotationSpeed: 0,
      },
      crash: {
        label: '终极爆发星核',
        flyingSvgPath: crashShapes[(h >> 4) % crashShapes.length],
        primaryColor: accentPrimary,
        glowColor: accentSecondary,
        hitVfx: 'ember_nova',
        hitScale: 2.35,
        cameraImpulse: 1.0,
        rotationSpeed: 140,
      },
      ride: {
        label: '谐振晶菱',
        flyingSvgPath: 'M32 10 L54 32 L32 54 L10 32 Z',
        primaryColor: accentSecondary,
        glowColor: accentPrimary,
        hitVfx: 'flare_bloom',
        hitScale: 1.15,
        cameraImpulse: 0.2,
        rotationSpeed: 80,
      },
      toms: {
        label: '连击能量球',
        flyingSvgPath: 'M32 8 C46 18 52 28 50 40 A18 18 0 1 1 14 40 C12 28 18 18 32 8 Z',
        primaryColor: railCore,
        glowColor: accentPrimary,
        hitVfx: 'spark_burst',
        hitScale: 1.35,
        cameraImpulse: 0.52,
        rotationSpeed: 180,
      },
    },
    hud: {
      fontFamily: 'Syne, Noto Sans SC, sans-serif',
      badgeStyle,
      showSectionBanner: true,
      showBpmMeter: true,
    },
  };
}

export interface GenerateThemeInput {
  animeOrGame: string;
  moodPrompt?: string;
  config: AIProviderConfig;
}

export interface GenerateThemeResult {
  theme: ThemePackageJSON;
  mode: 'llm' | 'procedural';
  warning?: string;
}

export async function generateAnimeTheme(
  input: GenerateThemeInput
): Promise<GenerateThemeResult> {
  const animeOrGame = input.animeOrGame.trim() || 'Anime Rock';
  const moodPrompt = (input.moodPrompt || '').trim();
  const proceduralFallback = synthesizeProceduralTheme(animeOrGame, moodPrompt);

  if (!isLLMConfigured(input.config)) {
    return {
      theme: proceduralFallback,
      mode: 'procedural',
    };
  }

  const systemPrompt = `You are an elite anime & game motion graphics art director for Kodo Studio, a dark-mode luminous 16:9 drum score video engine.
Return ONLY a strict JSON object matching ThemePackageJSON with NO markdown explanation outside JSON.
Every SVG path in pieceMotifs.<group>.flyingSvgPath MUST be a clean, valid SVG path 'd' attribute designed for viewBox="0 0 64 64", tailored specifically to iconic symbols of the requested anime/game!
Palette MUST stay dark-mode obsidian cinematic (bgBase dark near #05050A, high-contrast luminous railCore/railGlow/accentPrimary/accentSecondary).`;

  const userPrompt = `Design a bespoke ThemePackageJSON for:
- Anime / Game IP: "${animeOrGame}"
- Mood / Visual Direction: "${moodPrompt || 'High-energy dark luminous drum score with iconic anime motifs'}"

Required JSON structure:
{
  "name": "Short Chinese + IP thematic title",
  "sourceIp": "${animeOrGame}",
  "description": "1-2 sentence vivid Chinese visual description",
  "tags": ["tag1", "tag2", "tag3", "tag4"],
  "palette": {
    "bgBase": "#06060A",
    "bgGradientTop": "#...",
    "bgGradientBottom": "#...",
    "railCore": "#...",
    "railGlow": "#...",
    "staffInk": "#F4F4F6",
    "staffBackdrop": "rgba(8, 8, 14, 0.76)",
    "playheadLaser": "#...",
    "accentPrimary": "#...",
    "accentSecondary": "#..."
  },
  "backdrop": {
    "type": "shader_procedural",
    "scenePreset": "shohoku_sunset" | "hinokami_eclipse" | "nightcity_grid",
    "colorGradeFilter": "contrast(1.1) saturate(1.2)",
    "horizonGlowOpacity": 0.9
  },
  "rails": {
    "waveAmplitudePx": 28,
    "waveFrequency": 0.009,
    "glowBlurPx": 20,
    "trailStyle": "neon_laser" | "flame_ribbon" | "ink_brush" | "electric_arc",
    "tiltAngleDeg": -4.5,
    "lookAheadBeats": 8,
    "lookBehindBeats": 4.5
  },
  "camera": {
    "baseDriftIntensity": 0.7,
    "kickZoomPunch": 0.052,
    "crashShakePx": 16,
    "chorusIntensityMultiplier": 1.6,
    "speedLinesOnChorus": true
  },
  "particles": {
    "density": 1.3,
    "ambientStyle": "embers" | "cyber_rain" | "petals" | "starlight"
  },
  "pieceMotifs": {
    "kick": { "label": "...", "flyingSvgPath": "M...", "primaryColor": "#...", "glowColor": "#...", "hitVfx": "shockwave_ring", "hitScale": 1.9, "cameraImpulse": 0.92, "rotationSpeed": 180 },
    "snare": { "label": "...", "flyingSvgPath": "M...", "primaryColor": "#...", "glowColor": "#...", "hitVfx": "slash_streak", "hitScale": 1.5, "cameraImpulse": 0.5, "rotationSpeed": 60 },
    "hihat": { "label": "...", "flyingSvgPath": "M...", "primaryColor": "#...", "glowColor": "#...", "hitVfx": "spark_burst", "hitScale": 0.95, "cameraImpulse": 0.12, "rotationSpeed": 0 },
    "crash": { "label": "...", "flyingSvgPath": "M...", "primaryColor": "#...", "glowColor": "#...", "hitVfx": "ember_nova", "hitScale": 2.35, "cameraImpulse": 1.0, "rotationSpeed": 120 },
    "ride": { "label": "...", "flyingSvgPath": "M...", "primaryColor": "#...", "glowColor": "#...", "hitVfx": "flare_bloom", "hitScale": 1.15, "cameraImpulse": 0.2, "rotationSpeed": 80 },
    "toms": { "label": "...", "flyingSvgPath": "M...", "primaryColor": "#...", "glowColor": "#...", "hitVfx": "spark_burst", "hitScale": 1.35, "cameraImpulse": 0.55, "rotationSpeed": 160 }
  },
  "hud": {
    "fontFamily": "Syne, Noto Sans SC, sans-serif",
    "badgeStyle": "jersey_tag" | "cyber_frame" | "ink_seal" | "minimal_pill",
    "showSectionBanner": true,
    "showBpmMeter": true
  }
}`;

  try {
    const raw = await callAICompletion(input.config, {
      systemPrompt,
      userPrompt,
      model: input.config.directorModel,
      jsonMode: true,
      timeoutMs: 45_000,
    });
    const parsed = extractJsonObject(raw);
    const sanitized = sanitizeThemePackage(parsed, proceduralFallback, animeOrGame);
    return {
      theme: sanitized,
      mode: 'llm',
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      theme: proceduralFallback,
      mode: 'procedural',
      warning: `LLM generation fell back to Smart Procedural Synthesizer: ${message}`,
    };
  }
}
