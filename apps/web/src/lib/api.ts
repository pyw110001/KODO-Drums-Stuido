import {
  createForcesProject,
  createKiramekuTokiFullScore,
  DMC, isDevilsThemePrompt, createDevilsProject,
  CHAMPLOO, isChamplooThemePrompt, createChamplooProject,
  KONOHA, isKonohaThemePrompt, createKonohaProject,
  ZOE2, isZoe2ThemePrompt, createZoe2Project,
  LION, isLionThemePrompt,
  createLangressiaProject,
  createRyuProject,
  createSlamDunkDemoScore,
  getThemeById,
  isRyuThemePrompt,
  KIRAMEKU_TOKI_PROJECT_ID,
  PRESET_THEMES,
  RYU_SHRINE,
  SUMMER_COAST,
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
    themeId: SUMMER_COAST,
    score: createKiramekuTokiFullScore(),
    createdAt: now,
    updatedAt: now,
    sourceType: 'demo',
    thumbnailAccent: getThemeById(SUMMER_COAST).palette.accentPrimary,
  };
}

export function createBuiltinDemoProject(): ProjectRecord {
  const now = new Date().toISOString();
  return {
    id: 'slam-dunk-demo',
    name: '好想大声说爱你',
    animeOrGame: '灌篮高手 / SLAM DUNK',
    themeId: SUMMER_COAST,
    score: createSlamDunkDemoScore(),
    createdAt: now,
    updatedAt: now,
    sourceType: 'demo',
    thumbnailAccent: getThemeById(SUMMER_COAST).palette.accentPrimary,
  };
}

