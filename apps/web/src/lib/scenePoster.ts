import {
  studioUrl, BERSERK_ECLIPSE, DMC, CHAMPLOO, KONOHA, ZANARKAND, LODOSS, ZOE2, LION, RYU_SHRINE, SUMMER_COAST, SUMMER_GYM, type ThemePackageJSON,
} from '@kodo/shared/catalog';
import type { Locale } from './i18n';

const scenes: Record<string, { zh: [string, string]; en: [string, string] }> = {
  [ZANARKAND]: { zh: ['最终幻想 X', '扎纳尔坎德'], en: ['Final Fantasy X', 'Zanarkand'] },
  [LODOSS]: { zh: ['罗德岛战记', '云海终幕'], en: ['Lodoss', 'Sea of Clouds'] },
  [LION]: { zh: ['狮骑', '林间冲锋'], en: ['Lion', 'Forest Charge'] },
  [DMC]: { zh: ['鬼泣 3', '但丁事务所'], en: ['Devil May Cry 3', 'Dante’s Office'] },
  [ZOE2]: { zh: ['ZOE2', '橙光对峙'], en: ['ZOE2', 'Amber Standoff'] },
  [KONOHA]: { zh: ['火影忍者疾风传', '木叶村'], en: ['Naruto Shippuden', 'Hidden Leaf Village'] },
  [CHAMPLOO]: { zh: ['混沌武士', '夕照双刀'], en: ['Champloo', 'Sunset Blades'] },
  [RYU_SHRINE]: { zh: ['街头霸王 II', '樱下神社'], en: ['Street Fighter II', 'Sakura Shrine'] },
  [BERSERK_ECLIPSE]: { zh: ['剑风传奇', '蚀之刻'], en: ['Berserk', 'Eclipse'] },
  [SUMMER_GYM]: { zh: ['灌篮高手', '湘北球馆'], en: ['Slam Dunk', 'Shohoku Gym'] },
  [SUMMER_COAST]: { zh: ['灌篮高手', '镰仓道口'], en: ['Slam Dunk', 'Kamakura'] },
};

export function sceneLabels(theme: ThemePackageJSON, locale: Locale) {
  return scenes[theme.id]?.[locale] ?? [theme.sourceIp, theme.name];
}

export function themeName(theme: ThemePackageJSON, locale: Locale) {
  if (theme.id === ZANARKAND && locale === 'en') return 'Final Fantasy X · Zanarkand';
  if (theme.id === LODOSS && locale === 'en') return 'Record of Lodoss War · Sea of Clouds';
  if (theme.id === LION && locale === 'en') return 'Lion · Forest Charge';
  if (theme.id === DMC && locale === 'en') return 'DMC 3 · The Last Slice';
  if (theme.id === ZOE2 && locale === 'en') return 'ZONE OF THE ENDERS 2 · Amber Standoff';
  if (theme.id === KONOHA && locale === 'en') return 'Naruto · Hidden Leaf Village';
  if (theme.id === CHAMPLOO && locale === 'en') return 'Champloo · Sunset Blades';
  return theme.id === RYU_SHRINE && locale === 'en' ? 'Ryu · Sakura Shrine' : theme.name;
}

/** The picker uses a still from the selected stage, without loading its WebGL assets. */
export function scenePoster(theme: ThemePackageJSON) {
  const themeId = theme.id;
  if (themeId === LION && theme.scene3d?.lionStyle !== 'classic') return studioUrl('/previews/lion-charge-hd.webp');
  return Object.hasOwn(scenes, themeId) ? studioUrl('/previews/' + themeId + '.webp') : undefined;
}
