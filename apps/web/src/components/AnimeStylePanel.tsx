import React, { useMemo, useState } from 'react';
import {
  ANIME_STYLE_RANGES,
  DEFAULT_ANIME_STYLE,
  getVerificationCameraOptions,
  ZOE2_MOTION_OPTIONS,
  type Zoe2Motion,

  type AnimeStyleConfig,
  type AnimeStyleNumericKey,
  type HiHatVisualStyle,
  type Scene3DId,
  type VerificationCameraId,
} from '@kodo/shared';
import {
  Brush,
  Camera,
  ChevronDown,
  Compass,
  Eye,
  Film,
  Layers,
  PenTool,
  RotateCcw,

  Sun,
} from 'lucide-react';
import { ElasticSlider } from './ui';
import { cn } from '../lib/cn';
import { useI18n } from '../lib/i18n';

export interface AnimeStylePanelProps {
  animeStyle: AnimeStyleConfig;
  defaultAnimeStyle?: AnimeStyleConfig;
  sceneId?: Scene3DId;
  environmentPreviewMode: boolean;
  verificationCamera: VerificationCameraId;
  hihatStyle: HiHatVisualStyle;
  onChangeAnimeStyle: (updater: (current: AnimeStyleConfig) => AnimeStyleConfig) => void;
  onResetAnimeStyle: () => void;
  onToggleEnvironmentPreview: (next: boolean) => void;
  onSelectVerificationCamera: (camera: VerificationCameraId) => void;
  zoe2Motion?: Zoe2Motion;
  onSelectZoe2Motion?: (mode: Zoe2Motion) => void;
  onChangeHihatStyle: (style: HiHatVisualStyle) => void;
}

const HIHAT_STYLE_OPTIONS: {
  id: HiHatVisualStyle;
  labelZh: string;
  labelEn: string;
  subZh: string;
  subEn: string;
}[] = [
  {
    id: 'chibi_shohoku',
    labelZh: '湘北五人 Q 版',
    labelEn: 'Shohoku 5',
    subZh: '樱木 / 流川 / 赤木 / 三井 / 宫城',
    subEn: 'Sakuragi · Rukawa · Akagi · Mitsui · Miyagi',
  },
  {
    id: 'chibi_kamakura',
    labelZh: '镰仓六人 Q 版',
    labelEn: 'Kamakura 6',
    subZh: '晴子 / 仙道 / 牧 / 花形 / 藤真等',
    subEn: 'Haruko · Sendoh · Maki · Hanagata · Fujima',
  },
  {
    id: 'chibi_eclipse',
    labelZh: '剑风六人 Q 版',
    labelEn: 'Berserk 6',
    subZh: '格斯 / 格里菲斯 / 卡思嘉等',
    subEn: 'Guts · Griffith · Casca & more',
  },
  {
    id:'chibi_dmc',labelZh:'鬼泣 3 六人 Q 版',labelEn:'DMC 3 · Six Faces',
    subZh:'但丁 / 维吉尔 / 蕾蒂等 · 三组表情',subEn:'Dante · Vergil · Lady & more',
  },
  {
    id: 'chibi_champloo', labelZh: '混沌武士六人 Q 版', labelEn: 'Champloo 6',
    subZh: '无幻 / 仁 / 风等 · 三组表情', subEn: 'Mugen · Jin · Fuu & friends',
  },
  {
    id: 'chibi_konoha', labelZh: '火影六人 Q 版', labelEn: 'Naruto 6',
    subZh: '鸣人 / 佐助 / 小樱 / 卡卡西 / 我爱罗 / 鼬', subEn: 'Naruto · Sasuke · Sakura · Kakashi · Gaara · Itachi',
  },
  {
    id: 'chibi_lion', labelZh: '狮骑六人 Q 版', labelEn: 'Lion 6',
    subZh: '六位角色 · 三组表情', subEn: 'Six faces · Three expressions',
  },
  {
    id: 'chibi_zoe2', labelZh: '机甲六组 Q 版', labelEn: 'ZOE2 · Mecha',
    subZh: '六台机甲 · 三组表情', subEn: 'Six mecha · Three expressions',
  },
  {
    id: 'chibi_ryu',
    labelZh: '街霸六人 Q 版',
    labelEn: 'SF · 6 Fighters',
    subZh: '隆 / 肯 / 春丽 / 古烈 / 嘉米 / 豪鬼',
    subEn: 'Ryu · Ken · Chun-Li · Guile · Cammy · Akuma',
  },
  {
    id: 'tactical',
    labelZh: '战术线框',
    labelEn: 'Tactical',
    subZh: '教练板 X / O 符号',
    subEn: 'Coach Playbook X / O',
  },
];

