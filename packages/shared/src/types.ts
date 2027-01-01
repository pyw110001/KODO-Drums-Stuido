import type { AnimeRenderMode, AnimeStyleConfig } from './presets/animeStyle.js';

export type { AnimeRenderMode, AnimeStyleConfig };

export type DrumPiece =
  | 'kick'
  | 'snare'
  | 'hihat_closed'
  | 'hihat_open'
  | 'hihat_pedal'
  | 'tom_high'
  | 'tom_mid'
  | 'tom_floor'
  | 'crash_1'
  | 'crash_2'
  | 'ride'
  | 'ride_bell';

export type DrumMotifGroup = 'kick' | 'snare' | 'hihat' | 'crash' | 'ride' | 'toms';

export type NoteheadShape = 'filled' | 'x' | 'circle-x' | 'diamond';

export interface DrumPieceMeta {
  id: DrumPiece;
  label: string;
  labelZh: string;
  shortLabel: string;
  group: DrumMotifGroup;
  /**
   * Staff vertical slot relative to the 5-line percussion staff.
   * 0 = bottom line (E4), 2 = 2nd line (G4), 4 = middle line (B4), 6 = 4th line (D5), 8 = top line (F5).
   * Spaces are odd numbers: 1 = bottom space (Kick F4), 5 = 3rd space (Snare C5), 9 = above top line (Hi-Hat G5), 10 = ledger line above (Crash A5).
   */
  staffSlot: number;
  notehead: NoteheadShape;
  stemDirection: 'up' | 'down';
  midiNote: number;
  defaultColor: string;
}

export const DRUM_PIECES: DrumPieceMeta[] = [
  { id: 'crash_2', label: 'Crash 2', labelZh: '右吊镲', shortLabel: 'CR2', group: 'crash', staffSlot: 11, notehead: 'circle-x', stemDirection: 'up', midiNote: 57, defaultColor: '#FF5E3A' },
  { id: 'crash_1', label: 'Crash 1', labelZh: '左吊镲', shortLabel: 'CR1', group: 'crash', staffSlot: 10, notehead: 'circle-x', stemDirection: 'up', midiNote: 49, defaultColor: '#FF7A18' },
  { id: 'hihat_open', label: 'Open Hi-Hat', labelZh: '开踩镲', shortLabel: 'O-HH', group: 'hihat', staffSlot: 9, notehead: 'x', stemDirection: 'up', midiNote: 46, defaultColor: '#FFD166' },
  { id: 'hihat_closed', label: 'Closed Hi-Hat', labelZh: '闭踩镲', shortLabel: 'HH', group: 'hihat', staffSlot: 9, notehead: 'x', stemDirection: 'up', midiNote: 42, defaultColor: '#FDE68A' },
  { id: 'ride_bell', label: 'Ride Bell', labelZh: '叮叮镲帽', shortLabel: 'R-BL', group: 'ride', staffSlot: 8, notehead: 'diamond', stemDirection: 'up', midiNote: 53, defaultColor: '#38BDF8' },
  { id: 'ride', label: 'Ride', labelZh: '叮叮镲', shortLabel: 'RD', group: 'ride', staffSlot: 8, notehead: 'x', stemDirection: 'up', midiNote: 51, defaultColor: '#7DD3FC' },
  { id: 'tom_high', label: 'High Tom', labelZh: '高音通鼓', shortLabel: 'HT', group: 'toms', staffSlot: 7, notehead: 'filled', stemDirection: 'down', midiNote: 48, defaultColor: '#A78BFA' },
  { id: 'tom_mid', label: 'Mid Tom', labelZh: '中音通鼓', shortLabel: 'MT', group: 'toms', staffSlot: 6, notehead: 'filled', stemDirection: 'down', midiNote: 45, defaultColor: '#C084FC' },
  { id: 'snare', label: 'Snare', labelZh: '军鼓', shortLabel: 'SD', group: 'snare', staffSlot: 5, notehead: 'filled', stemDirection: 'down', midiNote: 38, defaultColor: '#F4F4F6' },
  { id: 'tom_floor', label: 'Floor Tom', labelZh: '落地通鼓', shortLabel: 'FT', group: 'toms', staffSlot: 3, notehead: 'filled', stemDirection: 'down', midiNote: 43, defaultColor: '#E879F9' },
  { id: 'kick', label: 'Kick', labelZh: '底鼓', shortLabel: 'BD', group: 'kick', staffSlot: 1, notehead: 'filled', stemDirection: 'down', midiNote: 36, defaultColor: '#FF4D29' },
  { id: 'hihat_pedal', label: 'Pedal Hi-Hat', labelZh: '踩镲踏板', shortLabel: 'P-HH', group: 'hihat', staffSlot: -1, notehead: 'x', stemDirection: 'down', midiNote: 44, defaultColor: '#FBBF24' },
];

