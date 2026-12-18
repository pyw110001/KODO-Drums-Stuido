import React from 'react';
import { AbsoluteFill, Img, Video } from 'remotion';
import type { ThemePackageJSON } from '@kodo/shared';
import type { CameraRigState } from '../utils/cameraRig';
import { clamp, hexToRgba, seededRandom } from '../utils/deterministic';

export interface BackdropWorldProps {
  theme: ThemePackageJSON;
  timeSec: number;
  sectionEnergy: number;
  camera: CameraRigState;
  qualityMode: 'preview' | 'production';
}

const ShohokuSunsetScene: React.FC<{
  theme: ThemePackageJSON;
  timeSec: number;
  sectionEnergy: number;
  camera: CameraRigState;
}> = ({ theme, timeSec, sectionEnergy, camera }) => {
  const sunX = 1320 + camera.translateX * -0.25;
  const sunY = 640 + camera.translateY * -0.2;
  const sunScale = 1 + camera.kickEnergy * 0.08 + camera.crashEnergy * 0.05;
  const rayRotation = timeSec * 4.2;
  const cloudDrift = (timeSec * 14) % 2400;
  const horizonGlow = clamp(
    theme.backdrop.horizonGlowOpacity * (0.85 + sectionEnergy * 0.25 + camera.kickEnergy * 0.25),
    0.35,
    1.0
  );

  // Deterministic ocean glints
  const waterGlints = React.useMemo(() => {
    const items: Array<{ x: number; y: number; w: number; speed: number; phase: number }> = [];
    for (let i = 0; i < 36; i++) {
      const r1 = seededRandom(i * 17 + 3);
      const r2 = seededRandom(i * 31 + 11);
      const r3 = seededRandom(i * 47 + 23);
      const depthT = r2;
      const spread = 180 + depthT * 520;
      items.push({
        x: 1320 + (r1 - 0.5) * 2 * spread,
        y: 695 + depthT * 185,
        w: 22 + r3 * 88 * (0.5 + depthT),
        speed: 1.8 + r3 * 3.2,
        phase: r1 * Math.PI * 2,
      });
    }
    return items;
  }, []);

  return (
    <svg
      viewBox="0 0 1920 1080"
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid slice"
      style={{ position: 'absolute', inset: 0 }}
    >
      <defs>
        <linearGradient id="shohoku-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={theme.palette.bgGradientTop} />
          <stop offset="32%" stopColor="#3B1224" />
          <stop offset="54%" stopColor="#9E2A2B" />
          <stop offset="68%" stopColor="#F46036" />
          <stop offset="76%" stopColor="#FFB703" />
          <stop offset="100%" stopColor={theme.palette.bgGradientBottom} />
        </linearGradient>

        <radialGradient id="shohoku-sun-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFF7D6" stopOpacity={1} />
          <stop offset="22%" stopColor="#FFD166" stopOpacity={0.92} />
          <stop offset="48%" stopColor={theme.palette.accentPrimary} stopOpacity={0.55} />
          <stop offset="100%" stopColor={theme.palette.accentPrimary} stopOpacity={0} />
        </radialGradient>

        <linearGradient id="shohoku-sea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#B83B24" stopOpacity="0.92" />
          <stop offset="35%" stopColor="#3E1524" stopOpacity="0.96" />
          <stop offset="100%" stopColor="#0D060E" stopOpacity="1" />
        </linearGradient>

        <linearGradient id="shohoku-cloud-rim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFE29A" stopOpacity="0.92" />
          <stop offset="35%" stopColor="#F97316" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#2A0E24" stopOpacity="0.88" />
        </linearGradient>

        <linearGradient id="shohoku-ray" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFE599" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#FF4D29" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Twilight Sky */}
      <rect width="1920" height="1080" fill="url(#shohoku-sky)" />

      {/* Volumetric Sun Rays */}
      <g
        transform={`translate(${sunX}, ${sunY}) rotate(${rayRotation})`}
        opacity={0.42 + sectionEnergy * 0.28 + camera.kickEnergy * 0.2}
      >
        {Array.from({ length: 12 }).map((_, i) => (
          <polygon
            key={i}
            points="0,0 -44,-1350 44,-1350"
            fill="url(#shohoku-ray)"
            transform={`rotate(${i * 30})`}
          />
        ))}
      </g>

      {/* Horizon Atmospheric Halo & Setting Sun */}
      <g transform={`translate(${sunX}, ${sunY}) scale(${sunScale})`}>
        <circle r={440} fill="url(#shohoku-sun-halo)" opacity={horizonGlow} />
        <circle r={136} fill="#FFF3C4" opacity={0.96} />
        <circle r={116} fill="#FFFFFF" opacity={0.85} />
      </g>

      {/* Far Cumulus Anime Clouds (parallax drift) */}
      <g
        transform={`translate(${-cloudDrift * 0.14 + camera.translateX * 0.18}, ${camera.translateY * 0.15})`}
        opacity={0.88}
      >
        {/* Towering left sunset cloud bank */}
        <path
          d="M -120 520 C -60 430 60 400 140 435 C 190 350 320 330 410 385 C 480 315 620 335 670 420 C 750 410 830 455 860 525 L -120 525 Z"
          fill="url(#shohoku-cloud-rim)"
        />
        {/* Towering right cumulus formation */}
        <path
          d="M 1180 510 C 1240 430 1350 415 1425 450 C 1480 345 1620 300 1735 365 C 1815 310 1960 335 2040 435 L 2040 535 L 1180 535 Z"
          fill="url(#shohoku-cloud-rim)"
          opacity={0.82}
        />
        {/* Soft wispy dusk cloud ribbons */}
        <path
          d="M 480 250 Q 650 220 820 238 T 1140 228 Q 960 258 760 262 T 480 250 Z"
          fill="#FF9E64"
          opacity="0.22"
        />
        <path
          d="M 1180 198 Q 1380 172 1580 192 T 1890 184 Q 1680 212 1460 214 T 1180 198 Z"
          fill="#FFD166"
          opacity="0.18"
        />
      </g>

      {/* Distant Enoshima Island & Coastal Ridge */}
      <path
        d="M 0 685 L 220 658 L 410 668 L 560 654 L 740 676 L 980 682 L 1920 685 L 1920 715 L 0 715 Z"
        fill="#240D1B"
        opacity="0.92"
      />

      {/* Kamakura Pacific Ocean Horizon */}
      <rect x="0" y="684" width="1920" height="396" fill="url(#shohoku-sea)" />

      {/* Animated Sun Reflection Glints on Ocean */}
      <g opacity={0.78 + camera.kickEnergy * 0.22}>
        {waterGlints.map((g, idx) => {
          const shimmer = 0.45 + 0.55 * Math.sin(timeSec * g.speed + g.phase);
          return (
            <rect
              key={idx}
              x={g.x - g.w / 2 + Math.sin(timeSec * 1.4 + g.phase) * 14}
              y={g.y}
              width={g.w}
              height={3.2}
              rx={1.6}
              fill={idx % 3 === 0 ? '#FFF7D6' : '#FFB703'}
              opacity={shimmer * 0.75}
            />
          );
        })}
      </g>

      {/* Midground Parallax Layer: Coastal Road, Railway Crossing & Basketball Hoop Silhouette */}
      <g transform={`translate(${camera.translateX * 0.45}, ${camera.translateY * 0.35})`}>
        {/* Sweeping coastal power lines */}
        <path
          d="M -40 280 Q 480 390 1050 320 T 1980 260"
          fill="none"
          stroke="#1B0A14"
          strokeWidth="2.4"
          opacity="0.72"
        />
        <path
          d="M -40 315 Q 520 420 1070 355 T 1980 295"
          fill="none"
          stroke="#1B0A14"
          strokeWidth="1.8"
          opacity="0.58"
        />

        {/* Kamakura / Enoden iconic crossing pole silhouette (left midground) */}
        <g transform="translate(158, 410)" opacity="0.86">
          <rect x="-7" y="0" width="14" height="670" fill="#120710" />
          {/* Crossbuck X */}
          <rect
            x="-58"
            y="84"
            width="116"
            height="14"
            fill="#120710"
            transform="rotate(34 0 91)"
          />
          <rect
            x="-58"
            y="84"
            width="116"
            height="14"
            fill="#120710"
            transform="rotate(-34 0 91)"
          />
          {/* Pulsing red crossing signal lamps */}
          <circle
            cx="-28"
            cy="152"
            r="11"
            fill={Math.sin(timeSec * 5.5) > 0 ? '#FF3B30' : '#4A1216'}
          />
          <circle
            cx="28"
            cy="152"
            r="11"
            fill={Math.sin(timeSec * 5.5) <= 0 ? '#FF3B30' : '#4A1216'}
          />
        </g>

        {/* Coastal embankment & seawall */}
        <path
          d="M -60 890 L 1980 860 L 1980 1120 L -60 1120 Z"
          fill="#0E060C"
        />
        <line
          x1="-60"
          y1="890"
          x2="1980"
          y2="860"
          stroke={hexToRgba(theme.palette.accentSecondary, 0.45)}
          strokeWidth="2"
        />

        {/* Iconic Shohoku Outdoor Basketball Hoop Silhouette (right midground) */}
        <g transform="translate(1540, 620)" opacity="0.92">
          {/* Support stanchion */}
          <path
            d="M 140 320 L 140 72 L 32 72"
            fill="none"
            stroke="#10060D"
            strokeWidth="20"
            strokeLinejoin="round"
          />
          {/* Backboard with sunset rim highlight */}
          <rect x="-12" y="-12" width="18" height="142" rx="3" fill="#120710" />
          <rect
            x="-12"
            y="-12"
            width="4"
            height="142"
            fill={hexToRgba(theme.palette.accentSecondary, 0.72)}
          />
          {/* Rim */}
          <rect x="-92" y="96" width="82" height="9" rx="4" fill="#FF4D29" />
          {/* Stylized Net Mesh */}
          <path
            d="M -86 105 L -74 166 L -30 166 L -18 105 M -70 105 L -52 166 M -52 105 L -34 166 M -34 105 L -52 166 M -52 105 L -70 166 M -80 128 L -24 128 M -76 148 L -28 148"
            fill="none"
            stroke="#FFF3E0"
            strokeWidth="2.4"
            opacity="0.65"
          />
        </g>
      </g>
    </svg>
  );
};

