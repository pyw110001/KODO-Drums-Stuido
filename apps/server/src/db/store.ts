import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';
import { nanoid } from 'nanoid';
import {
  FORCES_AUDIO_FILE,
  createForcesProject,
  DMC_AUDIO_FILE, DMC_PROJECT_ID, createDevilsProject,
  CHAMPLOO_AUDIO_FILE, CHAMPLOO_PROJECT_ID, createChamplooProject,
  KONOHA_AUDIO_FILE, KONOHA_PROJECT_ID, createKonohaProject,
  ZANARKAND, FF10_AUDIO_FILE, FF10_PROJECT_ID, createFF10Project,
  LODOSS, LODOSS_AUDIO_FILE, LODOSS_PROJECT_ID, createLodossProject,
  ZOE2, ZOE2_AUDIO_FILE, ZOE2_PROJECT_ID, ZOE2_PROJECT_NAME, createZoe2Project,
  LANGRESSIA_AUDIO_FILE, LANGRESSIA_PROJECT_ID, createLangressiaProject,
  RYU_AUDIO_FILE,
  RYU_PROJECT_ID,
  createRyuProject,
  KIRAMEKU_TOKI_PROJECT_ID,
  PRESET_THEMES,
  SUMMER_COAST,
  currentThemeId,
  getThemeById,
  getScoreDurationSec,
  projectSceneId,
  selectProjectScene,
  createKiramekuTokiFullScore,
  createSlamDunkDemoScore,
  type AIProviderConfig,
  type DrumScoreJSON,
  type ProjectRecord,
  type ProjectSummary,
  type ScoreVersionInfo,
  type TrashedProjectInfo,
  type RenderJobRecord,
  type ThemePackageJSON,
} from '@kodo/shared';
import { ASSETS_DIR, DATA_DIR, DB_FILE, RENDERS_DIR, TEMP_DIR } from '../config.js';

export interface DatabaseSchema {
  version: number;
  projects: ProjectRecord[];
  trash?: { project: ProjectRecord; deletedAt: string }[];
  scoreVersions?: { projectId: string; info: ScoreVersionInfo; gzip: string }[];
  seededAudioProjectIds?: string[];
  seededExerciseIds?: string[];
  themes: ThemePackageJSON[];
  renderJobs: RenderJobRecord[];
  aiSettings: AIProviderConfig;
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
  imageModel: '',
  audioWorkerUrl: 'http://127.0.0.1:3081',
  drumTranscriberMode: 'local_demucs_adt',
  externalAudioApiKey: '',
};

function cloneDeep<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

// Existing installations cache built-in labels. Update only the returned
// copies of original preset strings, keeping edits and stored data intact.
function projectLabels<T extends ProjectRecord | ProjectSummary>(project: T): T {
  if (project.id !== ZOE2_PROJECT_ID) return project;
  if (project.name === 'Beyond the Bounds · ZOE2 驾驶舱') project.name = ZOE2_PROJECT_NAME;
  for (const section of project.score.sections ?? []) {
    if (section.id === 'zoe2-section-15' && section.label === '引擎预热') section.label = '序章 · 渐强';
    if (section.id === 'zoe2-section-39' && section.label === '峡谷追击') section.label = '双人对峙';
  }
  return project;
}

