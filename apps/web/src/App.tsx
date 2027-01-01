import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clapperboard,
  FileMusic,
  Film,
  FolderKanban,
  Globe,
  Import,
  KeyRound,
  Sparkles,
} from 'lucide-react';
import {
  getScenePreviewRange,
  isLanStudio,
  KIRAMEKU_TOKI_PROJECT_ID,
  PRESET_THEMES,
  projectSceneId,
  stageTitle,
  type ProjectListItem,
  type ProjectRecord,
  type RenderJobMode,
  type RenderJobRecord,
  type ThemePackageJSON,
} from '@kodo/shared/catalog';
import { kodoApi, type ServerHealth } from './lib/api';
import { hexToRgbString } from './lib/cn';
import { useI18n } from './lib/i18n';
import { useLibrary } from './lib/useLibrary';
import { useProjectDrafts, type ScoreDraft } from './lib/projectDrafts';
import { ProjectTrash } from './components/ProjectRecovery';
import { themeName } from './lib/scenePoster';
import { createWriteQueue } from './lib/writeQueue';
import { LineSidebar, type LineSidebarItem } from './components/ui/LineSidebar';
import { PillNav, type PillNavOption } from './components/ui/PillNav';
import { ProjectsHubView } from './views/ProjectsHubView';

const loadEditor = () => import('./views/ScoreEditorView');
const loadStage = () => import('./views/StudioPreviewView');
const ScoreEditorView = lazy(() => loadEditor().then(m => ({ default: m.ScoreEditorView })));
const StudioPreviewView = lazy(() => loadStage().then(m => ({ default: m.StudioPreviewView })));
const ImportWizardView = lazy(() => import('./views/ImportWizardView').then(m => ({ default: m.ImportWizardView })));
const RenderQueueDrawer = lazy(() => import('./views/RenderQueueDrawer').then(m => ({ default: m.RenderQueueDrawer })));
const AISettingsModal = lazy(() => import('./views/AISettingsModal').then(m => ({ default: m.AISettingsModal })));
type StudioView = 'hub' | 'import' | 'editor' | 'studio';

const OBSIDIAN_BTN_CLASS =
  'inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-white/[0.12] bg-[#13131A] px-4 text-xs font-medium text-[#F4F4F6] transition-colors hover:border-white/[0.24] hover:bg-[#1B1B24] cursor-pointer';

// Keep the library and unsaved drafts mounted if an optional chunk fails to load.
class ViewBoundary extends React.Component<React.PropsWithChildren<{ fallback: React.ReactNode }>> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export const App: React.FC = () => {
  const { locale, setLocale, tx } = useI18n();
  const [view, setView] = useState<StudioView>(() => window.location.hash === '#stage' ? 'studio' : 'hub');
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [loadFailed, setLoadFailed] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [pendingProjectId, setPendingProjectId] = useState<string>();
  const [stageSelection, setStageSelection] = useState<string[]>();
  const [activeProjectId, setActiveProjectId] = useState<string>(
    () => new URLSearchParams(window.location.search).get('project') ||
      (window.location.hash === '#stage' ? KIRAMEKU_TOKI_PROJECT_ID : '')
  );
  const [themes, setThemes] = useState<ThemePackageJSON[]>(() => PRESET_THEMES);
  const [renders, setRenders] = useState<RenderJobRecord[]>([]);
  const [health, setHealth] = useState<ServerHealth>({ ok: false });
  const [standalone, setStandalone] = useState(false);
  const library = useLibrary(standalone);
  const drafts = useProjectDrafts(standalone);
  const [libraryLoaded, setLibraryLoaded] = useState(false);

