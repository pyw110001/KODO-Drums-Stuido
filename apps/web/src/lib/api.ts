import {
  createKiramekuTokiFullScore,
  createSlamDunkDemoScore,
  getThemeById,
  KIRAMEKU_TOKI_PROJECT_ID,
  PRESET_THEMES,
  type AIProviderConfig,
  type DrumScoreJSON,
  type ProjectRecord,
  type RenderJobMode,
  type RenderJobRecord,
  type ThemePackageJSON,
} from '@kodo/shared';

export interface ServerHealth {
  ok: boolean;
  offline?: boolean;
  ffmpegAvailable?: boolean;
  audioWorker?: {
    ok: boolean;
    cuda?: boolean;
    device?: string;
    demucsAvailable?: boolean;
  };
}

export const DEFAULT_AI_CONFIG: AIProviderConfig = {
  provider: 'openai-compatible',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  visionModel: 'gpt-4o',
  directorModel: 'gpt-4o-mini',
  imageProvider: 'none',
  imageBaseUrl: '',
  imageApiKey: '',
  imageModel: 'dall-e-3',
  audioWorkerUrl: 'http://127.0.0.1:3081',
  drumTranscriberMode: 'local_demucs_adt',
  externalAudioApiKey: '',
};

export function createKiramekuShowcaseProject(): ProjectRecord {
  const now = new Date().toISOString();
  return {
    id: KIRAMEKU_TOKI_PROJECT_ID,
    name: '捕捉闪耀的瞬间 (煌めく瞬間に捕われて)',
    animeOrGame: '灌篮高手 ED3 / SLAM DUNK',
    themeId: 'slam-dunk-kamakura',
    score: createKiramekuTokiFullScore(),
    createdAt: now,
    updatedAt: now,
    sourceType: 'demo',
    thumbnailAccent: '#0EA5E9',
  };
}

export function createBuiltinDemoProject(): ProjectRecord {
  const now = new Date().toISOString();
  return {
    id: 'slam-dunk-demo',
    name: '好想大声说爱你',
    animeOrGame: '灌篮高手 / SLAM DUNK',
    themeId: 'slam-dunk-shohoku',
    score: createSlamDunkDemoScore(),
    createdAt: now,
    updatedAt: now,
    sourceType: 'demo',
    thumbnailAccent: PRESET_THEMES[0].palette.accentPrimary,
  };
}

export function createBuiltinDemoProjects(): ProjectRecord[] {
  return [createKiramekuShowcaseProject(), createBuiltinDemoProject()];
}

// Local fallback store when backend is offline
const localState = {
  projects: createBuiltinDemoProjects() as ProjectRecord[],
  themes: PRESET_THEMES.map((t) => structuredClone(t)) as ThemePackageJSON[],
  renders: [] as RenderJobRecord[],
  aiConfig: { ...DEFAULT_AI_CONFIG } as AIProviderConfig,
};

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(text || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

function buildOfflineTheme(animeOrGame: string, moodPrompt: string): ThemePackageJSON {
  const key = `${animeOrGame} ${moodPrompt}`.toLowerCase();
  const isKamakura =
    key.includes('镰仓') ||
    key.includes('kamakura') ||
    key.includes('湘南') ||
    key.includes('江之电') ||
    key.includes('enoden') ||
    key.includes('海滨') ||
    key.includes('道口');
  const base = structuredClone(
    isKamakura ? getThemeById('slam-dunk-kamakura') : PRESET_THEMES[0]
  );
  let accentPrimary = isKamakura ? '#E63946' : '#FF4D29';
  let accentSecondary = isKamakura ? '#24B5C8' : '#FFB703';
  let scenePreset: ThemePackageJSON['backdrop']['scenePreset'] = isKamakura
    ? 'kamakura_crossing'
    : 'shohoku_sunset';
  let trailStyle: ThemePackageJSON['rails']['trailStyle'] = 'flame_ribbon';
  let ambientStyle: ThemePackageJSON['particles']['ambientStyle'] = isKamakura
    ? 'starlight'
    : 'embers';

  if (key.includes('cyber') || key.includes('赛博') || key.includes('霓虹') || key.includes('miku') || key.includes('初音')) {
    accentPrimary = '#00F5D4';
    accentSecondary = '#FCEE09';
    scenePreset = 'nightcity_grid';
    trailStyle = 'electric_arc';
    ambientStyle = 'cyber_rain';
  } else if (key.includes('鬼灭') || key.includes('demon') || key.includes('火影') || key.includes('naruto') || key.includes('绯')) {
    accentPrimary = '#EF4444';
    accentSecondary = '#38BDF8';
    scenePreset = 'hinokami_eclipse';
    trailStyle = 'ink_brush';
    ambientStyle = 'petals';
  } else if (key.includes('eva') || key.includes('原神') || key.includes('星') || key.includes('star')) {
    accentPrimary = '#A855F7';
    accentSecondary = '#38BDF8';
    scenePreset = 'nightcity_grid';
    trailStyle = 'neon_laser';
    ambientStyle = 'starlight';
  }

  const slug = animeOrGame
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);

  return {
    ...base,
    id: `custom-${slug || 'theme'}-${Date.now().toString(36)}`,
    name: `${animeOrGame || '定制动漫'} · AI 视觉主题`,
    sourceIp: animeOrGame || 'Original IP',
    description: moodPrompt || `为「${animeOrGame}」生成的定制化 16:9 暗黑高能鼓谱光轨主题。`,
    tags: [animeOrGame.slice(0, 10) || '定制', 'AI 导演', '高能光轨'],
    palette: {
      ...base.palette,
      accentPrimary,
      accentSecondary,
      railCore: accentSecondary,
      railGlow: accentPrimary,
      playheadLaser: accentSecondary,
    },
    backdrop: {
      ...base.backdrop,
      scenePreset,
    },
    rails: {
      ...base.rails,
      trailStyle,
    },
    particles: {
      ...base.particles,
      ambientStyle,
    },
  };
}