function themeLabels(theme: ThemePackageJSON): ThemePackageJSON {
  if (theme.id === ZANARKAND && theme.scene3d && String(theme.scene3d.hihatStyle) === 'chibi_aeons') {
    const preset = getThemeById(ZANARKAND);
    theme.scene3d.hihatStyle = 'chibi_ff10';
    if (theme.description?.includes('希瓦随镲片欢呼')) theme.description = preset.description;
    if (theme.tags?.join('|') === '扎纳尔坎德|召唤兽头像|3D|Battle Theme') theme.tags = [...preset.tags];
    for (const key of ['hihat','ride','crash'] as const) {
      const motif = theme.pieceMotifs?.[key];
      if (motif?.label === '希瓦') motif.label = preset.pieceMotifs[key].label;
    }
  }
  if (theme.id === LODOSS) {
    const preset = getThemeById(LODOSS);
    if (theme.scene3d?.noteStyle === 'heraldry') theme.scene3d.noteStyle = 'lodoss_dragons';
    for (const config of [theme.rhythmTheme, theme.scene3d?.rhythmTheme]) {
      if (config?.ballStyle === 'heraldry') config.ballStyle = 'lodoss_dragons';
    }
    if (theme.description === preset.description.replace('五色魔龙', '剑盾')) theme.description = preset.description;
    if (theme.tags?.join('|') === '云海终幕|金龙|3D|双骑') theme.tags = [...preset.tags];
    for (const key of ['kick', 'snare', 'toms'] as const) {
      const motif = theme.pieceMotifs?.[key];
      if (motif?.label === (key === 'kick' ? '骑士剑' : '纹章盾')) {
        const current = preset.pieceMotifs[key];
        const originalColor = key === 'kick' ? '#74D7C9' : '#E67756';
        if (motif.primaryColor === originalColor) motif.primaryColor = current.primaryColor;
        if (motif.glowColor === (key === 'kick' ? '#FFCE78' : '#FFEECC')) motif.glowColor = current.glowColor;
        if (motif.hitVfx === 'slash_streak') motif.hitVfx = current.hitVfx;
        motif.label = current.label;
        motif.flyingSvgPath = current.flyingSvgPath;
      }
    }
    return theme;
  }
  if (theme.id !== ZOE2) return theme;
  const preset = getThemeById(ZOE2);
  const oldName = 'ZONE OF THE ENDERS 2 · 驾驶舱';
  if (theme.name === oldName) theme.name = preset.name;
  if (theme.scene3d?.arenaLabel === oldName) theme.scene3d.arenaLabel = preset.name;
  if (theme.description === '驾驶舱里，锁定环追踪夕阳下的机甲。底鼓和军鼓射出红、青两色的飞翼弹，六台机甲随镲声切换表情。') {
    theme.description = preset.description;
  }
  if (theme.tags?.join('|') === '驾驶舱|机甲|3D|Beyond the Bounds') theme.tags = [...preset.tags];
  return theme;
}

// Repair old cross-scene selections without rewriting scores, theme edits or edit times.
function restoreProjectScene(project: ProjectRecord, themes: ThemePackageJSON[]): boolean {
  if (project.originalThemeId && !themes.some(t => t.id === project.themeId)) {
    project.themeId = project.originalThemeId;
    delete project.originalThemeId;
    project.themeId = projectSceneId(project);
    project.thumbnailAccent = themes.find(t => t.id === project.themeId)?.palette.accentPrimary ?? project.thumbnailAccent;
    return true;
  }
  const themeId = projectSceneId(project);
  if (themeId === project.themeId) return false;
  project.themeId = themeId;
  const theme = themes.find(t => t.id === themeId);
  if (theme) project.thumbnailAccent = theme.palette.accentPrimary;
  return true;
}

function createKiramekuProject(timestamp: string): ProjectRecord {
  return {
    id: KIRAMEKU_TOKI_PROJECT_ID,
    name: '捕捉闪耀的瞬间 (煌めく瞬間に捕われて)',
    animeOrGame: '灌篮高手 ED3 / SLAM DUNK',
    themeId: SUMMER_COAST,
    score: createKiramekuTokiFullScore(),
    createdAt: timestamp,
    updatedAt: timestamp,
    sourceType: 'demo',
    thumbnailAccent: getThemeById(SUMMER_COAST).palette.accentPrimary,
  };
}

function createInitialSeed(): DatabaseSchema {
  return {
    version: 3,
    projects: [createKiramekuProject(new Date().toISOString())],
    themes: cloneDeep(PRESET_THEMES),
    renderJobs: [],
    aiSettings: cloneDeep(DEFAULT_AI_CONFIG),
  };
}

// The full recording has the same title. Retire only the stock short chart,
// keeping renamed projects, edited scores and the independent render history.
function isRetiredDemo(project: ProjectRecord): boolean {
  if (project.id !== 'slam-dunk-demo' || project.sourceType !== 'demo') return false;
  const stock = createSlamDunkDemoScore();
  return project.name === stock.meta.title && project.animeOrGame === stock.meta.animeOrGame &&
    isDeepStrictEqual(project.score, stock);
}

const legacyLionAudio = '/api/assets/LANGRESSIA1.mp3';