  const [renderDrawerOpen, setRenderDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!settingsOpen && !renderDrawerOpen) return;
    const previous = document.activeElement;
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.fullscreenElement) return;
      event.preventDefault();
      event.stopPropagation();
      if (settingsOpen) setSettingsOpen(false);
      else setRenderDrawerOpen(false);
    };
    document.addEventListener('keydown', keydown, true);
    return () => {
      document.removeEventListener('keydown', keydown, true);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [renderDrawerOpen, settingsOpen]);

  const showToast = (msg: string) => {
    setToast(msg);
  };
  const openSettings = () => {
    if (isLanStudio) {
      showToast(tx('请在运行工作台的电脑上管理 AI 设置。', 'Manage AI settings on the computer hosting Studio.'));
      return;
    }
    setSettingsOpen(true);
  };

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(t);
  }, [toast]);

  // A shared #stage link also works when the workbench is already open.
  useEffect(() => {
    const followStageLink = () => {
      if (window.location.hash === '#stage') setView('studio');
    };
    window.addEventListener('hashchange', followStageLink);
    return () => window.removeEventListener('hashchange', followStageLink);
  }, []);

  // Start in parallel. An optional audio worker probe or a slow queue must not block the library.
  useEffect(() => {
    let mounted = true;
    let hasSnapshot = false;
    let unsubscribe: (() => void) | undefined;
    // Skip the discarded first mount in React Strict Mode.
    queueMicrotask(() => {
      if (!mounted) return;
      void kodoApi.getHealth().then(h => { if (mounted) setHealth(h); });
      void kodoApi.listRenders().then(jobs => {
        if (mounted && !hasSnapshot) setRenders(jobs);
      });
      void Promise.all([kodoApi.listProjects(), kodoApi.listThemes()]).then(([library, catalog]) => {
        if (!mounted) return;
        const ids = new Set(catalog.themes.map(t => t.id));
        setStandalone(library.offline);
        setLibraryLoaded(true);
        setThemes([...catalog.themes, ...PRESET_THEMES.filter(t => !ids.has(t.id))]);
        setProjects(prev => {
          if (!prev.length) return library.projects;
          // An import may have completed while the initial request was in flight.
          const currentIds = new Set(prev.map(project => project.id));
          return [...prev, ...library.projects.filter(project => !currentIds.has(project.id))];
        });
        setActiveProjectId(curr => curr || library.projects[0]?.id || '');
      }).catch(() => { if (mounted) setLoadFailed('library'); });

      unsubscribe = kodoApi.subscribeRenderStream(
        jobs => {
          hasSnapshot = true;
          if (mounted) setRenders(jobs);
        },
        job => {
          if (!mounted) return;
          setRenders(prev => prev.some(j => j.id === job.id)
            ? prev.map(j => j.id === job.id ? job : j)
            : [job, ...prev].slice(0, 100));
        }
      );
    });
    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, []);

  const selected = useMemo(
    () => projects.find(p => p.id === activeProjectId) ?? projects[0],
    [projects, activeProjectId]
  );
  const activeProject = selected && !('hitCount' in selected) ? selected : undefined;
  // Freeze the visible order at launch. "Recent" changes as each track plays.
  const stageTracks = useMemo(() => {
    if (!stageSelection || !selected || !stageSelection.includes(selected.id)) return projects;
    const byId = new Map(projects.map(p => [p.id, p]));
    return stageSelection.flatMap(id => byId.get(id) ?? []);
  }, [stageSelection, selected, projects]);
  const needsScore = view === 'studio' || view === 'editor';

  // Keep the current player, inspector, and quality settings mounted during a cold switch.
  const pending = view === 'studio' && pendingProjectId
    ? projects.find(p => p.id === pendingProjectId) : undefined;
  const target = pending ?? selected;
  useEffect(() => {
    if (view !== 'studio') {
      setPendingProjectId(undefined);
      setStageSelection(undefined);
    }
  }, [view]);

  useEffect(() => {
    if (!needsScore || !target || !('hitCount' in target)) return;
    const request = new AbortController();
    setLoadFailed(undefined);
    void kodoApi.getProject(target.id, request.signal).then(record => {
      if (request.signal.aborted) return;
      setProjects(prev => prev.map(item => item === target ? record : item));
      if (pending) {
        setPendingProjectId(undefined);
        setActiveProjectId(record.id);
      }
    }).catch(() => {
      if (request.signal.aborted) return;
      if (pending) {
        setPendingProjectId(undefined);
        setToast(tx('切换失败，已保留当前工程', 'Could not switch. Kept the current project.'));
      } else setLoadFailed(target.id);
    });
    return () => request.abort();
  }, [needsScore, target, pending, retry, tx]);

  // Fetch code alongside the score, including when arriving via a direct stage link.
  useEffect(() => {
    if (view === 'studio') void loadStage().catch(() => {});
    if (view === 'editor') void loadEditor().catch(() => {});
  }, [view]);

  const sceneId = selected && projectSceneId(selected);
  const activeTheme = themes.find(theme => theme.id === sceneId) ?? themes[0] ?? PRESET_THEMES[0];
  const selectedTitle = selected && stageTitle(selected, themeName(activeTheme, locale));
  // Refreshing a stage link should retain the selected recording and its scene.
  useEffect(() => {
    if (!selected) return;
    const url = new URL(window.location.href);
    const stage = view === 'studio';
    url.searchParams.set('project', selected.id);
    url.searchParams.delete('pair');
    if (stage) url.hash = 'stage';
    else if (url.hash === '#stage') url.hash = '';
    window.history.replaceState(window.history.state, '', url);
  }, [view, selected?.id]);

  // Sync dynamic CSS --accent variables to active Anime/Game theme
  useEffect(() => {
    const root = document.documentElement;
    const primary = activeTheme.palette.accentPrimary || '#FF4D29';
    const secondary = activeTheme.palette.accentSecondary || '#FFB703';
    root.style.setProperty('--accent', primary);
    root.style.setProperty('--accent-secondary', secondary);
    root.style.setProperty('--accent-rgb', hexToRgbString(primary));
    root.style.setProperty('--accent-secondary-rgb', hexToRgbString(secondary));
  }, [activeTheme]);

  const activeRenderCount = useMemo(
    () =>
      renders.filter(
        (j) =>
          j.status === 'queued' ||
          j.status === 'bundling' ||
          j.status === 'rendering' ||
          j.status === 'muxing'
      ).length,
    [renders]
  );

  // Refresh only when an active render hasn't received updates. Ignore stale responses
  // if a more recent stream event or a newly submitted job has replaced this list.
  useEffect(() => {
    if (!activeRenderCount) return;
    let closed = false;
    let timer: number;
    const refresh = async () => {
      try {
        const jobs = await kodoApi.listRenders(true);
        if (!closed) setRenders(prev => prev === renders ? jobs : prev);
      } catch {
        if (!closed) timer = window.setTimeout(refresh, 4000);
      }
    };
    timer = window.setTimeout(refresh, 4000);
    return () => {
      closed = true;
      window.clearTimeout(timer);
    };
  }, [renders, activeRenderCount]);

  const handleOpenProject = (project: ProjectListItem, targetView: 'editor' | 'studio', queue?: string[]) => {
    setStageSelection(queue);
    setActiveProjectId(project.id);
    setView(targetView);
  };

  const handleSwitchProject = (project: ProjectListItem) => {
    if ('hitCount' in project) {
      setPendingProjectId(project.id);
      return;
    }
    setPendingProjectId(undefined);
    if (project.id === selected?.id) return;
    setActiveProjectId(project.id);
  };

  const handleUpdateProject = (updated: ProjectRecord, recovered?: ScoreDraft) => {
    if (activeProject?.id === updated.id) drafts.track(updated, activeProject.score, recovered);
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  // Keep writes in click order. A render is one barrier: subsequent slider
  // changes cannot reach the server until this exact version is enqueued.
  const [serialize] = useState(createWriteQueue);
  const unsynced = useRef(new Map<string, () => Promise<unknown>>());
  const [syncFailed, setSyncFailed] = useState(false);
  const remember = async (key: string, save: () => Promise<unknown>) => {
    try {
      await save();
      unsynced.current.delete(key);
    } catch (err) {
      unsynced.current.set(key, save);
      throw err;
    } finally {
      setSyncFailed(unsynced.current.size > 0);
    }
  };
  const offline = () =>
    showToast(tx('保存失败，更改保留在当前页面', 'Save failed. Changes remain on this page.'));
  const saveProject = (p: ProjectRecord) =>
    remember('project:' + p.id, async () => {
      const saved = await kodoApi.updateProject(p, true);
      if (saved.id !== p.id) throw new Error('Unexpected save response');
      drafts.confirm(p);
      setProjects(prev => prev.map(item => item.id === saved.id ? { ...item, updatedAt: saved.updatedAt } : item));
    });
  const saveTheme = (t: ThemePackageJSON) =>
    remember('theme:' + t.id, () => kodoApi.updateTheme(t, true));
  const handleSaveProject = async (proj: ProjectRecord) => {
    await serialize(async () => {
      await saveProject(proj);
      showToast(tx(`已保存鼓谱工程《${proj.name}》`, `Saved project "${proj.name}"`));
    }).catch(offline);
  };

  const handleChangeProjectTheme = async (projectId: string, themeId: string) => {
    const nextTheme = themes.find(t => t.id === themeId);
    if (!nextTheme) return;
    await serialize(async () => {
      const saved = await kodoApi.changeProjectScene(projectId, themeId);
      if (saved.id !== projectId || projectSceneId(saved) !== themeId) throw new Error('Scene was not saved');
      // A scene change must never replace a newer local edit with a server score.
      setProjects(prev => prev.map(item => item.id !== projectId ? item : {
        ...item, themeId: saved.themeId, originalThemeId: saved.originalThemeId,
        thumbnailAccent: saved.thumbnailAccent, updatedAt: saved.updatedAt,
      }));
      const label = themeName(nextTheme, locale);
      showToast(standalone ? tx('场景仅在当前页面生效', 'Scene changed for this session only') :
        tx(`已更换场景为「${label}」`, `Scene updated to "${label}"`));
    }).catch(() => showToast(tx('场景保存失败，已保留原场景', 'Could not save scene. Kept your previous scene.')));
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await serialize(() => kodoApi.deleteProject(id));
      drafts.forget(id);
      unsynced.current.delete('project:' + id);
      setSyncFailed(unsynced.current.size > 0);
      setProjects(prev => prev.filter(p => p.id !== id));
      setActiveProjectId(curr => curr === id ? (projects.find(p => p.id !== id)?.id ?? '') : curr);
      showToast(tx('工程已移到回收站', 'Project moved to trash'));
    } catch {
      showToast(tx('删除失败，请检查服务连接', 'Delete failed. Check the server connection.'));
    }
  };
  const handleRestoreProject = (id: string) => serialize(async () => {
    const restored = await kodoApi.restoreProject(id);
    setProjects(prev => [restored, ...prev.filter(item => item.id !== id)]);
    setActiveProjectId(id);
    library.setQuery('');
    library.setCategory('');
    library.setTab('all');
    setView('hub');
    showToast(tx(`已恢复工程《${restored.name}》`, `Restored “${restored.name}”`));
  });
  const handleUpdateTheme = (updated: ThemePackageJSON) => {
    setThemes((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    void serialize(() => saveTheme(updated), updated.id).catch(offline);
  };

  const handleImported = (project: ProjectRecord, notice?: string, background = false) => {
    setProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)]);
    if (background) {
      showToast(notice || tx(`已导入工程《${project.name}》`, `Imported "${project.name}"`));
      return;
    }
    setActiveProjectId(project.id);
    setView('editor');
    showToast(notice || tx(`已导入工程《${project.name}》，进入鼓谱编辑器`, `Imported "${project.name}", opening Score Editor`));
  };

  const handleTriggerRender = async (mode: RenderJobMode) => {
    if (!activeProject || pending) return;
    await serialize(async () => {
      try {
        await saveTheme(activeTheme);
        await saveProject(activeProject);
      } catch {
        showToast(
          tx('保存失败，未提交渲染。更改保留在当前页面', 'Save failed. Render was not submitted.')
        );
        return;
      }
      const job = await kodoApi.enqueueRender({
        projectId: activeProject.id,
        projectName: stageTitle(activeProject, themeName(activeTheme, locale)),
        themeId: activeTheme.id,
        mode,
        ...(mode === 'chorus_preview_10s'
          ? getScenePreviewRange(activeProject.score, activeTheme.scene3d?.edition)
          : {}),
      });
      setRenders((prev) => (prev.some((j) => j.id === job.id) ? prev : [job, ...prev].slice(0, 100)));
      setRenderDrawerOpen(true);
      showToast(
        tx(`已加入渲染队列 · ${selectedTitle}`, `Queued render · ${selectedTitle}`)
      );
    }).catch(() =>
      showToast(
        tx('渲染提交失败，请检查服务连接', 'Render submission failed. Check the server connection.')
      )
    );
  };

  const handleRetryRender = async (job: RenderJobRecord) => {
    await serialize(async () => {
      const retried = await kodoApi.enqueueRender({
        projectId: job.projectId,
        projectName: job.projectName,
        themeId: job.themeId,
        mode: job.mode,
        startSec: job.startSec,
        durationSec: job.durationSec,
      });
      setRenders((prev) =>
        prev.some((j) => j.id === retried.id) ? prev : [retried, ...prev].slice(0, 100)
      );
      showToast(
        tx(`已重新提交渲染 · ${job.projectName}`, `Retried render · ${job.projectName}`)
      );
    }).catch(() =>
      showToast(
        tx('重试渲染失败，请检查服务连接', 'Retry render failed. Check the server connection.')
      )
    );
  };

  const handleCancelRender = async (id: string) => {
    try {
      await kodoApi.cancelRender(id);
      setRenders((prev) =>
        prev.map((j) =>
          j.id === id && j.status !== 'completed' ? { ...j, status: 'cancelled' } : j
        )
      );
    } catch {
      showToast(
        tx('取消失败，请检查服务连接', 'Cancellation failed. Check the server connection.')
      );
    }
  };

  const pillOptions: PillNavOption<StudioView>[] = useMemo(
    () => [
      { id: 'hub', label: tx('工程大厅', 'Projects'), icon: <FolderKanban className="h-3.5 w-3.5" /> },
      { id: 'import', label: tx('导入 / 提鼓', 'Import / Extract'), icon: <Import className="h-3.5 w-3.5" /> },
      { id: 'editor', label: tx('鼓谱对轨', 'Score Editor'), icon: <FileMusic className="h-3.5 w-3.5" /> },
      { id: 'studio', label: tx('16:9 光轨舞台', '16:9 Stage'), icon: <Film className="h-3.5 w-3.5" /> },
    ],
    [tx]
  );

  const sidebarItems: LineSidebarItem[] = [
    { id: 'hub', label: tx('工程大厅', 'Projects'), icon: <FolderKanban className="h-[18px] w-[18px]" /> },
    { id: 'import', label: tx('导入鼓谱 / 音频提鼓', 'Import Score / Audio'), icon: <Import className="h-[18px] w-[18px]" /> },
    { id: 'editor', label: tx('鼓谱与对轨编辑器', 'Score & Sync Editor'), icon: <FileMusic className="h-[18px] w-[18px]" /> },
    { id: 'studio', label: tx('16:9 光轨舞台', '16:9 Stage'), icon: <Film className="h-[18px] w-[18px]" /> },
  ];

  const footerItems: LineSidebarItem[] = [
    {
      id: 'renders',
      label: tx('后台渲染队列 (SSE)', 'Render Queue (SSE)'),
      icon: <Clapperboard className="h-[18px] w-[18px]" />,
      badge: activeRenderCount || undefined,
    },
    {
      id: 'settings',
      label: tx('AI 模型与节点配置', 'AI & Worker Settings'),
      icon: <KeyRound className="h-[18px] w-[18px]" />,
    },
  ];

  const failed = loadFailed && loadFailed === (selected?.id ?? 'library');
  const panelOpen = renderDrawerOpen || settingsOpen;
  const unavailable = (panel: boolean) => (
    <div role="alert" className={`grid place-content-center justify-items-center gap-4 bg-[#09090D] p-6 text-center text-sm ${panel ? 'fixed inset-0 z-50' : 'h-full'}`}>
      <span>{tx('页面未能载入。请先保存其他更改，再刷新页面。', 'This view could not load. Save other changes before refreshing.')}</span>
      <button className={OBSIDIAN_BTN_CLASS} type="button" onClick={() => {
        if (panel) {
          setSettingsOpen(false);
          setRenderDrawerOpen(false);
        } else if (view === 'hub') window.location.reload();
        else setView('hub');
      }}>
        {panel ? tx('关闭', 'Close') : view === 'hub' ? tx('刷新页面', 'Refresh') : tx('返回工程大厅', 'Back to projects')}
      </button>
    </div>
  );
  const loading = (
    <div className="grid h-full place-content-center justify-items-center gap-4 text-sm text-[#B8B8C4]" role="status">
      {!selected && libraryLoaded ? (
        <>
          <span>{tx('曲库为空，可以导入新工程或从回收站恢复。', 'Import a project or restore one from Trash.')}</span>
          <div className="hub-actions flex">
            <ProjectTrash standalone={standalone} onRestore={handleRestoreProject} />
            <button type="button" className={OBSIDIAN_BTN_CLASS} onClick={() => setView('import')}>
              {tx('导入鼓谱 / 音频', 'Import score / audio')}
            </button>
          </div>
        </>
      ) : failed ? (
        <>
          <span>{tx('载入失败，请检查连接', 'Could not load. Check the connection.')}</span>
          <button type="button" className={OBSIDIAN_BTN_CLASS} onClick={() => {
            if (!selected) window.location.reload();
            else setRetry(n => n + 1);
          }}>{tx('重新加载', 'Retry')}</button>
        </>
      ) : (
        <>
          <span className="size-6 animate-spin rounded-full border-2 border-white/15 border-t-[var(--accent)]" />
          <span>{selected?.name ?? tx('正在加载工程', 'Loading projects')}</span>
        </>
      )}
    </div>
  );

  return (
    <div data-view={view} className="obsidian-backdrop flex h-dvh w-full overflow-hidden text-[#F4F4F6]">
      {/* Mobile Compact Bottom Navigation Bar (hidden on desktop >= 768px to avoid duplicate nav) */}
      <LineSidebar
        inert={panelOpen}
        className="app-rail md:hidden"
        items={sidebarItems}
        activeId={view}
        onSelect={(id) => setView(id as StudioView)}
        footerItems={footerItems}
        onFooterSelect={(id) => {
          if (id === 'renders') setRenderDrawerOpen(true);
          if (id === 'settings') openSettings();
        }}
        brandSlot={
          <button
            type="button"
            onClick={() => setView('hub')}
            title="KODO STUDIO · 鼓动工坊"
            className="group relative flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.12] bg-[#101018] transition-all hover:border-white/30 cursor-pointer"
            style={{
              boxShadow: '0 0 24px -8px rgba(var(--accent-rgb), 0.7)',
            }}
          >
            <Sparkles className="h-4 w-4 transition-transform duration-300 group-hover:rotate-12" style={{ color: 'var(--accent)' }} />
          </button>
        }
      />

      {/* Main Content Area */}
      <div inert={panelOpen} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Minimal Header Bar */}
        <header className="app-topbar flex h-14 shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#08080C]/85 px-6 backdrop-blur-md">
          <div className="app-crumb flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setView('hub')}
              title="KODO STUDIO · 鼓动工坊"
              className="group inline-flex shrink-0 items-center gap-2 rounded-lg py-1 text-left transition-opacity hover:opacity-90 cursor-pointer"
            >
              <span
                className="flex h-6 w-6 items-center justify-center rounded-md border border-white/[0.12] bg-[#101018]"
                style={{ boxShadow: '0 0 14px -5px rgba(var(--accent-rgb), 0.75)' }}
              >
                <Sparkles className="h-3.5 w-3.5 transition-transform duration-300 group-hover:rotate-12" style={{ color: 'var(--accent)' }} />
              </span>
              <span className="font-display text-sm font-bold tracking-[0.14em] text-white">
                KODO
              </span>
            </button>
            <span className="text-white/15">/</span>
            <span className="truncate text-xs text-[#B8B8C4]">
              {selectedTitle ? (locale === 'en' ? selectedTitle : `《${selectedTitle}》`) : tx('正在加载', 'Loading')}
            </span>
          </div>

          <PillNav
            options={pillOptions}
            value={view}
            onChange={setView}
            size="sm"
            className="app-nav hidden md:inline-flex"
          />

          <div className="flex items-center gap-2">
            {/* Language Switcher (中 / EN) */}
            <div
              role="radiogroup"
              aria-label={tx('界面语言切换', 'Language Switcher')}
              className="inline-flex items-center rounded-full border border-white/[0.09] bg-[#101016] p-0.5 text-[10px] font-mono-num"
            >
              <Globe className="ml-1.5 mr-1 h-3 w-3 text-[#7A7A88]" />
              <button
                type="button"
                role="radio"
                aria-checked={locale === 'zh'}
                onClick={() => setLocale('zh')}
                className={`rounded-full px-2 py-0.5 transition-all cursor-pointer ${
                  locale === 'zh'
                    ? 'bg-white/[0.15] text-white font-semibold'
                    : 'text-[#7A7A88] hover:text-white'
                }`}
              >
                中
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={locale === 'en'}
                onClick={() => setLocale('en')}
                className={`rounded-full px-2 py-0.5 transition-all cursor-pointer ${
                  locale === 'en'
                    ? 'bg-white/[0.15] text-white font-semibold'
                    : 'text-[#7A7A88] hover:text-white'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={openSettings}
              title={tx('AI 模型与节点配置', 'AI & Worker Settings')}
              aria-label={tx('AI 模型与节点配置', 'AI & Worker Settings')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[10px] font-mono-num text-[#9A9AA8] transition-colors hover:border-white/[0.18] hover:text-white cursor-pointer"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  standalone ? 'bg-amber-400' : health.ok ? 'bg-emerald-400' : 'bg-white/40'
                }`}
              />
              <KeyRound className="h-3 w-3 opacity-80" />
              <span className="hidden lg:inline">
                {standalone ? 'STANDALONE DEMO' : health.ok ? 'SERVER ONLINE' : health.offline ? 'SERVER OFFLINE' : 'CONNECTING'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setRenderDrawerOpen(true)}
              aria-label={tx('打开后台渲染队列', 'Open render queue')}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.09] bg-[#101016] px-3 py-1 text-[11px] font-mono-num text-[#E4E4EE] transition-colors hover:border-white/[0.22] cursor-pointer"
            >
              <Clapperboard className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>{tx('队列', 'Queue')}</span>
              {activeRenderCount > 0 && (
                <span
                  className="inline-flex items-center gap-1 rounded-full border px-1.5 text-[10px] font-semibold text-white"
                  style={{
                    background: 'rgba(var(--accent-rgb), 0.24)',
                    borderColor: 'rgba(var(--accent-rgb), 0.55)',
                  }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full animate-kodo-pulse"
                    style={{ background: 'var(--accent)' }}
                  />
                  {activeRenderCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Active View Canvas */}
        <main className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
          <ViewBoundary key={view} fallback={unavailable(false)}>
            <Suspense fallback={loading}>
              {((view === 'hub' && !selected) || (needsScore && !activeProject)) && loading}
              {view === 'hub' && selected && (
                <ProjectsHubView
                  library={library}
                  isEdited={id => !!drafts.status(id)}
                  standalone={standalone}
                  onRestore={handleRestoreProject}
                  projects={projects}
                  activeProjectId={selected.id}
                  onPreviewLoaded={record => setProjects(prev => prev.map(p =>
                    p.id === record.id && 'hitCount' in p && p.themeId === record.themeId ? record : p
                  ))}
                  themes={themes}
                  activeTheme={activeTheme}
                  onSelectProject={setActiveProjectId}
                  onOpenProject={handleOpenProject}
                  onCreateNew={() => setView('import')}
                  onDeleteProject={handleDeleteProject}
                  onChangeProjectTheme={handleChangeProjectTheme}
                />
              )}

              {view === 'import' && (
                <ImportWizardView
                  onImported={handleImported}
                  onCancel={() => setView('hub')}
                />
              )}

              {view === 'editor' && activeProject && (
                <ScoreEditorView
                  key={activeProject.id}
                  standalone={standalone}
                  draftStatus={drafts.status(activeProject.id)}
                  onReturnToHub={() => setView('hub')}
                  project={activeProject}
                  onUpdateProject={handleUpdateProject}
                  onSaveProject={handleSaveProject}
                  onOpenStudio={() => setView('studio')}
                />
              )}

              {view === 'studio' && activeProject && (
                <StudioPreviewView
                  onPlaybackStart={library.recordPlay}
                  project={activeProject}
                  projects={stageTracks}
                  onShowAll={stageTracks === projects ? undefined : () => setStageSelection(undefined)}
                  activeTheme={activeTheme}
                  onSwitchProject={handleSwitchProject}
                  pendingProjectId={pending?.id}
                  onUpdateTheme={handleUpdateTheme}
                  onTriggerRender={handleTriggerRender}
                />
              )}
            </Suspense>
          </ViewBoundary>
        </main>
      </div>

      {panelOpen && <ViewBoundary fallback={unavailable(true)}>
        <Suspense fallback={<div className="fixed inset-0 z-50 grid place-content-center bg-black/60" role="status">{tx('正在加载…', 'Loading…')}</div>}>
          {renderDrawerOpen && (
            <RenderQueueDrawer
              open
              onClose={() => setRenderDrawerOpen(false)}
              jobs={renders}
              onCancelJob={handleCancelRender}
              onRetryJob={handleRetryRender}
            />
          )}
          {settingsOpen && (
            <AISettingsModal
              open
              onClose={() => setSettingsOpen(false)}
              health={health}
              onSaved={() => showToast(standalone
                ? tx('离线配置仅在当前页面生效', 'Offline settings apply only to this page')
                : tx('AI 引擎配置已保存', 'AI engine settings saved'))}
            />
          )}
        </Suspense>
      </ViewBoundary>}
      {/* Minimalist Floating Toast */}
      {syncFailed && (
        <button type="button" className="fixed top-16 right-6 z-50 rounded-lg border border-amber-400/40 bg-[#221d18] px-4 py-2 text-xs text-amber-200"
          onClick={()=>void serialize(async()=>{
            for(const [key,save] of unsynced.current) await remember(key,save);
            showToast(tx('已同步','Saved'));
          }).catch(offline)}>
          {tx('更改尚未同步 · 点击重试','Unsaved changes · Retry')}
        </button>
      )}
      {toast && (
        <div role="status" className="pointer-events-none fixed bottom-14 right-3 z-50 flex max-w-[calc(100%-24px)] items-center gap-2.5 rounded-xl border border-white/[0.14] bg-[#101018]/95 px-4 py-2.5 text-xs text-[#F4F4F6] shadow-2xl backdrop-blur-xl md:bottom-6 md:right-6">
          <span
            className="h-2 w-2 rounded-full"
            style={{ background: 'var(--accent)', boxShadow: '0 0 10px var(--accent)' }}
          />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};

export default App;