const HinokamiEclipseScene: React.FC<{
  theme: ThemePackageJSON;
  timeSec: number;
  sectionEnergy: number;
  camera: CameraRigState;
}> = ({ theme, timeSec, sectionEnergy, camera }) => {
  const moonX = 1280 + camera.translateX * -0.22;
  const moonY = 390 + camera.translateY * -0.18;
  const moonScale = 1 + camera.kickEnergy * 0.085 + camera.crashEnergy * 0.06;
  const waveShift = Math.sin(timeSec * 1.6) * 28;
  const coronaRot = timeSec * 12;

  return (
    <svg
      viewBox="0 0 1920 1080"
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid slice"
      style={{ position: 'absolute', inset: 0 }}
    >
      <defs>
        <linearGradient id="hino-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#07040B" />
          <stop offset="45%" stopColor="#1D0814" />
          <stop offset="75%" stopColor="#430D17" />
          <stop offset="100%" stopColor="#0A0D18" />
        </linearGradient>

        <radialGradient id="hino-corona" cx="50%" cy="50%" r="50%">
          <stop offset="32%" stopColor="#FDE047" stopOpacity="0.95" />
          <stop offset="46%" stopColor="#EF4444" stopOpacity="0.88" />
          <stop offset="72%" stopColor="#991B1B" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#991B1B" stopOpacity="0" />
        </radialGradient>

        <linearGradient id="hino-wave-flame" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#1E1B4B" />
          <stop offset="45%" stopColor="#7F1D1D" />
          <stop offset="80%" stopColor="#DC2626" />
          <stop offset="100%" stopColor="#F97316" />
        </linearGradient>
      </defs>

      <rect width="1920" height="1080" fill="url(#hino-sky)" />

      {/* Crimson Eclipse & Flame Corona */}
      <g transform={`translate(${moonX}, ${moonY}) scale(${moonScale})`}>
        <circle
          r={430}
          fill="url(#hino-corona)"
          opacity={0.75 + sectionEnergy * 0.25 + camera.kickEnergy * 0.2}
        />
        {/* Rotating Solar Flare Petals */}
        <g transform={`rotate(${coronaRot})`} opacity={0.62 + camera.crashEnergy * 0.35}>
          {Array.from({ length: 16 }).map((_, i) => (
            <path
              key={i}
              d="M -14 -165 Q 0 -270 18 -175 Z"
              fill={i % 2 === 0 ? '#F97316' : '#EF4444'}
              transform={`rotate(${i * 22.5})`}
            />
          ))}
        </g>
        {/* Blazing Ring */}
        <circle r={168} fill="none" stroke="#FDE047" strokeWidth="9" opacity="0.9" />
        <circle r={176} fill="none" stroke="#EF4444" strokeWidth="16" opacity="0.55" />
        {/* Pitch-Dark Lunar Umbra */}
        <circle r={156} fill="#09040B" />
      </g>

      {/* Drifting Sumi-e Ink Clouds */}
      <g
        transform={`translate(${Math.sin(timeSec * 0.35) * 45 + camera.translateX * 0.2}, 0)`}
        opacity="0.72"
      >
        <path
          d="M -40 280 Q 190 220 390 265 T 820 245 Q 690 305 420 310 T -40 320 Z"
          fill="#110612"
        />
        <path
          d="M 1100 220 Q 1380 185 1620 225 T 2000 205 L 2000 265 Q 1620 280 1350 260 Z"
          fill="#140715"
        />
      </g>

      {/* Distant Mountain & Torii Gate Silhouette */}
      <g transform={`translate(${camera.translateX * 0.35}, ${camera.translateY * 0.2})`}>
        <path
          d="M -40 810 L 280 650 L 590 760 L 940 620 L 1360 740 L 1680 610 L 1980 760 L 1980 1080 L -40 1080 Z"
          fill="#0C050F"
        />
        {/* Classic Torii Gate on ridge */}
        <g transform="translate(1485, 595)" fill="#14060D" stroke="#F97316" strokeWidth="1.5">
          <path d="M -88 -12 Q 0 8 88 -12 L 82 6 Q 0 22 -82 6 Z" />
          <rect x="-64" y="24" width="128" height="12" />
          <rect x="-48" y="6" width="14" height="135" />
          <rect x="34" y="6" width="14" height="135" />
        </g>
      </g>

      {/* Ukiyo-e Swirling Ink & Hinokami Flame Waves */}
      <g transform={`translate(${waveShift + camera.translateX * 0.5}, ${camera.translateY * 0.35})`}>
        <path
          d="M -120 940 C 120 820 280 830 430 915 C 620 805 840 825 1030 925 C 1220 810 1440 820 1630 915 C 1790 835 1920 845 2060 920 L 2060 1120 L -120 1120 Z"
          fill="url(#hino-wave-flame)"
          opacity="0.72"
        />
        {/* Water Breathing Cyan Foam Accent */}
        <path
          d="M -120 965 C 140 865 300 885 480 960 C 680 860 900 880 1120 965 C 1340 860 1560 880 1760 955 C 1880 900 1980 910 2060 950"
          fill="none"
          stroke={theme.palette.accentSecondary}
          strokeWidth="4.5"
          opacity={0.55 + camera.snareEnergy * 0.4}
        />
        {/* Crimson-Gold Foreground Ink Crest */}
        <path
          d="M -100 1015 C 180 920 380 950 610 1015 C 860 910 1120 950 1370 1015 C 1610 920 1810 940 2040 1005 L 2040 1120 L -100 1120 Z"
          fill="#07050B"
          stroke={theme.palette.accentPrimary}
          strokeWidth="2.5"
        />
      </g>
    </svg>
  );
};

