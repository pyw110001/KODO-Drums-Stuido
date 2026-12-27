import { useState } from 'react';
import {
  AudioLines, ChevronLeft, ChevronRight, Clapperboard, FileMusic, ListMusic, Play, Plus, Trash2,
} from 'lucide-react';
import {
  DMC_PROJECT_ID, KIRAMEKU_TOKI_PROJECT_ID, LION_PROJECT_ID, projectSceneId, type ProjectListItem, type ThemePackageJSON,
} from '@kodo/shared/catalog';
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
}

// Extra imports should never push the controls or the last entry below the viewport.
function usePage<T extends { id: string }>(items: T[], selected: string, size: number) {
  const { tx } = useI18n();
  const [browse, setBrowse] = useState<{ selected: string; page: number }>();
  const pages = Math.ceil(items.length / size);
  const current = Math.floor(Math.max(0, items.findIndex(item => item.id === selected)) / size);
  const page = browse?.selected === selected ? Math.min(browse.page, pages - 1) : current;
  return {
    entries: items.slice(page * size, (page + 1) * size),
    offset: page * size,
    controls: pages > 1 && (
      <div className="hub-pager">
        <button type="button" disabled={!page} aria-label={tx('上一页', 'Previous page')}
          onClick={() => setBrowse({ selected, page: page - 1 })}><ChevronLeft /></button>
        <span>{page + 1}/{pages}</span>
        <button type="button" disabled={page + 1 >= pages} aria-label={tx('下一页', 'Next page')}
          onClick={() => setBrowse({ selected, page: page + 1 })}><ChevronRight /></button>
      </div>
    ),
  };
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

function SceneImage({ theme }: { theme: ThemePackageJSON }) {
  const poster = scenePoster(theme);
  return poster ? <img src={poster} alt="" draggable={false} /> : (
    <span className="hub-placeholder" style={{ background: theme.palette.accentPrimary }}><Clapperboard /></span>
  );
}

export function ProjectsHubView({
  projects, activeProjectId, themes, activeTheme,
  onSelectProject, onOpenProject, onCreateNew, onDeleteProject,
}: ProjectsHubViewProps) {
  const { locale, tx } = useI18n();
  const project = projects.find(p => p.id === activeProjectId) ?? projects[0];
  const songs = usePage(projects, activeProjectId, 7);
  const byId = new Map(themes.map(theme => [theme.id, theme]));
  const [series, location] = sceneLabels(activeTheme, locale);
  const poster = scenePoster(activeTheme);
  const { meta, sections } = project.score;
  const hitCount = 'hitCount' in project ? project.hitCount : project.score.hits.length;
  const canDelete = project.sourceType !== 'demo' && project.id !== 'slam-dunk-demo';
  const bars = tx('小节', 'bars');
  const stage = tx('进入舞台', 'Open stage');

  return (
    <div className="hub">
      <div className="hub-toolbar">
        <h1>{tx('鼓动工坊', 'Kodo Studio')}<span>{tx('KODO STUDIO', 'PROJECTS')}</span></h1>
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
                {canDelete && (
                  <button type="button" title={tx('删除工程', 'Delete project')} className="hub-delete"
                    onClick={() => {
                      if (window.confirm(tx('确认删除工程《' + project.name + '》？', 'Delete “' + project.name + '”?'))) {
                        onDeleteProject(project.id);
                      }
                    }}><Trash2 /></button>
                )}
              </div>
              <div className="hub-caption">
                <h2 title={project.name}>{project.id === KIRAMEKU_TOKI_PROJECT_ID ? songTitle(project) : meta.title || project.name}</h2>
                <p>{meta.artist || project.animeOrGame}
                  <span>{sections.length} {tx('乐段', 'sections')}</span>
                  <span>{hitCount} {tx('鼓点', 'hits')}</span>
                </p>
              </div>
            </div>
          </div>
          <div className="hub-transport">
            <div className="hub-stats">
              <div className="hub-data">
                <strong>{displayBpm(meta.bpm)} BPM</strong><span>{meta.timeSignature.join('/')}</span>
                <span>{meta.totalMeasures} {bars}</span>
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
            <h2><ListMusic />{tx('歌曲与场景', 'Songs & scenes')}<small>{projects.length}</small></h2>
            {songs.controls}
          </div>
          <ol className="hub-tracks">
            {songs.entries.map((song, index) => {
              const selected = song.id === activeProjectId;
              const scene = byId.get(projectSceneId(song)) ?? themes[0] ?? activeTheme;
              const [source, place] = sceneLabels(scene, locale);
              const { bpm, totalMeasures, title } = song.score.meta;
              const demo = song.id === 'slam-dunk-demo' || song.id === LION_PROJECT_ID;
              return (
                <li key={song.id} data-selected={selected}>
                  <button type="button" className="hub-select" aria-pressed={selected}
                    title={title + ' · ' + themeName(scene, locale)} onClick={() => onSelectProject(song.id)}>
                    <span className="hub-number" aria-hidden="true">
                      {selected ? <AudioLines /> : String(songs.offset + index + 1).padStart(2, '0')}
                    </span>
                    <span className="hub-cover"><SceneImage theme={scene} /></span>
                    <span className="hub-song">
                      <strong>{songTitle(song)}{demo && <em>{tx('示例', 'Demo')}</em>}</strong>
                      <span>{displayBpm(bpm)} BPM <i>·</i> {totalMeasures} {bars}</span>
                    </span>
                    <span className="hub-scene">
                      <strong>{source}</strong><span>{place}</span>
                    </span>
                  </button>
                  <button type="button" className="hub-play" title={stage + ' · ' + title}
                    aria-label={stage + ' · ' + title + (demo ? tx(' 示例', ' Demo') : '')}
                    onClick={() => onOpenProject(song, 'studio')}><Play fill="currentColor" /></button>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}