export const DRUM_PIECE_MAP: Record<DrumPiece, DrumPieceMeta> = Object.fromEntries(
  DRUM_PIECES.map((p) => [p.id, p])
) as Record<DrumPiece, DrumPieceMeta>;

export const MIDI_TO_DRUM_PIECE: Record<number, DrumPiece> = {
  35: 'kick',
  36: 'kick',
  37: 'snare',
  38: 'snare',
  39: 'snare',
  40: 'snare',
  41: 'tom_floor',
  42: 'hihat_closed',
  43: 'tom_floor',
  44: 'hihat_pedal',
  45: 'tom_mid',
  46: 'hihat_open',
  47: 'tom_mid',
  48: 'tom_high',
  49: 'crash_1',
  50: 'tom_high',
  51: 'ride',
  52: 'crash_2',
  53: 'ride_bell',
  55: 'crash_1',
  57: 'crash_2',
  59: 'ride',
};

export interface WarpMarker {
  id: string;
  measure: number; // 1-based
  beat: number; // 1-based
  audioTimeSec: number;
}

export interface SectionMarker {
  id: string;
  label: string;
  startMeasure: number; // 1-based inclusive
  endMeasure: number; // 1-based inclusive
  energy: number; // 0.0 ~ 1.0
  moodTag?: 'calm_build' | 'groove' | 'explosive_chorus' | 'drum_solo' | 'outro';
}

export interface DrumHit {
  id: string;
  measure: number; // 1-based
  beat: number; // 1-based, supports fractional beats (e.g. 1.0, 1.25, 1.5, 1.75)
  piece: DrumPiece;
  velocity: number; // 0.0 ~ 1.0
  articulation?: 'normal' | 'accent' | 'ghost' | 'flam' | 'choke' | 'open' | 'closed';
  durationBeats?: number;
}

export interface DrumScoreJSON {
  version: '1.0';
  meta: {
    title: string;
    artist: string;
    animeOrGame: string;
    bpm: number;
    timeSignature: [number, number];
    totalMeasures: number;
  };
  audio: {
    originalAudioUrl?: string;
    originalAudioPath?: string;
    /** Optional complete recording length, including any live intro and applause. */
    durationSec?: number;
    /** Loop on the final barline and follow the click mix until a recording is attached. */
    metronomeExercise?: boolean;
    startOffsetSec: number;
    warpMarkers: WarpMarker[];
    mix: {
      originalGain: number;
      synthDrumGain: number;
      clickGain: number;
    };
  };
  sections: SectionMarker[];
  hits: DrumHit[];
}

export type HitVfxType =
  | 'shockwave_ring'
  | 'spark_burst'
  | 'slash_streak'
  | 'flare_bloom'
  | 'ember_nova';

export type RailTrailStyle =
  | 'neon_laser'
  | 'flame_ribbon'
  | 'ink_brush'
  | 'electric_arc';

export interface PieceMotifSpec {
  label: string;
  /** SVG path `d` attribute normalized to a 0 0 64 64 viewBox */
  flyingSvgPath: string;
  /** Optional secondary accent SVG path in 0 0 64 64 viewBox */
  accentSvgPath?: string;
  primaryColor: string;
  glowColor: string;
  hitVfx: HitVfxType;
  hitScale: number; // 0.5 ~ 2.5
  cameraImpulse: number; // 0.0 ~ 1.0
  rotationSpeed: number; // deg per second while flying
}

export type Note3DStyle = 'devil_arms' | 'dual_katana' | 'shuriken' | 'vector' | 'heraldry' | 'lodoss_dragons' | 'aeon_heads' | 'hadoken' | 'behelit' | 'basketball' | 'flame_orb' | 'cyber_core' | 'custom_glb';
export type Scene3DId = 'dmc_office' | 'champloo_sunset' | 'konoha_village' | 'zoe2_cockpit' | 'lodoss_clouds' | 'zanarkand' | 'lion_charge' | 'shohoku_gym' | 'kamakura_crossing' | 'berserk_eclipse' | 'ryu_shrine';
export type Camera3DPreset = 'diagonal_read' | 'macro_graze' | 'high_overview';
export type VerificationCameraId =
  | 'game_orbit'
  | 'cam01_balcony'
  | 'cam02_courtside'
  | 'cam03_baseline'
  | 'cam04_game_still';

