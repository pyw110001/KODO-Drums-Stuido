import { beatWindow } from '../utils/hitWindow.js';
import { readingDeltaAt } from '../rhythm/readingLayout.js';
import React from 'react';
import { AbsoluteFill } from 'remotion';
import {
  DRUM_PIECE_MAP,
  getBeatsPerMeasure,
  type DrumScoreJSON,
  type ThemePackageJSON,
  type TimedDrumHit,
} from '@kodo/shared';
import type { CameraRigState } from '../utils/cameraRig';
import { clamp, hexToRgba, seededNoise, smoothstep } from '../utils/deterministic';
import {
  LEFT_STAFF_EDGE,
  PLAYHEAD_X,
  RIGHT_RAIL_EDGE,
  STAFF_BOTTOM_LINE_Y,
  STAFF_CENTER_Y,
  STAFF_HALF_STEP,
  STAFF_LINE_SLOTS,
  STAFF_TOP_LINE_Y,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  beatDeltaToX,
  computeRailWaveOffsetY,
  getSlotScreenY,
  staffSlotToBaseY,
} from '../utils/staffGeometry';

export interface ScoreLightStaffProps {
  score: DrumScoreJSON;
  theme: ThemePackageJSON;
  timedHits: TimedDrumHit[];
  currentBeat: number;
  timeSec: number;
  sectionEnergy: number;
  camera: CameraRigState;
  qualityMode: 'preview' | 'production';
}

interface EngravedColumn {
  globalBeat: number;
  x: number;
  hits: TimedDrumHit[];
  minSlot: number;
  maxSlot: number;
  minDuration: number;
}

/** Build an SVG polyline/path string along the undulating ScoreLight rail */
function buildRailPath(
  staffSlot: number,
  timeSec: number,
  rails: ThemePackageJSON['rails'],
  sectionEnergy: number,
  kickEnergy: number,
  segments: number,
  extraOffsetY = 0,
  electricJitter = 0
): string {
  const startX = PLAYHEAD_X;
  const endX = RIGHT_RAIL_EDGE;
  const baseY = staffSlotToBaseY(staffSlot);
  const parts: string[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const x = startX + t * (endX - startX);
    let y =
      baseY +
      computeRailWaveOffsetY(x, staffSlot, timeSec, rails, sectionEnergy, kickEnergy) +
      extraOffsetY * smoothstep(0, 180, x - PLAYHEAD_X);

    if (electricJitter > 0 && i > 0) {
      const jitterEnv = smoothstep(0, 120, x - PLAYHEAD_X);
      const n = seededNoise(i * 1.9 + timeSec * 28 + staffSlot * 7.3, 811);
      y += n * electricJitter * jitterEnv;
    }

    parts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }

  return parts.join(' ');
}

/** Build a curved comet motion-tail behind a flying drum motif on the right rails */
function buildCometTailPath(
  headX: number,
  tailLengthPx: number,
  staffSlot: number,
  timeSec: number,
  rails: ThemePackageJSON['rails'],
  sectionEnergy: number,
  kickEnergy: number
): string {
  const steps = 8;
  const parts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = headX + t * tailLengthPx;
    const y = getSlotScreenY(x, staffSlot, timeSec, rails, sectionEnergy, kickEnergy);
    parts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return parts.join(' ');
}