const TOON_LEVEL_OPTIONS = [3, 4, 5] as const;

type GroupKey = 'linework' | 'shading' | 'lighting' | 'color';

function vectorToSphericalDeg(dir: [number, number, number]): {
  azimuthDeg: number;
  elevationDeg: number;
} {
  const [x, y, z] = dir;
  const len = Math.hypot(x, y, z);
  if (len < 1e-6) {
    return { azimuthDeg: -34, elevationDeg: 35 };
  }
  const nx = x / len;
  const ny = Math.max(-1, Math.min(1, y / len));
  const nz = z / len;
  return {
    azimuthDeg: Math.round((Math.atan2(nz, nx) * 180) / Math.PI),
    elevationDeg: Math.round((Math.asin(ny) * 180) / Math.PI),
  };
}

function sphericalDegToUnitVector(
  azimuthDeg: number,
  elevationDeg: number
): [number, number, number] {
  const clampedEl = Math.max(5, Math.min(85, elevationDeg));
  const elRad = (clampedEl * Math.PI) / 180;
  const azRad = (azimuthDeg * Math.PI) / 180;
  const cosEl = Math.cos(elRad);
  const x = cosEl * Math.cos(azRad);
  const y = Math.sin(elRad);
  const z = cosEl * Math.sin(azRad);
  const len = Math.hypot(x, y, z) || 1;
  return [
    Number((x / len).toFixed(4)),
    Number((y / len).toFixed(4)),
    Number((z / len).toFixed(4)),
  ];
}

function isModifiedFromDefault(
  style: AnimeStyleConfig,
  baseline: AnimeStyleConfig = DEFAULT_ANIME_STYLE
): boolean {

  const numericKeys = Object.keys(ANIME_STYLE_RANGES) as AnimeStyleNumericKey[];
  for (const key of numericKeys) {
    if (Math.abs(style[key] - baseline[key]) > 1e-4) {
      return true;
    }
  }
  for (let i = 0; i < 3; i++) {
    if (Math.abs(style.sunlightDirection[i] - baseline.sunlightDirection[i]) > 1e-3) {
      return true;
    }
  }
  return false;
}

interface ControlGroupProps {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  open: boolean;
  onToggle: () => void;

  children: React.ReactNode;
}