// The old preset's score excludes the machine-specific recording path.
// An edited score belongs to its old recording, even if only its mix changed.
function migrateLionRecording(db: DatabaseSchema): boolean {
  const index = db.projects.findIndex(p => p.id === LANGRESSIA_PROJECT_ID);
  const previous = db.projects[index];
  if (previous?.score.audio?.originalAudioUrl !== legacyLionAudio) return false;
  const recording = path.join(ASSETS_DIR, LANGRESSIA_AUDIO_FILE);
  if (!fs.statSync(recording, { throwIfNoEntry: false })?.isFile()) return false;
  const normalized = JSON.stringify(previous.score, (key, value) =>
    key === 'originalAudioPath' ? undefined : value);
  const unchanged = previous.name === 'LANGRESSIA1 · 林间冲锋' &&
    previous.animeOrGame === '狮骑 · 林间冲锋' &&
    createHash('sha256').update(normalized).digest('hex') ===
      'ffc003d75dc5c7176844670ae883f30d11e67adb81cec64b832a9aa16026c7b1';
  if (!unchanged) {
    db.projects.push({ ...previous, id: 'lion-archive-' + nanoid(8) });
  }
  const next = createLangressiaProject(new Date().toISOString(), recording);
  db.projects[index] = { ...next, createdAt: previous.createdAt };
  return true;
}

// An existing workspace may receive the local recording after its first run.
// Remember the first import independently of projects so a deletion persists.
function seedLocalRecordings(db: DatabaseSchema): boolean {
  let changed = migrateLionRecording(db);
  for (const [id, file, create] of [
    [RYU_PROJECT_ID, RYU_AUDIO_FILE, createRyuProject],
    [DMC_PROJECT_ID, DMC_AUDIO_FILE, createDevilsProject],
    [CHAMPLOO_PROJECT_ID, CHAMPLOO_AUDIO_FILE, createChamplooProject],
    [KONOHA_PROJECT_ID, KONOHA_AUDIO_FILE, createKonohaProject],
    [FF10_PROJECT_ID, FF10_AUDIO_FILE, createFF10Project],
    [LODOSS_PROJECT_ID, LODOSS_AUDIO_FILE, createLodossProject],
    [ZOE2_PROJECT_ID, ZOE2_AUDIO_FILE, createZoe2Project],
    [LANGRESSIA_PROJECT_ID, LANGRESSIA_AUDIO_FILE, createLangressiaProject],
  ] as const) {
    if (db.seededAudioProjectIds?.includes(id) || db.trash?.some(item => item.project.id === id)) continue;
    if (!db.projects.some(p => p.id === id)) {
      const audioPath = path.join(ASSETS_DIR, file);
      if (!fs.statSync(audioPath, { throwIfNoEntry: false })?.isFile()) continue;
      db.projects.push(create(new Date().toISOString(), audioPath));
    }
    (db.seededAudioProjectIds ??= []).push(id);
    changed = true;
  }
  return changed;
}

export class LocalStore {
  private state: DatabaseSchema;

  constructor() {
    this.ensureDirectories();
    this.state = this.loadOrSeed();
  }

