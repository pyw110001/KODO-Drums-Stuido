import React, { useMemo } from 'react';
import { AbsoluteFill } from 'remotion';
import {
  countPlayedHits,
  findFirstHitIndexAtOrAfter,
  getBeatsPerMeasure,
  getResolvedRhythmTheme,
  type DrumPiece,
  type DrumScoreJSON,
  type SectionMarker,
  type ThemePackageJSON,
  type TimedDrumHit,
} from '@kodo/shared';
import { clamp, hexToRgba } from '../utils/deterministic';
import { renderTiming } from '../utils/renderTiming';

export interface AnimeHudProps {
  sceneTitle?: string;
  score: DrumScoreJSON;
  theme: ThemePackageJSON;
  timeSec: number;
  currentBeat: number;
  currentMeasure: number;
  currentSection?: SectionMarker;
  sectionEnergy: number;
  /** The standalone player already supplies its own lower transport. */
  headerOnly?: boolean;
  /** Optional precomputed timed hits to avoid recomputation when passed by caller */
  timedHits?: TimedDrumHit[];
}

const SPECTRUM_BAR_COUNT = 24;

/** Maps each drum piece to a deterministic spectral band center (0..23) and bandwidth. */
const PIECE_SPECTRUM_BAND: Record<DrumPiece, { center: number; spread: number; decay: number }> = {
  kick: { center: 3.5, spread: 3.0, decay: 9.2 },
  tom_floor: { center: 7.2, spread: 2.8, decay: 8.4 },
  tom_mid: { center: 10.4, spread: 2.5, decay: 9.0 },
  tom_high: { center: 12.6, spread: 2.4, decay: 9.6 },
  snare: { center: 14.2, spread: 3.4, decay: 10.5 },
  hihat_pedal: { center: 16.5, spread: 2.0, decay: 11.5 },
  hihat_closed: { center: 18.2, spread: 2.3, decay: 12.0 },
  hihat_open: { center: 19.4, spread: 2.9, decay: 6.4 },
  ride: { center: 20.0, spread: 2.6, decay: 6.8 },
  ride_bell: { center: 21.2, spread: 2.2, decay: 7.4 },
  crash_1: { center: 19.6, spread: 4.4, decay: 4.8 },
  crash_2: { center: 21.0, spread: 4.2, decay: 4.8 },
};

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Computes 24 deterministic micro audio-energy spectrum bar amplitudes in [0, 1]
 * strictly from nearby score hits around `timeSec` (zero Math.random(), 100% frame-reproducible).
 */
function computeDeterministicSpectrum(
  hits: TimedDrumHit[],
  timeSec: number,
  beatPulse: number,
  sectionEnergy: number
): number[] {
  const bars = new Array<number>(SPECTRUM_BAR_COUNT).fill(0);

  // Subtle deterministic harmonic base shaped like a delicate tapered wave
  const energyFloor = 0.05 + clamp(sectionEnergy, 0.2, 1.0) * 0.055;
  for (let i = 0; i < SPECTRUM_BAR_COUNT; i++) {
    const u = (i + 0.5) / SPECTRUM_BAR_COUNT;
    const edgeTaper = Math.sin(u * Math.PI);
    const wave =
      0.5 +
      0.5 * Math.sin(i * 0.82 + timeSec * 4.2) * Math.cos(i * 0.37 - timeSec * 2.6);
    bars[i] = edgeTaper * (energyFloor + wave * 0.065 + beatPulse * 0.085);
  }

  // Accumulate nearby drum hit energy with crisp attack and natural exponential decay
  const windowBack = 0.42;
  const windowAhead = 0.035;
  const first = findFirstHitIndexAtOrAfter(hits, timeSec - windowBack - 1e-7);
  for (let h = first; h < hits.length; h++) {
    const hit = hits[h];
    const dt = timeSec - hit.timeSec;
    if (dt < -windowAhead) {
      // Sorted by timeSec: once past lookahead, no later hits can contribute
      break;
    }
    if (dt > windowBack) {
      continue;
    }

    const band = PIECE_SPECTRUM_BAND[hit.piece] ?? PIECE_SPECTRUM_BAND.snare;
    const envelope =
      dt < 0
        ? clamp(1 + dt / windowAhead, 0, 1) * 0.55
        : Math.exp(-dt * band.decay);
    const vel = clamp(hit.velocity || 0.8, 0.25, 1.0);
    const accentBoost = hit.articulation === 'accent' ? 1.18 : 1.0;
    const contribution = envelope * vel * accentBoost * 0.78;

    const invTwoSigmaSq = 1 / (2 * band.spread * band.spread);
    for (let i = 0; i < SPECTRUM_BAR_COUNT; i++) {
      const dist = i - band.center;
      const g = Math.exp(-dist * dist * invTwoSigmaSq);
      if (g > 0.02) {
        bars[i] += contribution * g;
      }
    }
  }

  // Softly compress peaks and taper extreme outer edges for airy anime typography polish
  for (let i = 0; i < SPECTRUM_BAR_COUNT; i++) {
    const u = (i + 0.5) / SPECTRUM_BAR_COUNT;
    const silhouette = 0.28 + 0.72 * Math.pow(Math.sin(u * Math.PI), 0.55);
    const compressed = 1 - Math.exp(-bars[i] * 1.45);
    bars[i] = clamp(compressed * silhouette, 0.05, 1.0);
  }

  return bars;
}

