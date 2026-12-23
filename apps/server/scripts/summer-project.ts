import assert from 'node:assert/strict';
import { KIRAMEKU_TOKI_PROJECT_ID, type ProjectRecord } from '@kodo/shared';

/** Use the persisted record. Project names are ambiguous and gym IDs are workspace-specific. */
export function fullProject(projects: ProjectRecord[], coast: boolean, id?: string): ProjectRecord {
  const matches = projects.filter((p) =>
    id
      ? p.id === id
      : coast
        ? p.id === KIRAMEKU_TOKI_PROJECT_ID
        : p.sourceType === 'demo' &&
          p.id !== 'slam-dunk-demo' &&
          p.score.audio.originalAudioUrl === '/api/assets/slamdunk_full.m4a' &&
          p.score.meta.totalMeasures === 133
  );
  assert.equal(
    matches.length,
    1,
    'Expected one full score. Set KODO_COAST_ID or KODO_GYM_ID to select the correct project.'
  );
  const [project] = matches;
  const { score } = project;
  assert.deepEqual(
    [
      score.meta.totalMeasures,
      score.meta.bpm,
      score.hits.length,
      score.sections.length,
      score.audio.warpMarkers.length,
    ],
    coast ? [138, 128, 1961, 13, 18] : [133, 142, 1347, 12, 18],
    'Incorrect full score or unexpected score revision for ' +
      project.id +
      ' (' +
      score.meta.totalMeasures +
      ' measures). Do not use the 32-measure demo.'
  );
  return project;
}
