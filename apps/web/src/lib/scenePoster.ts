import { SUMMER_COAST, SUMMER_GYM } from '@kodo/shared';

const posters = new Set([SUMMER_COAST, SUMMER_GYM]);

/** Environment stills are only for the project picker. The stage loads the full GLB. */
export function scenePoster(themeId: string) {
  return posters.has(themeId) ? '/previews/' + themeId + '.webp' : undefined;
}
