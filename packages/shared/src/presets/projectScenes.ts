import type { ProjectRecord } from '../types.js';
import { CHAMPLOO_PROJECT_ID } from './champloo.js';
import { ZOE2_PROJECT_ID } from './zoe2.js';
import { KONOHA_PROJECT_ID } from './konoha.js';
import { LION_PROJECT_ID } from './lion.js';
import { LANGRESSIA_PROJECT_ID } from './langressia.js';
import { DMC_PROJECT_ID } from './devils.js';
import { FORCES_PROJECT_ID } from './forces.js';
import { KIRAMEKU_TOKI_PROJECT_ID } from './kiramekuTokiFull.js';
import { RYU_PROJECT_ID } from './ryu.js';
import {
  BERSERK_ECLIPSE, CHAMPLOO, DMC, KONOHA, ZOE2, LION, RYU_SHRINE, SUMMER_COAST, SUMMER_GYM, currentThemeId,
} from './themes.js';

const originalScenes = new Map([
  [DMC_PROJECT_ID, DMC],
  [CHAMPLOO_PROJECT_ID, CHAMPLOO],
  [KONOHA_PROJECT_ID, KONOHA],
  [ZOE2_PROJECT_ID, ZOE2],
  [LION_PROJECT_ID, LION],
  [LANGRESSIA_PROJECT_ID, LION],
  [RYU_PROJECT_ID, RYU_SHRINE],
  [FORCES_PROJECT_ID, BERSERK_ECLIPSE],
  [KIRAMEKU_TOKI_PROJECT_ID, SUMMER_COAST],
  ['slam-dunk-demo', SUMMER_COAST],
]);

/** Bundled recordings always use their original stage. Other songs keep their import scene. */
export function projectSceneId(project: ProjectRecord): string {
  const original = originalScenes.get(project.id);
  if (original) return original;
  // The 133-bar gym score has a workspace-specific ID and shares its title with the short demo.
  if (
    project.sourceType === 'demo' &&
    project.score.audio?.originalAudioUrl === '/api/assets/slamdunk_full.m4a' &&
    project.score.meta.totalMeasures === 133
  ) return SUMMER_GYM;
  return currentThemeId(project.themeId);
}
