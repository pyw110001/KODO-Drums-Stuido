import React, { useMemo, useState } from 'react';
import {
  ANIME_STYLE_RANGES,
  DEFAULT_ANIME_STYLE,
  type AnimeStyleConfig,
  type AnimeStyleNumericKey,
  type Scene3DId,
} from '@kodo/shared';
import {
  Brush,
  ChevronDown,
  Compass,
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
  onChangeAnimeStyle: (updater: (current: AnimeStyleConfig) => AnimeStyleConfig) => void;
  onResetAnimeStyle: () => void;
}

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
      className="flex w-full items-center justify-between px-3 py-2.5 text-left transition-colors hover:bg-white/[0.04] cursor-pointer"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="text-[#E9BA73] shrink-0">{icon}</span>
        <div className="min-w-0">
          <div className="text-[11px] font-medium tracking-[0.06em] text-[#ECECF4]">
            {title}
          </div>
          <div className="mt-0.5 text-[11px] text-[#9494A3] truncate">{subtitle}</div>
        </div>
      </div>
      <ChevronDown
        className={cn(
          'h-3.5 w-3.5 shrink-0 text-[#9494A3] transition-transform duration-200',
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
  onChangeAnimeStyle,
  onResetAnimeStyle,
}) => {
  const { tx } = useI18n();
  // Keep only the first accordion group open by default to avoid a scroll wall
  const [openGroups, setOpenGroups] = useState<Record<GroupKey, boolean>>({
    linework: true,
    shading: false,
    lighting: false,
    color: false,
  });

  const isKamakura = sceneId === 'kamakura_crossing';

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
    <section className="space-y-3">
      {/* Panel Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.08em] text-[#B4B4C2]">
          <Brush className="h-3.5 w-3.5 text-[#E9BA73]" />
          <span>{tx('90s 动漫渲染风格', 'ANIME NPR · 90s STYLE')}</span>
        </div>

        <button
          type="button"
          onClick={onResetAnimeStyle}
          title={tx('重置全部 14 项动漫风格参数为默认值', 'Reset all 14 Anime Style parameters to defaults')}
          className={cn(
            'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[10.5px] font-mono-num transition-all cursor-pointer',
            modified
              ? 'border-[#E9BA73]/45 bg-[#E9BA73]/[0.1] text-[#F5D69E] hover:border-[#E9BA73]/75 hover:bg-[#E9BA73]/[0.16] hover:text-white'
              : 'border-white/[0.1] bg-[#0C0C10] text-[#9494A3] hover:border-white/[0.22] hover:bg-white/[0.04] hover:text-white'
          )}
        >
          <RotateCcw className="h-3 w-3" />
          <span>{tx('重置默认', 'Reset')}</span>
        </button>
      </div>

      {/* Grouped 14 Anime Style Controls */}
      <div className="space-y-2">
        {/* Group 1: Linework (3 controls) */}
        <ControlGroup
          title={tx('线条描边', 'LINEWORK')}
          subtitle={tx('主轮廓描线与建筑内部结构线', 'Outer contours & internal structural ink')}
          icon={<PenTool className="h-3.5 w-3.5" />}
          open={openGroups.linework}
          onToggle={() => toggleGroup('linework')}
        >
          <ElasticSlider
            compact
            label={tx('轮廓描线强度', 'Outline Strength')}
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
            label={tx('轮廓描线宽度', 'Outline Width')}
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
            label={tx('内部结构线强度', 'Internal Edge Strength')}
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
          title={tx('着色与笔触', 'SHADING & TEXTURE')}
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
              <span className="text-[#B4B4C2] font-medium">
                {tx('赛璐璐色阶', 'Toon Shading Levels')}
              </span>
              <span className="font-mono-num text-[11px] text-[#E9BA73]">
                {Math.round(animeStyle.toonShadingLevels)} {tx('阶', 'Levels')}
              </span>
            </div>
            <div
              role="group"
              aria-label={tx('赛璐璐色阶', 'Toon Shading Levels')}
              className="grid grid-cols-3 gap-1 rounded-lg border border-white/[0.08] bg-[#060609] p-1"
            >
              {TOON_LEVEL_OPTIONS.map((lvl) => {
                const active = Math.round(animeStyle.toonShadingLevels) === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setNumeric('toonShadingLevels', lvl)}
                    className={cn(
                      'rounded-md py-1 text-[11px] font-mono-num transition-all cursor-pointer',
                      active
                        ? 'border border-[#E9BA73]/50 bg-[#E9BA73]/[0.16] text-white'
                        : 'border border-transparent text-[#9494A3] hover:bg-white/[0.05] hover:text-white'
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
            label={tx('表面材质细节', 'Texture Detail')}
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
            label={tx('手绘笔触强度', 'Painterly Texture Strength')}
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
          title={tx('光影与日光', 'LIGHTING')}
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
            label={tx('环境光强度', 'Ambient Light Intensity')}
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
            label={tx('日光主光强度', 'Sunlight Intensity')}
            value={animeStyle.sunlightIntensity}
            min={ANIME_STYLE_RANGES.sunlightIntensity.min}
            max={ANIME_STYLE_RANGES.sunlightIntensity.max}
            step={ANIME_STYLE_RANGES.sunlightIntensity.step}
            precision={2}
            unit="x"
            onChange={(v) => setNumeric('sunlightIntensity', v)}
          />

          {/* Sunlight Direction: Azimuth + Elevation mapped to unit [x, y, z] */}
          <div className="space-y-2 rounded-lg border border-white/[0.07] bg-[#08080C] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#C8C8D4]">
                <Compass className="h-3.5 w-3.5 text-[#E9BA73]" />
                {tx('日光方向', 'Sunlight Direction')}
              </span>
              <span className="font-mono-num text-[10.5px] text-[#9494A3]">
                [{animeStyle.sunlightDirection[0].toFixed(2)}, {animeStyle.sunlightDirection[1].toFixed(2)},{' '}
                {animeStyle.sunlightDirection[2].toFixed(2)}]
              </span>
            </div>

            <ElasticSlider
              compact
              label={tx('水平方位角', 'Azimuth')}
              value={azimuthDeg}
              min={-180}
              max={180}
              step={1}
              unit="°"
              onChange={(az) => updateSunAngles(az, elevationDeg)}
            />

            <ElasticSlider
              compact
              label={tx('日光仰角', 'Elevation')}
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
            label={tx('阴影柔和度', 'Shadow Softness')}
            value={animeStyle.shadowSoftness}
            min={ANIME_STYLE_RANGES.shadowSoftness.min}
            max={ANIME_STYLE_RANGES.shadowSoftness.max}
            step={ANIME_STYLE_RANGES.shadowSoftness.step}
            precision={2}
            onChange={(v) => setNumeric('shadowSoftness', v)}
          />

          <ElasticSlider
            compact
            label={tx('环境光遮蔽', 'Ambient Occlusion Strength')}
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
          title={tx('色彩与胶片', 'COLOR & FILM')}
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
            label={tx('色彩暖度', 'Color Warmth')}
            value={animeStyle.colorWarmth}
            min={ANIME_STYLE_RANGES.colorWarmth.min}
            max={ANIME_STYLE_RANGES.colorWarmth.max}
            step={ANIME_STYLE_RANGES.colorWarmth.step}
            precision={2}
            onChange={(v) => setNumeric('colorWarmth', v)}
          />

          <ElasticSlider
            compact
            label={tx('色彩饱和度', 'Saturation')}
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
            label={tx('胶片颗粒', 'Film Grain')}
            value={animeStyle.filmGrain}
            min={ANIME_STYLE_RANGES.filmGrain.min}
            max={ANIME_STYLE_RANGES.filmGrain.max}
            step={ANIME_STYLE_RANGES.filmGrain.step}
            precision={3}
            onChange={(v) => setNumeric('filmGrain', v)}
          />
        </ControlGroup>
      </div>
    </section>
  );
};