const NightCityGridScene: React.FC<{
  theme: ThemePackageJSON;
  timeSec: number;
  sectionEnergy: number;
  camera: CameraRigState;
}> = ({ theme, timeSec, sectionEnergy, camera }) => {
  const horizonY = 700;
  const vanishX = 960 + camera.translateX * -0.4;
  const gridSpeed = (timeSec * 1.45) % 1;
  const moonScale = 1 + camera.kickEnergy * 0.075;

  // Deterministic cyber megastructures
  const buildings = React.useMemo(() => {
    const list: Array<{ x: number; w: number; h: number; accent: string; windows: number }> = [];
    let cursor = -40;
    for (let i = 0; i < 28; i++) {
      const w = 48 + Math.floor(seededRandom(i * 19 + 5) * 84);
      const h = 110 + Math.floor(seededRandom(i * 37 + 13) * 340);
      const accent =
        i % 3 === 0
          ? theme.palette.accentPrimary
          : i % 3 === 1
            ? theme.palette.accentSecondary
            : '#FF007F';
      list.push({ x: cursor, w, h, accent, windows: 4 + (i % 6) });
      cursor += w - 8;
    }
    return list;
  }, [theme.palette.accentPrimary, theme.palette.accentSecondary]);

  return (
    <svg
      viewBox="0 0 1920 1080"
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid slice"
      style={{ position: 'absolute', inset: 0 }}
    >
      <defs>
        <linearGradient id="nc-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#05040D" />
          <stop offset="45%" stopColor="#120A2A" />
          <stop offset="68%" stopColor="#082438" />
          <stop offset="100%" stopColor="#040812" />
        </linearGradient>

        <linearGradient id="nc-moon" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={theme.palette.accentPrimary} />
          <stop offset="55%" stopColor="#FF007F" />
          <stop offset="100%" stopColor="#7C3AED" />
        </linearGradient>

        <linearGradient id="nc-horizon-glow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={theme.palette.accentSecondary} stopOpacity="0" />
          <stop offset="50%" stopColor={theme.palette.accentSecondary} stopOpacity="0.48" />
          <stop offset="100%" stopColor={theme.palette.accentPrimary} stopOpacity="0" />
        </linearGradient>

        <clipPath id="nc-moon-slices">
          <rect x="-240" y="-240" width="480" height="230" />
          <rect x="-240" y="2" width="480" height="34" />
          <rect x="-240" y="48" width="480" height="28" />
          <rect x="-240" y="90" width="480" height="22" />
          <rect x="-240" y="128" width="480" height="16" />
          <rect x="-240" y="160" width="480" height="12" />
        </clipPath>
      </defs>

      <rect width="1920" height="1080" fill="url(#nc-sky)" />

      {/* Sweeping Searchlights */}
      <g opacity={0.22 + sectionEnergy * 0.25 + camera.kickEnergy * 0.18}>
        <polygon
          points={`420,${horizonY} ${220 + Math.sin(timeSec * 0.9) * 180},0 ${360 + Math.sin(timeSec * 0.9) * 180},0`}
          fill={theme.palette.accentSecondary}
        />
        <polygon
          points={`1520,${horizonY} ${1380 + Math.cos(timeSec * 0.75) * 200},0 ${1540 + Math.cos(timeSec * 0.75) * 200},0`}
          fill="#FF007F"
        />
      </g>

      {/* Sliced Cyber Moon */}
      <g transform={`translate(${1310 + camera.translateX * -0.2}, 330) scale(${moonScale})`}>
        <circle
          r={245}
          fill={hexToRgba(theme.palette.accentPrimary, 0.22 + camera.kickEnergy * 0.18)}
        />
        <circle r={178} fill="url(#nc-moon)" clipPath="url(#nc-moon-slices)" />
      </g>

      {/* Megastructure Skyline */}
      <g transform={`translate(${camera.translateX * 0.35}, ${camera.translateY * 0.18})`}>
        {buildings.map((b, idx) => (
          <g key={idx}>
            <rect
              x={b.x}
              y={horizonY - b.h}
              width={b.w}
              height={b.h}
              fill="#070A16"
              stroke={hexToRgba(b.accent, 0.45)}
              strokeWidth="1.5"
            />
            {/* Glowing vertical neon edge */}
            <line
              x1={b.x + 4}
              y1={horizonY - b.h + 10}
              x2={b.x + 4}
              y2={horizonY - 10}
              stroke={b.accent}
              strokeWidth="2.5"
              opacity={0.45 + 0.35 * Math.sin(timeSec * 2 + idx)}
            />
            {/* Window strips */}
            {Array.from({ length: b.windows }).map((_, wi) => (
              <rect
                key={wi}
                x={b.x + 14}
                y={horizonY - b.h + 24 + wi * 32}
                width={Math.max(10, b.w - 28)}
                height={4}
                fill={b.accent}
                opacity={0.28 + ((idx + wi) % 3) * 0.15}
              />
            ))}
          </g>
        ))}
      </g>

      {/* Horizon Atmospheric Neon Band */}
      <rect
        x="0"
        y={horizonY - 120}
        width="1920"
        height="240"
        fill="url(#nc-horizon-glow)"
        opacity={0.65 + camera.kickEnergy * 0.35}
      />

      {/* Perspective Synth Grid Floor */}
      <g>
        <rect x="0" y={horizonY} width="1920" height={1080 - horizonY} fill="#040712" />
        {/* Perspective radial depth lines */}
        {Array.from({ length: 23 }).map((_, i) => {
          const offset = (i - 11) * 195;
          return (
            <line
              key={`v-${i}`}
              x1={vanishX}
              y1={horizonY}
              x2={vanishX + offset * 2.4}
              y2={1080}
              stroke={theme.palette.accentSecondary}
              strokeWidth={i === 11 ? 2.6 : 1.5}
              opacity={0.35 + camera.kickEnergy * 0.25}
            />
          );
        })}

        {/* Scrolling horizontal depth lines (exponential perspective spacing) */}
        {Array.from({ length: 14 }).map((_, i) => {
          const t = (i + gridSpeed) / 14;
          const y = horizonY + Math.pow(t, 2.25) * (1080 - horizonY);
          return (
            <line
              key={`h-${i}`}
              x1="0"
              y1={y}
              x2="1920"
              y2={y}
              stroke={i % 4 === 0 ? theme.palette.accentPrimary : theme.palette.accentSecondary}
              strokeWidth={1 + t * 2.2}
              opacity={0.18 + t * (0.55 + camera.kickEnergy * 0.25)}
            />
          );
        })}
        {/* Bright Horizon Line */}
        <line
          x1="0"
          y1={horizonY}
          x2="1920"
          y2={horizonY}
          stroke={theme.palette.accentPrimary}
          strokeWidth={3}
          opacity={0.9}
        />
      </g>
    </svg>
  );
};

