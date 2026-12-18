import React from 'react';
import { AbsoluteFill } from 'remotion';
import { DRUM_PIECE_MAP, type ThemePackageJSON, type TimedDrumHit } from '@kodo/shared';
import { findFirstHitIndexAtOrAfter, type CameraRigState } from '../utils/cameraRig';
import { clamp, hashString, hexToRgba, seededRandom } from '../utils/deterministic';
import {
  PLAYHEAD_X,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  staffSlotToBaseY,
} from '../utils/staffGeometry';

export interface VfxFieldProps {
  theme: ThemePackageJSON;
  timedHits: TimedDrumHit[];
  timeSec: number;
  sectionEnergy: number;
  camera: CameraRigState;
  qualityMode: 'preview' | 'production';
}

export const VfxField: React.FC<VfxFieldProps> = ({
  theme,
  timedHits,
  timeSec,
  sectionEnergy,
  camera,
  qualityMode,
}) => {
  const qualityScale = qualityMode === 'preview' ? 0.45 : 1.0;
  const density = clamp(theme.particles.density, 0.2, 2.0);
  const ambientCount = Math.round(68 * density * qualityScale * (0.75 + sectionEnergy * 0.45));
  const style = theme.particles.ambientStyle;

  // Slice only hits within the active VFX decay window [timeSec - 0.62, timeSec + 0.015]
  const vfxWindowSec = 0.62;
  const startIdx = findFirstHitIndexAtOrAfter(timedHits, timeSec - vfxWindowSec);
  const activeHits: Array<{ hit: TimedDrumHit; dt: number }> = [];
  for (let i = startIdx; i < timedHits.length; i++) {
    const hit = timedHits[i];
    const dt = timeSec - hit.timeSec;
    if (dt < -0.015) break;
    if (dt >= 0 && dt <= vfxWindowSec) {
      activeHits.push({ hit, dt });
    }
  }

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', overflow: 'hidden' }}>
      <svg
        viewBox={`0 0 ${STAGE_WIDTH} ${STAGE_HEIGHT}`}
        width="100%"
        height="100%"
        style={{ position: 'absolute', inset: 0 }}
      >
        <defs>
          <filter id="vfx-soft-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation={qualityMode === 'preview' ? 3 : 5.5} result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* --- 1. Ambient High-Energy Particles --- */}
        <g>
          {Array.from({ length: ambientCount }).map((_, idx) => {
            const r1 = seededRandom(idx * 101 + 11);
            const r2 = seededRandom(idx * 211 + 29);
            const r3 = seededRandom(idx * 307 + 53);
            const r4 = seededRandom(idx * 401 + 79);

            const speedBoost = 1 + sectionEnergy * 0.6 + camera.kickEnergy * 0.35;
            const color =
              r4 > 0.62
                ? theme.palette.accentSecondary
                : r4 > 0.25
                  ? theme.palette.accentPrimary
                  : theme.palette.railCore;

            if (style === 'embers') {
              const period = 3.2 + r3 * 4.5;
              const progress = ((timeSec * speedBoost) / period + r2) % 1;
              const y = STAGE_HEIGHT + 40 - progress * (STAGE_HEIGHT + 120);
              const x =
                ((r1 * STAGE_WIDTH +
                  Math.sin(timeSec * (1.8 + r3 * 2.2) + r4 * 12) * 55 +
                  progress * 140) %
                  (STAGE_WIDTH + 80)) -
                40;
              const radius = (1.8 + r3 * 4.2) * (1 - progress * 0.55);
              const flicker = 0.55 + 0.45 * Math.sin(timeSec * 14 + idx * 3.1);
              const alpha = Math.sin(progress * Math.PI) * flicker * 0.88;

              return (
                <g key={`amb-${idx}`} opacity={alpha}>
                  <circle cx={x} cy={y} r={radius * 2.4} fill={hexToRgba(color, 0.32)} />
                  <circle cx={x} cy={y} r={radius} fill="#FFF7E6" />
                </g>
              );
            }

            if (style === 'cyber_rain') {
              const period = 0.9 + r3 * 1.4;
              const progress = ((timeSec * speedBoost) / period + r2) % 1;
              const x = r1 * STAGE_WIDTH + (1 - progress) * 90;
              const y = -120 + progress * (STAGE_HEIGHT + 240);
              const len = 36 + r3 * 88 * (0.7 + sectionEnergy * 0.6);
              const alpha = 0.25 + r4 * 0.55;

              return (
                <g key={`amb-${idx}`} opacity={alpha}>
                  <line
                    x1={x}
                    y1={y}
                    x2={x - len * 0.14}
                    y2={y + len}
                    stroke={color}
                    strokeWidth={1.6 + r3 * 1.4}
                    strokeLinecap="round"
                  />
                  <circle cx={x - len * 0.14} cy={y + len} r={2.2} fill="#FFFFFF" />
                </g>
              );
            }

            if (style === 'petals') {
              const period = 4.6 + r3 * 5.2;
              const progress = ((timeSec * (0.85 + sectionEnergy * 0.45)) / period + r2) % 1;
              const x = STAGE_WIDTH + 80 - progress * (STAGE_WIDTH + 180);
              const y =
                ((r1 * STAGE_HEIGHT + Math.sin(timeSec * 2.1 + idx) * 70 + progress * 220) %
                  (STAGE_HEIGHT + 120)) -
                60;
              const rot = timeSec * (45 + r3 * 90) + r4 * 360;
              const scale = 0.55 + r3 * 0.9;
              const alpha = Math.sin(progress * Math.PI) * 0.82;

              return (
                <g
                  key={`amb-${idx}`}
                  transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${rot.toFixed(1)}) scale(${scale.toFixed(2)})`}
                  opacity={alpha}
                >
                  <path
                    d="M 0 -10 C 7 -6 9 4 0 12 C -9 4 -7 -6 0 -10 Z"
                    fill={color}
                  />
                  <path
                    d="M 0 -7 C 4 -4 5 2 0 7 C -5 2 -4 -4 0 -7 Z"
                    fill="#FFF1F2"
                    opacity={0.55}
                  />
                </g>
              );
            }

            // starlight
            const twinkle = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(timeSec * (2.5 + r3 * 4) + idx), 2);
            const x = ((r1 * STAGE_WIDTH - timeSec * (28 + r3 * 42)) % STAGE_WIDTH + STAGE_WIDTH) % STAGE_WIDTH;
            const y = r2 * STAGE_HEIGHT;
            const sz = 4 + r3 * 8;
            return (
              <g
                key={`amb-${idx}`}
                transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)})`}
                opacity={twinkle * 0.82}
              >
                <path
                  d={`M 0 ${-sz} L ${sz * 0.24} ${-sz * 0.24} L ${sz} 0 L ${sz * 0.24} ${sz * 0.24} L 0 ${sz} L ${-sz * 0.24} ${sz * 0.24} L ${-sz} 0 L ${-sz * 0.24} ${-sz * 0.24} Z`}
                  fill={color}
                />
              </g>
            );
          })}
        </g>

        {/* --- 2. Per-Hit Playhead Explosion / Shockwave VFX --- */}
        <g filter={qualityMode === 'production' ? 'url(#vfx-soft-glow)' : undefined}>
          {activeHits.map(({ hit, dt }) => {
            const meta = DRUM_PIECE_MAP[hit.piece];
            const motif = theme.pieceMotifs[meta.group];
            const cy = staffSlotToBaseY(meta.staffSlot);
            const cx = PLAYHEAD_X;
            const hitSeed = hashString(hit.id);

            const dur = motif.hitVfx === 'ember_nova' ? 0.58 : 0.44;
            if (dt > dur) return null;
            const t = clamp(dt / dur, 0, 1);
            const easeOut = 1 - Math.pow(1 - t, 3);
            const fade = Math.pow(1 - t, 1.65);
            const scale = motif.hitScale * (0.65 + 0.55 * hit.velocity);
            const primary = motif.primaryColor;
            const glow = motif.glowColor;

            if (motif.hitVfx === 'shockwave_ring') {
              const r1 = (18 + easeOut * 125) * scale;
              const r2 = (8 + easeOut * 82) * scale;
              return (
                <g key={`vfx-${hit.id}`} opacity={fade}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r1}
                    fill="none"
                    stroke={glow}
                    strokeWidth={Math.max(1.5, (1 - t) * 14)}
                    opacity={0.48}
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r1}
                    fill="none"
                    stroke={primary}
                    strokeWidth={Math.max(1.2, (1 - t) * 5.5)}
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r2}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth={Math.max(1, (1 - t) * 3.5)}
                    opacity={0.85}
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={Math.max(2, (1 - easeOut) * 34 * scale)}
                    fill="#FFFFFF"
                    opacity={0.75}
                  />
                </g>
              );
            }

            if (motif.hitVfx === 'spark_burst') {
              const rayCount = qualityMode === 'preview' ? 8 : 12;
              return (
                <g key={`vfx-${hit.id}`} opacity={fade}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={(14 + easeOut * 48) * scale}
                    fill={hexToRgba(glow, 0.25 * (1 - t))}
                  />
                  {Array.from({ length: rayCount }).map((_, ri) => {
                    const angle =
                      (ri / rayCount) * Math.PI * 2 + seededRandom(hitSeed + ri * 13) * 0.4;
                    const dist = (16 + easeOut * (72 + seededRandom(hitSeed + ri * 29) * 55)) * scale;
                    const len = (14 + (1 - t) * 28) * scale;
                    const x1 = cx + Math.cos(angle) * Math.max(4, dist - len);
                    const y1 = cy + Math.sin(angle) * Math.max(4, dist - len);
                    const x2 = cx + Math.cos(angle) * dist;
                    const y2 = cy + Math.sin(angle) * dist;
                    return (
                      <line
                        key={ri}
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={ri % 2 === 0 ? '#FFFFFF' : primary}
                        strokeWidth={Math.max(1.2, (1 - t) * 4.5)}
                        strokeLinecap="round"
                      />
                    );
                  })}
                </g>
              );
            }

            if (motif.hitVfx === 'slash_streak') {
              const angle = -28 + (seededRandom(hitSeed + 7) - 0.5) * 34;
              const length = (75 + easeOut * 140) * scale;
              const thickness = Math.max(1.5, (1 - t) * 14 * scale);
              return (
                <g
                  key={`vfx-${hit.id}`}
                  transform={`translate(${cx}, ${cy}) rotate(${angle})`}
                  opacity={fade}
                >
                  <polygon
                    points={`${-length},0 0,${-thickness} ${length},0 0,${thickness}`}
                    fill={glow}
                    opacity={0.55}
                  />
                  <polygon
                    points={`${-length * 0.9},0 0,${-thickness * 0.42} ${length * 0.9},0 0,${thickness * 0.42}`}
                    fill="#FFFFFF"
                  />
                  <polygon
                    points={`${-length * 0.52},0 0,${-thickness * 0.65} ${length * 0.52},0 0,${thickness * 0.65}`}
                    fill={primary}
                    transform="rotate(90)"
                    opacity={0.75}
                  />
                </g>
              );
            }

            if (motif.hitVfx === 'flare_bloom') {
              const w = (95 + easeOut * 170) * scale;
              const h = Math.max(2, (1 - t) * 18 * scale);
              const starR = (28 + easeOut * 78) * scale;
              return (
                <g key={`vfx-${hit.id}`} transform={`translate(${cx}, ${cy})`} opacity={fade}>
                  {/* Horizontal anamorphic lens flare */}
                  <ellipse rx={w} ry={h} fill={hexToRgba(glow, 0.45)} />
                  <ellipse rx={w * 0.72} ry={h * 0.35} fill="#FFFFFF" />
                  {/* 4-point bloom star */}
                  <path
                    d={`M 0 ${-starR} L ${starR * 0.16} ${-starR * 0.16} L ${starR} 0 L ${starR * 0.16} ${starR * 0.16} L 0 ${starR} L ${-starR * 0.16} ${starR * 0.16} L ${-starR} 0 L ${-starR * 0.16} ${-starR * 0.16} Z`}
                    fill={primary}
                    opacity={0.85}
                  />
                </g>
              );
            }

            // ember_nova (massive crash/climax explosion)
            const ringR = (24 + easeOut * 165) * scale;
            const shardCount = qualityMode === 'preview' ? 10 : 16;
            return (
              <g key={`vfx-${hit.id}`} opacity={fade}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={ringR * 0.9}
                  fill={hexToRgba(glow, 0.2 * (1 - t))}
                />
                <circle
                  cx={cx}
                  cy={cy}
                  r={ringR}
                  fill="none"
                  stroke={glow}
                  strokeWidth={Math.max(2, (1 - t) * 16)}
                  opacity={0.5}
                />
                <circle
                  cx={cx}
                  cy={cy}
                  r={ringR * 0.72}
                  fill="none"
                  stroke={primary}
                  strokeWidth={Math.max(1.5, (1 - t) * 7)}
                />
                {Array.from({ length: shardCount }).map((_, si) => {
                  const baseAngle =
                    (si / shardCount) * Math.PI * 2 + seededRandom(hitSeed + si * 19) * 0.35;
                  const swirl = baseAngle + easeOut * 0.42;
                  const dist = (20 + easeOut * (110 + seededRandom(hitSeed + si * 41) * 90)) * scale;
                  const px = cx + Math.cos(swirl) * dist;
                  const py = cy + Math.sin(swirl) * dist;
                  const sz = Math.max(1.5, (1 - t) * 7.5 * scale);
                  return (
                    <circle
                      key={si}
                      cx={px}
                      cy={py}
                      r={sz}
                      fill={si % 3 === 0 ? '#FFFFFF' : si % 2 === 0 ? primary : glow}
                    />
                  );
                })}
              </g>
            );
          })}
        </g>
      </svg>
    </AbsoluteFill>
  );
};
