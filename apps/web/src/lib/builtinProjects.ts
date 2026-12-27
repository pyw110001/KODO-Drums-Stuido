import {
  createForcesProject, createKiramekuTokiFullScore, createDevilsProject,
  createChamplooProject, createKonohaProject, createZoe2Project,
  createLangressiaProject, createRyuProject, createSlamDunkDemoScore,
  getThemeById, KIRAMEKU_TOKI_PROJECT_ID, SUMMER_COAST, type ProjectRecord,
} from '@kodo/shared';

export { createSlamDunkDemoScore };

export function createKiramekuShowcaseProject(): ProjectRecord {
  const now = new Date().toISOString();
  return {
    id: KIRAMEKU_TOKI_PROJECT_ID,
    name: '捕捉闪耀的瞬间 (煌めく瞬間に捕われて)',
    animeOrGame: '灌篮高手 ED3 / SLAM DUNK',
    themeId: SUMMER_COAST,
    score: createKiramekuTokiFullScore(),
    createdAt: now,
    updatedAt: now,
    sourceType: 'demo',
    thumbnailAccent: getThemeById(SUMMER_COAST).palette.accentPrimary,
  };
}

export function createBuiltinDemoProject(): ProjectRecord {
  const now = new Date().toISOString();
  return {
    id: 'slam-dunk-demo',
    name: '好想大声说爱你',
    animeOrGame: '灌篮高手 / SLAM DUNK',
    themeId: SUMMER_COAST,
    score: createSlamDunkDemoScore(),
    createdAt: now,
    updatedAt: now,
    sourceType: 'demo',
    thumbnailAccent: getThemeById(SUMMER_COAST).palette.accentPrimary,
  };
}

export function createBuiltinDemoProjects(): ProjectRecord[] {
  // Standalone demos are created only when a server library is unavailable.
  return [
    createKiramekuShowcaseProject(),
    createBuiltinDemoProject(),
    createForcesProject(new Date().toISOString()),
    createRyuProject(new Date().toISOString()),
    createDevilsProject(new Date().toISOString()),
    createChamplooProject(new Date().toISOString()),
    createKonohaProject(new Date().toISOString()),
    createZoe2Project(new Date().toISOString()),
    createLangressiaProject(new Date().toISOString()),
  ];
}