const CustomReactiveScene: React.FC<{
  theme: ThemePackageJSON;
  timeSec: number;
  sectionEnergy: number;
  camera: CameraRigState;
}> = ({ theme, timeSec, sectionEnergy, camera }) => {
  const pulse = 1 + camera.kickEnergy * 0.1 + camera.crashEnergy * 0.06;
  return (
    <svg
      viewBox="0 0 1920 1080"
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid slice"
      style={{ position: 'absolute', inset: 0 }}
    >
      <defs>
        <linearGradient id="custom-bg-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={theme.palette.bgGradientTop} />
          <stop offset="60%" stopColor={theme.palette.bgBase} />
          <stop offset="100%" stopColor={theme.palette.bgGradientBottom} />
        </linearGradient>
        <radialGradient id="custom-core-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={theme.palette.accentSecondary} stopOpacity="0.65" />
          <stop offset="45%" stopColor={theme.palette.accentPrimary} stopOpacity="0.28" />
          <stop offset="100%" stopColor={theme.palette.bgBase} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1920" height="1080" fill="url(#custom-bg-grad)" />
      <g transform={`translate(1260, 480) scale(${pulse})`}>
        <circle
          r={520}
          fill="url(#custom-core-glow)"
          opacity={0.7 + sectionEnergy * 0.3}
        />
        <g transform={`rotate(${timeSec * 8})`} opacity={0.28 + sectionEnergy * 0.2}>
          {Array.from({ length: 8 }).map((_, i) => (
            <polygon
              key={i}
              points="0,0 -26,-900 26,-900"
              fill={i % 2 === 0 ? theme.palette.accentPrimary : theme.palette.accentSecondary}
              transform={`rotate(${i * 45})`}
            />
          ))}
        </g>
      </g>
      {/* Horizon energy wave */}
      <path
        d={`M 0 760 Q 480 ${720 + Math.sin(timeSec * 2) * 28} 960 760 T 1920 755 L 1920 1080 L 0 1080 Z`}
        fill={hexToRgba(theme.palette.bgBase, 0.85)}
        stroke={hexToRgba(theme.palette.railGlow, 0.45)}
        strokeWidth="2.5"
      />
    </svg>
  );
};

export const BackdropWorld: React.FC<BackdropWorldProps> = ({
  theme,
  timeSec,
  sectionEnergy,
  camera,
}) => {
  const { backdrop, palette } = theme;
  const hasVideo = Boolean(backdrop.videoLoopUrl && backdrop.videoLoopUrl.trim().length > 0);
  const hasFar = Boolean(backdrop.farLayerUrl && backdrop.farLayerUrl.trim().length > 0);
  const hasMid = Boolean(backdrop.midLayerUrl && backdrop.midLayerUrl.trim().length > 0);

  const cameraTransform = `translate3d(${camera.translateX.toFixed(2)}px, ${camera.translateY.toFixed(2)}px, 0) scale(${camera.scale.toFixed(4)}) rotate(${camera.rotateDeg.toFixed(3)}deg)`;

  return (
    <AbsoluteFill style={{ backgroundColor: palette.bgBase, overflow: 'hidden' }}>
      {/* Overscanned Camera-Rigged World Container (prevents black edges during shake/zoom) */}
      <div
        style={{
          position: 'absolute',
          inset: '-6%',
          width: '112%',
          height: '112%',
          transform: cameraTransform,
          transformOrigin: '50% 50%',
          filter: backdrop.colorGradeFilter || undefined,
          willChange: 'transform',
        }}
      >
        {/* Procedural Anime/Game World */}
        {!hasVideo && !hasFar && (
          <>
            {backdrop.scenePreset === 'shohoku_sunset' && (
              <ShohokuSunsetScene
                theme={theme}
                timeSec={timeSec}
                sectionEnergy={sectionEnergy}
                camera={camera}
              />
            )}
            {backdrop.scenePreset === 'hinokami_eclipse' && (
              <HinokamiEclipseScene
                theme={theme}
                timeSec={timeSec}
                sectionEnergy={sectionEnergy}
                camera={camera}
              />
            )}
            {backdrop.scenePreset === 'nightcity_grid' && (
              <NightCityGridScene
                theme={theme}
                timeSec={timeSec}
                sectionEnergy={sectionEnergy}
                camera={camera}
              />
            )}
            {backdrop.scenePreset === 'custom' && (
              <CustomReactiveScene
                theme={theme}
                timeSec={timeSec}
                sectionEnergy={sectionEnergy}
                camera={camera}
              />
            )}
          </>
        )}

        {/* Custom Video Loop Backdrop */}
        {hasVideo && (
          <Video
            src={backdrop.videoLoopUrl!}
            loop
            muted
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
            }}
          />
        )}

        {/* Custom Far Parallax Layer */}
        {hasFar && (
          <Img
            src={backdrop.farLayerUrl!}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: `translate3d(${(camera.translateX * -0.35).toFixed(2)}px, ${(camera.translateY * -0.35).toFixed(2)}px, 0) scale(1.04)`,
            }}
          />
        )}

        {/* Custom Mid Parallax Layer */}
        {hasMid && (
          <Img
            src={backdrop.midLayerUrl!}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: `translate3d(${(camera.translateX * 0.25).toFixed(2)}px, ${(camera.translateY * 0.25).toFixed(2)}px, 0) scale(1.06)`,
            }}
          />
        )}
      </div>

      {/* Reactive Kick Energy Atmospheric Bloom */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: `radial-gradient(circle at 68% 52%, ${hexToRgba(palette.railGlow, 0.16 * sectionEnergy + 0.2 * camera.kickEnergy)} 0%, transparent 62%)`,
        }}
      />

      {/* Cinema Vignette (keeps foreground staff crisp and readable) */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background:
            'radial-gradient(ellipse at 52% 50%, rgba(0,0,0,0) 42%, rgba(4,4,8,0.58) 100%)',
        }}
      />
    </AbsoluteFill>
  );
};