  private ensureDirectories(): void {
    for (const dir of [DATA_DIR, ASSETS_DIR, RENDERS_DIR, TEMP_DIR]) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  private loadOrSeed(): DatabaseSchema {
    if (!fs.existsSync(DB_FILE)) {
      const seed = createInitialSeed();
      const forcesPath = path.join(ASSETS_DIR, FORCES_AUDIO_FILE);
      if (fs.existsSync(forcesPath)) {
        seed.projects.push(createForcesProject(new Date().toISOString(), forcesPath));
      }
      seedLocalRecordings(seed);
      this.writeAtomic(seed);
      return seed;
    }

    try {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      const seed = createInitialSeed();

      const merged: DatabaseSchema = {
        version: Math.max(3, parsed.version ?? 1),
        projects: Array.isArray(parsed.projects) ? parsed.projects : seed.projects,
        ...(Array.isArray(parsed.trash) ? { trash: parsed.trash } : {}),
        ...(Array.isArray(parsed.scoreVersions) ? { scoreVersions: parsed.scoreVersions } : {}),
        seededAudioProjectIds: Array.isArray(parsed.seededAudioProjectIds)
          ? parsed.seededAudioProjectIds : [],
        // Keep legacy drill markers when loading an older local library.
        ...(Array.isArray(parsed.seededExerciseIds) ? { seededExerciseIds: parsed.seededExerciseIds } : {}),
        themes: Array.isArray(parsed.themes) ? parsed.themes : seed.themes,
        renderJobs: Array.isArray(parsed.renderJobs) ? parsed.renderJobs : [],
        aiSettings: {
          ...cloneDeep(DEFAULT_AI_CONFIG),
          ...(parsed.aiSettings ?? {}),
        },
      };

      // Keep edits to the current presets and any user-created themes.
      // Retired built-ins must not reappear when a stale client saves a project.
      let dirty = seedLocalRecordings(merged) || (parsed.version ?? 1) < 3;
      const active = merged.themes.filter(t => currentThemeId(t.id) === t.id);
      dirty ||= active.length !== merged.themes.length;
      for (const theme of active) {
        const style = theme.scene3d?.animeStyle;
        if (style && style.renderMode !== 'anime') {
          style.renderMode = 'anime';
          dirty = true;
        }
      }
      const builtIns = PRESET_THEMES.map(preset => {
        const saved = active.find(t => t.id === preset.id);
        if (!saved) {
          dirty = true;
          return cloneDeep(preset);
        }
        if (!saved.scene3d && preset.scene3d) {
          saved.scene3d = cloneDeep(preset.scene3d);
          dirty = true;
        }
        return saved;
      });
      merged.themes = [
        ...builtIns,
        ...active.filter(t => !builtIns.some(p => p.id === t.id)),
      ];
      const projects = merged.projects.filter(project => !isRetiredDemo(project));
      if (projects.length !== merged.projects.length) {
        merged.projects = projects;
        dirty = true;
      }
      for (const project of merged.projects) {
        if (restoreProjectScene(project, merged.themes)) dirty = true;
      }
      if ((parsed.version ?? 1) < 3) {
        const backup = DB_FILE + '.pre-anime-only.bak';
        if (!fs.existsSync(backup)) fs.copyFileSync(DB_FILE, backup, fs.constants.COPYFILE_EXCL);
      }

      // Guarantee the built-in Kamakura Crossing flagship project exists alongside existing projects
      if (!merged.projects.some((p) => p.id === KIRAMEKU_TOKI_PROJECT_ID) &&
          !merged.trash?.some(entry => entry.project.id === KIRAMEKU_TOKI_PROJECT_ID)) {
        merged.projects.unshift(createKiramekuProject(new Date().toISOString()));
        dirty = true;
      }

      // Recover any stale in-flight render jobs from a previous crash/restart
      for (const job of merged.renderJobs) {
        if (
          job.status === 'queued' ||
          job.status === 'bundling' ||
          job.status === 'rendering' ||
          job.status === 'muxing'
        ) {
          job.status = 'failed';
          job.errorMessage = 'Server restarted before render completed';
          job.updatedAt = new Date().toISOString();
          dirty = true;
        }
      }

      if (dirty) {
        this.writeAtomic(merged);
      }
      return merged;
    } catch (err) {
      throw new Error('Cannot load Kodo database. Original data preserved. ' + String(err));
    }
  }

  private writeAtomic(data: DatabaseSchema): void {
    const serialized = JSON.stringify(data, null, 2);
    const tmpPath = `${DB_FILE}.${process.pid}.${nanoid(8)}.tmp`;
    try {
      fs.writeFileSync(tmpPath, serialized, { encoding: 'utf-8', flag: 'wx' });
      fs.renameSync(tmpPath, DB_FILE);
    } catch (error) {
      // If a file is locked or the disk is full, leave the previous database intact.
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
        try { fs.unlinkSync(tmpPath); } catch { /* No temporary file or still locked. */ }
      }
      throw error;
    }
  }

  private persist(change: Partial<DatabaseSchema>): void {
    // Readers must never see a failed save, even between a failure and a retry.
    const next = { ...this.state, ...change };
    this.writeAtomic(next);
    this.state = next;
  }

  // --- Projects ---
  getCounts() {
    const { projects, themes, renderJobs } = this.state;
    return { projects: projects.length, themes: themes.length, renderJobs: renderJobs.length };
  }

