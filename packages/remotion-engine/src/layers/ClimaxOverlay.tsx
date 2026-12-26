import React from 'react';
import { AbsoluteFill } from 'remotion';
import type { ThemePackageJSON } from '@kodo/shared';
import type { CameraRigState } from '../utils/cameraRig';
import { clamp, hexToRgba, seededRandom } from '../utils/deterministic';
import { PLAYHEAD_X, STAGE_HEIGHT, STAGE_WIDTH } from '../utils/staffGeometry';

export interface ClimaxOverlayProps {
  theme: ThemePackageJSON;
  frame: number;
  sectionEnergy: number;
  camera: CameraRigState;
  qualityMode: 'preview' | 'production';
}

export const ClimaxOverlay: React.FC<ClimaxOverlayProps> = ({
  theme,
  frame,
  sectionEnergy,
  camera,
  qualityMode,
}) => {
  const showSpeedLines = theme.camera.speedLinesOnChorus && sectionEnergy >= 0.9;
  const speedLineIntensity = showSpeedLines
    ? clamp((sectionEnergy - 0.85) / 0.15, 0, 1) * (0.55 + camera.kickEnergy * 0.35 + camera.crashEnergy * 0.25)
    : 0;

  // Step every 2 frames (~30fps anime cel cadence) for authentic manga action speed-line crackle
  const celStep = Math.floor(frame / 2);
  const lineCount = qualityMode === 'preview' ? 36 : 64;
  const cx = PLAYHEAD_X;
  const cy = STAGE_HEIGHT * 0.52;

  const hasImpactFlash = camera.crashFlashOpacity > 0.008;
  const hasChromatic = camera.chromaticOffsetPx > 0.6;

  if (!showSpeedLines && !hasImpactFlash && !hasChromatic) {
    return null;
  }

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', overflow: 'hidden' }}>
      {/* --- 1. Anime Chorus Radial Speed Lines --- */}
      {showSpeedLines && (
        <svg
          viewBox={`0 0 ${STAGE_WIDTH} ${STAGE_HEIGHT}`}
          width="100%"
          height="100%"
          style={{ position: 'absolute', inset: 0 }}
        >
          <g opacity={clamp(speedLineIntensity, 0, 0.88)}>
            {Array.from({ length: lineCount }).map((_, idx) => {
              const seed = celStep * 131 + idx * 37;
              const angle =
                (idx / lineCount) * Math.PI * 2 + (seededRandom(seed + 1) - 0.5) * 0.06;
              // Keep the center drum-staff corridor completely clear!
              const innerRadius = 640 + seededRandom(seed + 2) * 260;
              const outerRadius = 1320;
              const widthDeg = 0.004 + seededRandom(seed + 3) * 0.011;

              const cosA = Math.cos(angle);
              const sinA = Math.sin(angle);
              const xInner = cx + cosA * innerRadius;
              const yInner = cy + sinA * innerRadius;

              const xOut1 = cx + Math.cos(angle - widthDeg) * outerRadius;
              const yOut1 = cy + Math.sin(angle - widthDeg) * outerRadius;
              const xOut2 = cx + Math.cos(angle + widthDeg) * outerRadius;
              const yOut2 = cy + Math.sin(angle + widthDeg) * outerRadius;

              const isAccent = idx % 5 === 0;
              const fill = isAccent
                ? theme.palette.accentSecondary
                : idx % 3 === 0
                  ? theme.palette.accentPrimary
                  : '#FFFFFF';

              return (
                <polygon
                  key={`sl-${idx}`}
                  points={`${xInner.toFixed(1)},${yInner.toFixed(1)} ${xOut1.toFixed(1)},${yOut1.toFixed(1)} ${xOut2.toFixed(1)},${yOut2.toFixed(1)}`}
                  fill={fill}
                  opacity={isAccent ? 0.52 : 0.24 + seededRandom(seed + 4) * 0.24}
                />
              );
            })}
          </g>
        </svg>
      )}

      {/* --- 2. High-Velocity Crash Chromatic Edge Pulse --- */}
      {hasChromatic && (
        <>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              boxShadow: `inset ${camera.chromaticOffsetPx.toFixed(1)}px 0 36px ${hexToRgba(theme.palette.accentPrimary, 0.36)}, inset ${(-camera.chromaticOffsetPx).toFixed(1)}px 0 36px ${hexToRgba(theme.palette.accentSecondary, 0.36)}`,
            }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              border: `2px solid ${hexToRgba(theme.palette.playheadLaser, clamp(camera.crashFlashOpacity * 1.4, 0, 0.65))}`,
              transform: `scale(${(1 + camera.chromaticOffsetPx * 0.0012).toFixed(4)})`,
            }}
          />
        </>
      )}

      {/* --- 3. Brief Impact Flash on Velocity >= 0.92 Crash Hits --- */}
      {hasImpactFlash && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: `radial-gradient(circle at ${(PLAYHEAD_X / STAGE_WIDTH) * 100}% 52%, ${hexToRgba('#FFFFFF', camera.crashFlashOpacity * 0.85)} 0%, ${hexToRgba(theme.palette.playheadLaser, camera.crashFlashOpacity * 0.55)} 34%, ${hexToRgba(theme.palette.accentPrimary, camera.crashFlashOpacity * 0.22)} 75%, transparent 100%)`,
            mixBlendMode: 'screen',
          }}
        />
      )}
    </AbsoluteFill>
  );
};
