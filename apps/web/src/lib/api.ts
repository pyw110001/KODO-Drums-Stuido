import {
  DMC, isDevilsThemePrompt, CHAMPLOO, isChamplooThemePrompt,
  KONOHA, isKonohaThemePrompt, ZANARKAND, isZanarkandThemePrompt, LODOSS, isLodossThemePrompt, ZOE2, isZoe2ThemePrompt, LION, isLionThemePrompt,
  getThemeById, isRyuThemePrompt, selectProjectScene,
  PRESET_THEMES, RYU_SHRINE, SUMMER_COAST, studioUrl,
  type AIProviderConfig, type DrumScoreJSON, type ProjectListItem, type ProjectRecord,
  type ScoreVersionInfo, type TrashedProjectInfo,
  type RenderJobMode, type RenderJobRecord, type ThemePackageJSON,
} from '@kodo/shared/catalog';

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

async function offlineProjects(): Promise<ProjectRecord[]> {
  if (!localState.projects.length) {
    const { createBuiltinDemoProjects } = await import('./builtinProjects');
    if (!localState.projects.length) localState.projects = createBuiltinDemoProjects();
  }
  return localState.projects;
}
// Local fallback store when backend is offline
const localState = {
  standalone: false,
  projects: [] as ProjectRecord[],
  trash: [] as { project: ProjectRecord; deletedAt: string }[],
  themes: PRESET_THEMES.map((t) => structuredClone(t)) as ThemePackageJSON[],
  renders: [] as RenderJobRecord[],
  aiConfig: { ...DEFAULT_AI_CONFIG } as AIProviderConfig,
};

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(studioUrl(url), {
    ...init,
    headers: {
      ...(init?.body != null && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    let detail = text;
    try {
      const data = JSON.parse(text);
      detail = data.message || data.error || text;
    } catch { /* A proxy may return plain text. */ }
    throw new Error(String(detail || `HTTP ${res.status}`).slice(0, 280));
  }
  return (await res.json()) as T;
}

function buildOfflineTheme(animeOrGame: string, moodPrompt: string): ThemePackageJSON {
  const key = `${animeOrGame} ${moodPrompt}`.toLowerCase();
  const preset = isDevilsThemePrompt(key) ? DMC : isChamplooThemePrompt(key) ? CHAMPLOO
    : isZanarkandThemePrompt(key) ? ZANARKAND : isLodossThemePrompt(key) ? LODOSS : isKonohaThemePrompt(key) ? KONOHA : isZoe2ThemePrompt(key) ? ZOE2 : isLionThemePrompt(key) ? LION : undefined;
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

  async listProjects(): Promise<{ projects: ProjectListItem[]; offline: boolean }> {
    try {
      // Older servers ignore the query and return complete records, which are also valid.
      const data = await requestJson<ProjectListItem[] | { projects: ProjectListItem[] }>(
        '/api/projects?view=summary'
      );
      const list = Array.isArray(data) ? data : data.projects;
      if (Array.isArray(list)) {
        localState.standalone = false;
        return { projects: list, offline: false };
      }
    } catch {
      // Start standalone mode below.
    }
    localState.standalone = true;
    return { projects: await offlineProjects(), offline: true };
  },

  async getProject(id: string, signal: AbortSignal): Promise<ProjectRecord> {
    const data = await requestJson<ProjectRecord | { project: ProjectRecord }>(
      `/api/projects/${encodeURIComponent(id)}`, { signal }
    );
    const project = 'project' in data ? data.project : data;
    if (project.id !== id || !Array.isArray(project.score?.hits)) {
      throw new Error('Unexpected project response');
    }
    return project;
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
    if (!localState.standalone) {
      const data = await requestJson<ProjectRecord | { project: ProjectRecord }>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({ ...payload, score }),
      });
      return 'project' in data ? data.project : data;
    } else {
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
      if (localState.standalone || project.score.audio.originalAudioUrl?.startsWith('blob:')) {
        throw new Error('Local preview only');
      }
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

  async changeProjectScene(id: string, themeId: string): Promise<ProjectRecord> {
    if (localState.standalone) {
      const project = localState.projects.find(p => p.id === id);
      const theme = localState.themes.find(t => t.id === themeId);
      if (!project || !theme) throw new Error('Unknown project or scene');
      const updated = { ...project, ...selectProjectScene(project, theme) };
      localState.projects = localState.projects.map(p => p.id === id ? updated : p);
      return updated;
    }
    return requestJson('/api/projects/' + encodeURIComponent(id) + '/scene', {
      method: 'PUT', body: JSON.stringify({ themeId }),
    });
  },

  async deleteProject(id: string): Promise<void> {
    if (localState.standalone) {
      const project = localState.projects.find(p => p.id === id);
      if (!project) throw new Error('Unknown project');
      localState.trash.unshift({ project, deletedAt: new Date().toISOString() });
      localState.projects = localState.projects.filter(p => p.id !== id);
      return;
    }
    await requestJson(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async listTrash(signal?: AbortSignal): Promise<TrashedProjectInfo[]> {
    if (localState.standalone) return localState.trash.map(({ project, deletedAt }) => ({
      id: project.id, name: project.name, themeId: project.themeId,
      totalMeasures: project.score.meta.totalMeasures, deletedAt,
    }));
    return requestJson('/api/trash/projects', { signal });
  },

  async restoreProject(id: string): Promise<ProjectRecord> {
    if (localState.standalone) {
      const entry = localState.trash.find(item => item.project.id === id);
      if (!entry || localState.projects.some(p => p.id === id)) throw new Error('Cannot restore project');
      localState.trash = localState.trash.filter(item => item !== entry);
      localState.projects = [entry.project, ...localState.projects];
      return entry.project;
    }
    return requestJson('/api/projects/' + encodeURIComponent(id) + '/restore', { method: 'POST' });
  },

  async listScoreVersions(id: string, signal?: AbortSignal): Promise<ScoreVersionInfo[]> {
    if (localState.standalone) return [];
    return requestJson('/api/projects/' + encodeURIComponent(id) + '/versions', { signal });
  },

  async getScoreVersion(id: string, versionId: string, signal?: AbortSignal): Promise<DrumScoreJSON> {
    return requestJson('/api/projects/' + encodeURIComponent(id) + '/versions/' + encodeURIComponent(versionId), { signal });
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
      if (localState.standalone || theme.scene3d?.arenaModelUrl?.startsWith('blob:')) {
        throw new Error('Local preview only');
      }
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

  async importSource(mode: 'sheet' | 'audio', formData: FormData): Promise<{ project: ProjectRecord; notice?: string }> {
    const file = formData.get('file');
    if (file instanceof File && !localState.standalone) {
      // A rejected upload must not silently create a different score from a demo.
      return requestJson(mode === 'sheet' ? '/api/import/score' : '/api/import/audio', {
        method: 'POST', body: formData,
      });
    }

    // Intentionally skipped source, or standalone preview without a server.
    const { createSlamDunkDemoScore } = await import('./builtinProjects');
    const score = createSlamDunkDemoScore();
    const title = String(formData.get('title') || '未命名鼓谱');
    const animeOrGame = String(formData.get('animeOrGame') || '原创主题');
    const bpm = Number(formData.get('bpm'));
    score.meta = {
      ...score.meta, title, animeOrGame, artist: String(formData.get('artist') || 'Unknown'),
      bpm: Number.isFinite(bpm) && bpm >= 40 && bpm <= 260 ? bpm : 132,
    };
    const audio = mode === 'sheet' ? formData.get('audioFile') : file;
    if (audio instanceof File) {
      const asset = await this.uploadAsset(audio);
      score.audio.originalAudioUrl = asset.url;
      score.audio.originalAudioPath = asset.path;
    }
    const project = await this.createProject({
      name: title, animeOrGame, themeId: String(formData.get('themeId') || PRESET_THEMES[0].id),
      score, sourceType: mode === 'sheet' ? 'pdf' : 'audio',
    });
    return {
      project,
      notice: localState.standalone ? '离线演示模式，使用模板鼓谱。更改仅保留在当前页面。' : undefined,
    };
  },

  async uploadAsset(file: File, signal?: AbortSignal): Promise<{ url: string; filename: string; path?: string }> {
    if (localState.standalone) return { url: URL.createObjectURL(file), filename: file.name };
    const fd = new FormData();
    fd.append('file', file);
    return requestJson('/api/upload/asset', { method: 'POST', body: fd, signal });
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
      es = new EventSource(studioUrl('/api/renders/stream' + (onSingleJob ? '?updates=delta' : '')));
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
    if (localState.standalone) return localState.aiConfig;
    const data = await requestJson<AIProviderConfig | { config: AIProviderConfig }>('/api/settings/ai');
    return 'config' in data ? data.config : data;
  },

  async saveAISettings(config: AIProviderConfig): Promise<AIProviderConfig> {
    if (localState.standalone) {
      localState.aiConfig = { ...config };
      return localState.aiConfig;
    }
    const data = await requestJson<AIProviderConfig | { config: AIProviderConfig }>('/api/settings/ai', {
      method: 'PUT',
      body: JSON.stringify(config),
    });
    return 'config' in data ? data.config : data;
  },
};
