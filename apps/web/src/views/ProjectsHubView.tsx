import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  AudioLines,
  Clapperboard,
  FileMusic,
  Layers,
  ListMusic,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  DMC_PROJECT_ID,
  KIRAMEKU_TOKI_PROJECT_ID,
  LION_PROJECT_ID,
  projectSceneId,
  type ProjectListItem,
  type ThemePackageJSON,
} from '@kodo/shared/catalog';
import { HoloThemeCard, SpecularButton } from '../components/ui';
import { sceneLabels, scenePoster, themeName } from '../lib/scenePoster';
import { useI18n } from '../lib/i18n';
import './projectsHub.css';

interface ProjectsHubViewProps {
  projects: ProjectListItem[];
  activeProjectId: string;
  themes: ThemePackageJSON[];
  activeTheme: ThemePackageJSON;
  onSelectProject: (id: string) => void;
  onOpenProject: (project: ProjectListItem, targetView?: 'editor' | 'studio') => void;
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
): { label: string; tone: 'audio' | 'synth' | 'imported' } | null {
  if ('audio' in project.score) {
    return project.score.audio.originalAudioUrl
      ? { label: tx('原曲音频', 'Original Audio'), tone: 'audio' }
      : { label: tx('合成鼓', 'Synth'), tone: 'synth' };
  }
  if (project.sourceType !== 'demo') {
    return { label: tx('导入', 'Imported'), tone: 'imported' };
  }
  return null;
}

function SceneImage({ theme }: { theme: ThemePackageJSON }) {
  const poster = scenePoster(theme);
  return poster ? <img src={poster} alt="" draggable={false} /> : (
    <span className="hub-placeholder" style={{ background: theme.palette.accentPrimary }}><Clapperboard /></span>
  );
}

export function ProjectsHubView({
  projects,
  activeProjectId,
  themes,
  activeTheme,
  onSelectProject,
  onOpenProject,
  onCreateNew,
  onDeleteProject,
  onChangeProjectTheme,
}: ProjectsHubViewProps) {
  const { locale, tx } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ProjectListItem | null>(null);
  const [scenePickerOpen, setScenePickerOpen] = useState(false);

  const project = projects.find(p => p.id === activeProjectId) ?? projects[0];
  const byId = useMemo(() => new Map(themes.map(theme => [theme.id, theme])), [themes]);
  const [series, location] = sceneLabels(activeTheme, locale);
  const poster = scenePoster(activeTheme);
  const { meta, sections } = project.score;
  const hitCount = 'hitCount' in project ? project.hitCount : project.score.hits.length;
  const isUserProject = project.sourceType !== 'demo';
  const canDelete = isUserProject && project.id !== 'slam-dunk-demo';
  const previewBadge = audioSourceBadge(project, tx);
  const bars = tx('小节', 'bars');
  const stage = tx('进入舞台', 'Open stage');

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const filteredProjects = useMemo(() => {
    if (!trimmedQuery) return projects;
    return projects.filter((song) => {
      const scene = byId.get(projectSceneId(song)) ?? themes[0] ?? activeTheme;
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
        themeName(scene, locale),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(trimmedQuery);
    });
  }, [projects, trimmedQuery, byId, themes, activeTheme, locale]);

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
        <button type="button" className="hub-btn hub-import" onClick={onCreateNew}>
          <Plus />{tx('导入鼓谱 / 音频', 'Import score / audio')}
        </button>
      </div>

      <div className="hub-body">
        <section className="hub-preview" aria-label={tx('当前工程', 'Selected project')}>
          <div className="hub-art">
            {poster && <div className="hub-ambient" style={{ backgroundImage: 'url(' + poster + ')' }} />}
            <SceneImage theme={activeTheme} />
            <div className="hub-overlay">
              <div className="hub-art-top">
                <span className="hub-scene-tag" title={themeName(activeTheme, locale)}>
                  <Clapperboard />{series}<span> / </span>{location}
                </span>
                <div className="hub-art-actions">
                  {isUserProject && onChangeProjectTheme && (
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
                  {canDelete && (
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
                  {meta.artist || project.animeOrGame}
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
              <button type="button" className="hub-btn hub-primary" onClick={() => onOpenProject(project, 'studio')}>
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
                {trimmedQuery ? `${filteredProjects.length}/${projects.length}` : projects.length}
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

          {filteredProjects.length === 0 ? (
            <div className="hub-empty">
              <Search />
              <p>{tx('未找到匹配的曲目或场景', 'No matching tracks or scenes')}</p>
              <button type="button" className="hub-btn" onClick={() => setSearchQuery('')}>
                {tx('清空搜索条件', 'Clear search')}
              </button>
            </div>
          ) : (
            <ol className="hub-tracks">
              {filteredProjects.map((song, index) => {
                const selected = song.id === activeProjectId;
                const scene = byId.get(projectSceneId(song)) ?? themes[0] ?? activeTheme;
                const [source, place] = sceneLabels(scene, locale);
                const { bpm, totalMeasures, title } = song.score.meta;
                const demo = song.id === 'slam-dunk-demo' || song.id === LION_PROJECT_ID;
                const badge = audioSourceBadge(song, tx);
                return (
                  <li key={song.id} data-selected={selected}>
                    <button
                      type="button"
                      className="hub-select"
                      aria-pressed={selected}
                      title={title + ' · ' + themeName(scene, locale)}
                      onClick={() => onSelectProject(song.id)}
                      onDoubleClick={() => onOpenProject(song, 'studio')}
                    >
                      <span className="hub-number" aria-hidden="true">
                        {selected ? <AudioLines /> : String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="hub-cover"><SceneImage theme={scene} /></span>
                      <span className="hub-song">
                        <strong>
                          {songTitle(song)}
                          {demo && <em>{tx('示例', 'Demo')}</em>}
                        </strong>
                        <span>
                          {displayBpm(bpm)} BPM <i>·</i> {totalMeasures} {bars}
                          {badge && (
                            <em className="hub-source-badge" data-tone={badge.tone}>
                              {badge.label}
                            </em>
                          )}
                        </span>
                      </span>
                      <span className="hub-scene">
                        <strong>{source}</strong><span>{place}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="hub-play"
                      title={stage + ' · ' + title}
                      aria-label={stage + ' · ' + title + (demo ? tx(' 示例', ' Demo') : '')}
                      onClick={() => onOpenProject(song, 'studio')}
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
                  {tx('确认删除工程？', 'Delete this project?')}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#9A9AA8]">
                  {tx(
                    `将永久移除工程《${deleteTarget.name}》及其本地鼓谱配置，此操作无法撤销。`,
                    `This will permanently remove "${deleteTarget.name}" and its saved drum score. This action cannot be undone.`
                  )}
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
                {tx('确认删除', 'Delete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Visual 3D Scene Picker Modal for User-Imported Projects */}
      {scenePickerOpen && isUserProject && onChangeProjectTheme && (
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
                    {tx('为工程更换 3D 演奏场景', 'Choose 3D Stage Scene')}
                  </h3>
                  <p className="truncate text-[11px] text-[#8A8A96]">
                    {locale === 'en' ? project.name : `《${project.name}》`} · {tx(`共 ${themes.length} 套可选场景`, `${themes.length} available scenes`)}
                  </p>
                </div>
              </div>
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