export const kodoApi = {
  async getHealth(): Promise<ServerHealth> {
    try {
      const data = await requestJson<ServerHealth>('/api/health');
      return { ...data, ok: true, offline: false };
    } catch {
      return { ok: false, offline: true };
    }
  },

  async listProjects(): Promise<{ projects: ProjectRecord[]; offline: boolean }> {
    try {
      const data = await requestJson<ProjectRecord[] | { projects: ProjectRecord[] }>('/api/projects');
      const list = Array.isArray(data) ? data : data.projects;
      return {
        projects: list.length > 0 ? list : createBuiltinDemoProjects(),
        offline: false,
      };
    } catch {
      return { projects: localState.projects, offline: true };
    }
  },

  async createProject(payload: {
    name: string;
    animeOrGame: string;
    themeId: string;
    score?: DrumScoreJSON;
    sourceType?: ProjectRecord['sourceType'];
  }): Promise<ProjectRecord> {
    const score: DrumScoreJSON = payload.score ?? {
      version: '1.0',
      meta: {
        title: payload.name,
        artist: 'Unknown Artist',
        animeOrGame: payload.animeOrGame || 'Original',
        bpm: 128,
        timeSignature: [4, 4],
        totalMeasures: 16,
      },
      audio: {
        startOffsetSec: 0,
        warpMarkers: [],
        mix: { originalGain: 0.9, synthDrumGain: 0.95, clickGain: 0 },
      },
      sections: [
        { id: 'sec-1', label: '前奏 INTRO', startMeasure: 1, endMeasure: 4, energy: 0.7, moodTag: 'calm_build' },
        { id: 'sec-2', label: '主歌 A1', startMeasure: 5, endMeasure: 12, energy: 0.75, moodTag: 'groove' },
        { id: 'sec-3', label: '副歌 CHORUS', startMeasure: 13, endMeasure: 16, energy: 1.0, moodTag: 'explosive_chorus' },
      ],
      hits: [],
    };
    try {
      const data = await requestJson<ProjectRecord | { project: ProjectRecord }>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({ ...payload, score }),
      });
      return 'project' in data ? data.project : data;
    } catch {
      const now = new Date().toISOString();
      const created: ProjectRecord = {
        id: `local-${Date.now().toString(36)}`,
        name: payload.name,
        animeOrGame: payload.animeOrGame,
        themeId: payload.themeId,
        score,
        createdAt: now,
        updatedAt: now,
        sourceType: payload.sourceType ?? 'demo',
        thumbnailAccent:
          localState.themes.find((t) => t.id === payload.themeId)?.palette.accentPrimary ?? '#FF4D29',
      };
      localState.projects = [created, ...localState.projects];
      return created;
    }
  },

  async updateProject(project: ProjectRecord): Promise<ProjectRecord> {
    try {
      const data = await requestJson<ProjectRecord | { project: ProjectRecord }>(
        `/api/projects/${encodeURIComponent(project.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(project),
        }
      );
      return 'project' in data ? data.project : data;
    } catch {
      const updated = { ...project, updatedAt: new Date().toISOString() };
      localState.projects = localState.projects.map((p) => (p.id === updated.id ? updated : p));
      return updated;
    }
  },

  async deleteProject(id: string): Promise<void> {
    try {
      await requestJson(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch {
      localState.projects = localState.projects.filter((p) => p.id !== id);
    }
  },

  async listThemes(): Promise<{ themes: ThemePackageJSON[]; offline: boolean }> {
    try {
      const data = await requestJson<ThemePackageJSON[] | { themes: ThemePackageJSON[] }>('/api/themes');
      const list = Array.isArray(data) ? data : data.themes;
      return { themes: list.length > 0 ? list : PRESET_THEMES, offline: false };
    } catch {
      return { themes: localState.themes, offline: true };
    }
  },

  async updateTheme(theme: ThemePackageJSON): Promise<ThemePackageJSON> {
    try {
      const data = await requestJson<ThemePackageJSON | { theme: ThemePackageJSON }>(
        `/api/themes/${encodeURIComponent(theme.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(theme),
        }
      );
      return 'theme' in data ? data.theme : data;
    } catch {
      localState.themes = localState.themes.map((t) => (t.id === theme.id ? theme : t));
      return theme;
    }
  },

  async generateTheme(payload: {
    animeOrGame: string;
    moodPrompt: string;
  }): Promise<{ theme: ThemePackageJSON; notice?: string }> {
    try {
      const data = await requestJson<ThemePackageJSON | { theme: ThemePackageJSON; notice?: string }>(
        '/api/themes/generate',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      if ('theme' in data) return data;
      return { theme: data };
    } catch {
      const theme = buildOfflineTheme(payload.animeOrGame, payload.moodPrompt);
      localState.themes = [theme, ...localState.themes];
      return {
        theme,
        notice: '后端离线：已使用本地程序化主题引擎生成暗黑光轨主题。',
      };
    }
  },

  async importScore(formData: FormData): Promise<{ project: ProjectRecord; notice?: string }> {
    try {
      const data = await requestJson<{ project: ProjectRecord; notice?: string }>('/api/import/score', {
        method: 'POST',
        body: formData,
      });
      return data;
    } catch {
      const title = String(formData.get('title') || '未命名鼓谱工程');
      const artist = String(formData.get('artist') || 'Unknown');
      const animeOrGame = String(formData.get('animeOrGame') || '原创主题');
      const bpm = Number(formData.get('bpm') || 132);
      const demo = createSlamDunkDemoScore();
      demo.meta.title = title;
      demo.meta.artist = artist;
      demo.meta.animeOrGame = animeOrGame;
      demo.meta.bpm = Number.isFinite(bpm) && bpm >= 40 ? bpm : 132;

      const project = await this.createProject({
        name: title,
        animeOrGame,
        themeId: PRESET_THEMES[0].id,
        score: demo,
        sourceType: 'pdf',
      });
      return {
        project,
        notice: '本地演示模式：已基于模板创建可编辑鼓谱工程（启动后端后将启用真实解析管线）。',
      };
    }
  },

  async importAudio(formData: FormData): Promise<{ project: ProjectRecord; notice?: string }> {
    try {
      const data = await requestJson<{ project: ProjectRecord; notice?: string }>('/api/import/audio', {
        method: 'POST',
        body: formData,
      });
      return data;
    } catch {
      const title = String(formData.get('title') || '音频提鼓工程');
      const artist = String(formData.get('artist') || 'Unknown');
      const animeOrGame = String(formData.get('animeOrGame') || '原创动漫');
      const bpm = Number(formData.get('bpm') || 140);
      const audioFile = formData.get('file');
      const audioUrl = audioFile instanceof File ? URL.createObjectURL(audioFile) : undefined;

      const demo = createSlamDunkDemoScore();
      demo.meta.title = title;
      demo.meta.artist = artist;
      demo.meta.animeOrGame = animeOrGame;
      demo.meta.bpm = Number.isFinite(bpm) && bpm >= 40 ? bpm : 140;
      if (audioUrl) {
        demo.audio.originalAudioUrl = audioUrl;
      }

      const project = await this.createProject({
        name: title,
        animeOrGame,
        themeId: PRESET_THEMES[0].id,
        score: demo,
        sourceType: 'audio',
      });
      return {
        project,
        notice: '本地演示模式：已挂载本地音频并生成节拍骨架（启动后端与 RTX 5080 Python Worker 后将自动执行 Demucs 抽鼓）。',
      };
    }
  },

  async uploadAsset(file: File): Promise<{ url: string; filename: string }> {
    const fd = new FormData();
    fd.append('file', file);
    try {
      const data = await requestJson<{ url: string; filename: string }>('/api/upload/asset', {
        method: 'POST',
        body: fd,
      });
      return data;
    } catch {
      return {
        url: URL.createObjectURL(file),
        filename: file.name,
      };
    }
  },

  async listRenders(): Promise<RenderJobRecord[]> {
    try {
      const data = await requestJson<RenderJobRecord[] | { jobs: RenderJobRecord[] }>('/api/renders');
      return Array.isArray(data) ? data : data.jobs;
    } catch {
      return localState.renders;
    }
  },

  async enqueueRender(payload: {
    projectId: string;
    themeId: string;
    mode: RenderJobMode;
    projectName?: string;
  }): Promise<RenderJobRecord> {
    try {
      const data = await requestJson<RenderJobRecord | { job: RenderJobRecord }>('/api/renders', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return 'job' in data ? data.job : data;
    } catch {
      const is4k = payload.mode === 'full_4k60';
      const isChorus = payload.mode === 'chorus_preview_10s';
      const now = new Date().toISOString();
      const job: RenderJobRecord = {
        id: `offline-job-${Date.now().toString(36)}`,
        projectId: payload.projectId,
        projectName: payload.projectName || 'KODO Demo',
        themeId: payload.themeId,
        mode: payload.mode,
        status: 'failed',
        progress: 0,
        renderedFrames: 0,
        totalFrames: isChorus ? 600 : 3600,
        fps: 60,
        width: is4k ? 3840 : 1920,
        height: is4k ? 2160 : 1080,
        startSec: 0,
        durationSec: isChorus ? 10 : 60,
        etaSec: null,
        errorMessage: '后端渲染服务 (port 3080) 未连接，请启动 @kodo/server 执行 MP4 离线渲染。',
        createdAt: now,
        updatedAt: now,
      };
      localState.renders = [job, ...localState.renders];
      return job;
    }
  },

  async cancelRender(id: string): Promise<void> {
    try {
      await requestJson(`/api/renders/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch {
      localState.renders = localState.renders.map((j) =>
        j.id === id ? { ...j, status: 'cancelled' } : j
      );
    }
  },

  subscribeRenderStream(
    onUpdate: (jobs: RenderJobRecord[]) => void,
    onSingleJob?: (job: RenderJobRecord) => void
  ): () => void {
    if (typeof EventSource === 'undefined') return () => {};
    let closed = false;
    const es = new EventSource('/api/renders/stream');

    const handlePayload = (raw: string) => {
      if (closed) return;
      try {
        const parsed = JSON.parse(raw) as
          | RenderJobRecord[]
          | { jobs?: RenderJobRecord[]; job?: RenderJobRecord }
          | RenderJobRecord;
        if (Array.isArray(parsed)) {
          onUpdate(parsed);
        } else if ('jobs' in parsed && Array.isArray(parsed.jobs)) {
          onUpdate(parsed.jobs);
        } else if ('job' in parsed && parsed.job) {
          onSingleJob?.(parsed.job);
        } else if ('id' in parsed && 'status' in parsed) {
          onSingleJob?.(parsed as RenderJobRecord);
        }
      } catch {
        // ignore heartbeat / non-JSON comments
      }
    };

    es.onmessage = (ev) => handlePayload(ev.data);
    es.addEventListener('jobs', (ev) => handlePayload((ev as MessageEvent).data));
    es.addEventListener('job', (ev) => handlePayload((ev as MessageEvent).data));
    es.addEventListener('snapshot', (ev) => handlePayload((ev as MessageEvent).data));
    es.addEventListener('update', (ev) => handlePayload((ev as MessageEvent).data));
    es.onerror = () => {
      // EventSource auto-reconnects; keep silent in offline mode
    };

    return () => {
      closed = true;
      es.close();
    };
  },

  async getAISettings(): Promise<AIProviderConfig> {
    try {
      const data = await requestJson<AIProviderConfig | { config: AIProviderConfig }>('/api/settings/ai');
      return 'config' in data ? data.config : data;
    } catch {
      return localState.aiConfig;
    }
  },

  async saveAISettings(config: AIProviderConfig): Promise<AIProviderConfig> {
    try {
      const data = await requestJson<AIProviderConfig | { config: AIProviderConfig }>('/api/settings/ai', {
        method: 'PUT',
        body: JSON.stringify(config),
      });
      return 'config' in data ? data.config : data;
    } catch {
      localState.aiConfig = { ...config };
      return localState.aiConfig;
    }
  },
};
