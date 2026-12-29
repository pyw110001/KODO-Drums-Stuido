import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AudioLines,
  Clapperboard,
  ChevronDown,
  Clock3,
  FileMusic,
  Heart,
  Layers,
  ListMusic,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  DMC_PROJECT_ID,
  KIRAMEKU_TOKI_PROJECT_ID,
  getScoreDurationSec,
  projectSceneId,
  type ProjectListItem,
  type ProjectRecord,
  type ThemePackageJSON,
} from '@kodo/shared/catalog';
import { HoloThemeCard, SpecularButton } from '../components/ui';
import { allowMotion, HubPreview } from '../components/HubPreview';
import { ProjectTrash } from '../components/ProjectRecovery';
import { sceneLabels, scenePoster, themeName } from '../lib/scenePoster';
import { useI18n } from '../lib/i18n';
import { formatDuration, type useLibrary } from '../lib/useLibrary';
import './projectsHub.css';

interface ProjectsHubViewProps {
  library: ReturnType<typeof useLibrary>;
  standalone: boolean;
  isEdited: (id: string) => boolean;
  onRestore: (id: string) => Promise<void>;
  projects: ProjectListItem[];
  activeProjectId: string;
  themes: ThemePackageJSON[];
  activeTheme: ThemePackageJSON;
  onSelectProject: (id: string) => void;
  onPreviewLoaded: (record: ProjectRecord) => void;
  onOpenProject: (project: ProjectListItem, targetView: 'editor' | 'studio', queue?: string[]) => void;
  onCreateNew: () => void;
  onDeleteProject: (id: string) => void;
  onChangeProjectTheme?: (projectId: string, themeId: string) => void;
}

function displayBpm(bpm: number) {
  return Math.round(bpm * 100) / 100;
}

function songTitle(project: ProjectListItem) {
  const title = project.score.meta.title || project.name;
  // Keep the alternate Japanese title and mix details in the full project information.
  if (project.id === KIRAMEKU_TOKI_PROJECT_ID || project.id === DMC_PROJECT_ID) return title.split(' (')[0];
  return title;
}

function audioSourceBadge(
  project: ProjectListItem,
  tx: (zh: string, en: string) => string
): { label: string; tone: 'audio' | 'synth' } {
  const original = 'hitCount' in project ? project.hasOriginalAudio : project.score.audio.originalAudioUrl;
  return original
    ? { label: tx('原曲音频', 'Original Audio'), tone: 'audio' }
    : { label: tx('合成鼓', 'Synth'), tone: 'synth' };
}

function SceneImage({ theme }: { theme: ThemePackageJSON }) {
  const poster = scenePoster(theme);
  return poster ? <img src={poster} alt="" draggable={false} /> : (
    <span className="hub-placeholder" style={{ background: theme.palette.accentPrimary }}><Clapperboard /></span>
  );
}

