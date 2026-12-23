import React, { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import {
  Disc3,
  FileAudio,
  FileMusic,
  Film,
  Layers,
  Plus,
  Sparkles,
  TrainFront,
  Trash2,
} from 'lucide-react';
import {
  resolveScene3DId,
  SUMMER_COAST,
  type ProjectRecord,
  type ThemePackageJSON,
} from '@kodo/shared';
import {
  BorderGlow,
  HoloThemeCard,
  RollingCounter,
  SpecularButton,
  SpotlightCard,
} from '../components/ui';
import { scenePoster } from '../lib/scenePoster';
import { useI18n } from '../lib/i18n';

gsap.registerPlugin(useGSAP);

interface ProjectsHubViewProps {
  projects: ProjectRecord[];
  activeProjectId: string;
  themes: ThemePackageJSON[];
  activeThemeId: string;
  onOpenProject: (project: ProjectRecord, targetView?: 'editor' | 'studio') => void;
  onCreateNew: () => void;
  onDeleteProject: (id: string) => void;
  onSelectTheme: (theme: ThemePackageJSON) => void;
  onOpenAIDirector: () => void;
}

const SOURCE_LABELS: Record<ProjectRecord['sourceType'], string> = {
  demo: 'BUILT-IN SHOWCASE',
  pdf: 'PDF SHEET',
  image: 'SHEET IMAGE',
  midi: 'MIDI SCORE',
  musicxml: 'MUSICXML',
  gp: 'GUITAR PRO',
  audio: 'RTX AUDIO EXTRACT',
};

export const ProjectsHubView: React.FC<ProjectsHubViewProps> = ({
  projects,
  activeProjectId,
  themes,
  activeThemeId,
  onOpenProject,
  onCreateNew,
  onDeleteProject,
  onSelectTheme,
  onOpenAIDirector,
}) => {
  const { locale, tx } = useI18n();
  const scopeRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      gsap.from('.hub-reveal', {
        y: 16,
        opacity: 0,
        duration: 0.55,
        stagger: 0.06,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });
    },
    { scope: scopeRef }
  );

  const featured = projects[0];
  const others = projects.slice(1);
  const themeById = new Map(themes.map((t) => [t.id, t]));
  const featuredTheme = featured ? themeById.get(featured.themeId) : undefined;
  const featuredPoster = featured && scenePoster(featured.themeId);
  const featuredIsKamakura = featuredTheme
    ? resolveScene3DId(featuredTheme) === 'kamakura_crossing'
    : featured?.themeId === SUMMER_COAST;

  return (
    <div ref={scopeRef} className="h-full overflow-y-auto px-8 py-7">
      <div className="mx-auto max-w-[1380px] space-y-10 pb-12">
        {/* Hero Header */}
        <section className="hub-reveal flex flex-wrap items-end justify-between gap-6 border-b border-white/[0.07] pb-6">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.09] bg-white/[0.03] px-3 py-1 text-[10px] font-mono-num uppercase tracking-[0.18em] text-[#9A9AA8]">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: 'var(--accent)', boxShadow: '0 0 8px var(--accent)' }}
              />
              DRUM SCORE　/　ANIMATION
            </div>
            <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#F4F4F6] sm:text-4xl">
              {locale === 'en' ? (
                <>
                  KODO STUDIO <span className="font-normal text-[#686876]">/ 鼓动工坊</span>
                </>
              ) : (
                <>
                  鼓动工坊 <span className="font-normal text-[#686876]">/ KODO STUDIO</span>
                </>
              )}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-[#8A8A96]">
              {tx(
                '选择工程，校准鼓点，在三维舞台中预览并导出 16∶9 演奏动画。',
                'Choose a score, sync its hits and preview or render a 16:9 performance on the 3D stage.'
              )}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <SpecularButton
              variant="obsidian"
              size="md"
              icon={<Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />}
              onClick={onOpenAIDirector}
            >
              {tx('AI 主题导演', 'AI Theme Director')}
            </SpecularButton>
            <SpecularButton
              variant="accent"
              size="md"
              icon={<Plus className="h-4 w-4" />}
              onClick={onCreateNew}
            >
              {tx('导入鼓谱 / 音频新建', 'Import Score / Audio')}
            </SpecularButton>
          </div>
        </section>

        {/* Magic Bento Project Grid */}
        <section className="hub-reveal space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Layers className="h-4 w-4 text-[#8A8A96]" />
              <h2 className="text-xs font-mono-num uppercase tracking-[0.18em] text-[#B8B8C4]">
                {tx('PROJECTS WORKSPACE · 工程阵列', 'PROJECTS WORKSPACE')}
              </h2>
            </div>
            <span className="text-xs font-mono-num text-[#747482]">
              <RollingCounter value={projects.length} padLength={2} /> PROJECTS
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Featured Hero Bento Card */}
            {featured && (
              <BorderGlow
                active={featured.id === activeProjectId}
                glowColor={featured.thumbnailAccent || 'var(--accent)'}
                className="lg:col-span-7"
              >
                <SpotlightCard
                  className="h-full border-0 bg-gradient-to-br from-[#101018] via-[#0B0B10] to-[#08080C] p-6"
                  spotlightColor={`${featured.thumbnailAccent || '#FF4D29'}26`}
                  spotlightSize={440}
                >
                  {featuredPoster && (
                    <div aria-hidden="true" className="pointer-events-none absolute -inset-6">
                      <img className="h-full w-full object-cover" src={featuredPoster} alt="" />
                      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,10,21,.89),rgba(5,10,21,.46)_25%,transparent_44%,rgba(5,10,21,.05)_54%,rgba(5,10,21,.84)_78%,#07090f)]" />
                    </div>
                  )}
                  <div className="relative flex h-full min-h-[330px] flex-col justify-between gap-5">
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-mono-num font-semibold uppercase tracking-wider text-black"
                            style={{ background: featured.thumbnailAccent || 'var(--accent)' }}
                          >
                            <Disc3 className="h-3 w-3" />
                            {featured.sourceType === 'demo'
                              ? featured.id === 'slam-dunk-demo' ? tx('示例', 'DEMO') : tx('完整版', 'FULL')
                              : SOURCE_LABELS[featured.sourceType]}
                          </span>
                          <span className="rounded-full border border-white/15 bg-black/30 px-2.5 py-0.5 text-[10px] font-mono-num text-white/90">
                            {featured.animeOrGame}
                          </span>
                          {featuredIsKamakura && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#24B5C8]/40 bg-[#24B5C8]/[0.12] px-2.5 py-0.5 text-[10px] font-mono-num text-[#9EEAF4]">
                              <TrainFront className="h-3 w-3" />
                              {tx('镰仓高校前 · 动态 3D', 'Kamakura Crossing · Live 3D')}
                            </span>
                          )}
                        </div>

                        <h3 className="font-display text-2xl font-bold tracking-tight text-white">
                          {locale === 'en' ? featured.name : `《${featured.name}》`}
                        </h3>
                        <p className="text-xs text-white drop-shadow-md">
                          {featured.score.meta.artist} · {featured.score.sections.length}{' '}
                          {tx('个乐段编排', 'sections')} · {featured.score.hits.length}{' '}
                          {tx('个精准鼓点事件', 'drum hits')}
                        </p>
                      </div>

                      <div className="flex flex-col items-end font-mono-num">
                        <span className="text-2xl font-bold text-white">
                          <RollingCounter value={featured.score.meta.bpm} />
                        </span>
                        <span className="whitespace-nowrap text-[10px] uppercase tracking-[0.16em] text-white/85">
                          BPM · {featured.score.meta.timeSignature[0]}/{featured.score.meta.timeSignature[1]}
                        </span>
                      </div>
                    </div>

                    {/* Minimalist section energy bar strip */}
                    <div className="mt-auto space-y-2">
                      <div className="flex items-center justify-between text-[10px] font-mono-num text-white/90">
                        <span>ENERGY TIMELINE · {featured.score.meta.totalMeasures} MEASURES</span>
                        <span>16:9 · 60FPS READY</span>
                      </div>
                      <div className="flex h-8 items-end gap-1 rounded-xl border border-white/[0.06] bg-black/50 p-1.5">
                        {featured.score.sections.map((sec) => {
                          const span = Math.max(1, sec.endMeasure - sec.startMeasure + 1);
                          return (
                            <div
                              key={sec.id}
                              style={{ flexGrow: span }}
                              title={`${sec.label} (M${sec.startMeasure}-M${sec.endMeasure})`}
                              className="group/sec relative flex h-full min-w-0 flex-col justify-end overflow-hidden rounded-md bg-white/[0.04] px-1.5 py-1"
                            >
                              <div
                                className="absolute inset-x-0 bottom-0 opacity-35 transition-opacity group-hover/sec:opacity-60"
                                style={{
                                  height: `${Math.round(sec.energy * 100)}%`,
                                  background: `linear-gradient(180deg, ${featured.thumbnailAccent || 'var(--accent)'}, transparent)`,
                                }}
                              />
                              <span className="relative z-10 truncate text-[9px] font-mono-num text-[#D6D6E0]">
                                {sec.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex items-center gap-2">
                        <SpecularButton
                          variant="accent"
                          size="md"
                          icon={<Film className="h-3.5 w-3.5" />}
                          onClick={() => onOpenProject(featured, 'studio')}
                        >
                          {tx('进入 16:9 光轨舞台', 'Open 16:9 Stage')}
                        </SpecularButton>
                        <SpecularButton
                          variant="obsidian"
                          size="md"
                          icon={<FileMusic className="h-3.5 w-3.5" />}
                          onClick={() => onOpenProject(featured, 'editor')}
                        >
                          {tx('鼓谱与对轨编辑', 'Edit Score & Sync')}
                        </SpecularButton>
                      </div>

                      <span className="text-[11px] font-mono-num text-white/80">
                        {featuredTheme ? featuredTheme.name : `THEME: ${featured.themeId}`}
                      </span>
                    </div>
                  </div>
                </SpotlightCard>
              </BorderGlow>
            )}

            {/* Right Bento Column: Quick Create + Secondary Projects */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-5">
              {/* Quick Import Tile */}
              <SpotlightCard
                onClick={onCreateNew}
                className="group order-last cursor-pointer border-dashed border-white/15 p-4 hover:border-white/30 sm:col-span-2"
              >
                <div className="flex h-full items-center gap-4">
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-white transition-transform duration-300 group-hover:scale-110">
                      <Plus className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                    </span>
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-[#F4F4F6]">
                      {tx('新建鼓谱工程', 'New Drum Project')}
                    </h4>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#8A8A96]">
                      {tx(
                        '导入 PDF、PNG、MIDI 或 MusicXML，也可以从 MP3、WAV 提取鼓点。',
                        'Import PDF / PNG sheets, MIDI / MusicXML, or extract drums directly from MP3 / WAV via Demucs.'
                      )}
                    </p>
                  </div>
                </div>
              </SpotlightCard>

              {/* Other User & Showcase Projects */}
              {others.map((project) => {
                const isActive = project.id === activeProjectId;
                const projTheme = themeById.get(project.themeId);
                const poster = scenePoster(project.themeId);
                const projIsKamakura = projTheme
                  ? resolveScene3DId(projTheme) === 'kamakura_crossing'
                  : project.themeId === SUMMER_COAST;
                return (
                  <BorderGlow
                    key={project.id}
                    active={isActive}
                    glowColor={project.thumbnailAccent || 'var(--accent)'}
                  >
                    <SpotlightCard
                      onClick={() => onOpenProject(project, 'studio')}
                      className="group h-full cursor-pointer border-0 p-4"
                    >
                      {poster && (
                        <div className="pointer-events-none absolute -inset-4" aria-hidden="true">
                          <img src={poster} alt="" className="h-full w-full object-cover" />
                          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,10,21,.58),transparent_28%,rgba(5,10,21,.8)_55%,#090b13_92%)]" />
                        </div>
                      )}
                      <div className="relative flex h-full min-h-[208px] flex-col justify-between gap-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[9px] font-mono-num uppercase text-[#9A9AA8]"
                              style={
                                project.sourceType === 'demo'
                                  ? {
                                      borderColor: `${project.thumbnailAccent || '#FF4D29'}55`,
                                      backgroundColor: poster ? '#0b1425cc' : `${project.thumbnailAccent || '#FF4D29'}1A`,
                                      color: '#F4F4F6',
                                    }
                                  : undefined
                              }
                            >
                              {project.sourceType === 'audio' ? (
                                <FileAudio className="h-2.5 w-2.5" />
                              ) : project.sourceType === 'demo' ? (
                                <Disc3 className="h-2.5 w-2.5" />
                              ) : (
                                <FileMusic className="h-2.5 w-2.5" />
                              )}
                              {project.sourceType==='demo'
                                ? (project.id==='slam-dunk-demo' ? tx('示例','DEMO') : tx('完整版','FULL'))
                                : SOURCE_LABELS[project.sourceType]}
                            </span>
                            {projIsKamakura && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-[#24B5C8]/40 bg-[#07394b]/80 px-1.5 py-0.5 text-[9px] font-mono-num text-[#9EEAF4]">
                                <TrainFront className="h-2.5 w-2.5" />
                                {tx('镰仓 3D', 'Kamakura 3D')}
                              </span>
                            )}
                          </div>

                          {project.sourceType !== 'demo' && project.id !== 'slam-dunk-demo' && (
                            <button
                              type="button"
                              title={tx('删除工程', 'Delete Project')}
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteProject(project.id);
                              }}
                              className="rounded-lg p-1 text-[#686876] opacity-0 transition-all hover:bg-red-500/15 hover:text-red-400 group-hover:opacity-100 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="mt-auto">
                          <div className="truncate text-[10px] font-mono-num text-white/75">
                            {project.animeOrGame}
                          </div>
                          <h4 title={project.name} className="mt-0.5 truncate text-sm font-semibold text-[#F4F4F6]">
                            {locale === 'en' ? project.name : `《${project.name.replace(/\s*[(（]完整原曲版[)）]$/, '')}》`}
                          </h4>
                          {projTheme && (
                            <div className="mt-1 truncate text-[10px] text-white/75">
                              {projTheme.name}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1 border-t border-white/15 pt-2 text-[10px] font-mono-num text-white/80">
                          <span>
                            {project.score.meta.bpm} BPM · {project.score.meta.totalMeasures} {tx('小节','bars')}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenProject(project, 'editor');
                              }}
                              className="whitespace-nowrap text-[10px] text-white/80 transition-colors hover:text-white cursor-pointer"
                            >
                              {tx('谱面', 'Edit')}
                            </button>
                            <span className="whitespace-nowrap text-white/85 group-hover:text-white">
                              {tx('舞台 →', 'Stage →')}
                            </span>
                          </div>
                        </div>
                      </div>
                    </SpotlightCard>
                  </BorderGlow>
                );
              })}

              {others.length === 0 && (
                <SpotlightCard className="p-5 flex flex-col justify-between min-h-[168px] bg-[#09090D]">
                  <div className="text-[10px] font-mono-num uppercase tracking-[0.16em] text-[#686876]">
                    PIPELINE STATUS
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[#D6D6E0]">
                      {tx('开箱即用 · 灌篮高手完整 32 小节示例', 'Ready-to-Play · Slam Dunk Showcase')}
                    </div>
                    <p className="text-[11px] leading-relaxed text-[#7E7E8C]">
                      {tx(
                        '已内置灌篮高手湘北球馆与镰仓高校前海滨道口 3D 动漫光轨主题，可直接进入舞台预览或导出 1080p60 / 4K60 MP4。',
                        'Includes Shohoku Gym & Kamakura Crossing 3D anime presets ready for live preview or 1080p60 / 4K60 MP4 export.'
                      )}
                    </p>
                  </div>
                </SpotlightCard>
              )}
            </div>
          </div>
        </section>

        {/* Anime / Game Theme Library Shelf */}
        <section className="hub-reveal space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-4 w-4" style={{ color: 'var(--accent)' }} />
              <h2 className="text-xs font-mono-num uppercase tracking-[0.18em] text-[#B8B8C4]">
                {tx('ANIME / GAME THEME LIBRARY · 主题视觉资产库', 'ANIME / GAME THEME LIBRARY')}
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenAIDirector}
              className="text-xs text-[#8A8A96] transition-colors hover:text-white cursor-pointer"
            >
              {tx('定制新动漫 / 游戏主题 →', 'Create Custom Anime / Game Theme →')}
            </button>
          </div>

          <div
            className={
              themes.length === 4
                ? 'grid grid-cols-1 gap-4 md:grid-cols-2'
                : 'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3'
            }
          >
            {themes.map((theme) => (
              <HoloThemeCard
                key={theme.id}
                theme={theme}
                active={theme.id === activeThemeId}
                onSelect={onSelectTheme}
              />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