export function createBuiltinDemoProjects(): ProjectRecord[] {
  // Allow a direct stage link to paint the correct scene before hydration.
  // Only the server project has access to the original recording.
  return [
    createKiramekuShowcaseProject(),
    createBuiltinDemoProject(),
    createForcesProject(new Date().toISOString()),
    createRyuProject(new Date().toISOString()),
    createDevilsProject(new Date().toISOString()),
    createChamplooProject(new Date().toISOString()),
    createKonohaProject(new Date().toISOString()),
    createZoe2Project(new Date().toISOString()),
    createLangressiaProject(new Date().toISOString()),
  ];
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
  const preset = isDevilsThemePrompt(key) ? DMC : isChamplooThemePrompt(key) ? CHAMPLOO
    : isKonohaThemePrompt(key) ? KONOHA : isZoe2ThemePrompt(key) ? ZOE2 : isLionThemePrompt(key) ? LION : undefined;
  if (preset) {
    const base = structuredClone(getThemeById(preset));
    base.id = 'custom-' + base.scene3d!.edition + '-' + Date.now().toString(36);
    if (moodPrompt.trim()) base.name += ' · ' + moodPrompt.trim().slice(0,14);
    return base;
  }
  if (isRyuThemePrompt(key)) {
    const base = structuredClone(getThemeById(RYU_SHRINE));
    base.id = `custom-ryu-${Date.now().toString(36)}`;
    if (moodPrompt.trim()) base.name = `${animeOrGame || base.name} · ${moodPrompt.trim().slice(0, 14)}`;
    return base;
  }
  const isKamakura =
    key.includes('镰仓') ||
    key.includes('kamakura') ||
    key.includes('湘南') ||
    key.includes('江之电') ||
    key.includes('enoden') ||
    key.includes('海滨') ||
    key.includes('道口');
  const base = structuredClone(
    isKamakura ? getThemeById(SUMMER_COAST) : PRESET_THEMES[0]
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
  } else if (key.includes('鬼灭') || key.includes('demon') || key.includes('绯')) {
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
      const data = await requestJson<ProjectRecord[] | { projects: ProjectRecord[] }>(
        '/api/projects'
      );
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
        {
          id: 'sec-1',
          label: '前奏 INTRO',
          startMeasure: 1,
          endMeasure: 4,
          energy: 0.7,
          moodTag: 'calm_build',
        },
        {
          id: 'sec-2',
          label: '主歌 A1',
          startMeasure: 5,
          endMeasure: 12,
          energy: 0.75,
          moodTag: 'groove',
        },
        {
          id: 'sec-3',
          label: '副歌 CHORUS',
          startMeasure: 13,
          endMeasure: 16,
          energy: 1.0,
          moodTag: 'explosive_chorus',
        },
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
          localState.themes.find((t) => t.id === payload.themeId)?.palette.accentPrimary ??
          '#FF4D29',
      };
      localState.projects = [created, ...localState.projects];
      return created;
    }
  },

  async updateProject(project: ProjectRecord, requireServer = false): Promise<ProjectRecord> {
    try {
      const data = await requestJson<ProjectRecord | { project: ProjectRecord }>(
        `/api/projects/${encodeURIComponent(project.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(project),
        }
      );
      return 'project' in data ? data.project : data;
    } catch (err) {
      if (requireServer) throw err;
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
      const data = await requestJson<ThemePackageJSON[] | { themes: ThemePackageJSON[] }>(
        '/api/themes'
      );
      const list = Array.isArray(data) ? data : data.themes;
      return { themes: list.length > 0 ? list : PRESET_THEMES, offline: false };
    } catch {
      return { themes: localState.themes, offline: true };
    }
  },

  async updateTheme(theme: ThemePackageJSON, requireServer = false): Promise<ThemePackageJSON> {
    try {
      const data = await requestJson<ThemePackageJSON | { theme: ThemePackageJSON }>(
        `/api/themes/${encodeURIComponent(theme.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(theme),
        }
      );
      return 'theme' in data ? data.theme : data;
    } catch (err) {
      if (requireServer) throw err;
      localState.themes = localState.themes.map((t) => (t.id === theme.id ? theme : t));
      return theme;
    }
  },

  async generateTheme(payload: {
    animeOrGame: string;
    moodPrompt: string;
  }): Promise<{ theme: ThemePackageJSON; notice?: string }> {
    try {
      const data = await requestJson<
        ThemePackageJSON | { theme: ThemePackageJSON; notice?: string }
      >('/api/themes/generate', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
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
      const data = await requestJson<{ project: ProjectRecord; notice?: string }>(
        '/api/import/score',
        {
          method: 'POST',
          body: formData,
        }
      );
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
        themeId: String(formData.get('themeId') || PRESET_THEMES[0].id),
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
      const data = await requestJson<{ project: ProjectRecord; notice?: string }>(
        '/api/import/audio',
        {
          method: 'POST',
          body: formData,
        }
      );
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
        themeId: String(formData.get('themeId') || PRESET_THEMES[0].id),
        score: demo,
        sourceType: 'audio',
      });
      return {
        project,
        notice:
          '本地演示模式：已挂载本地音频并生成节拍骨架（启动后端与 RTX 5080 Python Worker 后将自动执行 Demucs 抽鼓）。',
      };
    }
  },

  async uploadAsset(file: File): Promise<{ url: string; filename: string; path?: string }> {
    const fd = new FormData();
    fd.append('file', file);
    try {
      const data = await requestJson<{ url: string; filename: string; path?: string }>('/api/upload/asset', {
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

  async listRenders(requireServer = false): Promise<RenderJobRecord[]> {
    try {
      const data = await requestJson<RenderJobRecord[] | { jobs: RenderJobRecord[] }>(
        '/api/renders'
      );
      return Array.isArray(data) ? data : data.jobs;
    } catch (error) {
      if (requireServer) throw error;
      return localState.renders;
    }
  },

  async enqueueRender(payload: {
    projectId: string;
    themeId: string;
    mode: RenderJobMode;
    startSec?: number;
    durationSec?: number;
    projectName?: string;
  }): Promise<RenderJobRecord> {
    const data = await requestJson<RenderJobRecord | { job: RenderJobRecord }>('/api/renders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return 'job' in data ? data.job : data;
  },

  async cancelRender(id: string): Promise<void> {
    await requestJson(`/api/renders/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  subscribeRenderStream(
    onUpdate: (jobs: RenderJobRecord[]) => void,
    onSingleJob?: (job: RenderJobRecord) => void
  ): () => void {
    if (typeof EventSource === 'undefined') return () => {};
    let closed = false;
    let es: EventSource;
    let retry: number | undefined;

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

    const connect = () => {
      if (closed) return;
      es = new EventSource('/api/renders/stream');
      const receive = (ev: MessageEvent) => handlePayload(ev.data);
      es.onmessage = receive;
      for (const name of ['jobs', 'job', 'snapshot', 'update']) {
        es.addEventListener(name, receive as EventListener);
      }
      es.onerror = () => {
        // EventSource retries dropped connections, but terminates on proxy HTTP errors.
        if (!closed && es.readyState === EventSource.CLOSED) {
          window.clearTimeout(retry);
          retry = window.setTimeout(connect, 4000);
        }
      };
    };
    connect();

    return () => {
      closed = true;
      window.clearTimeout(retry);
      es.close();
    };
  },

  async getAISettings(): Promise<AIProviderConfig> {
    try {
      const data = await requestJson<AIProviderConfig | { config: AIProviderConfig }>(
        '/api/settings/ai'
      );
      return 'config' in data ? data.config : data;
    } catch {
      return localState.aiConfig;
    }
  },

  async saveAISettings(config: AIProviderConfig): Promise<AIProviderConfig> {
    try {
      const data = await requestJson<AIProviderConfig | { config: AIProviderConfig }>(
        '/api/settings/ai',
        {
          method: 'PUT',
          body: JSON.stringify(config),
        }
      );
      return 'config' in data ? data.config : data;
    } catch {
      localState.aiConfig = { ...config };
      return localState.aiConfig;
    }
  },
};