/** Render exact percussion notehead SVG geometry at (x, y) */
const PercussionNotehead: React.FC<{
  x: number;
  y: number;
  shape: 'filled' | 'x' | 'circle-x' | 'diamond';
  ink: string;
  accentGlow?: string;
  impactFlash: number;
  isGhost?: boolean;
}> = ({ x, y, shape, ink, accentGlow, impactFlash, isGhost }) => {
  const scale = isGhost ? 0.8 : 1 + impactFlash * 0.22;
  const strokeColor = impactFlash > 0.25 && accentGlow ? accentGlow : ink;

  return (
    <g transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${scale.toFixed(3)})`}>
      {/* Subtle hit glow halo right after crossing playhead */}
      {impactFlash > 0.05 && accentGlow && (
        <circle
          cx={0}
          cy={0}
          r={16 + impactFlash * 10}
          fill={hexToRgba(accentGlow, impactFlash * 0.42)}
        />
      )}

      {/* Ghost note parentheses */}
      {isGhost && (
        <>
          <path
            d="M -17 -9 Q -22 0 -17 9"
            fill="none"
            stroke={ink}
            strokeWidth={1.8}
            opacity={0.8}
          />
          <path
            d="M 17 -9 Q 22 0 17 9"
            fill="none"
            stroke={ink}
            strokeWidth={1.8}
            opacity={0.8}
          />
        </>
      )}

      {shape === 'filled' && (
        <ellipse
          cx={0}
          cy={0}
          rx={11.5}
          ry={8.2}
          transform="rotate(-18)"
          fill={ink}
          stroke={impactFlash > 0.2 ? strokeColor : 'none'}
          strokeWidth={impactFlash > 0.2 ? 2 : 0}
        />
      )}

      {shape === 'x' && (
        <g stroke={strokeColor} strokeWidth={3.2} strokeLinecap="round">
          <line x1={-9.5} y1={-8.5} x2={9.5} y2={8.5} />
          <line x1={-9.5} y1={8.5} x2={9.5} y2={-8.5} />
        </g>
      )}

      {shape === 'circle-x' && (
        <g stroke={strokeColor} strokeLinecap="round">
          <circle cx={0} cy={0} r={12} fill="none" strokeWidth={2.4} />
          <line x1={-8.5} y1={-8.5} x2={8.5} y2={8.5} strokeWidth={2.8} />
          <line x1={-8.5} y1={8.5} x2={8.5} y2={-8.5} strokeWidth={2.8} />
        </g>
      )}

      {shape === 'diamond' && (
        <polygon
          points="0,-10 11,0 0,10 -11,0"
          fill="none"
          stroke={strokeColor}
          strokeWidth={2.8}
          strokeLinejoin="round"
        />
      )}
    </g>
  );
};

export const ScoreLightStaff: React.FC<ScoreLightStaffProps> = ({
  score,
  theme,
  timedHits,
  currentBeat,
  timeSec,
  sectionEnergy,
  camera,
  qualityMode,
}) => {
  const { palette, rails } = theme;
  const layout = score.audio.metronomeExercise || theme.scene3d?.rhythmTheme?.adaptiveSpacing === false
    ? undefined : readingDeltaAt(timedHits, currentBeat);
  const columnX = (delta: number) => beatDeltaToX(layout?.(delta) ?? delta, rails);
  const beatsPerMeasure = getBeatsPerMeasure(score);
  const lookAhead = Math.max(2, rails.lookAheadBeats || 8);
  const lookBehind = Math.max(2, rails.lookBehindBeats || 4.5);

  // Keep foreground movement independent of drum hits.
  const breathY = Math.sin(timeSec * 1.45) * 2.2;
  const tiltDeg = clamp(rails.tiltAngleDeg || 0, -12, 12);

  // Visible hits window
  const minVisibleBeat = currentBeat - lookBehind - 0.5;
  const maxVisibleBeat = currentBeat + lookAhead + 0.6;

  const passedHits: TimedDrumHit[] = [];
  const upcomingHits: TimedDrumHit[] = [];

  const range = beatWindow(timedHits, minVisibleBeat, maxVisibleBeat);
  for (let i = range.first; i < range.end; i++) {
    const hit = timedHits[i];
    if (hit.globalBeat < minVisibleBeat) continue;
    if (hit.globalBeat > maxVisibleBeat) break;
    const beatDelta = hit.globalBeat - currentBeat;
    // Slight overlap around beatDelta = 0 allows clean morphing across playhead
    if (beatDelta <= 0.04) {
      passedHits.push(hit);
    }
    if (beatDelta >= -0.1) {
      upcomingHits.push(hit);
    }
  }

  // Visible measure barlines on left & right
  const firstMeasure = Math.max(1, Math.floor(minVisibleBeat / beatsPerMeasure) + 1);
  const lastMeasure = Math.min(
    score.meta.totalMeasures + 1,
    Math.ceil(maxVisibleBeat / beatsPerMeasure) + 1
  );

  // Group left passed hits into beat-level beam groups (separating stem-up cymbals & stem-down drums)
  const beamGroups = new Map<
    string,
    { stemDirection: 'up' | 'down'; columns: Map<string, EngravedColumn> }
  >();

  for (const hit of passedHits) {
    const meta = DRUM_PIECE_MAP[hit.piece];
    const beatInMeasure = Math.floor(Math.max(0, hit.beat - 1) + 0.0001);
    const groupKey = `${hit.measure}:${beatInMeasure}:${meta.stemDirection}`;
    let group = beamGroups.get(groupKey);
    if (!group) {
      group = { stemDirection: meta.stemDirection, columns: new Map() };
      beamGroups.set(groupKey, group);
    }
    // Quantize key to 1/64 beat so simultaneous hits share one unified stem
    const colKey = Math.round(hit.globalBeat * 64).toString();
    let col = group.columns.get(colKey);
    const x = columnX(hit.globalBeat - currentBeat);
    if (!col) {
      col = {
        globalBeat: hit.globalBeat,
        x,
        hits: [],
        minSlot: meta.staffSlot,
        maxSlot: meta.staffSlot,
        minDuration: hit.durationBeats ?? 0.5,
      };
      group.columns.set(colKey, col);
    }
    col.hits.push(hit);
    col.minSlot = Math.min(col.minSlot, meta.staffSlot);
    col.maxSlot = Math.max(col.maxSlot, meta.staffSlot);
    col.minDuration = Math.min(col.minDuration, hit.durationBeats ?? 0.5);
  }

  const railSegments = qualityMode === 'preview' ? 28 : 48;
  const glowStdDev = clamp(
    (rails.glowBlurPx || 18) * (qualityMode === 'preview' ? 0.34 : 0.52),
    3,
    14
  );

  const staffPanelTop = STAFF_TOP_LINE_Y - 122;
  const staffPanelHeight = STAFF_BOTTOM_LINE_Y - STAFF_TOP_LINE_Y + 236;

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        perspective: '1900px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          position: 'relative',
          width: STAGE_WIDTH,
          height: STAGE_HEIGHT,
          transform: `translate3d(0, ${breathY.toFixed(2)}px, 0) rotateY(${tiltDeg.toFixed(2)}deg)`,
          transformOrigin: `${(PLAYHEAD_X / STAGE_WIDTH) * 100}% 52%`,
        }}
      >
        <svg
          viewBox={`0 0 ${STAGE_WIDTH} ${STAGE_HEIGHT}`}
          width="100%"
          height="100%"
          style={{ position: 'absolute', inset: 0, overflow: 'visible' }}
        >
          <defs>
            {/* Shared luminous ScoreLight glow filter */}
            <filter id="scorelight-rail-glow" x="-10%" y="-40%" width="120%" height="180%">
              <feGaussianBlur stdDeviation={glowStdDev} result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <radialGradient id="playhead-aura-grad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.82" />
              <stop offset="32%" stopColor={palette.playheadLaser} stopOpacity="0.45" />
              <stop offset="70%" stopColor={palette.railGlow} stopOpacity="0.14" />
              <stop offset="100%" stopColor={palette.railGlow} stopOpacity="0" />
            </radialGradient>

            {/* Left Staff Backdrop Gradient (feathered smoothly on far left) */}
            <linearGradient id="left-staff-backdrop" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={palette.bgBase} stopOpacity="0.18" />
              <stop offset="12%" stopColor={palette.staffBackdrop} stopOpacity="0.96" />
              <stop offset="96%" stopColor={palette.staffBackdrop} stopOpacity="0.98" />
              <stop offset="100%" stopColor={palette.playheadLaser} stopOpacity="0.22" />
            </linearGradient>

            {/* Playhead vertical beam gradient */}
            <linearGradient id="playhead-beam-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={palette.playheadLaser} stopOpacity="0" />
              <stop offset="16%" stopColor={palette.playheadLaser} stopOpacity="0.9" />
              <stop offset="50%" stopColor="#FFFFFF" stopOpacity="1" />
              <stop offset="84%" stopColor={palette.playheadLaser} stopOpacity="0.9" />
              <stop offset="100%" stopColor={palette.playheadLaser} stopOpacity="0" />
            </linearGradient>

            {/* Right Rail Core Gradient */}
            <linearGradient id="rail-core-grad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
              <stop offset="18%" stopColor={palette.railCore} stopOpacity="0.95" />
              <stop offset="78%" stopColor={palette.railGlow} stopOpacity="0.88" />
              <stop offset="100%" stopColor={palette.railGlow} stopOpacity="0.32" />
            </linearGradient>

            {/* Clip left engraved notation strictly to x <= PLAYHEAD_X + 6 */}
            <clipPath id="left-notation-clip">
              <rect
                x={LEFT_STAFF_EDGE - 12}
                y={staffPanelTop - 40}
                width={PLAYHEAD_X - LEFT_STAFF_EDGE + 18}
                height={staffPanelHeight + 80}
              />
            </clipPath>
          </defs>

          {/* ================================================================
              1. LEFT STRAIGHT PERCUSSION STAFF BACKDROP & LINES (0 -> 50%)
             ================================================================ */}
          <g>
            {/* Dark translucent reading backing panel */}
            <rect
              x={0}
              y={staffPanelTop}
              width={PLAYHEAD_X}
              height={staffPanelHeight}
              fill="url(#left-staff-backdrop)"
            />
            {/* Crisp top & bottom hairline trim */}
            <line
              x1={24}
              y1={staffPanelTop}
              x2={PLAYHEAD_X}
              y2={staffPanelTop}
              stroke={hexToRgba(palette.accentPrimary, 0.45)}
              strokeWidth={1.6}
            />
            <line
              x1={24}
              y1={staffPanelTop + staffPanelHeight}
              x2={PLAYHEAD_X}
              y2={staffPanelTop + staffPanelHeight}
              stroke={hexToRgba(palette.accentSecondary, 0.35)}
              strokeWidth={1.6}
            />

            {/* Percussion Clef (two vertical bars) anchored on left margin */}
            <g opacity={0.85}>
              <rect
                x={56}
                y={STAFF_CENTER_Y - 26}
                width={6}
                height={52}
                rx={1.5}
                fill={palette.staffInk}
              />
              <rect
                x={68}
                y={STAFF_CENTER_Y - 26}
                width={6}
                height={52}
                rx={1.5}
                fill={palette.staffInk}
              />
            </g>

            {/* 5 Razor-Sharp Horizontal Straight Staff Lines */}
            {STAFF_LINE_SLOTS.map((slot) => {
              const y = staffSlotToBaseY(slot);
              return (
                <line
                  key={`left-line-${slot}`}
                  x1={LEFT_STAFF_EDGE}
                  y1={y}
                  x2={PLAYHEAD_X}
                  y2={y}
                  stroke={hexToRgba(palette.staffInk, 0.78)}
                  strokeWidth={2}
                />
              );
            })}
          </g>

          {/* ================================================================
              2. RIGHT UNDULATING SCORELIGHT RAILS (50% -> 100%)
             ================================================================ */}
          <g>
            {/* Incoming Measure Wave-Gates gliding on the right rails */}
            {Array.from({ length: Math.max(0, lastMeasure - firstMeasure + 1) }).map((_, i) => {
              const measureNum = firstMeasure + i;
              const measureBeat = (measureNum - 1) * beatsPerMeasure;
              const beatDelta = measureBeat - currentBeat;
              if (beatDelta <= 0.02 || beatDelta > lookAhead + 0.4) return null;
              const x = columnX(beatDelta);
              const topY = getSlotScreenY(x, 8, timeSec, rails, sectionEnergy, camera.kickEnergy);
              const botY = getSlotScreenY(x, 0, timeSec, rails, sectionEnergy, camera.kickEnergy);
              const alpha = clamp(1 - beatDelta / (lookAhead + 0.5), 0.12, 0.65);

              return (
                <g key={`right-bar-${measureNum}`} opacity={alpha}>
                  <line
                    x1={x}
                    y1={topY - 24}
                    x2={x}
                    y2={botY + 24}
                    stroke={palette.railCore}
                    strokeWidth={2}
                    strokeDasharray="6 6"
                  />
                  {measureNum <= score.meta.totalMeasures && (
                    <text
                      x={x + 6}
                      y={topY - 30}
                      fill={palette.railCore}
                      fontSize={14}
                      fontWeight={700}
                      fontFamily="JetBrains Mono, monospace"
                      opacity={0.85}
                    >
                      M.{String(measureNum).padStart(2, '0')}
                    </text>
                  )}
                </g>
              );
            })}

            {/* 5 Luminous Undulating Ribbon Staff Lines */}
            <g filter="url(#scorelight-rail-glow)">
              {STAFF_LINE_SLOTS.map((slot, idx) => {
                const mainPath = buildRailPath(
                  slot,
                  timeSec,
                  rails,
                  sectionEnergy,
                  camera.kickEnergy,
                  railSegments
                );

                const isFlame = rails.trailStyle === 'flame_ribbon';
                const isInk = rails.trailStyle === 'ink_brush';
                const isElectric = rails.trailStyle === 'electric_arc';

                const outerWidth = isFlame ? 13 : isInk ? 11 : isElectric ? 9 : 10;
                const coreWidth = isFlame ? 3.2 : isInk ? 3.8 : 2.6;

                return (
                  <g key={`rail-${slot}`}>
                    {/* Wide luminous outer aura */}
                    <path
                      d={mainPath}
                      fill="none"
                      stroke={palette.railGlow}
                      strokeWidth={outerWidth + camera.kickEnergy * 4}
                      strokeLinecap="round"
                      opacity={0.28 + sectionEnergy * 0.16}
                    />

                    {/* Style-specific secondary artistic stroke */}
                    {isFlame && (
                      <path
                        d={buildRailPath(
                          slot,
                          timeSec + 0.08,
                          rails,
                          sectionEnergy,
                          camera.kickEnergy,
                          Math.round(railSegments * 0.7),
                          Math.sin(timeSec * 6 + idx) * 6
                        )}
                        fill="none"
                        stroke={palette.accentSecondary}
                        strokeWidth={5.5}
                        opacity={0.42}
                      />
                    )}

                    {isInk && (
                      <path
                        d={buildRailPath(
                          slot,
                          timeSec,
                          rails,
                          sectionEnergy,
                          camera.kickEnergy,
                          railSegments,
                          idx % 2 === 0 ? 4.5 : -4.5
                        )}
                        fill="none"
                        stroke={palette.accentPrimary}
                        strokeWidth={5}
                        strokeDasharray="48 16 22 10"
                        opacity={0.5}
                      />
                    )}

                    {isElectric && (
                      <path
                        d={buildRailPath(
                          slot,
                          timeSec,
                          rails,
                          sectionEnergy,
                          camera.kickEnergy,
                          qualityMode === 'preview' ? 24 : 42,
                          0,
                          5.5 + camera.snareEnergy * 6
                        )}
                        fill="none"
                        stroke={palette.accentSecondary}
                        strokeWidth={2}
                        opacity={0.78}
                      />
                    )}

                    {/* Bright razor-sharp rail core */}
                    <path
                      d={mainPath}
                      fill="none"
                      stroke="url(#rail-core-grad)"
                      strokeWidth={coreWidth}
                      strokeLinecap="round"
                    />
                  </g>
                );
              })}
            </g>
          </g>

          {/* ================================================================
              3. LEFT ENGRAVED PERCUSSION NOTATION (BARLINES, BEAMS, STEMS, HEADS)
             ================================================================ */}
          <g clipPath="url(#left-notation-clip)">
            {/* Measure Barlines & Measure Numbers */}
            {Array.from({ length: Math.max(0, lastMeasure - firstMeasure + 1) }).map((_, i) => {
              const measureNum = firstMeasure + i;
              const measureBeat = (measureNum - 1) * beatsPerMeasure;
              const beatDelta = measureBeat - currentBeat;
              if (beatDelta > 0.02 || beatDelta < -lookBehind - 0.3) return null;
              const x = columnX(beatDelta);
              const edgeFade = smoothstep(LEFT_STAFF_EDGE, LEFT_STAFF_EDGE + 70, x);
              const isFinalBar = measureNum === score.meta.totalMeasures + 1;

              return (
                <g key={`left-bar-${measureNum}`} opacity={edgeFade}>
                  <line
                    x1={x}
                    y1={STAFF_TOP_LINE_Y}
                    x2={x}
                    y2={STAFF_BOTTOM_LINE_Y}
                    stroke={palette.staffInk}
                    strokeWidth={isFinalBar ? 4 : 2.2}
                    opacity={0.82}
                  />
                  {isFinalBar && (
                    <line
                      x1={x - 8}
                      y1={STAFF_TOP_LINE_Y}
                      x2={x - 8}
                      y2={STAFF_BOTTOM_LINE_Y}
                      stroke={palette.staffInk}
                      strokeWidth={1.8}
                      opacity={0.82}
                    />
                  )}
                  {!isFinalBar && (
                    <text
                      x={x + 6}
                      y={STAFF_TOP_LINE_Y - 88}
                      fill={palette.accentSecondary}
                      fontSize={16}
                      fontWeight={700}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      M.{String(measureNum).padStart(2, '0')}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Stems, Beams & Flags per Beat Group */}
            {Array.from(beamGroups.entries()).map(([groupKey, group]) => {
              const cols = Array.from(group.columns.values()).sort(
                (a, b) => a.globalBeat - b.globalBeat
              );
              if (cols.length === 0) return null;

              const isUp = group.stemDirection === 'up';
              const stemOffsetX = isUp ? 9.5 : -9.5;
              const canBeam = cols.length >= 2 && cols.some((c) => c.minDuration <= 0.55);

              // Shared horizontal beam Y across all columns in this beat group
              let beamY = 0;
              if (isUp) {
                const highestSlot = Math.max(...cols.map((c) => c.maxSlot));
                beamY = Math.min(staffSlotToBaseY(highestSlot) - 46, STAFF_TOP_LINE_Y - 58);
              } else {
                const lowestSlot = Math.min(...cols.map((c) => c.minSlot));
                beamY = Math.max(staffSlotToBaseY(lowestSlot) + 46, STAFF_BOTTOM_LINE_Y + 52);
              }

              const firstCol = cols[0];
              const lastCol = cols[cols.length - 1];
              const groupAlpha = smoothstep(LEFT_STAFF_EDGE, LEFT_STAFF_EDGE + 64, lastCol.x);

              return (
                <g key={`bg-${groupKey}`} opacity={groupAlpha}>
                  {/* Individual Column Stems */}
                  {cols.map((col, ci) => {
                    const colFade = smoothstep(LEFT_STAFF_EDGE, LEFT_STAFF_EDGE + 68, col.x);
                    const stemX = col.x + stemOffsetX;
                    const noteStartY = isUp
                      ? staffSlotToBaseY(col.minSlot)
                      : staffSlotToBaseY(col.maxSlot);
                    const noteEndY = canBeam
                      ? beamY
                      : isUp
                        ? staffSlotToBaseY(col.maxSlot) - 52
                        : staffSlotToBaseY(col.minSlot) + 52;

                    const isIsolatedFlag = !canBeam && col.minDuration <= 0.55;
                    const is16thFlag = !canBeam && col.minDuration <= 0.28;

                    return (
                      <g key={`stem-${groupKey}-${ci}`} opacity={colFade}>
                        <line
                          x1={stemX}
                          y1={noteStartY}
                          x2={stemX}
                          y2={noteEndY}
                          stroke={palette.staffInk}
                          strokeWidth={2.4}
                          strokeLinecap="round"
                        />
                        {isIsolatedFlag && (
                          <path
                            d={
                              isUp
                                ? `M ${stemX} ${noteEndY} C ${stemX + 12} ${noteEndY + 8} ${stemX + 16} ${noteEndY + 20} ${stemX + 8} ${noteEndY + 30}`
                                : `M ${stemX} ${noteEndY} C ${stemX + 12} ${noteEndY - 8} ${stemX + 16} ${noteEndY - 20} ${stemX + 8} ${noteEndY - 30}`
                            }
                            fill="none"
                            stroke={palette.staffInk}
                            strokeWidth={3.2}
                            strokeLinecap="round"
                          />
                        )}
                        {is16thFlag && (
                          <path
                            d={
                              isUp
                                ? `M ${stemX} ${noteEndY + 10} C ${stemX + 12} ${noteEndY + 18} ${stemX + 16} ${noteEndY + 28} ${stemX + 8} ${noteEndY + 38}`
                                : `M ${stemX} ${noteEndY - 10} C ${stemX + 12} ${noteEndY - 18} ${stemX + 16} ${noteEndY - 28} ${stemX + 8} ${noteEndY - 38}`
                            }
                            fill="none"
                            stroke={palette.staffInk}
                            strokeWidth={3}
                            strokeLinecap="round"
                          />
                        )}
                      </g>
                    );
                  })}

                  {/* Primary 8th-Note Horizontal Beam */}
                  {canBeam && (
                    <line
                      x1={firstCol.x + stemOffsetX - 1}
                      y1={beamY}
                      x2={lastCol.x + stemOffsetX + 1}
                      y2={beamY}
                      stroke={palette.staffInk}
                      strokeWidth={6.5}
                      strokeLinecap="butt"
                    />
                  )}

                  {/* Secondary 16th-Note Beams */}
                  {canBeam &&
                    cols.map((col, ci) => {
                      if (col.minDuration > 0.28) return null;
                      const next = cols[ci + 1];
                      const prev = cols[ci - 1];
                      const beam2Y = isUp ? beamY + 10.5 : beamY - 10.5;
                      const sx = col.x + stemOffsetX;

                      if (next && next.minDuration <= 0.28 && next.globalBeat - col.globalBeat <= 0.3) {
                        return (
                          <line
                            key={`b16-${groupKey}-${ci}`}
                            x1={sx - 0.5}
                            y1={beam2Y}
                            x2={next.x + stemOffsetX + 0.5}
                            y2={beam2Y}
                            stroke={palette.staffInk}
                            strokeWidth={5.2}
                          />
                        );
                      }
                      // Partial 16th stub if not already connected from previous 16th
                      const connectedFromPrev =
                        prev && prev.minDuration <= 0.28 && col.globalBeat - prev.globalBeat <= 0.3;
                      if (!connectedFromPrev) {
                        const stubDir = next ? 1 : -1;
                        return (
                          <line
                            key={`b16s-${groupKey}-${ci}`}
                            x1={sx}
                            y1={beam2Y}
                            x2={sx + stubDir * 18}
                            y2={beam2Y}
                            stroke={palette.staffInk}
                            strokeWidth={5.2}
                          />
                        );
                      }
                      return null;
                    })}
                </g>
              );
            })}

            {/* Engraved Noteheads, Ledger Lines, and Hi-Hat / Articulation Markers */}
            {passedHits.map((hit) => {
              const meta = DRUM_PIECE_MAP[hit.piece];
              const motif = theme.pieceMotifs[meta.group];
              const beatDelta = hit.globalBeat - currentBeat;
              const x = columnX(beatDelta);
              const y = staffSlotToBaseY(meta.staffSlot);

              const edgeFade = smoothstep(LEFT_STAFF_EDGE, LEFT_STAFF_EDGE + 68, x);
              // Smooth pop-in right as the flying motif hits the playhead gate
              const morphIn = smoothstep(0.04, -0.04, beatDelta);
              const impactFlash = beatDelta <= 0 ? Math.exp(-Math.abs(beatDelta) * 8) : 0;
              const alpha = edgeFade * morphIn;

              const isOpenHiHat = hit.piece === 'hihat_open' || hit.articulation === 'open';
              const isClosedHiHat =
                hit.piece === 'hihat_closed' && hit.articulation === 'closed';
              const isAccent = hit.articulation === 'accent';
              const isGhost = hit.articulation === 'ghost';

              return (
                <g key={`note-${hit.id}`} opacity={alpha}>
                  {/* Ledger lines for Crash 1 (slot 10) & Crash 2 (slot 11) */}
                  {meta.staffSlot >= 10 && (
                    <line
                      x1={x - 19}
                      y1={staffSlotToBaseY(10)}
                      x2={x + 19}
                      y2={staffSlotToBaseY(10)}
                      stroke={palette.staffInk}
                      strokeWidth={2.2}
                    />
                  )}
                  {/* Ledger line below for low pedal notes if ever needed */}
                  {meta.staffSlot <= -2 && (
                    <line
                      x1={x - 19}
                      y1={staffSlotToBaseY(-2)}
                      x2={x + 19}
                      y2={staffSlotToBaseY(-2)}
                      stroke={palette.staffInk}
                      strokeWidth={2.2}
                    />
                  )}

                  {/* Notehead */}
                  <PercussionNotehead
                    x={x}
                    y={y}
                    shape={meta.notehead}
                    ink={palette.staffInk}
                    accentGlow={motif.glowColor}
                    impactFlash={impactFlash}
                    isGhost={isGhost}
                  />

                  {/* Open Hi-Hat 'o' indicator */}
                  {isOpenHiHat && (
                    <circle
                      cx={x}
                      cy={y - 23}
                      r={5.5}
                      fill="none"
                      stroke={palette.accentSecondary}
                      strokeWidth={2.2}
                    />
                  )}

                  {/* Closed Hi-Hat '+' indicator */}
                  {isClosedHiHat && (
                    <g stroke={hexToRgba(palette.staffInk, 0.72)} strokeWidth={1.8}>
                      <line x1={x - 4.5} y1={y - 22} x2={x + 4.5} y2={y - 22} />
                      <line x1={x} y1={y - 26.5} x2={x} y2={y - 17.5} />
                    </g>
                  )}

                  {/* Accent '>' chevron */}
                  {isAccent && !isOpenHiHat && (
                    <path
                      d={
                        meta.stemDirection === 'up'
                          ? `M ${x - 7} ${y - 26} L ${x + 7} ${y - 21} L ${x - 7} ${y - 16}`
                          : `M ${x - 7} ${y + 20} L ${x + 7} ${y + 25} L ${x - 7} ${y + 30}`
                      }
                      fill="none"
                      stroke={palette.accentPrimary}
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                </g>
              );
            })}
          </g>

          {/* ================================================================
              4. PLAYHEAD ("HIT GATE") LUMINOUS VERTICAL ENERGY SLIT (x = 50%)
             ================================================================ */}
          <g>
            {/* Ethereal soft radial aura (zero hard box edge) */}
            <ellipse
              cx={PLAYHEAD_X}
              cy={STAFF_CENTER_Y}
              rx={46 + camera.playheadPulse * 28}
              ry={staffPanelHeight * 0.68 + camera.playheadPulse * 28}
              fill="url(#playhead-aura-grad)"
              opacity={0.58 + camera.playheadPulse * 0.42}
            />
            {/* Crisp core energy slit */}
            <rect
              x={PLAYHEAD_X - (2.4 + camera.playheadPulse * 1.8)}
              y={staffPanelTop - 52}
              width={(2.4 + camera.playheadPulse * 1.8) * 2}
              height={staffPanelHeight + 104}
              rx={3}
              fill="url(#playhead-beam-grad)"
            />
            {/* Top & Bottom Hit-Gate Diamond Anchors */}
            <polygon
              points={`${PLAYHEAD_X},${staffPanelTop - 15} ${PLAYHEAD_X + 9},${staffPanelTop} ${PLAYHEAD_X},${staffPanelTop + 15} ${PLAYHEAD_X - 9},${staffPanelTop}`}
              fill="#FFFFFF"
              stroke={palette.playheadLaser}
              strokeWidth={2}
            />
            <polygon
              points={`${PLAYHEAD_X},${staffPanelTop + staffPanelHeight - 15} ${PLAYHEAD_X + 9},${staffPanelTop + staffPanelHeight} ${PLAYHEAD_X},${staffPanelTop + staffPanelHeight + 15} ${PLAYHEAD_X - 9},${staffPanelTop + staffPanelHeight}`}
              fill="#FFFFFF"
              stroke={palette.playheadLaser}
              strokeWidth={2}
            />
          </g>

          {/* ================================================================
              5. UPCOMING FLYING BESPOKE DRUM MOTIFS + COMET TRAILS (RIGHT)
             ================================================================ */}
          <g>
            {upcomingHits.map((hit) => {
              const meta = DRUM_PIECE_MAP[hit.piece];
              const motif = theme.pieceMotifs[meta.group];
              const beatDelta = hit.globalBeat - currentBeat;
              if (beatDelta > lookAhead + 0.5) return null;

              const x = columnX(Math.max(0, beatDelta));
              const y = getSlotScreenY(
                x,
                meta.staffSlot,
                timeSec,
                rails,
                sectionEnergy,
                camera.kickEnergy
              );

              // Right-edge entry fade + playhead morph-out flare
              const entryFade = smoothstep(RIGHT_RAIL_EDGE + 40, RIGHT_RAIL_EDGE - 140, x);
              const morphProgress = clamp(1 - beatDelta / 0.14, 0, 1); // 0 while flying, -> 1 at hit gate
              const postFade = beatDelta < 0 ? clamp(1 + beatDelta / 0.1, 0, 1) : 1;
              const alpha = entryFade * postFade;
              if (alpha <= 0.01) return null;

              const baseSize =
                (meta.group === 'crash'
                  ? 44
                  : meta.group === 'kick'
                    ? 40
                    : meta.group === 'snare'
                      ? 38
                      : meta.group === 'toms'
                        ? 35
                        : 30) *
                (0.76 + hit.velocity * 0.34);

              const morphScale = 1 + morphProgress * 0.45;
              const renderSize = baseSize * morphScale;
              const svgScale = renderSize / 64;
              const rotationDeg = timeSec * (motif.rotationSpeed || 0) + hit.globalBeat * 25;

              const tailLength = clamp(
                (62 + hit.velocity * 78) * (1 - morphProgress * 0.75),
                12,
                165
              );
              const tailPath =
                beatDelta > 0.02
                  ? buildCometTailPath(
                      x,
                      tailLength,
                      meta.staffSlot,
                      timeSec,
                      rails,
                      sectionEnergy,
                      camera.kickEnergy
                    )
                  : '';

              return (
                <g key={`fly-${hit.id}`} opacity={alpha}>
                  {/* Glowing Motion Comet Trail curving along exact rail wave */}
                  {tailPath && (
                    <>
                      <path
                        d={tailPath}
                        fill="none"
                        stroke={motif.glowColor}
                        strokeWidth={renderSize * 0.44}
                        strokeLinecap="round"
                        opacity={0.24}
                      />
                      <path
                        d={tailPath}
                        fill="none"
                        stroke={motif.primaryColor}
                        strokeWidth={renderSize * 0.18}
                        strokeLinecap="round"
                        opacity={0.68}
                      />
                    </>
                  )}

                  {/* Bespoke Theme Per-Drum SVG Motif (0 0 64 64 viewBox) */}
                  <g
                    transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${rotationDeg.toFixed(1)}) scale(${svgScale.toFixed(3)}) translate(-32, -32)`}
                  >
                    {/* Radiant Back-Halo */}
                    <circle
                      cx={32}
                      cy={32}
                      r={30}
                      fill={hexToRgba(motif.glowColor, 0.32 + morphProgress * 0.42)}
                    />
                    {/* Glow Stroke Pass */}
                    <path
                      d={motif.flyingSvgPath}
                      fill={motif.primaryColor}
                      stroke={motif.glowColor}
                      strokeWidth={5.5}
                      strokeLinejoin="round"
                      opacity={0.85}
                    />
                    {/* Crisp Hot Core Pass */}
                    <path
                      d={motif.flyingSvgPath}
                      fill={morphProgress > 0.45 ? '#FFFFFF' : motif.primaryColor}
                      stroke="#FFFFFF"
                      strokeWidth={2.2}
                      strokeLinejoin="round"
                    />
                    {/* Optional Secondary Accent Path */}
                    {motif.accentSvgPath && (
                      <path
                        d={motif.accentSvgPath}
                        fill={motif.glowColor}
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                        opacity={0.92}
                      />
                    )}
                  </g>

                  {/* Morph-Point Energy Flash right at the Playhead */}
                  {morphProgress > 0.1 && (
                    <circle
                      cx={PLAYHEAD_X}
                      cy={staffSlotToBaseY(meta.staffSlot)}
                      r={renderSize * (0.42 + morphProgress * 0.35)}
                      fill={hexToRgba('#FFFFFF', morphProgress * postFade * 0.65)}
                    />
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>
    </AbsoluteFill>
  );
};
