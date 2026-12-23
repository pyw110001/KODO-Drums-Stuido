import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  KIRAMEKU_TOKI_PROJECT_ID,
  PRESET_THEMES,
  type ProjectRecord,
  type RenderJobMode,
  type RenderJobRecord,
  type ThemePackageJSON,
} from '@kodo/shared';
import { createBuiltinDemoProjects, kodoApi, type ServerHealth } from './lib/api';
import { hexToRgbString } from './lib/cn';
import { useI18n } from './lib/i18n';
import { LineSidebar, PillNav, type LineSidebarItem, type PillNavOption } from './components/ui';
import { ProjectsHubView } from './views/ProjectsHubView';
import { ImportWizardView } from './views/ImportWizardView';
import { ScoreEditorView } from './views/ScoreEditorView';
import { StudioPreviewView } from './views/StudioPreviewView';
import { RenderQueueDrawer } from './views/RenderQueueDrawer';
import { AISettingsModal } from './views/AISettingsModal';

type StudioView = 'hub' | 'import' | 'editor' | 'studio';

export const App: React.FC = () => {
  const { locale, setLocale, tx } = useI18n();
  const [view, setView] = useState<StudioView>(() => window.location.hash === '#stage' ? 'studio' : 'hub');
  const [projects, setProjects] = useState<ProjectRecord[]>(() => createBuiltinDemoProjects());
  const [activeProjectId, setActiveProjectId] = useState<string>(KIRAMEKU_TOKI_PROJECT_ID);
  const [themes, setThemes] = useState<ThemePackageJSON[]>(() => PRESET_THEMES);
  const [renders, setRenders] = useState<RenderJobRecord[]>([]);
  const [health, setHealth] = useState<ServerHealth>({ ok: false, offline: true });

  const [renderDrawerOpen, setRenderDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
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

  // Initial hydration + SSE subscription
  useEffect(() => {
    let mounted = true;
    let hasSnapshot = false;
    void (async () => {
      const [h, projRes, themeRes, renderList] = await Promise.all([
        kodoApi.getHealth(),
        kodoApi.listProjects(),
        kodoApi.listThemes(),
        kodoApi.listRenders(),
      ]);
      if (!mounted) return;
      setHealth(h);
      if (projRes.projects.length > 0) {
        setProjects(projRes.projects);
        setActiveProjectId((curr) =>
          projRes.projects.some((p) => p.id === curr) ? curr : projRes.projects[0].id
        );
      }
      if (themeRes.themes.length > 0) {
        const mergedThemes = [...themeRes.themes];
        for (const preset of PRESET_THEMES) {
          if (!mergedThemes.some((t) => t.id === preset.id)) {
            mergedThemes.push(preset);
          }
        }
        setThemes(mergedThemes);
      }
      if (!hasSnapshot) setRenders(renderList);
    })();

    const unsubscribe = kodoApi.subscribeRenderStream(
      (allJobs) => {
        hasSnapshot = true;
        if (mounted) setRenders(allJobs);
      },
      (singleJob) => {
        if (!mounted) return;
        setRenders((prev) => {
          const exists = prev.some((j) => j.id === singleJob.id);
          if (exists) return prev.map((j) => (j.id === singleJob.id ? singleJob : j));
          return [singleJob, ...prev];
        });
      }
    );

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0],
    [projects, activeProjectId]
  );

  const activeTheme = useMemo(
    () => themes.find((t) => t.id === activeProject?.themeId) ?? themes[0] ?? PRESET_THEMES[0],
    [themes, activeProject?.themeId]
  );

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

  const handleOpenProject = (project: ProjectRecord, targetView: 'editor' | 'studio' = 'studio') => {
    setActiveProjectId(project.id);
    setView(targetView);
  };

  const handleSwitchProject = (project: ProjectRecord) => {
    setActiveProjectId(project.id);
    showToast(
      tx(
        `已切换工程：《${project.name}》`,
        `Switched project: "${project.name}"`
      )
    );
  };

  const handleUpdateProject = (updated: ProjectRecord) => {
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  // Keep writes in click order. A render is one barrier: subsequent slider
  // changes cannot reach the server until this exact version is enqueued.
  const writes = useRef(Promise.resolve());
  const unsynced = useRef(new Map<string, () => Promise<unknown>>());
  const [syncFailed, setSyncFailed] = useState(false);
  const serialize = (task: () => Promise<void>) => {
    const next = writes.current.then(task);
    writes.current = next.catch(() => {});
    return next;
  };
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
    remember('project:' + p.id, () => kodoApi.updateProject(p, true));
  const saveTheme = (t: ThemePackageJSON) =>
    remember('theme:' + t.id, () => kodoApi.updateTheme(t, true));
  const handleSaveProject = async (proj: ProjectRecord) => {
    handleUpdateProject(proj);
    await serialize(async () => {
      await saveProject(proj);
      showToast(tx(`已保存鼓谱工程《${proj.name}》`, `Saved project "${proj.name}"`));
    }).catch(offline);
  };

  const handleDeleteProject = async (id: string) => {
    await kodoApi.deleteProject(id);
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (activeProjectId === id && next.length > 0) {
        setActiveProjectId(next[0].id);
      }
      return next.length > 0 ? next : createBuiltinDemoProjects();
    });
    showToast(tx('已删除工程', 'Project deleted'));
  };

  const handleSelectTheme = (theme: ThemePackageJSON) => {
    if (!activeProject) return;
    const nextProject: ProjectRecord = {
      ...activeProject,
      themeId: theme.id,
      thumbnailAccent: theme.palette.accentPrimary,
    };
    handleUpdateProject(nextProject);
    void serialize(()=>saveProject(nextProject)).catch(offline);
    showToast(tx(`已切换主题：${theme.name}`, `Switched theme: ${theme.name}`));
  };

  const handleUpdateTheme = (updated: ThemePackageJSON) => {
    setThemes((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    void serialize(()=>saveTheme(updated)).catch(offline);
  };

  const handleThemeGenerated = (theme: ThemePackageJSON, notice?: string) => {
    setThemes((prev) => [theme, ...prev.filter((t) => t.id !== theme.id)]);
    handleSelectTheme(theme);
    showToast(notice || tx(`AI 主题导演已生成并应用「${theme.name}」`, `AI Theme Director applied "${theme.name}"`));
  };

  const handleImported = (project: ProjectRecord, notice?: string) => {
    setProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)]);
    setActiveProjectId(project.id);
    setView('editor');
    showToast(notice || tx(`已导入工程《${project.name}》，进入鼓谱编辑器`, `Imported "${project.name}", opening Score Editor`));
  };

  const handleTriggerRender = async (mode: RenderJobMode) => {
    if (!activeProject) return;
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
        projectName: activeProject.name,
        themeId: activeTheme.id,
        mode,
      });
      setRenders((prev) => (prev.some((j) => j.id === job.id) ? prev : [job, ...prev]));
      setRenderDrawerOpen(true);
      showToast(
        tx(`已加入渲染队列 · ${activeProject.name}`, `Queued render · ${activeProject.name}`)
      );
    }).catch(() =>
      showToast(
        tx('渲染提交失败，请检查服务连接', 'Render submission failed. Check the server connection.')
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
    { id: 'hub', label: tx('工程大厅与主题库', 'Projects & Theme Library'), icon: <FolderKanban className="h-[18px] w-[18px]" /> },
    { id: 'import', label: tx('导入鼓谱 / 音频提鼓', 'Import Score / Audio'), icon: <Import className="h-[18px] w-[18px]" /> },
    { id: 'editor', label: tx('鼓谱与对轨编辑器', 'Score & Sync Editor'), icon: <FileMusic className="h-[18px] w-[18px]" /> },
    { id: 'studio', label: tx('AI 导演与 16:9 光轨舞台', 'AI Director & 16:9 Stage'), icon: <Film className="h-[18px] w-[18px]" /> },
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

  return (
    <div className="obsidian-backdrop flex h-screen w-screen overflow-hidden text-[#F4F4F6]">
      {/* Left Ultra-Minimal Line Sidebar */}
      <LineSidebar
        items={sidebarItems}
        activeId={view}
        onSelect={(id) => setView(id as StudioView)}
        footerItems={footerItems}
        onFooterSelect={(id) => {
          if (id === 'renders') setRenderDrawerOpen(true);
          if (id === 'settings') setSettingsOpen(true);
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
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Minimal Header Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#08080C]/85 px-6 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-sm font-bold tracking-[0.14em] text-white">
              KODO
            </span>
            <span className="text-white/15">/</span>
            <span className="truncate text-xs text-[#B8B8C4]">
              {activeProject ? (locale === 'en' ? activeProject.name : `《${activeProject.name}》`) : tx('无工程', 'No Project')}
            </span>
          </div>

          <PillNav
            options={pillOptions}
            value={view}
            onChange={setView}
            size="sm"
            className="hidden md:inline-flex"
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
              onClick={() => setSettingsOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[10px] font-mono-num text-[#9A9AA8] transition-colors hover:border-white/[0.18] hover:text-white cursor-pointer"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  health.ok && !health.offline ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              {health.ok && !health.offline ? 'SERVER ONLINE' : 'STANDALONE DEMO'}
            </button>

            <button
              type="button"
              onClick={() => setRenderDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.09] bg-[#101016] px-3 py-1 text-[11px] font-mono-num text-[#E4E4EE] transition-colors hover:border-white/[0.22] cursor-pointer"
            >
              <Clapperboard className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>{tx('队列', 'Queue')}</span>
              {renders.length > 0 && (
                <span className="rounded-full bg-white/[0.1] px-1.5 text-[10px]">
                  {renders.length}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Active View Canvas */}
        <main className="relative flex-1 overflow-hidden">
          {view === 'hub' && (
            <ProjectsHubView
              projects={projects}
              activeProjectId={activeProject?.id ?? ''}
              themes={themes}
              activeThemeId={activeTheme.id}
              onOpenProject={handleOpenProject}
              onCreateNew={() => setView('import')}
              onDeleteProject={handleDeleteProject}
              onSelectTheme={handleSelectTheme}
              onOpenAIDirector={() => setView('studio')}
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
              project={activeProject}
              onUpdateProject={handleUpdateProject}
              onSaveProject={handleSaveProject}
              onOpenStudio={() => setView('studio')}
            />
          )}

          {view === 'studio' && activeProject && (
            <StudioPreviewView
              project={activeProject}
              projects={projects}
              themes={themes}
              activeTheme={activeTheme}
              onSwitchProject={handleSwitchProject}
              onSelectTheme={handleSelectTheme}
              onUpdateTheme={handleUpdateTheme}
              onThemeGenerated={handleThemeGenerated}
              onTriggerRender={handleTriggerRender}
            />
          )}
        </main>
      </div>

      {/* Render Queue Slide-Over Drawer */}
      <RenderQueueDrawer
        open={renderDrawerOpen}
        onClose={() => setRenderDrawerOpen(false)}
        jobs={renders}
        onCancelJob={handleCancelRender}
      />

      {/* AI Settings Modal */}
      <AISettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        health={health}
        onSaved={() => showToast(tx('AI 引擎配置已保存', 'AI engine settings saved'))}
      />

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
        <div className="pointer-events-none fixed bottom-6 right-6 z-50 flex items-center gap-2.5 rounded-xl border border-white/[0.14] bg-[#101018]/95 px-4 py-2.5 text-xs text-[#F4F4F6] shadow-2xl backdrop-blur-xl">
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