export function ProjectsHubView({
  library,
  standalone,
  isEdited,
  onRestore,
  projects,
  activeProjectId,
  themes,
  activeTheme,
  onSelectProject,
  onPreviewLoaded,
  onOpenProject,
  onCreateNew,
  onDeleteProject,
  onChangeProjectTheme,
}: ProjectsHubViewProps) {
  const { locale, tx } = useI18n();
  const { query: searchQuery, setQuery: setSearchQuery, favorites, recent, tab, category } = library;
  const [deleteTarget, setDeleteTarget] = useState<ProjectListItem | null>(null);
  const [scenePickerOpen, setScenePickerOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [motion, setMotion] = useState(allowMotion);
  const [failedPreview, setFailedPreview] = useState('');
  const [attempt, setAttempt] = useState(0);
  const selectedRow = useRef<HTMLLIElement>(null);
  useLayoutEffect(() => {
    selectedRow.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeProjectId, tab, category]);

  const project = projects.find(p => p.id === activeProjectId) ?? projects[0];
  const byId = useMemo(() => new Map(themes.map(theme => [theme.id, theme])), [themes]);
  const [series, location] = sceneLabels(activeTheme, locale);
  const poster = scenePoster(activeTheme);
  const previewKey = [project.id, activeTheme.id, poster, attempt].join('|');
  const failed = failedPreview === previewKey;
  const previewLabel = failed ? tx('重试动态预览', 'Retry preview') : motion
    ? tx('暂停动态预览', 'Pause preview') : tx('播放动态预览', 'Play preview');
  const { meta, sections } = project.score;
  const hitCount = 'hitCount' in project ? project.hitCount : project.score.hits.length;
  const isUserProject = project.sourceType !== 'demo';
  const previewBadge = audioSourceBadge(project, tx);
  const bars = tx('小节', 'bars');
  const stage = tx('进入舞台', 'Open stage');

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const tabs = [
    ['all', tx('全部', 'All'), null],
    ['favorites', tx('收藏', 'Favorites'), Heart],
    ['recent', tx('最近播放', 'Recent'), Clock3],
  ] as const;
  // Both Slam Dunk stages belong to a single IP, even when the language changes.
  const categories = useMemo(() => new Map(themes.map(t => [
    sceneLabels(t, 'zh')[0], sceneLabels(t, locale)[0],
  ])), [themes, locale]);
  const filtered = !!trimmedQuery || !!category || tab !== 'all';
  const filteredProjects = useMemo(() => {
    if (!filtered) return projects;
    const order = new Map(recent.map((id, i) => [id, i]));
    const matches = projects.filter((song) => {
      if (tab === 'favorites' && !favorites.includes(song.id)) return false;
      if (tab === 'recent' && !order.has(song.id)) return false;
      const scene = byId.get(projectSceneId(song)) ?? themes[0] ?? activeTheme;
      if (category && sceneLabels(scene, 'zh')[0] !== category) return false;
      if (!trimmedQuery) return true;
      const [source, place] = sceneLabels(scene, locale);
      const haystack = [
        song.name,
        song.animeOrGame,
        song.score.meta.title,
        song.score.meta.artist,
        source,
        place,
        scene.name,
        scene.sourceIp,
        ...sceneLabels(scene, locale === 'zh' ? 'en' : 'zh'),
        themeName(scene, locale),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(trimmedQuery);
    });
    return tab === 'recent' ? matches.sort((a, b) => order.get(a.id)! - order.get(b.id)!) : matches;
  }, [filtered, projects, trimmedQuery, byId, themes, activeTheme, locale, favorites, recent, tab, category]);

  function openStage(song: ProjectListItem) {
    const queue = filtered && filteredProjects.some(p => p.id === song.id)
      ? filteredProjects.map(p => p.id) : undefined;
    onOpenProject(song, 'studio', queue);
  }

  useEffect(() => {
    if (!deleteTarget && !scenePickerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (deleteTarget) setDeleteTarget(null);
      else if (scenePickerOpen) setScenePickerOpen(false);
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [deleteTarget, scenePickerOpen]);

  return (
    <>
    <div className="hub">
      <div className="hub-toolbar">
        <h1>
          {tx('工程大厅', 'Projects')}
          <span>{tx(`${projects.length} 首曲目`, `${projects.length} tracks`)}</span>
        </h1>
        <div className="hub-actions">
          <ProjectTrash standalone={standalone} onRestore={onRestore} onOpenChange={setTrashOpen} />
          <button type="button" className="hub-btn hub-import" onClick={onCreateNew}>
            <Plus />{tx('导入鼓谱 / 音频', 'Import score / audio')}
          </button>
        </div>
      </div>

      <div className="hub-body">
        <section className="hub-preview" aria-label={tx('当前工程', 'Selected project')}>
          <div className="hub-art">
            {poster && <div className="hub-ambient" style={{ backgroundImage: 'url(' + poster + ')' }} />}
            <SceneImage theme={activeTheme} />
            <HubPreview
              key={previewKey}
              project={project}
              theme={activeTheme}
              playing={motion && !scenePickerOpen && !deleteTarget && !trashOpen}
              onLoaded={onPreviewLoaded}
              onError={() => setFailedPreview(previewKey)}
            />
            <div className="hub-overlay">
              <div className="hub-art-top">
                <span className="hub-scene-tag" title={themeName(activeTheme, locale)}>
                  <Clapperboard /><span>{series}<i> / </i>{location}</span>
                </span>
                <div className="hub-art-actions">
                  <button
                    type="button" className="hub-scene-btn hub-motion-toggle"
                    title={previewLabel} aria-label={previewLabel} aria-pressed={motion && !failed}
                    onClick={() => {
                      if (failed) { setAttempt(n => n + 1); setMotion(true); }
                      else setMotion(v => !v);
                    }}
                  >
                    {failed ? <RefreshCw /> : motion ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
                  </button>
                  {onChangeProjectTheme && (
                    <button
                      type="button"
                      className="hub-scene-btn"
                      title={tx('为当前工程更换 3D 演奏场景', 'Change 3D stage scene')}
                      onClick={() => setScenePickerOpen(true)}
                    >
                      <Layers />
                      <span>{tx('更换场景', 'Scene')}</span>
                    </button>
                  )}
                  {isUserProject && (
                    <button
                      type="button"
                      title={tx('删除工程', 'Delete project')}
                      aria-label={tx(`删除工程 ${project.name}`, `Delete project ${project.name}`)}
                      className="hub-delete"
                      onClick={() => setDeleteTarget(project)}
                    >
                      <Trash2 />
                    </button>
                  )}
                </div>
              </div>
              <div className="hub-caption">
                <h2 title={project.name}>{project.id === KIRAMEKU_TOKI_PROJECT_ID ? songTitle(project) : meta.title || project.name}</h2>
                <p>
                  {meta.artist || (project.originalThemeId ? series : project.animeOrGame)}
                  <span>{sections.length} {tx('乐段', 'sections')}</span>
                  <span>{hitCount} {tx('鼓点', 'hits')}</span>
                </p>
              </div>
            </div>
          </div>
          <div className="hub-transport">
            <div className="hub-stats">
              <div className="hub-data">
                <strong>{displayBpm(meta.bpm)} BPM</strong>
                <span>{meta.timeSignature.join('/')}</span>
                <span>{meta.totalMeasures} {bars}</span>
                {previewBadge && (
                  <em className="hub-source-badge" data-tone={previewBadge.tone}>
                    {previewBadge.label}
                  </em>
                )}
              </div>
              <div className="hub-energy" role="img" aria-label={tx('乐段能量', 'Section energy')}>
                {sections.map(sec => (
                  <span key={sec.id} title={sec.label + ' · ' + sec.startMeasure + '–' + sec.endMeasure}
                    style={{ flexGrow: sec.endMeasure - sec.startMeasure + 1, height: Math.max(12, sec.energy * 100) + '%' }} />
                ))}
              </div>
            </div>
            <div className="hub-actions">
              <button type="button" className="hub-btn" onClick={() => onOpenProject(project, 'editor')}>
                <FileMusic />{tx('编辑鼓谱', 'Edit score')}
              </button>
              <button type="button" className="hub-btn hub-primary" onClick={() => openStage(project)}>
                <Play fill="currentColor" />{stage}
              </button>
            </div>
          </div>
        </section>

        <section className="hub-list" aria-label={tx('歌曲与场景', 'Songs and scenes')}>
          <div className="hub-list-header">
            <h2>
              <ListMusic />
              {tx('歌曲与场景', 'Songs & scenes')}
              <small>
                {filtered ? `${filteredProjects.length}/${projects.length}` : projects.length}
              </small>
            </h2>
            <div className="hub-search">
              <Search className="hub-search-icon" aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tx('搜索曲目 / IP / 场景...', 'Search track / IP / scene...')}
                aria-label={tx('搜索曲目、IP 或场景', 'Search tracks, IP, or scenes')}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="hub-search-clear"
                  aria-label={tx('清空搜索', 'Clear search')}
                  onClick={() => setSearchQuery('')}
                >
                  <X />
                </button>
              )}
            </div>
          </div>

          <div className="hub-filters">
            <div role="group" aria-label={tx('曲库筛选', 'Filter library')}>
              {tabs.map(([id, label, Icon]) => (
                <button type="button" key={id} aria-pressed={tab === id} onClick={() => library.setTab(id)}>
                  {Icon && <Icon aria-hidden="true" />}{label}
                </button>
              ))}
            </div>
            <label className="hub-category" data-active={!!category}>
              <select aria-label={tx('按作品筛选', 'Filter by series')} value={category}
                onChange={event => library.setCategory(event.target.value)}>
                <option value="">{tx('全部作品', 'All series')}</option>
                {Array.from(categories, ([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
              <ChevronDown aria-hidden="true" />
            </label>
          </div>
          {filteredProjects.length === 0 ? (
            <div className="hub-empty">
              <Search />
              <p>{!trimmedQuery && !category && tab === 'favorites' ? tx('点击歌曲旁的爱心添加收藏', 'Tap a heart to add a favorite')
                : !trimmedQuery && !category && tab === 'recent' ? tx('在舞台播放的歌曲会出现在这里', 'Tracks played on stage will appear here')
                : tx('未找到匹配的曲目或场景', 'No matching tracks or scenes')}</p>
              <button type="button" className="hub-btn" onClick={() => {
                setSearchQuery('');
                library.setCategory('');
                library.setTab('all');
              }}>
                {tx('显示全部曲目', 'Show all tracks')}
              </button>
            </div>
          ) : (
            <ol className="hub-tracks" key={tab + '|' + category}>
              {filteredProjects.map((song, index) => {
                const selected = song.id === activeProjectId;
                const scene = byId.get(projectSceneId(song)) ?? themes[0] ?? activeTheme;
                const [source, place] = sceneLabels(scene, locale);
                const { bpm, totalMeasures, title } = song.score.meta;
                const favorite = favorites.includes(song.id);
                const action = favorite ? tx('取消收藏', 'Remove favorite') : tx('收藏歌曲', 'Favorite');
                const duration = formatDuration('hitCount' in song ? song.durationSec : getScoreDurationSec(song.score));
                return (
                  <li key={song.id} data-selected={selected} ref={selected ? selectedRow : undefined}>
                    <button
                      type="button"
                      className="hub-select"
                      aria-pressed={selected}
                      title={title + ' · ' + themeName(scene, locale)}
                      onClick={() => onSelectProject(song.id)}
                      onDoubleClick={() => openStage(song)}
                    >
                      <span className="hub-number" aria-hidden="true">
                        {selected ? <AudioLines /> : String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="hub-cover"><SceneImage theme={scene} /></span>
                      <span className="hub-song">
                        <strong>
                          {isEdited(song.id) && <span className="draft-dot" role="img"
                            title={tx('有未提交的编辑', 'Uncommitted edits')} aria-label={tx('已编辑', 'Edited')} />}
                          {songTitle(song)}
                        </strong>
                        <span>
                          <time>{duration}</time><i>·</i>{displayBpm(bpm)} BPM
                          <span className="hub-bars"><i>·</i>{totalMeasures} {bars}</span>
                        </span>
                      </span>
                      <span className="hub-scene">
                        <strong>{source}</strong><span>{place}</span>
                      </span>
                    </button>
                    <button
                      type="button" className="hub-heart" aria-pressed={favorite}
                      title={action} aria-label={action + ' · ' + title}
                      onClick={() => library.toggleFavorite(song.id)}
                    >
                      <Heart fill={favorite ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      type="button"
                      className="hub-play"
                      title={stage + ' · ' + title}
                      aria-label={stage + ' · ' + title}
                      onClick={() => openStage(song)}
                    >
                      <Play fill="currentColor" />
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </div>

      {/* In-app Obsidian Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="hub-delete-title"
          onClick={() => setDeleteTarget(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0B0B10] shadow-[0_32px_90px_-12px_rgba(0,0,0,0.95)]"
          >
            <div className="flex items-start gap-3.5 px-6 pt-6 pb-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-400">
                <AlertTriangle className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h3 id="hub-delete-title" className="text-sm font-semibold text-white">
                  {tx('将工程移到回收站？', 'Move project to trash?')}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#9A9AA8]">
                  {standalone ? tx('独立预览中，刷新或关闭页面前可从回收站恢复。', 'In standalone preview, restore from trash before reloading or closing this page.')
                    : tx(`《${deleteTarget.name}》会从曲库中移除，鼓谱、音频关联和场景可以从回收站恢复。`,
                      `“${deleteTarget.name}” will leave the library. Its saved score, audio link and scene can be restored from Trash.`)}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 border-t border-white/[0.08] bg-[#08080C] px-6 py-3.5">
              <SpecularButton
                autoFocus
                variant="ghost"
                size="sm"
                onClick={() => setDeleteTarget(null)}
              >
                {tx('取消', 'Cancel')}
              </SpecularButton>
              <button
                type="button"
                onClick={() => {
                  const id = deleteTarget.id;
                  setDeleteTarget(null);
                  onDeleteProject(id);
                }}
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-red-500 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {tx('移到回收站', 'Move to trash')}
              </button>
            </div>
          </div>
        </div>
      )}

      {scenePickerOpen && onChangeProjectTheme && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="hub-scene-picker-title"
          onClick={() => setScenePickerOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0B0B10] shadow-[0_32px_90px_-12px_rgba(0,0,0,0.95)]"
          >
            <div
              className="h-[2px] w-full"
              style={{
                background: 'linear-gradient(90deg, transparent, var(--accent), var(--accent-secondary), transparent)',
              }}
            />
            <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <Layers className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
                <div className="min-w-0">
                  <h3 id="hub-scene-picker-title" className="truncate text-sm font-semibold text-white">
                    <span className="sm:hidden">{tx('选择场景', 'Scene')}</span>
                    <span className="hidden sm:inline">{tx('为工程更换 3D 演奏场景', 'Choose 3D Stage Scene')}</span>
                  </h3>
                  <p className="truncate text-[11px] text-[#8A8A96]">
                    {locale === 'en' ? project.name : `《${project.name}》`} · {tx(`共 ${themes.length} 套可选场景`, `${themes.length} available scenes`)}
                  </p>
                </div>
              </div>
              {project.originalThemeId && (
                <button type="button" className="hub-btn shrink-0 ml-auto mr-2" onClick={() => {
                  onChangeProjectTheme(project.id, project.originalThemeId!);
                  setScenePickerOpen(false);
                }}>
                  {tx('恢复原场景', 'Reset scene')}
                </button>
              )}
              <button
                type="button"
                autoFocus
                aria-label={tx('关闭场景选择器', 'Close scene picker')}
                onClick={() => setScenePickerOpen(false)}
                className="rounded-lg p-1.5 text-[#8A8A96] transition-colors hover:bg-white/[0.06] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {themes.map((theme) => (
                  <HoloThemeCard
                    key={theme.id}
                    theme={theme}
                    active={theme.id === activeTheme.id}
                    onSelect={(picked) => {
                      onChangeProjectTheme(project.id, picked.id);
                      setScenePickerOpen(false);
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