  listProjectSummaries(): ProjectSummary[] {
    // Resolve the legacy gym recording before omitting the audio object. Clone only
    // the fields that leave the store so label migration never touches a saved score.
    const summaries = this.state.projects.map(project => {
      const { score, ...metadata } = project;
      return {
        ...metadata,
        themeId: projectSceneId(project),
        score: { meta: score.meta, sections: score.sections },
        hitCount: score.hits.length,
        durationSec: getScoreDurationSec(score),
        hasOriginalAudio: Boolean(score.audio.originalAudioUrl),
      };
    });
    return cloneDeep(summaries).map(projectLabels).sort(
      (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
    );
  }

  listProjects(): ProjectRecord[] {
    return cloneDeep(this.state.projects).map(projectLabels).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  getProject(id: string): ProjectRecord | undefined {
    const found = this.state.projects.find((p) => p.id === id);
    return found ? projectLabels(cloneDeep(found)) : undefined;
  }

  createProject(
    input: Omit<ProjectRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): ProjectRecord {
    const now = new Date().toISOString();
    const record: ProjectRecord = {
      ...cloneDeep(input),
      id: input.id || `proj-${nanoid(8)}`,
      createdAt: now,
      updatedAt: now,
    };
    restoreProjectScene(record, this.state.themes);
    this.persist({ projects: [record, ...this.state.projects] });
    return cloneDeep(record);
  }

  updateProject(
    id: string,
    patch: Partial<Omit<ProjectRecord, 'id' | 'createdAt'>>
  ): ProjectRecord | undefined {
    const idx = this.state.projects.findIndex((p) => p.id === id);
    if (idx === -1) return undefined;
    const existing = this.state.projects[idx];
    const updated: ProjectRecord = {
      ...existing,
      ...cloneDeep(patch),
      // Older editors may include a previously selected scene when saving a score.
      themeId: existing.themeId,
      originalThemeId: existing.originalThemeId,
      thumbnailAccent: existing.thumbnailAccent,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };
    const projects = this.state.projects.slice();
    projects[idx] = updated;
    // Render preparation also saves the project. Only an actual score change
    // earns a version. The snapshot and edit commit in the same atomic rename.
    if (patch.score && !isDeepStrictEqual(existing.score, updated.score)) {
      const { score } = existing;
      const info: ScoreVersionInfo = {
        id: nanoid(), savedAt: existing.updatedAt, title: score.meta.title || existing.name,
        bpm: score.meta.bpm, totalMeasures: score.meta.totalMeasures, hitCount: score.hits.length,
      };
      const gzip = gzipSync(JSON.stringify(score), { level: 1 }).toString('base64');
      let retained = 0;
      const older = (this.state.scoreVersions ?? []).filter(v => v.projectId !== id || ++retained < 10);
      this.persist({ projects, scoreVersions: [{ projectId: id, info, gzip }, ...older] });
    } else {
      this.persist({ projects });
    }
    return cloneDeep(updated);
  }

  listScoreVersions(id: string): ScoreVersionInfo[] | undefined {
    if (!this.state.projects.some(p => p.id === id)) return undefined;
    return cloneDeep((this.state.scoreVersions ?? []).filter(v => v.projectId === id).map(v => v.info));
  }

  getScoreVersion(id: string, versionId: string): DrumScoreJSON | undefined {
    if (!this.state.projects.some(p => p.id === id)) return undefined;
    const version = this.state.scoreVersions?.find(v => v.projectId === id && v.info.id === versionId);
    return version && JSON.parse(gunzipSync(Buffer.from(version.gzip, 'base64')).toString('utf8'));
  }

  changeProjectScene(id: string, themeId: string) {
    const project = this.state.projects.find(p => p.id === id);
    if (!project) return undefined;
    const theme = this.state.themes.find(t => t.id === themeId);
    if (!theme) return null;
    if (project.themeId === themeId) return this.getProject(id);
    const next = { ...project, ...selectProjectScene(project, theme) };
    this.persist({ projects: this.state.projects.map(p => p.id === id ? next : p) });
    return projectLabels(cloneDeep(next));
  }

  deleteProject(id: string): boolean {
    const project = this.state.projects.find(p => p.id === id);
    if (!project) return false;
    const entry = { project, deletedAt: new Date().toISOString() };
    this.persist({
      projects: this.state.projects.filter(p => p.id !== id),
      trash: [entry, ...(this.state.trash ?? [])],
    });
    return true;
  }

  listTrash(): TrashedProjectInfo[] {
    return (this.state.trash ?? []).map(({ project, deletedAt }) => ({
      id: project.id, name: project.name, themeId: projectSceneId(project),
      deletedAt, totalMeasures: project.score.meta.totalMeasures,
    }));
  }

  hasProjectId(id: string) {
    return this.state.projects.some(p => p.id === id) ||
      !!this.state.trash?.some(entry => entry.project.id === id);
  }

  restoreProject(id: string): ProjectRecord | null | undefined {
    const trash = this.state.trash ?? [];
    const entry = trash.find(item => item.project.id === id);
    if (!entry) return undefined;
    if (this.state.projects.some(p => p.id === id)) return null;
    const restored = cloneDeep(entry.project);
    restoreProjectScene(restored, this.state.themes);
    this.persist({ projects: [restored, ...this.state.projects], trash: trash.filter(item => item !== entry) });
    return projectLabels(cloneDeep(restored));
  }

  // --- Themes ---
  listThemes(): ThemePackageJSON[] {
    return cloneDeep(this.state.themes).map(themeLabels);
  }

  getTheme(id: string): ThemePackageJSON | undefined {
    const found = this.state.themes.find((t) => t.id === id);
    return found ? themeLabels(cloneDeep(found)) : undefined;
  }

  upsertTheme(theme: ThemePackageJSON): ThemePackageJSON {
    if (currentThemeId(theme.id) !== theme.id) throw new Error('Retired scene');
    const copy = cloneDeep(theme);
    if (copy.scene3d?.animeStyle) copy.scene3d.animeStyle.renderMode = 'anime';
    const themes = this.state.themes.slice();
    const idx = themes.findIndex((t) => t.id === copy.id);
    if (idx >= 0 && isDeepStrictEqual(themes[idx], copy)) return copy;
    if (idx >= 0) themes[idx] = copy;
    else themes.unshift(copy);
    this.persist({ themes });
    return cloneDeep(copy);
  }

  deleteTheme(id: string): boolean {
    const themes = this.state.themes.filter(t => t.id !== id);
    if (themes.length === this.state.themes.length) return false;
    this.persist({ themes });
    return true;
  }

  // --- Render Jobs ---
  listRenderJobs(): RenderJobRecord[] {
    return cloneDeep(this.state.renderJobs).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  getRenderJob(id: string): RenderJobRecord | undefined {
    const found = this.state.renderJobs.find((j) => j.id === id);
    return found ? cloneDeep(found) : undefined;
  }

  createRenderJob(job: RenderJobRecord): RenderJobRecord {
    const copy = cloneDeep(job);
    this.persist({ renderJobs: [copy, ...this.state.renderJobs.slice(0, 99)] });
    return cloneDeep(copy);
  }

  updateRenderJob(
    id: string,
    patch: Partial<Omit<RenderJobRecord, 'id' | 'createdAt'>>,
    persistNow = true
  ): RenderJobRecord | undefined {
    const idx = this.state.renderJobs.findIndex((j) => j.id === id);
    if (idx === -1) return undefined;
    const existing = this.state.renderJobs[idx];
    const updated: RenderJobRecord = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };
    if (persistNow) {
      const renderJobs = this.state.renderJobs.slice();
      renderJobs[idx] = updated;
      this.persist({ renderJobs });
    } else {
      // Transient progress stays in memory until the next durable transition.
      this.state.renderJobs[idx] = updated;
    }
    return cloneDeep(updated);
  }

  deleteRenderJob(id: string): boolean {
    const existing = this.state.renderJobs.find((j) => j.id === id);
    if (!existing) return false;
    this.persist({ renderJobs: this.state.renderJobs.filter(j => j.id !== id) });
    if (existing.outputPath && fs.existsSync(existing.outputPath)) {
      try {
        fs.unlinkSync(existing.outputPath);
      } catch {
        // ignore file lock
      }
    }
    return true;
  }

  // --- AI Settings ---
  getAISettings(): AIProviderConfig {
    return cloneDeep(this.state.aiSettings);
  }

  updateAISettings(patch: Partial<AIProviderConfig>): AIProviderConfig {
    const aiSettings = { ...this.state.aiSettings, ...patch };
    this.persist({ aiSettings });
    return cloneDeep(aiSettings);
  }
}

export const store = new LocalStore();
export { path };