export interface VerificationCameraOption {
  id: VerificationCameraId;
  labelZh: string;
  labelEn: string;
}
export type ToneMappingMode = 'agx' | 'aces';
export type RhythmVisualPreset = 'CLEAN' | 'CINEMATIC' | 'ENERGETIC';
export type HiHatVisualStyle = 'chibi_dmc' | 'chibi_champloo' | 'chibi_konoha' | 'chibi_zoe2' | 'chibi_lodoss' | 'chibi_ff10' | 'chibi_lion' | 'chibi_shohoku' | 'chibi_kamakura' | 'chibi_eclipse' | 'chibi_ryu' | 'tactical';

/**
 * Centralized visual theme configuration for the 3D Rhythm Flow engine.
 * Controls ribbon silk shaders, curvature, rim-lit basketball notes, trails, ripples,
 * and tactical cymbal markers without altering musical timing or note counts.
 */
export interface RhythmThemeConfig {
  /** Actual exercise length for periodic staff shading. Absent on recorded songs. */
  loopDurationSec?: number;
  /** Extra room in dense passages (on unless false) and shorter accents when true. */
  adaptiveSpacing?: boolean;
  /** Scale the distance between beats along the ribbon without changing the clock. */
  beatSpacing?: number;
  /** Manual Lion / ZOE2 / Lodoss / Zanarkand travel multiplier (0.6–1). Omit to match the reference song's pace. */
  noteScrollRate?: number;
  /** Runtime placement on the navy strip below the HD cavalry field. */
  lionField?: boolean;
  /** Per-frame opacity of the rhythm track, including markers and strike effects. */
  scoreOpacity?: number;
  arcGain?: number;
  ballStyle?: Note3DStyle;
  hitColor?: string;
  cymbalGlow?: string;
  /** Theme identifier (default 'SLAM_DUNK_GOLDEN_FLOW') */
  id: string;
  /** Active visual mood preset ('CLEAN' | 'CINEMATIC' | 'ENERGETIC') */
  preset: RhythmVisualPreset;
  /** Warm white luminous filament core color (default '#FFF0CE') */
  primaryColor: string;
  /** Champagne gold silk ribbon body color (default '#E9BA73') */
  accentColor: string;
  /** Warm orange soft outer halo color (default '#FFAD55') */
  haloColor: string;
  /** Core filament width in world units */
  coreLineWidth: number;
  /** Individual staff lane silk strip width in world units */
  laneWidth: number;
  /** Staff lane line opacity (0.0 ~ 1.0) */
  laneOpacity: number;
  /** Organic S-curve / arch curvature factor (0.0 = straight, 1.0 = reference sweep, up to 2.0) */
  laneCurvature: number;
  /** Staff lane vertical spacing multiplier (default 1.0) */
  laneSpacing: number;
  /** Translucent silk band wash opacity across the 5-line staff (0.0 ~ 1.0) */
  ribbonOpacity: number;
  /** 3D notehead base scale multiplier (default 1.0) */
  noteScale: number;
  /** Anime warm golden Fresnel rim-light intensity on 3D basketballs */
  noteRimIntensity: number;
  /** Deterministic basketball spin speed (rad/sec) */
  noteRotationSpeed: number;
  /** Deterministic curved motion trail length in musical beats */
  trailLength: number;
  /** Motion trail peak opacity (0.0 ~ 1.0) */
  trailOpacity: number;
  /** Trigger-zone localized lane energy pulse intensity */
  pulseIntensity: number;
  /** Concentric golden hit ripple radius multiplier */
  rippleRadius: number;
  /** Restrained spark particle count per triggered hit */
  particleCount: number;
  /** Selective HDR bloom strength for luminous cores, rims & hit halos */
  bloomIntensity: number;
  /** Visual transparency/harmony blend with sunlit 3D gym environment (0.0 ~ 1.0) */
  environmentBlend: number;
  /** Show coach playbook wireframe tactical cymbal markers (× / ○ / ⊗ / ◇) */
  showTacticalMarkers: boolean;
}

export type Zoe2Motion = 'subtle' | 'ambient' | 'music';