const ControlGroup: React.FC<ControlGroupProps> = ({
  title,
  subtitle,
  icon,
  open,
  onToggle,

  children,
}) => (
  <div className="rounded-xl border border-white/[0.08] bg-[#0C0C10]">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="flex w-full items-center justify-between px-3 py-2 text-left transition-colors hover:bg-white/[0.025] cursor-pointer"
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-[#E9BA73] shrink-0">{icon}</span>
        <div className="min-w-0">
          <div className="text-[10.5px] font-mono-num uppercase tracking-[0.14em] text-[#E4E4EE]">
            {title}
          </div>
          <div className="text-[9px] text-[#747482] truncate">{subtitle}</div>
        </div>
      </div>
      <ChevronDown
        className={cn(
          'h-3.5 w-3.5 shrink-0 text-[#7A7A88] transition-transform duration-200',
          open ? 'rotate-180 text-[#E9BA73]' : ''
        )}
      />
    </button>

    {open && (
      <div className="space-y-3 border-t border-white/[0.06] px-3 py-3">
        {children}
      </div>
    )}
  </div>
);

export const AnimeStylePanel: React.FC<AnimeStylePanelProps> = ({
  animeStyle,
  defaultAnimeStyle = DEFAULT_ANIME_STYLE,
  sceneId = 'shohoku_gym',
  environmentPreviewMode,
  verificationCamera,
  hihatStyle,
  onChangeAnimeStyle,
  onResetAnimeStyle,
  onToggleEnvironmentPreview,
  onSelectVerificationCamera,
  zoe2Motion = 'music',
  onSelectZoe2Motion,
  onChangeHihatStyle,
}) => {
  const { locale, tx } = useI18n();
  const [openGroups, setOpenGroups] = useState<Record<GroupKey, boolean>>({
    linework: true,
    shading: true,
    lighting: true,
    color: true,
  });

  const isKamakura = sceneId === 'kamakura_crossing';
  const isEclipse = sceneId === 'berserk_eclipse';
  const isRyu = sceneId === 'ryu_shrine';
  const isDmc = sceneId === 'dmc_office';
  const isChamploo = sceneId === 'champloo_sunset';
  const isZoe2 = sceneId === 'zoe2_cockpit';
  const isKonoha = sceneId === 'konoha_village';
  const isLion = sceneId === 'lion_charge';
  const usesScenePass = isEclipse || isRyu || isDmc || isChamploo || isZoe2 || isKonoha || isLion;
  const cameraAngleOptions = useMemo(() => getVerificationCameraOptions(sceneId), [sceneId]);
  const activeCameraOption = useMemo(
    () => cameraAngleOptions.find((c) => c.id === verificationCamera),
    [cameraAngleOptions, verificationCamera]
  );
  const modified = useMemo(
    () => isModifiedFromDefault(animeStyle, defaultAnimeStyle),
    [animeStyle, defaultAnimeStyle]
  );
  const { azimuthDeg, elevationDeg } = useMemo(
    () => vectorToSphericalDeg(animeStyle.sunlightDirection),
    [animeStyle.sunlightDirection]
  );

  const toggleGroup = (key: GroupKey) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setNumeric = (key: AnimeStyleNumericKey, value: number) => {
    onChangeAnimeStyle((prev) => ({ ...prev, [key]: value }));
  };

  const updateSunAngles = (nextAzimuth: number, nextElevation: number) => {
    const unitDir = sphericalDegToUnitVector(nextAzimuth, nextElevation);
    onChangeAnimeStyle((prev) => ({
      ...prev,
      sunlightDirection: unitDir,
    }));
  };

  return (
    <section className="space-y-3 border-t border-white/[0.07] pt-4">
      {/* Panel Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[10px] font-mono-num uppercase tracking-[0.16em] text-[#9A9AA8]">
          <Brush className="h-3.5 w-3.5 text-[#E9BA73]" />
          <span>{isZoe2 ? tx('ZOE2 · 橙光对峙', 'ZOE2 · AMBER STANDOFF') : isLion ? tx('狮骑 · 林间冲锋', 'LION · FOREST CHARGE') : isKonoha ? tx('火影忍者 · 木叶村', 'NARUTO · KONOHA') : isDmc ? tx('鬼泣 3 · 事务所','DMC 3 · OFFICE') : isChamploo ? tx('混沌武士 · 夕照', 'CHAMPLOO · SUNSET') : isRyu ? tx('RYU · 樱下神社', 'RYU · SAKURA SHRINE')
            : isEclipse ? tx('ECLIPSE · 蚀之刻', 'BERSERK · ECLIPSE')
            : tx('ANIME NPR · 90s 动漫风格', 'ANIME NPR · 90s STYLE')}</span>
        </div>

        {!usesScenePass && <button
          type="button"
          onClick={onResetAnimeStyle}
          title={tx('重置全部 14 项动漫风格参数为默认值', 'Reset all 14 Anime Style parameters to defaults')}
          className={cn(
            'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-mono-num transition-all cursor-pointer',
            modified
              ? 'border-[#E9BA73]/40 bg-[#E9BA73]/[0.08] text-[#F5D69E] hover:border-[#E9BA73]/70 hover:text-white'
              : 'border-white/[0.08] bg-[#0C0C10] text-[#6E6E7A] hover:border-white/[0.18] hover:text-[#B8B8C4]'
          )}
        >
          <RotateCcw className="h-2.5 w-2.5" />
          <span>{tx('重置默认', 'Reset')}</span>
        </button>}
      </div>

      {/* Environment Preview Mode + 4 Camera Angle Selector */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0C0C10] p-2.5 space-y-2.5">
        <button
          type="button"
          role="switch"
          aria-checked={environmentPreviewMode}
          onClick={() => onToggleEnvironmentPreview(!environmentPreviewMode)}
          className={cn(
            'flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left transition-all cursor-pointer',
            environmentPreviewMode
              ? 'border-[#FF5A36]/45 bg-[#FF5A36]/[0.10] text-white'
              : 'border-white/[0.07] bg-[#08080C] text-[#B8B8C4] hover:border-white/[0.16] hover:text-white'
          )}
        >
          <div className="flex items-center gap-2 min-w-0 pr-2">
            <Eye
              className={cn(
                'h-3.5 w-3.5 shrink-0',
                environmentPreviewMode ? 'text-[#FF5A36]' : 'text-[#8A8A96]'
              )}
            />
            <div className="min-w-0">
              <div className="text-[11px] font-medium leading-tight">
                {isLion ? tx('战斗栏预览', 'Battle HUD') : usesScenePass ? tx('纯环境预览', 'Environment Preview') : isKamakura
                  ? tx('纯海滨道口预览 (Environment Preview)', 'Environment Preview Mode')
                  : tx('纯球馆环境预览 (Environment Preview)', 'Environment Preview Mode')}
              </div>
              <div className="mt-0.5 text-[9px] text-[#747482] truncate">
                {isZoe2 ? tx('隐藏鼓谱，观看橙光中的双人对峙', 'View the standoff without the score') : isLion ? tx('隐藏鼓谱，显示双方头像和攻防数值', 'Replace the score with portraits and battle stats') : isKonoha ? tx('隐藏鼓谱，只看火影岩和木叶村', 'View Hokage Rock and the village only') : isDmc ? tx('隐藏鼓谱，只看事务所和两兄弟','Just the brothers and the office') : isChamploo ? tx('隐藏鼓谱，只看夕阳、双人剪影和草浪','View sunset and silhouettes only') : isRyu ? tx('隐藏鼓谱与界面，只看神社、石灯和落樱', 'Show the shrine, lantern and falling blossoms')
                  : isEclipse ? tx('隐藏鼓谱与界面，只看黑日、日冕和飞灰', 'Show the eclipse, corona and drifting ash alone') : isKamakura
                  ? tx('隐藏音符、光轨与 HUD，专注检视镰仓道口与江之电', 'Hide notes, ribbons & HUD to inspect Kamakura Crossing & Enoden')
                  : tx('隐藏音符、光轨与 HUD，专注检视动漫球馆', 'Hide notes, ribbons & HUD to inspect the 3D gym')}
              </div>
            </div>
          </div>

          <span
            className={cn(
              'relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full border transition-colors',
              environmentPreviewMode
                ? 'border-[#FF5A36]/50 bg-[#FF5A36]'
                : 'border-white/[0.12] bg-[#181822]'
            )}
          >
            <span
              className={cn(
                'inline-block h-3 w-3 rounded-full bg-white shadow transition-transform',
                environmentPreviewMode ? 'translate-x-[16px]' : 'translate-x-[2px]'
              )}
            />
          </span>
        </button>

        {/* Camera Angle Selector */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-mono-num uppercase tracking-[0.12em] text-[#7A7A88]">
            <span className="inline-flex items-center gap-1">
              <Camera className="h-3 w-3 text-[#E9BA73]" />
              {tx('检视机位 (CAMERA ANGLE)', 'CAMERA ANGLE')}
            </span>
            <span className="text-[#9A9AA8]">
              {activeCameraOption
                ? locale === 'en'
                  ? activeCameraOption.labelEn
                  : activeCameraOption.labelZh
                : verificationCamera === 'cam04_game_still'
                  ? isKamakura
                    ? tx('海滨舞台', 'Stage Still')
                    : tx('音游定格', 'Game Still')
                  : 'Custom'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 [&>button:first-child]:col-span-2">
            {cameraAngleOptions.map((cam) => {
              const active = verificationCamera === cam.id;
              return (
                <button
                  key={cam.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectVerificationCamera(cam.id)}
                  className={cn(
                    'flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left transition-all cursor-pointer',
                    active
                      ? 'border-[#E9BA73]/55 bg-[#E9BA73]/[0.12] text-white shadow-[0_0_12px_rgba(233,186,115,0.12)]'
                      : 'border-white/[0.07] bg-[#08080C] text-[#9A9AA8] hover:border-white/[0.18] hover:text-white'
                  )}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium leading-tight truncate">
                      {locale === 'en' ? cam.labelEn : cam.labelZh}
                    </div>
                    <div className="text-[9px] font-mono-num text-[#6E6E7A] truncate">
                      {locale === 'en' ? cam.labelZh : cam.labelEn}
                    </div>
                  </div>
                  <span
                    className={cn(
                      'h-1.5 w-1.5 shrink-0 rounded-full transition-colors',
                      active ? 'bg-[#E9BA73]' : 'bg-white/[0.12]'
                    )}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {isZoe2 && onSelectZoe2Motion && (
        <fieldset className="space-y-2 rounded-xl border border-white/[0.08] bg-[#0C0C10] p-2.5">
          <legend className="sr-only">{tx('背景动态', 'Background motion')}</legend>
          <div aria-hidden className="flex items-center gap-1.5 text-[11px] text-[#ccccd6]">
            <Sun className="h-3.5 w-3.5 text-[#F5B365]" />
            {tx('背景动态', 'Background motion')}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {ZOE2_MOTION_OPTIONS.map(({id,labelZh,labelEn}) => (
              <button key={id} type="button" aria-pressed={zoe2Motion===id}
                className="cursor-pointer rounded-lg border border-white/[0.08] bg-[#08080C] px-1 py-2 text-[11px] font-medium text-[#b7b7c4] hover:border-white/25 hover:text-white aria-pressed:border-[#F5AC56]/55 aria-pressed:bg-[#F5AC56]/15 aria-pressed:text-[#FFCA87]"
                onClick={() => onSelectZoe2Motion(id)}>{tx(labelZh, labelEn)}</button>
            ))}
          </div>
          <div className="text-[10px] leading-relaxed text-[#a0a0af]">
            {zoe2Motion==='music' ? tx('机甲随鼓点亮起，副歌时光束和火星增强。', 'Drums light the armor. Rays and sparks swell in the chorus.')
              : zoe2Motion==='ambient' ? tx('光束、云雾和余烬缓慢流动，独立于节拍。', 'Light, haze and embers drift independently of the beat.')
              : tx('保留轻微呼吸、缆线摆动和机甲光纹。', 'Gentle breathing, cable sway and glowing armor seams.')}
          </div>
        </fieldset>
      )}

      {/* 3. Hi-Hat Icon Mode Toggle */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0C0C10] p-2.5 space-y-1.5">
        <div className="flex items-center justify-between text-[10px] font-mono-num uppercase tracking-[0.12em] text-[#7A7A88]">
          <span>{tx('CYMBAL ICON · 镲片音符样式', 'CYMBAL ICON STYLE')}</span>
          <span className="text-[#E9BA73]">
            {HIHAT_STYLE_OPTIONS.find((opt) => opt.id === hihatStyle)?.labelEn.toUpperCase()}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {HIHAT_STYLE_OPTIONS.map((opt) => {
            const active = hihatStyle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeHihatStyle(opt.id)}
                className={cn(
                  'flex flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-all cursor-pointer',
                  active
                    ? 'border-[#E9BA73]/55 bg-[#E9BA73]/[0.12] text-white shadow-[0_0_12px_rgba(233,186,115,0.12)]'
                    : 'border-white/[0.07] bg-[#08080C] text-[#9A9AA8] hover:border-white/[0.18] hover:text-white'
                )}
              >
                <span className="text-[11px] font-medium leading-tight">
                  {locale === 'en' ? opt.labelEn : opt.labelZh}
                </span>
                <span className="mt-0.5 text-[9px] text-[#747482]">
                  {locale === 'en' ? opt.subEn : opt.subZh}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Grouped 14 Anime Style Controls */}
      {!usesScenePass && <div className="space-y-2">
        {/* Group 1: Linework (3 controls) */}
        <ControlGroup
          title="LINEWORK"
          subtitle={tx('主轮廓描线与建筑内部结构线', 'Outer contours & internal structural ink')}
          icon={<PenTool className="h-3.5 w-3.5" />}
          open={openGroups.linework}
          onToggle={() => toggleGroup('linework')}

        >
          <ElasticSlider
            compact
            label={tx('轮廓描线强度 (Outline Strength)', 'Outline Strength')}
            value={animeStyle.outlineStrength}
            min={ANIME_STYLE_RANGES.outlineStrength.min}
            max={ANIME_STYLE_RANGES.outlineStrength.max}
            step={ANIME_STYLE_RANGES.outlineStrength.step}
            precision={2}
            unit="x"
            onChange={(v) => setNumeric('outlineStrength', v)}
          />

          <ElasticSlider
            compact
            label={tx('轮廓描线宽度 (Outline Width)', 'Outline Width')}
            value={animeStyle.outlineWidth}
            min={ANIME_STYLE_RANGES.outlineWidth.min}
            max={ANIME_STYLE_RANGES.outlineWidth.max}
            step={ANIME_STYLE_RANGES.outlineWidth.step}
            precision={2}
            unit="px"
            onChange={(v) => setNumeric('outlineWidth', v)}
          />

          <ElasticSlider
            compact
            label={tx('内部结构线强度 (Internal Edge)', 'Internal Edge Strength')}
            value={animeStyle.internalEdgeStrength}
            min={ANIME_STYLE_RANGES.internalEdgeStrength.min}
            max={ANIME_STYLE_RANGES.internalEdgeStrength.max}
            step={ANIME_STYLE_RANGES.internalEdgeStrength.step}
            precision={2}
            unit="x"
            onChange={(v) => setNumeric('internalEdgeStrength', v)}
          />
        </ControlGroup>

        {/* Group 2: Shading & Texture (3 controls) */}
        <ControlGroup
          title="SHADING & TEXTURE"
          subtitle={
            isKamakura
              ? tx('赛璐璐色阶、海滨路面与手绘笔触', 'Cel levels, coastal road/stone detail & gouache wash')
              : tx('赛璐璐色阶、木地板细节与手绘质感', 'Cel levels, surface detail & gouache wash')
          }
          icon={<Layers className="h-3.5 w-3.5" />}
          open={openGroups.shading}
          onToggle={() => toggleGroup('shading')}

        >
          {/* Toon Shading Levels (3-5) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#9A9AA8] font-medium">
                {tx('赛璐璐色阶 (Toon Levels)', 'Toon Shading Levels')}
              </span>
              <span className="font-mono-num text-[11px] text-[#E9BA73]">
                {Math.round(animeStyle.toonShadingLevels)} {tx('阶', 'Levels')}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/[0.07] bg-[#060609] p-1">
              {TOON_LEVEL_OPTIONS.map((lvl) => {
                const active = Math.round(animeStyle.toonShadingLevels) === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setNumeric('toonShadingLevels', lvl)}
                    className={cn(
                      'rounded-md py-1 text-[10.5px] font-mono-num transition-all cursor-pointer',
                      active
                        ? 'border border-[#E9BA73]/50 bg-[#E9BA73]/[0.16] text-white'
                        : 'border border-transparent text-[#7A7A88] hover:text-white'
                    )}
                  >
                    {lvl} {tx('阶', 'Lv')}
                  </button>
                );
              })}
            </div>
          </div>

          <ElasticSlider
            compact
            label={tx('表面材质细节 (Texture Detail)', 'Texture Detail')}
            value={animeStyle.textureDetail}
            min={ANIME_STYLE_RANGES.textureDetail.min}
            max={ANIME_STYLE_RANGES.textureDetail.max}
            step={ANIME_STYLE_RANGES.textureDetail.step}
            precision={2}
            unit="x"
            onChange={(v) => setNumeric('textureDetail', v)}
          />

          <ElasticSlider
            compact
            label={tx('手绘笔触强度 (Painterly Texture)', 'Painterly Texture Strength')}
            value={animeStyle.painterlyTextureStrength}
            min={ANIME_STYLE_RANGES.painterlyTextureStrength.min}
            max={ANIME_STYLE_RANGES.painterlyTextureStrength.max}
            step={ANIME_STYLE_RANGES.painterlyTextureStrength.step}
            precision={2}
            unit="x"
            onChange={(v) => setNumeric('painterlyTextureStrength', v)}
          />
        </ControlGroup>

        {/* Group 3: Lighting (5 controls, Sunlight Direction uses Azimuth + Elevation -> unit [x,y,z]) */}
        <ControlGroup
          title="LIGHTING"
          subtitle={
            isKamakura
              ? tx('盛夏海岸日光方向、树影与环境光遮蔽', 'Summer coastal sun, dappled shadows & subtle AO')
              : tx('午后阳光方向、柔影与环境光遮蔽', 'Afternoon sun, soft shadows & subtle AO')
          }
          icon={<Sun className="h-3.5 w-3.5" />}
          open={openGroups.lighting}
          onToggle={() => toggleGroup('lighting')}

        >
          <ElasticSlider
            compact
            label={tx('环境光强度 (Ambient Light)', 'Ambient Light Intensity')}
            value={animeStyle.ambientLightIntensity}
            min={ANIME_STYLE_RANGES.ambientLightIntensity.min}
            max={ANIME_STYLE_RANGES.ambientLightIntensity.max}
            step={ANIME_STYLE_RANGES.ambientLightIntensity.step}
            precision={2}
            unit="x"
            onChange={(v) => setNumeric('ambientLightIntensity', v)}
          />

          <ElasticSlider
            compact
            label={tx('日光主光强度 (Sunlight Intensity)', 'Sunlight Intensity')}
            value={animeStyle.sunlightIntensity}
            min={ANIME_STYLE_RANGES.sunlightIntensity.min}
            max={ANIME_STYLE_RANGES.sunlightIntensity.max}
            step={ANIME_STYLE_RANGES.sunlightIntensity.step}
            precision={2}
            unit="x"
            onChange={(v) => setNumeric('sunlightIntensity', v)}
          />

          {/* Sunlight Direction: Azimuth + Elevation mapped to unit [x, y, z] */}
          <div className="space-y-2 rounded-lg border border-white/[0.06] bg-[#08080C] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#B8B8C4]">
                <Compass className="h-3 w-3 text-[#E9BA73]" />
                {tx('日光方向 (Sunlight Direction)', 'Sunlight Direction')}
              </span>
              <span className="font-mono-num text-[9.5px] text-[#7A7A88]">
                [{animeStyle.sunlightDirection[0].toFixed(2)}, {animeStyle.sunlightDirection[1].toFixed(2)},{' '}
                {animeStyle.sunlightDirection[2].toFixed(2)}]
              </span>
            </div>

            <ElasticSlider
              compact
              label={tx('水平方位角 (Azimuth)', 'Azimuth')}
              value={azimuthDeg}
              min={-180}
              max={180}
              step={1}
              unit="°"
              onChange={(az) => updateSunAngles(az, elevationDeg)}
            />

            <ElasticSlider
              compact
              label={tx('日光仰角 (Elevation)', 'Elevation')}
              value={elevationDeg}
              min={5}
              max={85}
              step={1}
              unit="°"
              onChange={(el) => updateSunAngles(azimuthDeg, el)}
            />
          </div>

          <ElasticSlider
            compact
            label={tx('阴影柔和度 (Shadow Softness)', 'Shadow Softness')}
            value={animeStyle.shadowSoftness}
            min={ANIME_STYLE_RANGES.shadowSoftness.min}
            max={ANIME_STYLE_RANGES.shadowSoftness.max}
            step={ANIME_STYLE_RANGES.shadowSoftness.step}
            precision={2}
            onChange={(v) => setNumeric('shadowSoftness', v)}
          />

          <ElasticSlider
            compact
            label={tx('环境光遮蔽 (AO Strength)', 'Ambient Occlusion Strength')}
            value={animeStyle.ambientOcclusionStrength}
            min={ANIME_STYLE_RANGES.ambientOcclusionStrength.min}
            max={ANIME_STYLE_RANGES.ambientOcclusionStrength.max}
            step={ANIME_STYLE_RANGES.ambientOcclusionStrength.step}
            precision={2}
            unit="x"
            onChange={(v) => setNumeric('ambientOcclusionStrength', v)}
          />
        </ControlGroup>

        {/* Group 4: Color & Film (3 controls) */}
        <ControlGroup
          title="COLOR & FILM"
          subtitle={
            isKamakura
              ? tx('盛夏海滨色温、饱和度与 35mm 胶片颗粒', 'Coastal summer warmth, saturation & 35mm grain')
              : tx('暖金午后色温、饱和度与 35mm 胶片颗粒', 'Afternoon warmth, saturation & 35mm grain')
          }
          icon={<Film className="h-3.5 w-3.5" />}
          open={openGroups.color}
          onToggle={() => toggleGroup('color')}

        >
          <ElasticSlider
            compact
            label={tx('色彩暖度 (Color Warmth)', 'Color Warmth')}
            value={animeStyle.colorWarmth}
            min={ANIME_STYLE_RANGES.colorWarmth.min}
            max={ANIME_STYLE_RANGES.colorWarmth.max}
            step={ANIME_STYLE_RANGES.colorWarmth.step}
            precision={2}
            onChange={(v) => setNumeric('colorWarmth', v)}
          />

          <ElasticSlider
            compact
            label={tx('色彩饱和度 (Saturation)', 'Saturation')}
            value={animeStyle.saturation}
            min={ANIME_STYLE_RANGES.saturation.min}
            max={ANIME_STYLE_RANGES.saturation.max}
            step={ANIME_STYLE_RANGES.saturation.step}
            precision={2}
            unit="x"
            onChange={(v) => setNumeric('saturation', v)}
          />

          <ElasticSlider
            compact
            label={tx('胶片颗粒 (Film Grain)', 'Film Grain')}
            value={animeStyle.filmGrain}
            min={ANIME_STYLE_RANGES.filmGrain.min}
            max={ANIME_STYLE_RANGES.filmGrain.max}
            step={ANIME_STYLE_RANGES.filmGrain.step}
            precision={3}
            onChange={(v) => setNumeric('filmGrain', v)}
          />
        </ControlGroup>
      </div>}
    </section>
  );
};
