import type { ProjectListItem } from '../types.js';
import {
  CHAMPLOO_PROJECT_ID, FF10_PROJECT_ID, LODOSS_PROJECT_ID, ZOE2_PROJECT_ID, KONOHA_PROJECT_ID, LION_PROJECT_ID,
  LANGRESSIA_PROJECT_ID, DMC_PROJECT_ID, FORCES_PROJECT_ID, KIRAMEKU_TOKI_PROJECT_ID, RYU_PROJECT_ID,
} from './projectIds.js';
import {
  BERSERK_ECLIPSE, CHAMPLOO, DMC, KONOHA, ZANARKAND, LODOSS, ZOE2, LION, RYU_SHRINE, SUMMER_COAST, SUMMER_GYM, currentThemeId,
} from './themes.js';

const originalScenes = new Map([
  [DMC_PROJECT_ID, DMC],
  [CHAMPLOO_PROJECT_ID, CHAMPLOO],
  [KONOHA_PROJECT_ID, KONOHA],
  [FF10_PROJECT_ID, ZANARKAND],
  [LODOSS_PROJECT_ID, LODOSS],
  [ZOE2_PROJECT_ID, ZOE2],
  [LION_PROJECT_ID, LION],
  [LANGRESSIA_PROJECT_ID, LION],
  [RYU_PROJECT_ID, RYU_SHRINE],
  [FORCES_PROJECT_ID, BERSERK_ECLIPSE],
  [KIRAMEKU_TOKI_PROJECT_ID, SUMMER_COAST],
  ['slam-dunk-demo', SUMMER_COAST],
]);

/** Legacy saves may contain unrelated scene IDs. Only explicit picks override the default. */
export function projectSceneId(project: ProjectListItem): string {
  if (project.originalThemeId) return currentThemeId(project.themeId);
  const original = originalScenes.get(project.id);
  if (original) return original;
  // The 133-bar gym score has a workspace-specific ID and shares its title with the short demo.
  if (
    project.sourceType === 'demo' &&
    'audio' in project.score &&
    project.score.audio?.originalAudioUrl === '/api/assets/slamdunk_full.m4a' &&
    project.score.meta.totalMeasures === 133
  ) return SUMMER_GYM;
  return currentThemeId(project.themeId);
}

export function selectProjectScene(project: ProjectListItem, theme: { id: string; palette: { accentPrimary: string } }) {
  const original = project.originalThemeId ?? projectSceneId(project);
  return {
    originalThemeId: theme.id === original ? undefined : original,
    themeId: theme.id,
    thumbnailAccent: theme.palette.accentPrimary,
    updatedAt: new Date().toISOString(),
  };
}

/** Some built-in project names contain the original location. Keep the
 * project name in storage and identify a new pairing by title and scene. */
export function stageTitle(project: ProjectListItem, sceneName?: string): string {
  if (!project.originalThemeId) return project.name;
  const song = project.score.meta.title || project.name;
  return sceneName ? song + ' · ' + sceneName : song;
}