export interface Scene3DConfig {
  edition?: 'dmc' | 'champloo' | 'konoha' | 'zoe2' | 'lodoss' | 'tideglass' | 'lion' | 'summer' | 'eclipse' | 'ryu';
  cameraMode?: 'music' | 'orbit' | 'manual';
  /** Whether to render with the Three.js 3D Cinema Engine (default true) */
  enabled: boolean;
  /** Semantic 3D Blender scene identifier for scene-specific cameras, lighting, NPR & animators */
  sceneId?: Scene3DId;
  /** Pure Environment Preview Mode: hides Rhythm Track, Gameplay Objects, VFX & AnimeHud for art QA */
  environmentPreviewMode?: boolean;
  /** Atmosphere in the ZOE2 illustration. Independent of camera drift and score visibility. */
  zoe2Motion?: Zoe2Motion;
  /** City screens. 0 cycles, 1 holds the heroes and 2 holds the aeons. */
  tideglassProgramme?: 0 | 1 | 2;
  /** Keep the 3D drill available beside the HD-2D charge on recorded songs. */
  lionStyle?: 'hd2d' | 'classic';
  /** Active camera mode ('game_orbit' = 360° game orbit; or 4 fixed QA benchmark cameras) */
  verificationCamera?: VerificationCameraId;
  /** Baked UV2 lightmap URL (default '/models/shohoku_summer_lightmap.png') */
  lightmapUrl?: string;
  /** Baked UV2 lightmap intensity multiplier (default 1.0) */
  lightmapIntensity?: number;
  /** @deprecated Retained for saved profiles. Use animeStyle.outlineStrength. */
  nprEdgeOpacity?: number;
  /** Renderer tone mapping mode ('agx' matches Blender 5.1 AgX, 'aces' = ACESFilmic) */
  toneMapping?: ToneMappingMode;
  /** Blender-modeled anime/game arena GLB path (e.g. /models/shohoku_gym_summer.glb or /api/assets/*.glb) */
  arenaModelUrl: string;
  /** Friendly label of the active 3D arena */
  arenaLabel: string;
  /** Unified 3D notehead style for drum notes (drums use sculpted 3D mesh, cymbals use matching metallic x/⊗) */
  noteStyle: Note3DStyle;
  /** Optional GLB for the 3D drum notehead (e.g. /models/basketball_note.glb) */
  noteModelUrl?: string;
  noteMaterial: {
    restColor: string;
    restMetalness: number;
    restRoughness: number;
    hitEmissiveColor: string;
    hitEmissiveIntensity: number;
    cymbalColor: string;
    cymbalHitColor: string;
  };
  scoreSurface: {
    /** Frosted dark glass opacity (0.25 ~ 0.92) */
    glassOpacity: number;
    /** Frosted roughness (0.15 ~ 0.85) — controls how softly struck note PointLights pool across the sheet */
    glassRoughness: number;
    tintColor: string;
    staffLineColor: string;
    stemColor: string;
  };
  camera3d: {
    preset: Camera3DPreset;
    /** Pitch angle in degrees: ~22 (macro graze like Img 3) to ~52 (clear diagonal like Img 2) */
    pitchDeg: number;
    /** Yaw angle in degrees: diagonal sweep across the 3D score plane */
    yawDeg: number;
    /** Camera distance / macro zoom (5.5 ~ 13.0) */
    distance: number;
    /** @deprecated Retained for compatibility with saved camera profiles. */
    dofAperture: number;
    /** Selective HDR Bloom strength (0.2 ~ 2.0) */
    bloomStrength: number;
    /** Parabolic jumping light-arc intensity (0.2 ~ 2.0) */
    arcGlowIntensity: number;
    /** Background 3D gym ambient/sun exposure (0.3 ~ 1.8) */
    gymExposure: number;
    /** 360° camera orbit speed around the 3D arena (0 = static, 1.0 = smooth full lap ~36s) */
    orbitSpeed?: number;
  };
  /** V3 Rhythm Flow visual theme & preset configuration */
  rhythmTheme?: RhythmThemeConfig;
  /** Unified 90s anime cel/painterly rendering configuration */
  animeStyle?: Partial<AnimeStyleConfig>;
  /** Hi-Hat rhythm note visual mode ('chibi_shohoku' = Chibi Shohoku sprite, 'tactical' = playbook marker) */
  hihatStyle?: HiHatVisualStyle;
}

