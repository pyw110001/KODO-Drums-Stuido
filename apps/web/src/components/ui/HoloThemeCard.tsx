import React, { useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { Check, Box, Sparkles, TrainFront } from 'lucide-react';
import { studioUrl, getResolvedScene3D, resolveScene3DId, RYU_SHRINE, AEON_SHEET, LODOSS_DRAGON_SHEET, type ThemePackageJSON } from '@kodo/shared';
import { cn } from '../../lib/cn';
import { scenePoster, themeName } from '../../lib/scenePoster';
import { useI18n } from '../../lib/i18n';

gsap.registerPlugin(useGSAP);

interface HoloThemeCardProps {
  theme: ThemePackageJSON;
  active?: boolean;
  onSelect?: (theme: ThemePackageJSON) => void;
  className?: string;
}

/**
 * Ported React Bits Tilted / Holo Card:
 * 3D cursor-tilt obsidian theme card with holographic light sheen and 3D scene preview.
 */
export const HoloThemeCard: React.FC<HoloThemeCardProps> = ({
  theme,
  active = false,
  onSelect,
  className,
}) => {
  const scopeRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLButtonElement>(null);
  const [sheen, setSheen] = useState({ x: 50, y: 50, opacity: 0 });

  const { contextSafe } = useGSAP({ scope: scopeRef });

  const handleMouseMove = contextSafe((e: React.MouseEvent<HTMLButtonElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rotY = (px - 0.5) * 14;
    const rotX = (0.5 - py) * 12;

    gsap.to(el, {
      rotateX: rotX,
      rotateY: rotY,
      scale: 1.015,
      transformPerspective: 900,
      duration: 0.28,
      ease: 'power2.out',
    });

    setSheen({ x: px * 100, y: py * 100, opacity: 1 });
  });

  const handleMouseLeave = contextSafe(() => {
    const el = cardRef.current;
    if (!el) return;
    gsap.to(el, {
      rotateX: 0,
      rotateY: 0,
      scale: 1,
      duration: 0.45,
      ease: 'power3.out',
    });
    setSheen((prev) => ({ ...prev, opacity: 0 }));
  });

  const { tx, locale } = useI18n();
  const poster = scenePoster(theme);
  const accent = theme.palette.accentPrimary;
  const secondary = theme.palette.accentSecondary;
  const scene3d = getResolvedScene3D(theme);
  const sceneId = resolveScene3DId(theme);
  const isKamakura = sceneId === 'kamakura_crossing';
  const isDmc = sceneId === 'dmc_office';
  const isChamploo = sceneId === 'champloo_sunset';
  const isZanarkand = sceneId === 'zanarkand';
  const isLodoss = sceneId === 'lodoss_clouds';
  const translateLodoss = isLodoss && locale === 'en';
  const isZoe2 = sceneId === 'zoe2_cockpit';
  const isKonoha = sceneId === 'konoha_village';
  const isLion = sceneId === 'lion_charge';
  const translateLion = isLion && locale === 'en';
  const isRyu = sceneId === 'ryu_shrine';
  const translateRyu = theme.id === RYU_SHRINE && locale === 'en';
  const hadoken = scene3d.noteStyle === 'hadoken';
  const pendant = scene3d.noteStyle === 'behelit';
  const noteStyleLabel = scene3d.noteStyle === 'vector' ? tx('飞翼弹', 'Winged bolts')
    : scene3d.noteStyle === 'aeon_heads' ? tx('召唤兽头像', 'Aeon portraits')
    : scene3d.noteStyle === 'lodoss_dragons' ? tx('五色魔龙', 'Five Dragons')
    : scene3d.noteStyle === 'heraldry' ? tx('骑士剑与步兵盾', 'Sword & Shield')
    : scene3d.noteStyle === 'shuriken' ? tx('四刃手里剑', 'Shuriken')
    : scene3d.noteStyle === 'devil_arms' ? tx('九组武器','Devil Arms') : scene3d.noteStyle === 'dual_katana' ? tx('无幻与仁 · 双刀', 'Mugen & Jin · Blades') : hadoken
    ? tx('波动拳 · 蓝白焰尾', 'Hadoken · Blue Flame')
    : pendant ? tx('霸王之卵', 'Crimson Behelit')
    : scene3d.noteStyle === 'basketball'
      ? tx('3D 篮球符头', '3D Basketball Note')
      : scene3d.noteStyle === 'flame_orb'
        ? tx('炎珠晶球符头', 'Flame Orb Note')
        : tx('赛博晶体符头', 'Cyber Core Note');

  return (
    <div ref={scopeRef} className={cn('perspective-[900px]', className)}>
      <button
        ref={cardRef}
        type="button"
        onClick={() => onSelect?.(theme)}
        aria-pressed={active}
        data-theme-id={theme.id}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className={cn(
          'group relative flex w-full flex-col overflow-hidden rounded-2xl border bg-[#0B0B10] p-4 text-left transition-colors duration-300 cursor-pointer will-change-transform',
          active ? 'border-white/30' : 'border-white/[0.08] hover:border-white/[0.18]'
        )}
        style={{
          boxShadow: active
            ? `0 18px 45px -18px ${accent}66, inset 0 1px 0 rgba(255,255,255,0.12)`
            : '0 14px 36px -22px rgba(0,0,0,0.9)',
        }}
      >
        {/* Top glowing accent strip */}
        <div
          className="absolute inset-x-0 top-0 h-[2px]"
          style={{
            background: `linear-gradient(90deg, transparent, ${accent}, ${secondary}, transparent)`,
            boxShadow: `0 0 14px ${accent}`,
          }}
        />

        {/* Holographic specular sheen */}
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: sheen.opacity * 0.42,
            background: `radial-gradient(240px circle at ${sheen.x}% ${sheen.y}%, ${accent}44, ${secondary}18 40%, transparent 72%)`,
          }}
        />

        {poster && <img className="mb-3 aspect-[2.8] w-full rounded-lg object-cover" src={poster} alt="" loading="lazy" />}
        {/* Header */}
        <div className="relative z-10 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-mono-num uppercase tracking-[0.14em] text-[#8A8A96]">
              <Sparkles className="h-3 w-3 shrink-0" style={{ color: accent }} />
              <span className="truncate">{isZanarkand && locale === 'en' ? 'Final Fantasy X' : translateLodoss ? 'Record of Lodoss War' : translateLion ? 'Lion' : isKonoha && locale === 'en' ? 'Naruto Shippuden' : translateRyu ? 'Street Fighter II' : theme.sourceIp}</span>
            </div>
            <h4 className="mt-1 truncate text-sm font-semibold text-[#F4F4F6]">{themeName(theme, locale)}</h4>
          </div>

          {active && (
            <span
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-black"
              style={{ background: accent }}
            >
              <Check className="h-3.5 w-3.5 stroke-[2.6]" />
            </span>
          )}
        </div>

        <p className="relative z-10 mt-2 line-clamp-2 text-[11px] leading-relaxed text-[#8A8A96]">
          {isZanarkand && locale === 'en' ? 'Three screens shift from heroes to aeons. Six faces follow the cymbals and three aeons mark the drums.'
            : translateLodoss ? 'Two riders gallop through the clouds as a golden dragon rises from the mist. Five dragons mark the drum hits and six companions follow the cymbals.'
            : isZoe2 && locale === 'en' ? 'Two figures face off across a blade, framed by towering mecha in amber light. Coral and mint bolts mark the drums.'
            : translateLion ? 'A lone knight charges a shield wall. Swords, shields and six portraits mark the beat.'
            : isKonoha && locale === 'en' ? 'Four-point shuriken spin past Hokage Rock as six shinobi react to the cymbals.'
            : isDmc && locale === 'en' ? 'Dante and Vergil duel over the last slice to the sound of nine weapons.' : isChamploo && locale === 'en' ? 'Crimson and silver blades glide over the field at sunset.' : translateRyu
            ? 'Cherry blossoms fall past the stone lantern as blue-white Hadokens travel along the golden staff.'
            : theme.description}
        </p>

        {/* Unified 3D Material & Arena Preview Strip */}
        <div
          className="relative z-10 mt-3.5 flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] px-3 py-2.5"
          style={{
            background: isKamakura
              ? `linear-gradient(135deg, ${theme.palette.bgGradientTop}40 0%, rgba(7,12,18,0.72) 55%, ${theme.palette.bgGradientBottom}36 100%)`
              : 'rgba(0,0,0,0.5)',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {scene3d.noteStyle === 'aeon_heads' ? (
              <svg aria-hidden className="h-7 w-[74px] shrink-0" viewBox="0 0 1536 512" overflow="hidden">
                <image href={studioUrl(AEON_SHEET)} width="1536" height="1024" />
              </svg>
            ) : scene3d.noteStyle === 'lodoss_dragons' ? (
              <img className="h-9 w-14 shrink-0 object-contain" src={studioUrl(LODOSS_DRAGON_SHEET)} alt="" />
            ) : scene3d.noteStyle === 'vector' || scene3d.noteStyle === 'shuriken' || scene3d.noteStyle === 'heraldry' ? (
              <img className="h-9 w-14 shrink-0" src={studioUrl('/previews/' + scene3d.noteStyle + '.svg')} alt="" />
            ) : scene3d.noteStyle === 'devil_arms' ? <span className="h-8 w-14 shrink-0" style={{background:'url(' + studioUrl('/sprites/dmc-arsenal.png') + ') left top / 300% 300%'}} /> : scene3d.noteStyle === 'dual_katana' ? (
              <img className="h-9 w-14 shrink-0" src={studioUrl('/previews/katana.svg')} alt="" />
            ) : hadoken ? (
              <img className="h-9 w-14 shrink-0 object-contain" src={studioUrl('/previews/hadoken.png')} alt="" />
            ) : pendant ? (
              <img className="h-9 w-8 shrink-0 object-contain" src={studioUrl('/previews/behelit.png')} alt="" />
            ) : <div
              className="h-8 w-8 shrink-0 rounded-full ring-1 ring-white/20"
              style={{
                background: `radial-gradient(circle at 30% 28%, #FFFFFFCC 0%, ${scene3d.noteMaterial.hitEmissiveColor} 38%, ${scene3d.noteMaterial.restColor} 80%, #09070B 100%)`,
                boxShadow: `0 0 18px ${scene3d.noteMaterial.hitEmissiveColor}88`,
              }}
            />}
            <div className="min-w-0">
              <div className="truncate text-[11px] font-medium text-[#F4F4F6]">{noteStyleLabel}</div>
              <div className="flex items-center gap-1 text-[10px] font-mono-num text-[#7A7A86] truncate">
                {isKamakura ? (
                  <TrainFront className="h-3 w-3 shrink-0" style={{ color: secondary }} />
                ) : (
                  <Box className="h-3 w-3 shrink-0" style={{ color: accent }} />
                )}
                <span className="truncate">{isZanarkand ? tx('扎纳尔坎德', 'Zanarkand') : isLodoss ? tx('云海终幕', 'Sea of Clouds') : isZoe2 ? tx('橙光对峙', 'Amber Standoff') : isLion ? tx('林间冲锋', 'Forest Charge') : isKonoha ? tx('木叶村', 'Hidden Leaf Village') : isDmc ? tx('但丁事务所','Dante’s Office') : isChamploo ? tx('夕照下的双刀', 'Sunset Blades') : isRyu ? tx('樱下神社', 'Sakura Shrine') : scene3d.arenaLabel}</span>
              </div>
            </div>
          </div>
          <span
            className={cn(
              'shrink-0 rounded-md border px-2 py-0.5 text-[9px] font-mono-num uppercase tracking-wider',
              isKamakura
                ? 'border-[#24B5C8]/40 bg-[#24B5C8]/[0.14] text-[#9EEAF4]'
                : 'border-white/[0.08] bg-white/[0.04] text-[#B8B8C4]'
            )}
          >
            {isKamakura ? 'LIVE 3D' : 'THREE.JS 3D'}
          </span>
        </div>

        {/* Tags strip */}
        {theme.tags && theme.tags.length > 0 && (
          <div className="relative z-10 mt-2.5 flex flex-wrap gap-1">
            {(isZanarkand && locale === 'en' ? ['Zanarkand', 'Heroes', 'Aeons', 'Battle Theme'] : translateLodoss ? ['Sea of Clouds', 'Five Dragons', '3D', 'Riders'] : isZoe2 && locale === 'en' ? ['Amber Standoff', 'Duo', '3D', 'Beyond the Bounds'] : translateLion ? ['Lion', 'Sword & Shield', '3D', '4-bar loop'] : isKonoha && locale === 'en' ? ['Konoha', 'Shuriken', '3D', 'Hero’s Come Back!!'] : translateRyu ? ['Street Fighter II', 'Ryu', '3D', 'Ryu Stage Theme'] : theme.tags.slice(0, 4)).map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-white/[0.07] bg-white/[0.025] px-1.5 py-0.5 text-[9.5px] text-[#9A9AA8]"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* Palette & camera preset footer */}
        <div className="relative z-10 mt-3 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            {[
              scene3d.noteMaterial.restColor,
              scene3d.noteMaterial.hitEmissiveColor,
              scene3d.noteMaterial.cymbalHitColor,
              scene3d.scoreSurface.staffLineColor,
            ].map((swatch, idx) => (
              <span
                key={idx}
                className="h-2.5 w-2.5 rounded-full ring-1 ring-white/15"
                style={{ backgroundColor: swatch }}
              />
            ))}
          </div>
          <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[10px] font-mono-num text-[#9A9AA8]">
            {scene3d.edition === 'summer' || scene3d.edition === 'eclipse' || isRyu || isDmc || isChamploo || isZoe2 || isKonoha || isLion || isLodoss || isZanarkand
              ? (scene3d.verificationCamera && scene3d.verificationCamera !== 'game_orbit'
                ? tx('固定机位','Fixed')
                : scene3d.cameraMode === 'music' ? tx('音乐分镜','Music')
                : scene3d.cameraMode === 'manual' ? tx('手动机位','Manual') : tx('连续运镜','Drift'))
              : tx('场景曝光 ','Exposure ') + scene3d.camera3d.gymExposure.toFixed(2)}
          </span>
        </div>
      </button>
    </div>
  );
};