export const AnimeHud: React.FC<AnimeHudProps> = ({
  sceneTitle,
  score,
  theme,
  timeSec,
  currentBeat,
  currentMeasure,
  currentSection,
  sectionEnergy,
  timedHits,
  headerOnly = false,
}) => {
  const rhythmTheme = useMemo(() => getResolvedRhythmTheme(theme), [theme]);
  const timing = renderTiming(score);
  const resolvedTimedHits = timedHits ?? timing.hits;

  const beatsPerMeasure = getBeatsPerMeasure(score);
  const totalDuration = timing.duration;
  const progressRatio = clamp(timeSec / Math.max(1, totalDuration), 0, 1);

  // Deterministic quarter-note beat pulse
  const beatFraction = ((currentBeat % 1) + 1) % 1;
  const beatPulse = Math.exp(-beatFraction * 7.2);
  const [timeSigTop, timeSigBottom] = score.meta.timeSignature;
  const clampedMeasure = clamp(currentMeasure, 1, score.meta.totalMeasures);

  // Real played note count up to `timeSec` + deterministic last-hit pulse (ZERO fake scores!)
  const playedNoteCount = countPlayedHits(resolvedTimedHits, timeSec);
  const lastHitAgeSec = playedNoteCount ? timeSec - resolvedTimedHits[playedNoteCount - 1].timeSec : 99;
  const hitPulse = lastHitAgeSec < 0.35 ? Math.exp(-lastHitAgeSec * 12.5) : 0;

  // Mood multiplier from active RhythmVisualPreset (subtle, airy, never noisy)
  const presetPulseScale =
    rhythmTheme.preset === 'CLEAN'
      ? 0.65
      : rhythmTheme.preset === 'ENERGETIC'
        ? 1.28
        : 1.0;

  const counterScale =
    1 + (hitPulse * 0.052 + beatPulse * 0.022) * presetPulseScale;

  // Deterministic section entrance slide/fade over first 0.36s of each section
  let sectionEnterT = 1;
  if (currentSection) {
    const secStartBeat = (currentSection.startMeasure - 1) * beatsPerMeasure;
    const secStartSec = timing.clock.toTime(secStartBeat);
    const dtSection = Math.max(0, timeSec - secStartSec);
    const raw = clamp(dtSection / 0.36, 0, 1);
    sectionEnterT = 1 - Math.pow(1 - raw, 3);
  }

  // Deterministic 24-bar bottom-right micro audio-energy spectrum
  const spectrumBars = headerOnly ? [] : computeDeterministicSpectrum(
    resolvedTimedHits,
    timeSec,
    beatPulse,
    sectionEnergy
  );

  // Warm golden-hour sport-anime palette harmonized with RhythmTheme
  const warmWhite = rhythmTheme.primaryColor || '#FFF0CE';
  const champagneGold = rhythmTheme.accentColor || '#E9BA73';
  const warmHalo = rhythmTheme.haloColor || '#FFAD55';
  const ryu = theme.scene3d?.sceneId === 'ryu_shrine';
  const eclipse = theme.scene3d?.sceneId === 'berserk_eclipse';
  const sunset = theme.scene3d?.sceneId === 'champloo_sunset';
  const konoha = theme.scene3d?.sceneId === 'konoha_village';
  const lion = theme.scene3d?.sceneId === 'lion_charge';
  const zanarkand = theme.scene3d?.sceneId === 'zanarkand';
  const ipSubtitle = (sceneTitle || score.meta.animeOrGame || theme.sourceIp || '').trim();

  const sansSportStack =
    '"Noto Sans SC", "Hiragino Sans", "Microsoft YaHei", "Syne", sans-serif';
  const serifNumeralStack =
    '"Georgia", "Times New Roman", "Noto Serif SC", "Songti SC", serif';
  const monoTimeStack = '"JetBrains Mono", "Consolas", monospace';

  // The left corner is clear above the pilot in all five calibrated views.
  if (theme.scene3d?.sceneId === 'zoe2_cockpit') {
    return <div style={{position:'absolute',top:31,left:48,pointerEvents:'none',
      fontFamily:sansSportStack,color:'#30180b'}}>
      <div style={{font:'bold 16px Consolas,monospace',letterSpacing:4}}>
        {ipSubtitle.toUpperCase()}
      </div>
      <div style={{font:'italic 800 38px/1.2 "Segoe UI",sans-serif',letterSpacing:-1,margin:'1px 0 5px'}}>
        {score.meta.title}
      </div>
      <div style={{background:'#391f0e45',height:2}}>
        <div style={{background:'#30180b',height:'100%',width:(progressRatio*100)+'%'}}/>
      </div>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',
        paddingTop:5,fontSize:17,fontWeight:700}}>
        {currentSection?.label}
        <span style={{fontFamily:monoTimeStack}}>{score.meta.bpm} BPM</span>
        <span style={{fontFamily:monoTimeStack}}>{clampedMeasure} / {score.meta.totalMeasures}</span>
      </div>
    </div>;
  }

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        fontFamily: sansSportStack,
        color: '#FFFDF8',
      }}
    >
      {/* ================================================================
          TOP-LEFT: TAPERED WARM-DARK TRANSLUCENT RIBBON & TERRACOTTA PILL
         ================================================================ */}
      <div
        style={{
          position: 'absolute',
          // Leave the entire animated corona visible across all five views.
          top: eclipse ? 44 : 26,
          left: eclipse ? '17.5%' : 38,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          gap: 8,
        }}
      >
        {/* Tapered Horizontal Warm-Dark Translucent Ribbon */}
        <div
          style={{
            position: 'relative',
            display: 'inline-flex',
            alignItems: 'baseline',
            gap: 11,
            padding: '10px 68px 10px 22px',
            background: zanarkand
              ? 'linear-gradient(90deg, rgba(5,23,43,.9), rgba(5,22,50,.66) calc(100% - 85px), transparent)'
              : lion
              ? 'linear-gradient(90deg, rgba(10,21,69,.95), rgba(12,25,71,.8) calc(100% - 62px), transparent)'
              : konoha
              ? 'linear-gradient(90deg, rgba(8,32,44,.88), rgba(8,32,44,.7) calc(100% - 62px), transparent)'
              : ryu
              ? 'linear-gradient(90deg, rgba(10,16,40,0.88) 0%, rgba(13,20,45,0.61) 68%, transparent 100%)'
              : sunset
                ? 'linear-gradient(90deg, rgba(23,11,5,.78), rgba(23,11,5,.71) calc(100% - 62px), transparent)'
                : 'linear-gradient(90deg, rgba(22,14,10,0.62) 0%, rgba(22,14,10,0.34) 68%, transparent 100%)',
            clipPath: 'polygon(10px 0%, 100% 0%, calc(100% - 10px) 100%, 0% 100%)',
          }}
        >
          {/* Top hairline champagne highlight */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 10,
              right: 0,
              height: 1,
              background: `linear-gradient(90deg, ${hexToRgba(warmWhite, 0.56)} 0%, ${hexToRgba(champagneGold, 0.28)} 56%, transparent 100%)`,
            }}
          />
          {/* Bottom hairline champagne highlight */}
          <div
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 10,
              height: 1,
              background: `linear-gradient(90deg, ${hexToRgba(champagneGold, 0.44)} 0%, ${hexToRgba(warmWhite, 0.22)} 52%, transparent 100%)`,
            }}
          />

          {/* Musical Note Glyph ♪ */}
          <span
            style={{
              fontSize: 27,
              fontWeight: 700,
              lineHeight: 1,
              color: warmWhite,
              textShadow: `0 2px 10px rgba(20,10,4,0.75), 0 0 12px ${hexToRgba(warmHalo, 0.42)}`,
              transform: 'translateY(1px)',
            }}
          >
            ♪
          </span>

          {/* Bold-Italic Song Title */}
          <span
            style={{
              fontSize: 28,
              fontFamily: konoha ? '"Segoe UI", Arial, sans-serif' : undefined,
              fontWeight: 800,
              fontStyle: 'italic',
              letterSpacing: '0.03em',
              lineHeight: 1.08,
              color: '#FFFDF7',
              textShadow: `0 2px 14px rgba(18,10,5,0.78), 0 0 16px ${hexToRgba(warmHalo, 0.24)}`,
              whiteSpace: 'nowrap',
            }}
          >
            {score.meta.title}
          </span>

          {/* Muted Warm-Gold IP Subtitle */}
          {ipSubtitle && (
            <span
              style={{
                fontSize: 15,
                fontWeight: 600,
                fontStyle: 'italic',
                letterSpacing: '0.08em',
                color: konoha ? '#FFE6A5' : sunset ? '#FFDA91' : hexToRgba(champagneGold, 0.9),
                textShadow: '0 2px 10px rgba(18,10,5,0.78)',
                whiteSpace: 'nowrap',
              }}
            >
              / {ipSubtitle}
            </span>
          )}
        </div>

        {/* Slim Sporty Angled Warm-Terracotta Pill: Real BPM · TimeSig + Section */}
        <div
          style={{
            marginLeft: 6,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            padding: '5px 18px 5px 14px',
            background: zanarkand
              ? 'linear-gradient(104deg, #10385B, rgba(12,97,118,.92) 80%, rgba(17,97,121,.81))'
              : lion
              ? 'linear-gradient(104deg, #142C7D, #224EB0)'
              : konoha
              ? 'linear-gradient(104deg, #A6370F, #E96B19)'
              : ryu
              ? 'linear-gradient(104deg, #97182C 0%, #D53036 52%, #F45D3B 100%)'
              : eclipse
                ? 'linear-gradient(104deg, #72111A 0%, #AF3022 58%, #CD5830 100%)'
                : 'linear-gradient(104deg, #B84C21 0%, #C85A2B 52%, #D96E39 100%)',
            transform: `skewX(-14deg) translate3d(${((1 - sectionEnterT) * -14).toFixed(1)}px, 0, 0)`,
            borderTop: `1px solid ${hexToRgba(warmWhite, 0.34)}`,
            borderBottom: '1px solid rgba(72,22,8,0.45)',
            boxShadow:
              '0 4px 16px rgba(48,16,6,0.44), inset 0 1px 0 rgba(255,240,206,0.22)',
            opacity: 0.72 + sectionEnterT * 0.28,
          }}
        >
          {/* Live beat micro-spark */}
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              backgroundColor: warmWhite,
              transform: `skewX(14deg) scale(${(0.85 + beatPulse * 0.45).toFixed(3)})`,
              boxShadow: `0 0 ${(4 + beatPulse * 10).toFixed(1)}px ${warmWhite}`,
            }}
          />

          <span
            style={{
              transform: 'skewX(14deg)',
              display: 'inline-flex',
              alignItems: 'baseline',
              gap: 9,
              fontSize: 13.5,
              fontWeight: 800,
              fontStyle: 'italic',
              letterSpacing: '0.07em',
              color: '#FFF9F0',
              fontVariantNumeric: 'tabular-nums',
              textShadow: '0 1px 6px rgba(42,14,5,0.55)',
              whiteSpace: 'nowrap',
            }}
          >
            <span>
              {Math.round(score.meta.bpm)} BPM · {timeSigTop}/{timeSigBottom}
            </span>
            {currentSection && (
              <>
                <span style={{ opacity: 0.52, fontWeight: 500 }}>|</span>
                <span style={{ color: '#FFF0CE', fontWeight: 700 }}>
                  {currentSection.label}
                </span>
              </>
            )}
          </span>
        </div>
      </div>

      {/* ================================================================
          TOP-RIGHT: BORDERLESS SPORTY ITALIC MEASURE + LIVE PLAYED NOTES
         ================================================================ */}
      {/* Soft borderless radial warm-dark scrim for contrast over bright windows / banners */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          width: 420,
          height: 200,
          background: headerOnly
            ? 'radial-gradient(ellipse 83% 76% at 73% 28%, rgba(20,10,5,.65), rgba(20,10,5,.44) 43%, transparent 86%)'
            : 'radial-gradient(ellipse 84% 78% at 76% 32%, rgba(18,11,6,0.56) 0%, rgba(18,11,6,0.34) 46%, rgba(18,11,6,0.12) 68%, transparent 88%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 22,
          right: 46,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 2,
        }}
      >
        {/* Uppercase Measure & Notes Meta Label */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 13.5,
            fontWeight: 700,
            fontStyle: 'italic',
            letterSpacing: '0.16em',
            textTransform: 'uppercase',
            color: '#FFF7E4',
            textShadow:
              '0 1px 3px rgba(14,7,3,0.95), 0 2px 12px rgba(18,9,4,0.88), 0 0 14px rgba(233,186,115,0.38)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span>
            MEASURE {String(clampedMeasure).padStart(2, '0')}/
            {String(score.meta.totalMeasures).padStart(2, '0')}
          </span>
          <span style={{ color: hexToRgba(champagneGold, 0.85) }}>·</span>
          <span style={{ color: '#F5CE86' }}>NOTES</span>
        </div>

        {/* Large Borderless Italic Gold-to-Warm-White Numeral (Real Live Hit Count) */}
        <div
          style={{
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            transform: `scale(${counterScale.toFixed(4)})`,
            transformOrigin: '85% 50%',
            filter: `drop-shadow(0 2px 4px rgba(16,8,3,0.92)) drop-shadow(0 4px 12px rgba(20,10,4,0.82)) drop-shadow(0 0 ${(14 + hitPulse * 14).toFixed(1)}px ${hexToRgba(warmHalo, 0.48 + hitPulse * 0.25)})`,
          }}
        >
          <span
            style={{
              fontFamily: serifNumeralStack,
              fontSize: 64,
              fontWeight: 800,
              fontStyle: 'italic',
              lineHeight: 0.92,
              letterSpacing: '-0.02em',
              fontVariantNumeric: 'tabular-nums',
              paddingRight: 8,
              backgroundImage: `linear-gradient(180deg, #FFFDF7 0%, ${warmWhite} 46%, ${champagneGold} 100%)`,
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}
          >
            {playedNoteCount}
          </span>

          {/* Elegant Curved Golden Swoosh Underline matching reference */}
          <svg
            width="172"
            height="28"
            viewBox="0 0 172 28"
            fill="none"
            style={{
              marginTop: -5,
              marginRight: -6,
              overflow: 'visible',
            }}
          >
            <defs>
              <linearGradient
                id="kodoSwooshMain"
                x1="8"
                y1="24"
                x2="168"
                y2="4"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor={warmHalo} stopOpacity="0" />
                <stop offset="28%" stopColor={champagneGold} stopOpacity="0.92" />
                <stop offset="68%" stopColor={warmWhite} stopOpacity="0.98" />
                <stop offset="100%" stopColor={champagneGold} stopOpacity="0" />
              </linearGradient>
              <linearGradient
                id="kodoSwooshSub"
                x1="28"
                y1="26"
                x2="156"
                y2="10"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor={warmHalo} stopOpacity="0" />
                <stop offset="48%" stopColor={champagneGold} stopOpacity="0.58" />
                <stop offset="100%" stopColor={warmWhite} stopOpacity="0" />
              </linearGradient>
            </defs>
            {/* Tapered painterly crescent brush swoosh */}
            <path
              d="M 6 24 C 46 8, 108 11, 168 3 C 118 16, 56 14, 16 25 Z"
              fill="url(#kodoSwooshMain)"
              opacity={(0.86 + hitPulse * 0.14).toFixed(3)}
            />
            {/* Delicate secondary golden wisp */}
            <path
              d="M 28 24.5 C 68 15, 118 17, 158 10"
              stroke="url(#kodoSwooshSub)"
              strokeWidth="1.25"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>

      {/* ================================================================
          BOTTOM MARGIN: TIMECODE, 24-BAR MICRO SPECTRUM & ULTRA-THIN BAR
         ================================================================ */}
      {!headerOnly && <div
        style={{
          position: 'absolute',
          left: 38,
          right: 38,
          bottom: 20,
          display: 'flex',
          flexDirection: 'column',
          gap: 7,
        }}
      >
        {/* Row above progress bar: Timecode (left) & Deterministic 24-bar Spectrum (right) */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
          }}
        >
          {/* Crisp Warm-White Monospace Timecode */}
          <div
            style={{
              fontFamily: monoTimeStack,
              fontVariantNumeric: 'tabular-nums',
              fontSize: 14,
              fontWeight: 600,
              letterSpacing: '0.06em',
              color: '#FFF9EC',
              textShadow: '0 1px 8px rgba(18,10,4,0.86)',
              lineHeight: 1,
            }}
          >
            <span>{formatTimecode(timeSec)}</span>
            <span style={{ color: 'rgba(255,240,206,0.58)', margin: '0 6px' }}>/</span>
            <span style={{ color: 'rgba(255,244,222,0.82)' }}>
              {formatTimecode(totalDuration)}
            </span>
          </div>

          {/* 24-Bar Deterministic Micro Audio-Energy Spectrum */}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              gap: 3.5,
              height: 24,
              paddingBottom: 1,
            }}
          >
            {spectrumBars.map((amp, idx) => {
              const barHeight = Math.max(2, amp * 23);
              const barOpacity = 0.42 + amp * 0.56;
              return (
                <span
                  key={idx}
                  style={{
                    width: 2.5,
                    height: `${barHeight.toFixed(2)}px`,
                    borderRadius: 2,
                    background: `linear-gradient(180deg, ${warmWhite} 0%, ${champagneGold} 65%, ${hexToRgba(warmHalo, 0.45)} 100%)`,
                    opacity: Number(barOpacity.toFixed(3)),
                    boxShadow:
                      amp > 0.42
                        ? `0 0 ${(4 + amp * 6).toFixed(1)}px ${hexToRgba(warmHalo, 0.55)}`
                        : 'none',
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* Ultra-Thin (2.5px) Warm Champagne-Gold Progress Bar + Glowing Pearl Head */}
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: 2.5,
            borderRadius: 99,
            backgroundColor: 'rgba(255,240,206,0.22)',
            boxShadow: '0 1px 6px rgba(18,10,4,0.45)',
            overflow: 'visible',
          }}
        >
          {/* Active Champagne-Gold Fill */}
          <div
            style={{
              width: `${(progressRatio * 100).toFixed(3)}%`,
              height: '100%',
              borderRadius: 99,
              background: `linear-gradient(90deg, ${hexToRgba(champagneGold, 0.65)} 0%, ${champagneGold} 58%, ${warmWhite} 100%)`,
              boxShadow: `0 0 10px ${hexToRgba(warmHalo, 0.55)}`,
            }}
          />

          {/* Delicate Glowing Warm-White Pearl Head */}
          <div
            style={{
              position: 'absolute',
              left: `${(progressRatio * 100).toFixed(3)}%`,
              top: '50%',
              width: 8,
              height: 8,
              borderRadius: '50%',
              backgroundColor: '#FFFDF8',
              transform: 'translate(-50%, -50%)',
              boxShadow: `0 0 8px 2px ${hexToRgba(warmWhite, 0.92)}, 0 0 16px 4px ${hexToRgba(warmHalo, 0.58)}`,
            }}
          />
        </div>
      </div>}
    </AbsoluteFill>
  );
};