export interface ThemePackageJSON {
  id: string;
  name: string;
  sourceIp: string;
  description: string;
  tags: string[];
  /** V2 Cinema 3D Blender + Three.js engine configuration */
  scene3d?: Scene3DConfig;
  /** Optional top-level Rhythm Flow theme override (scene3d.rhythmTheme takes precedence if both set) */
  rhythmTheme?: RhythmThemeConfig;
  palette: {
    bgBase: string;
    bgGradientTop: string;
    bgGradientBottom: string;
    railCore: string;
    railGlow: string;
    staffInk: string;
    staffBackdrop: string;
    playheadLaser: string;
    accentPrimary: string;
    accentSecondary: string;
  };
  backdrop: {
    type: 'parallax_layers' | 'video_loop' | 'shader_procedural';
    scenePreset: 'shohoku_sunset' | 'kamakura_crossing' | 'hinokami_eclipse' | 'nightcity_grid' | 'custom';
    farLayerUrl?: string;
    midLayerUrl?: string;
    videoLoopUrl?: string;
    colorGradeFilter: string;
    horizonGlowOpacity: number;
  };
  rails: {
    waveAmplitudePx: number;
    waveFrequency: number;
    glowBlurPx: number;
    trailStyle: RailTrailStyle;
    tiltAngleDeg: number;
    lookAheadBeats: number;
    lookBehindBeats: number;
  };
  camera: {
    baseDriftIntensity: number;
    chorusIntensityMultiplier: number;
    speedLinesOnChorus: boolean;
  };
  particles: {
    density: number; // 0.2 ~ 2.0
    ambientStyle: 'embers' | 'cyber_rain' | 'petals' | 'starlight';
  };
  pieceMotifs: Record<DrumMotifGroup, PieceMotifSpec>;
  hud: {
    fontFamily: string;
    badgeStyle: 'jersey_tag' | 'cyber_frame' | 'ink_seal' | 'minimal_pill';
    showSectionBanner: boolean;
    showBpmMeter: boolean;
  };
}

export interface ProjectRecord {
  id: string;
  name: string;
  animeOrGame: string;
  themeId: string;
  /** Present only after an explicit change in the scene picker. */
  originalThemeId?: string;
  score: DrumScoreJSON;
  createdAt: string;
  updatedAt: string;
  sourceType: 'demo' | 'pdf' | 'image' | 'midi' | 'musicxml' | 'gp' | 'audio';
  thumbnailAccent: string;
}

/** The library only needs the section strip and metadata, never a partial editable score. */
export interface ProjectSummary extends Omit<ProjectRecord, 'score'> {
  score: Pick<DrumScoreJSON, 'meta' | 'sections'>;
  hitCount: number;
  durationSec: number;
  hasOriginalAudio: boolean;
}

export type ProjectListItem = ProjectSummary | ProjectRecord;

export interface ScoreVersionInfo {
  id: string;
  savedAt: string;
  title: string;
  bpm: number;
  totalMeasures: number;
  hitCount: number;
}

export interface TrashedProjectInfo {
  id: string;
  name: string;
  themeId: string;
  deletedAt: string;
  totalMeasures: number;
}

export type RenderJobMode = 'chorus_preview_10s' | 'full_1080p60' | 'full_4k60';
export type RenderJobStatus = 'queued' | 'bundling' | 'rendering' | 'muxing' | 'completed' | 'failed' | 'cancelled';

export interface RenderJobRecord {
  id: string;
  projectId: string;
  projectName: string;
  themeId: string;
  mode: RenderJobMode;
  status: RenderJobStatus;
  progress: number; // 0 ~ 100
  renderedFrames: number;
  totalFrames: number;
  fps: number;
  width: number;
  height: number;
  startSec: number;
  durationSec: number;
  etaSec: number | null;
  outputPath?: string;
  outputUrl?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AIProviderConfig {
  provider: 'openai-compatible' | 'gemini' | 'claude' | 'ollama';
  baseUrl: string;
  apiKey: string;
  visionModel: string;
  directorModel: string;
  imageProvider: 'none' | 'openai-compatible' | 'gemini' | 'comfyui';
  imageBaseUrl: string;
  imageApiKey: string;
  imageModel: string;
  audioWorkerUrl: string;
  drumTranscriberMode: 'local_demucs_adt' | 'external_api';
  externalAudioApiKey: string;
}

export interface DrumCompositionProps {
  /** An explicit scene selection changes the stage subtitle only. */
  showSceneName?: boolean;
  /** Physical WebGL samples per logical layout pixel. */
  renderScale?: 1 | 2;
  score: DrumScoreJSON;
  theme: ThemePackageJSON;
  /** Preview mode lowers particle budget for smooth real-time playback inside Remotion Player */
  qualityMode?: 'preview' | 'production';
  /** Start offset in seconds for partial renders (e.g. 10s chorus fast test render) */
  clipStartSec?: number;
  /** Optional AnimeStyleConfig override (e.g. via Remotion CLI --props for A/B 'original' vs 'anime' QA) */
  animeStyleOverride?: Partial<AnimeStyleConfig>;
}
