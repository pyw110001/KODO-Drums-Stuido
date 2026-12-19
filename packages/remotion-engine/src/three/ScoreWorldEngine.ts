import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  computeTimedHits,
  getBeatsPerMeasure,
  getEnergyAtBeat,
  getResolvedAnimeStyle,
  getResolvedRhythmTheme,
  getResolvedScene3D,
  resolveScene3DId,
  timeSecToGlobalBeat,
  type AnimeStyleConfig,
  type DrumScoreJSON,
  type RhythmThemeConfig,
  type Scene3DConfig,
  type Scene3DId,
  type ThemePackageJSON,
  type TimedDrumHit,
  type VerificationCameraId,
} from '@kodo/shared';
import { seededNoise } from '../utils/deterministic.js';
import { RHYTHM_TRIGGER_DEPTH } from '../rhythm/RhythmPathMapping.js';
import { FlowingStaff } from '../rhythm/FlowingStaff.js';
import { BasketballNoteLayer } from '../rhythm/BasketballNoteLayer.js';
import { TacticalMarkerLayer } from '../rhythm/TacticalMarkerLayer.js';
import { HitEffectsLayer } from '../rhythm/HitEffectsLayer.js';
import { buildAnimeEnvMaterialRig, type AnimeEnvMaterialRig } from './AnimeEnvMaterials.js';
import { buildAnimeStructuralEdgeRig, type AnimeStructuralEdgeRig } from './AnimeLinework.js';
import { AnimePostPipeline } from './AnimePostPipeline.js';
import { KamakuraCrossingAnimator } from './KamakuraCrossingAnimator.js';

// --- Verification Camera Specs ---
interface StaticCameraPose {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

// Exact 4 verification camera poses synced 1:1 with @blender-env's Cycles benchmark cameras
// (and automatically overridden if named Camera_01..04 nodes exist inside the loaded GLB)
const SHOHOKU_CAMERA_POSES: Record<Exclude<VerificationCameraId, 'game_orbit'>, StaticCameraPose> = {
  cam01_balcony: {
    position: [12.15, 5.92, 6.15],
    target: [-9.2, 2.28, -1.35],
    fov: 56.1,
  },
  cam02_courtside: {
    position: [-3.55, 1.76, 7.25],
    target: [8.8, 2.72, -1.65],
    fov: 47.5,
  },
  cam03_baseline: {
    position: [-10.55, 1.48, 2.05],
    target: [3.0, 5.95, -0.55],
    fov: 60.1,
  },
  cam04_game_still: {
    position: [7.05, 4.97, 2.4],
    target: [-3.8, 2.17, -1.6],
    fov: 39.8,
  },
};

const KAMAKURA_CAMERA_POSES: Record<Exclude<VerificationCameraId, 'game_orbit'>, StaticCameraPose> = {
  cam01_balcony: {
    position: [0.15, 3.92, 19.8],
    target: [-0.65, 2.08, -3.0],
    fov: 38.49,
  },
  cam02_courtside: {
    position: [-0.06, 1.66, 9.85],
    target: [0.16, 2.18, -0.8],
    fov: 44.91,
  },
  cam03_baseline: {
    position: [0.75, 1.56, 7.25],
    target: [-4.4, 2.02, -3.8],
    fov: 44.91,
  },
  cam04_game_still: {
    position: [2.45, 3.92, 15.4],
    target: [-0.85, 1.82, -1.5],
    fov: 41.82,
  },
};

const GLB_CAMERA_NAME_MAP: Record<Exclude<VerificationCameraId, 'game_orbit'>, string[]> = {
  cam01_balcony: ['Camera_01_Balcony', 'Cam01_Balcony', 'Camera_01_Slope', 'Camera_01', 'Cam01'],
  cam02_courtside: ['Camera_02_Courtside', 'Cam02_Courtside', 'Camera_02_Crossing', 'Camera_02', 'Cam02'],
  cam03_baseline: ['Camera_03_Baseline', 'Cam03_Baseline', 'Camera_03_Signal', 'Camera_03', 'Cam03'],
  cam04_game_still: ['Camera_04_GameView', 'Cam04_GameView', 'Camera_04_Overview', 'Camera_04', 'Cam04'],
};

interface CachedGlbCamera {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  fov: number;
}

function createSoftGlowDiscTexture(): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grad.addColorStop(0.0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.28, 'rgba(255,240,210,0.65)');
  grad.addColorStop(0.65, 'rgba(255,160,70,0.18)');
  grad.addColorStop(1.0, 'rgba(255,120,40,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Deterministic Measure-End Camera Punctuation Pulse:
 * Fires ONCE cleanly at each measure-end transition (`beat >= beatsPerMeasure - 0.15`)
 * with crisp exponential decay `exp(-dtSec * 14.0)` scaled by `measureEndShakeIntensity`.
 * Keeps the rest of every measure silky-smooth and majestic!
 */
function computeMeasureEndPulse(
  currentBeat: number,
  beatsPerMeasure: number,
  bpm: number,
  intensity: number
): { pulse: number; dtSec: number } {
  const safeIntensity = Math.max(0, intensity);
  if (safeIntensity <= 0.001 || beatsPerMeasure <= 0) {
    return { pulse: 0, dtSec: 1 };
  }

  // Trigger at (k * beatsPerMeasure - 0.15) for k >= 1 (every measure-end transition)
  const leadBeats = 0.15;
  const shifted = currentBeat + leadBeats;
  if (shifted < beatsPerMeasure) {
    return { pulse: 0, dtSec: 1 };
  }

  const beatsSinceTrigger = shifted % beatsPerMeasure;
  const secPerBeat = 60 / Math.max(40, bpm || 120);
  const dtSec = beatsSinceTrigger * secPerBeat;
  if (dtSec > 0.45) {
    return { pulse: 0, dtSec };
  }

  const pulse = Math.exp(-dtSec * 14.0) * safeIntensity;
  return { pulse, dtSec };
}

export class ScoreWorldEngine {
  private canvas: HTMLCanvasElement;
  private width: number;
  private height: number;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private bokehPass: BokehPass;
  private outputPass: OutputPass;
  private animePipeline: AnimePostPipeline;

  // =========================================================================
  // 6-LAYER DECOUPLED ARCHITECTURE
  //   Layer 1: environmentLayer     — Blender GLB gymnasium + UV2 lightmap + subtle NPR ink edges
  //   Layer 2: lightingLayer        — 90s anime afternoon sun (PCFSoftShadowMap), cool/warm hemi, dust
  //   Layer 3: rhythmTrackLayer     — FlowingStaff (4-layer champagne-gold curved silk ribbons)
  //   Layer 4: gameplayObjectsLayer — BasketballNoteLayer (anime rim-lit balls + trails) & TacticalMarkerLayer
  //   Layer 5: vfxLayer             — HitEffectsLayer (concentric ripples, sparks, silk arcs, contact lights)
  //   Layer 6: UI Layer             — AnimeHud (managed in DrumVideoComposition.tsx, hidden in env preview)
  // =========================================================================
  private environmentLayer = new THREE.Group();
  private lightingLayer = new THREE.Group();
  private scoreRig = new THREE.Group();
  private rhythmTrackLayer = new THREE.Group();
  private gameplayObjectsLayer = new THREE.Group();
  private vfxLayer = new THREE.Group();

  // Layer 2 — Lighting & subtle atmospheric dust
  private dustPoints: THREE.Points | null = null;
  private sunLight: THREE.DirectionalLight;
  private sunTarget = new THREE.Object3D();
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private glowDiscTex: THREE.CanvasTexture;

  // Rhythm Flow Decoupled Subsystems (all driven by RhythmPathMapping in identity camera-local space!)
  private flowingStaff: FlowingStaff;
  private basketballNoteLayer: BasketballNoteLayer;
  private tacticalMarkerLayer: TacticalMarkerLayer;
  private hitEffectsLayer: HitEffectsLayer;

  // Loaded GLB & UV2 Lightmap assets
  private loader = new GLTFLoader();
  private textureLoader = new THREE.TextureLoader();
  private gymEnvRT: THREE.WebGLRenderTarget | null = null;
  private coastalEnvRT: THREE.WebGLRenderTarget | null = null;
  private activeSceneId: Scene3DId = 'shohoku_gym';
  private loadedArenaUrl: string | null = null;
  private loadedArenaScene: THREE.Object3D | null = null;
  private loadedLightmapUrl: string | null = null;
  private loadedLightmapTex: THREE.Texture | null = null;
  private lightmappedMaterials: THREE.MeshStandardMaterial[] = [];
  private nprEdgeMaterial: THREE.LineBasicMaterial;
  private nprEdgeLines: THREE.LineSegments[] = [];
  private animeMaterialRig: AnimeEnvMaterialRig | null = null;
  private animeEdgeRig: AnimeStructuralEdgeRig | null = null;
  private kamakuraAnimator: KamakuraCrossingAnimator | null = null;
  private tempSunDir = new THREE.Vector3();
  private glbCameras = new Map<Exclude<VerificationCameraId, 'game_orbit'>, CachedGlbCamera>();

  private loadedNoteUrl: string | null = null;

  // Cached deterministic score timing table
  private scoreKey = '';
  private timedHits: TimedDrumHit[] = [];
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, width: number, height: number, previewMode: boolean) {
    this.canvas = canvas;
    this.width = width;
    this.height = height;

    this.environmentLayer.name = 'Layer1_Environment';
    this.lightingLayer.name = 'Layer2_Lighting';
    this.scoreRig.name = 'ScoreGimbalRig';
    this.rhythmTrackLayer.name = 'Layer3_RhythmTrack';
    this.gameplayObjectsLayer.name = 'Layer4_GameplayObjects';
    this.vfxLayer.name = 'Layer5_VFX';

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !previewMode,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    const dpr = previewMode ? 0.85 : 1.0;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#CFDCD8');
    // Ultra-restrained warm afternoon air haze (preserves rich shadow contrast on far walls & stage)
    this.scene.fog = new THREE.FogExp2('#E4DFD2', 0.0016);
    this.buildGymEnvironmentMap();
    this.buildCoastalEnvironmentMap();

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 120);
    // Add camera to scene so the foreground 3D score gimbal mounted to the camera renders cleanly
    this.scene.add(this.camera);

    // --- Layer 1: Environment Layer ---
    this.nprEdgeMaterial = new THREE.LineBasicMaterial({
      color: new THREE.Color('#3A3530'),
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    });
    this.scene.add(this.environmentLayer);

    // --- Layer 2: Lighting Layer (Calibrated 90s Japanese Anime Afternoon Daylight) ---
    // Restrained cool afternoon sky tint + warm golden honey-oak bounce (preserves deep shadow contrast)
    this.hemiLight = new THREE.HemisphereLight('#CEE2F0', '#C88B40', 0.68);
    this.lightingLayer.add(this.hemiLight);

    // Primary golden afternoon sunlight streaming diagonally through the North clerestory windows (Z = -8.5)
    // Exact travel vector (0.32, -0.39, +0.86) matching @blender-env's Cycles sun for 1:1 mullion shadows!
    this.sunLight = new THREE.DirectionalLight('#FFE0A8', 2.25);
    this.sunLight.position.set(-9.6, 11.7, -25.8);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(previewMode ? 1024 : 2048, previewMode ? 1024 : 2048);
    this.sunLight.shadow.camera.near = 4.0;
    this.sunLight.shadow.camera.far = 62.0;
    this.sunLight.shadow.camera.left = -17.5;
    this.sunLight.shadow.camera.right = 17.5;
    this.sunLight.shadow.camera.top = 14.5;
    this.sunLight.shadow.camera.bottom = -14.5;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.shadow.radius = 2.6;
    this.sunTarget.position.set(0, 0, 0);
    this.lightingLayer.add(this.sunTarget);
    this.sunLight.target = this.sunTarget;
    this.lightingLayer.add(this.sunLight);

    // Subtle cool opposite fill light to preserve 90s anime warm-light / cool-shadow contrast
    this.rimLight = new THREE.DirectionalLight('#C2D9EB', 0.28);
    this.rimLight.position.set(12, 8.5, 16);
    this.lightingLayer.add(this.rimLight);

    this.scene.add(this.lightingLayer);

    this.glowDiscTex = createSoftGlowDiscTexture();
    this.buildSubtleDustMotes();

    // --- Camera-Mounted Identity Rig hosting Layers 3, 4 & 5 (RhythmPathMapping camera-local space!) ---
    this.scoreRig.position.set(0, 0, 0);
    this.scoreRig.rotation.set(0, 0, 0);
    this.scoreRig.scale.setScalar(1);
    this.camera.add(this.scoreRig);
    this.scoreRig.add(this.rhythmTrackLayer);
    this.scoreRig.add(this.gameplayObjectsLayer);
    this.scoreRig.add(this.vfxLayer);

    // Layer 3: Flowing 4-Layer Champagne-Gold Silk Ribbons (dark glass slab 100% removed!)
    this.flowingStaff = new FlowingStaff();
    this.rhythmTrackLayer.add(this.flowingStaff.group);

    // Layer 4: Stylized Anime Rim-Lit Orange Basketballs + Coach Playbook Tactical Cards
    this.basketballNoteLayer = new BasketballNoteLayer();
    this.tacticalMarkerLayer = new TacticalMarkerLayer();
    this.gameplayObjectsLayer.add(this.basketballNoteLayer.group);
    this.gameplayObjectsLayer.add(this.tacticalMarkerLayer.group);

    // Layer 5: Concentric Contact Halos, Delicate Sparks, Silky Connection Arcs & Warm Floor Lights
    this.hitEffectsLayer = new HitEffectsLayer();
    this.vfxLayer.add(this.hitEffectsLayer.group);

    // Postprocessing Composer (Linear HalfFloat Render -> Selective HDR Bloom -> Optional Shallow DOF -> Single OutputPass ToneMap + sRGB)
    const rtWidth = Math.max(1, Math.round(width * dpr));
    const rtHeight = Math.max(1, Math.round(height * dpr));
    const renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      type: THREE.HalfFloatType,
      samples: previewMode ? 0 : 4,
    });
    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);

    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    // Strict selective bloom threshold (1.26): sunlit architecture & exterior sky stay 100% crisp with ZERO global bloom;
    // ONLY HDR struck basketballs, cymbal flashes & jumping light arcs cross threshold and softly glow!
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(rtWidth, rtHeight),
      0.52,
      0.38,
      1.26
    );
    this.composer.addPass(this.bloomPass);

    this.bokehPass = new BokehPass(this.scene, this.camera, {
      focus: RHYTHM_TRIGGER_DEPTH,
      aperture: 0.00012,
      maxblur: previewMode ? 0.006 : 0.0085,
    });
    this.composer.addPass(this.bokehPass);

    // Single Tone Mapping (AgX / ACESFilmic) + Linear->sRGB pass (NEVER double tone-maps!)
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    // Isolated 8-Stage 90s Anime Environment Post-Processing & Clean Foreground Compositing Pipeline
    this.animePipeline = new AnimePostPipeline(
      this.renderer,
      this.scene,
      this.camera,
      width,
      height,
      dpr,
      previewMode
    );
  }

  private buildGymEnvironmentMap(): void {
    // Procedural warm Japanese gymnasium interior IBL (PMREM):
    // Gives metallic painted steel trusses, balcony railings & hoop hardware authentic slate-blue reflections
    // WITHOUT flooding matte baked-lightmap walls or dark frosted glass with milky diffuse IBL!
    const w = 512;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#786246');  // Warm tan wood roof deck bounce
    grad.addColorStop(0.26, '#8E887E'); // Upper truss/plaster transition
    grad.addColorStop(0.38, '#BFD0DA'); // Clerestory afternoon daylight band
    grad.addColorStop(0.50, '#ABA08A'); // Warm cream plaster upper walls
    grad.addColorStop(0.64, '#4E6E66'); // Vintage sage-teal wainscoting
    grad.addColorStop(0.78, '#9A6F38'); // Sunlit honey-oak hardwood floor bounce
    grad.addColorStop(1.0, '#7A5024');  // Deep warm court nadir
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle clerestory window highlights for crisp specular glints on steel trusses & lacquered oak
    ctx.fillStyle = 'rgba(255, 245, 220, 0.65)';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(42 + i * 32, 76, 22, 30);
      ctx.fillRect(298 + i * 32, 76, 22, 30);
    }

    const envTex = new THREE.CanvasTexture(canvas);
    envTex.colorSpace = THREE.SRGBColorSpace;
    envTex.mapping = THREE.EquirectangularReflectionMapping;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    this.gymEnvRT = pmrem.fromEquirectangular(envTex);
    // Keep scene.environment = null so matte baked-lightmap surfaces, oak court floor,
    // dark frosted score glass & leather basketball notes NEVER get washed out by diffuse/Fresnel IBL!
    // Instead, apply this.gymEnvRT.texture SELECTIVELY only to metallic/specular architectural meshes!
    this.scene.environment = null;
    envTex.dispose();
    pmrem.dispose();
  }

  private buildCoastalEnvironmentMap(): void {
    // Procedural Shonan coastal summer IBL (PMREM) for outdoor metallic/mirror/glass highlights
    // (convex road mirror, train window reflections, painted crossing poles & guardrails).
    const w = 512;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#1D74C8');  // Vivid summer cerulean zenith
    grad.addColorStop(0.32, '#57B0E8'); // Mid summer sky
    grad.addColorStop(0.49, '#D8F1FF'); // Luminous coastal horizon
    grad.addColorStop(0.55, '#27A5BE'); // Sparkling Shonan turquoise sea
    grad.addColorStop(0.74, '#5B768A'); // Sunlit coastal road / retaining wall bounce
    grad.addColorStop(1.0, '#4A5662');  // Ground nadir
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Bright summer cumulus cloud & sun reflection accents for crisp convex mirror / glass reflections
    ctx.fillStyle = 'rgba(255, 253, 244, 0.85)';
    ctx.beginPath();
    ctx.arc(140, 82, 26, 0, Math.PI * 2);
    ctx.arc(174, 88, 32, 0, Math.PI * 2);
    ctx.arc(360, 74, 24, 0, Math.PI * 2);
    ctx.arc(392, 82, 28, 0, Math.PI * 2);
    ctx.fill();

    const envTex = new THREE.CanvasTexture(canvas);
    envTex.colorSpace = THREE.SRGBColorSpace;
    envTex.mapping = THREE.EquirectangularReflectionMapping;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    this.coastalEnvRT = pmrem.fromEquirectangular(envTex);
    envTex.dispose();
    pmrem.dispose();
  }

  private buildSubtleDustMotes(): void {
    // Very subtle afternoon dust motes drifting softly in sunlit gym air (below bloom threshold, zero washout)
    const count = 140;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (seededNoise(i * 3.17) - 0.5) * 22;
      pos[i * 3 + 1] = 1.0 + seededNoise(i * 5.91) * 6.2;
      pos[i * 3 + 2] = (seededNoise(i * 8.43) - 0.5) * 12;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dustMat = new THREE.PointsMaterial({
      color: '#EADEC4',
      size: 0.042,
      map: this.glowDiscTex,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.lightingLayer.add(this.dustPoints);
  }

  private configureArenaMaterial(
    mat: THREE.Material,
    meshName: string,
    maxAniso: number,
    sceneId: Scene3DId
  ): void {
    const std = mat as THREE.MeshStandardMaterial;
    if (!std || !std.isMaterial) return;

    // Enforce exact color spaces: albedo/emissive = sRGB, data maps (normal/roughness/metalness/ao) = linear (NoColorSpace)
    if (std.map) {
      std.map.colorSpace = THREE.SRGBColorSpace;
      std.map.anisotropy = maxAniso;
    }
    if (std.emissiveMap) {
      std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      std.emissiveMap.anisotropy = maxAniso;
    }
    if (std.normalMap) {
      std.normalMap.colorSpace = THREE.NoColorSpace;
      std.normalMap.anisotropy = maxAniso;
    }
    if (std.roughnessMap) {
      std.roughnessMap.colorSpace = THREE.NoColorSpace;
      std.roughnessMap.anisotropy = maxAniso;
    }
    if (std.metalnessMap) {
      std.metalnessMap.colorSpace = THREE.NoColorSpace;
    }
    if (std.aoMap) {
      std.aoMap.colorSpace = THREE.NoColorSpace;
    }

    const lowerName = meshName.toLowerCase();
    const matLower = (std.name || '').toLowerCase();

    if (sceneId === 'kamakura_crossing') {
      if (std.isMeshStandardMaterial) {
        const isConvexMirror = lowerName.includes('mirror') || matLower.includes('mirror');
        const isSky = lowerName.includes('skydome') || lowerName.includes('sky');
        const isFoliage =
          lowerName.includes('tree') ||
          lowerName.includes('hydrangea') ||
          lowerName.includes('shrub') ||
          lowerName.includes('foliage') ||
          lowerName.includes('leaf');
        const isSpecularOutdoor =
          isConvexMirror ||
          lowerName.includes('glass') ||
          lowerName.includes('enoden') ||
          lowerName.includes('train') ||
          lowerName.includes('rail') ||
          lowerName.includes('guardrail') ||
          lowerName.includes('crossbuck') ||
          std.metalness >= 0.3;

        if (isSky) {
          std.envMap = null;
          std.fog = false;
          std.side = THREE.DoubleSide;
        } else if (isConvexMirror && std.metalness > 0.45 && this.coastalEnvRT) {
          std.envMap = this.coastalEnvRT.texture;
          std.envMapIntensity = 1.05;
        } else if (isSpecularOutdoor && !lowerName.startsWith('staticenv_') && this.coastalEnvRT) {
          std.envMap = this.coastalEnvRT.texture;
          std.envMapIntensity = lowerName.includes('glass') ? 0.72 : 0.48;
        } else {
          std.envMap = null;
        }

        if (isFoliage) {
          std.side = THREE.DoubleSide;
          // Enforce alpha-cutout MASK mode (instead of alpha-blend) so foliage cards never cast solid rectangular slices
          if (std.transparent || std.alphaMap || std.alphaTest > 0) {
            std.alphaTest = Math.max(std.alphaTest || 0, 0.42);
            std.transparent = false;
            std.depthWrite = true;
          }
        }
      }
      return;
    }

    // --- Shohoku Gymnasium Material Discipline (100% preserved) ---

    // Selective IBL (PMREM) assignment:
    // - Apply gymEnvRT ONLY to metallic steel & specular glass/hardware (trusses, balcony railings,
    //   hoop rigging, lamp shades, folding chairs, vents, doors) so slate-blue steel (#526B78)
    //   reflects warm gym floor + cool sky bounce 1:1 with Cycles!
    // - Keep Grand Piano ebony deep glossy black with restrained envMapIntensity (0.18).
    // - Keep envMap = null on StaticEnv_* (court, walls, roof deck, stage), wooden props & cloth
    //   so baked Cycles GI/AO shadow contrast & deep honey-oak/burgundy saturation stay 100% rich & crisp!
    if (std.isMeshStandardMaterial) {
      const isStaticEnv = lowerName.startsWith('staticenv_');
      const isPianoEbony = matLower.includes('piano') || matLower.includes('ebony');
      const isClothOrMatte =
        lowerName.includes('curtain') ||
        lowerName.includes('banner') ||
        lowerName.includes('cloth') ||
        lowerName.includes('sky') ||
        lowerName.includes('exterior') ||
        lowerName.includes('scoreboard_face') ||
        lowerName.includes('scroll') ||
        lowerName.includes('clock_face') ||
        lowerName.includes('basketball');
      const isPrimarySteel =
        lowerName.includes('truss') ||
        lowerName.includes('railing') ||
        lowerName.includes('hoop_structure') ||
        lowerName.includes('lampfixture');
      const isSecondaryMetallicOrGlass =
        lowerName.includes('glass') ||
        lowerName.includes('chair') ||
        lowerName.includes('cart') ||
        lowerName.includes('vent') ||
        lowerName.includes('door') ||
        lowerName.includes('trimandpads') ||
        lowerName.includes('mullion') ||
        std.metalness >= 0.28;

      if (isPianoEbony) {
        std.color.set('#0B0B0D');
        std.roughness = Math.max(std.roughness, 0.2);
        std.envMap = this.gymEnvRT ? this.gymEnvRT.texture : null;
        std.envMapIntensity = 0.18;
      } else if (!isStaticEnv && !isClothOrMatte && this.gymEnvRT) {
        if (isPrimarySteel) {
          std.envMap = this.gymEnvRT.texture;
          std.envMapIntensity = 0.85;
        } else if (isSecondaryMetallicOrGlass) {
          std.envMap = this.gymEnvRT.texture;
          std.envMapIntensity = 0.52;
        } else {
          std.envMap = null;
        }
      } else {
        std.envMap = null;
      }

      // Subtle backlit sunlit-cotton bounce on the '全国制霸' cloth banner (mounted in front of North windows):
      // Using emissiveMap = map illuminates ONLY the warm off-white cloth while keeping calligraphy ink crisp black,
      // well below bloom threshold (1.26) so zero bloom occurs!
      if (lowerName.includes('banner') && !lowerName.includes('rope') && std.map) {
        std.emissiveMap = std.map;
        std.emissive = new THREE.Color('#FFF8EC');
        std.emissiveIntensity = 0.16;
      }
    }

    // Prevent architectural windows, sky backdrops, or lamp bulbs from crossing the selective bloom threshold (> 1.26)
    if (std.isMeshStandardMaterial && std.emissiveIntensity > 1.18) {
      if (
        lowerName.includes('window') ||
        lowerName.includes('sky') ||
        lowerName.includes('exterior') ||
        lowerName.includes('glass') ||
        lowerName.includes('bulb') ||
        lowerName.includes('lamp')
      ) {
        std.emissiveIntensity = 1.18;
      }
    }

    // Ensure double-sided visibility for cloth banners, pleated curtains & thin decals
    if (
      meshName.includes('Banner') ||
      meshName.includes('Curtain') ||
      meshName.includes('Stage') ||
      meshName.includes('Cloth')
    ) {
      std.side = THREE.DoubleSide;
    }
  }

  private applyLightmapToArena(): void {
    this.lightmappedMaterials = [];
    if (!this.loadedArenaScene) return;

    const lmTex = this.loadedLightmapTex;
    if (lmTex) {
      lmTex.flipY = false;
      lmTex.colorSpace = THREE.SRGBColorSpace;
      lmTex.channel = 1; // Explicit glTF TEXCOORD_1 -> Three.js uv1
      lmTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      lmTex.needsUpdate = true;
    }

    // Track materials already cloned for UV2 meshes so non-UV2 meshes never inherit lightMap accidentally
    const uv2BoundSet = new Set<THREE.MeshStandardMaterial>();
    const nonUv2Mats = new Set<THREE.Material>();

    this.loadedArenaScene.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const m = obj as THREE.Mesh;
      const hasUv2 = Boolean(m.geometry?.attributes?.uv1);
      if (!hasUv2) {
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => nonUv2Mats.add(mat));
        } else if (m.material) {
          nonUv2Mats.add(m.material);
        }
      }
    });

    this.loadedArenaScene.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const m = obj as THREE.Mesh;
      // Strict UV2 guard: bind lightMap ONLY to meshes that actually carry geometry.attributes.uv1!
      const hasUv2 = Boolean(m.geometry?.attributes?.uv1);
      if (!hasUv2) return;

      const bindMat = (mat: THREE.Material): THREE.Material => {
        if (!(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) return mat;
        let std = mat as THREE.MeshStandardMaterial;
        if (nonUv2Mats.has(std)) {
          std = std.clone();
        }
        std.lightMap = lmTex;
        std.lightMapIntensity = lmTex ? 1.0 : 0.0;
        std.needsUpdate = true;
        if (lmTex && !uv2BoundSet.has(std)) {
          uv2BoundSet.add(std);
          this.lightmappedMaterials.push(std);
        }
        return std;
      };

      if (Array.isArray(m.material)) {
        m.material = m.material.map(bindMat);
      } else if (m.material) {
        m.material = bindMat(m.material);
      }
    });

    if (this.animeMaterialRig) {
      this.animeMaterialRig.rebindLightmap(lmTex, 1.0);
    }
  }

  private extractGlbCameras(gltfScene: THREE.Object3D, gltfCameras: THREE.Camera[]): void {
    this.glbCameras.clear();
    gltfScene.updateMatrixWorld(true);

    const allCameras: THREE.Camera[] = [...gltfCameras];
    gltfScene.traverse((obj) => {
      if ((obj as THREE.Camera).isCamera && !allCameras.includes(obj as THREE.Camera)) {
        allCameras.push(obj as THREE.Camera);
      }
    });

    for (const [camId, candidateNames] of Object.entries(GLB_CAMERA_NAME_MAP) as [
      Exclude<VerificationCameraId, 'game_orbit'>,
      string[],
    ][]) {
      const matched = allCameras.find((c) => {
        const nm = c.name || '';
        const parentNm = c.parent?.name || '';
        return candidateNames.some(
          (cand) =>
            nm === cand ||
            nm.startsWith(cand) ||
            parentNm === cand ||
            parentNm.startsWith(cand)
        );
      });
      if (matched) {
        const worldPos = new THREE.Vector3();
        const worldQuat = new THREE.Quaternion();
        matched.getWorldPosition(worldPos);
        matched.getWorldQuaternion(worldQuat);
        const fallbackTable =
          this.activeSceneId === 'kamakura_crossing' ? KAMAKURA_CAMERA_POSES : SHOHOKU_CAMERA_POSES;
        const fov = (matched as THREE.PerspectiveCamera).isPerspectiveCamera
          ? (matched as THREE.PerspectiveCamera).fov
          : fallbackTable[camId].fov;
        this.glbCameras.set(camId, { position: worldPos, quaternion: worldQuat, fov });
      }
    }
  }

  private configureSceneShadowAndFar(sceneId: Scene3DId): void {
    const isKamakura = sceneId === 'kamakura_crossing';
    const targetFar = isKamakura ? 1200 : 120;
    if (Math.abs(this.camera.far - targetFar) > 0.5) {
      this.camera.far = targetFar;
      this.camera.updateProjectionMatrix();
    }

    if (isKamakura) {
      this.sunLight.shadow.camera.near = 2.0;
      this.sunLight.shadow.camera.far = 130.0;
      this.sunLight.shadow.camera.left = -28.0;
      this.sunLight.shadow.camera.right = 28.0;
      this.sunLight.shadow.camera.top = 22.0;
      this.sunLight.shadow.camera.bottom = -22.0;
      this.sunLight.shadow.bias = -0.0008;
      this.sunLight.shadow.normalBias = 0.048;
      this.sunTarget.position.set(0, 1.0, 0);
    } else {
      this.sunLight.shadow.camera.near = 4.0;
      this.sunLight.shadow.camera.far = 62.0;
      this.sunLight.shadow.camera.left = -17.5;
      this.sunLight.shadow.camera.right = 17.5;
      this.sunLight.shadow.camera.top = 14.5;
      this.sunLight.shadow.camera.bottom = -14.5;
      this.sunLight.shadow.bias = -0.0004;
      this.sunLight.shadow.normalBias = 0.025;
      this.sunTarget.position.set(0, 0, 0);
    }
    this.sunLight.shadow.camera.updateProjectionMatrix();
  }

  private disposeLoadedArena(): void {
    if (this.kamakuraAnimator) {
      this.kamakuraAnimator.dispose();
      this.kamakuraAnimator = null;
    }
    if (this.animeMaterialRig) {
      this.animeMaterialRig.dispose();
      this.animeMaterialRig = null;
    }
    if (this.animeEdgeRig) {
      this.animeEdgeRig.dispose();
      this.animeEdgeRig = null;
    }
    for (let i = 0; i < this.nprEdgeLines.length; i++) {
      const line = this.nprEdgeLines[i];
      if (line.parent) line.parent.remove(line);
      line.geometry.dispose();
    }
    this.nprEdgeLines = [];
    this.lightmappedMaterials = [];
    this.glbCameras.clear();

    if (this.loadedArenaScene) {
      this.environmentLayer.remove(this.loadedArenaScene);
      this.loadedArenaScene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (m.customDepthMaterial) {
            m.customDepthMaterial.dispose();
            m.customDepthMaterial = undefined;
          }
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (mat && mat !== this.nprEdgeMaterial) {
              mat.dispose();
            }
          }
        }
      });
      this.loadedArenaScene = null;
    }
  }

  async ensureAssetsLoaded(
    arenaUrl: string | undefined,
    noteModelUrl: string | undefined,
    resolveUrl: (raw: string) => string,
    lightmapUrl?: string,
    sceneIdHint?: Scene3DId
  ): Promise<void> {
    const tasks: Promise<void>[] = [
      this.tacticalMarkerLayer.preloadChibiAtlas(
        (sceneIdHint ??
          ((arenaUrl || '').toLowerCase().includes('kamakura') ? 'kamakura_crossing' : 'shohoku_gym')) ===
          'kamakura_crossing'
          ? 'kamakura'
          : 'shohoku'
      ),
    ];
    let arenaChanged = false;
    let lightmapChanged = false;
    const nextSceneId: Scene3DId =
      sceneIdHint ??
      ((arenaUrl || '').toLowerCase().includes('kamakura') ? 'kamakura_crossing' : 'shohoku_gym');

    if (arenaUrl && arenaUrl !== this.loadedArenaUrl) {
      const resolved = resolveUrl(arenaUrl);
      tasks.push(
        new Promise<void>((resolve) => {
          this.loader.load(
            resolved,
            (gltf) => {
              if (this.disposed) {
                resolve();
                return;
              }
              this.disposeLoadedArena();
              this.activeSceneId = nextSceneId;
              this.configureSceneShadowAndFar(nextSceneId);

              const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
              const meshesToOutline: THREE.Mesh[] = [];
              const isKamakura = nextSceneId === 'kamakura_crossing';

              gltf.scene.traverse((obj) => {
                if ((obj as THREE.Mesh).isMesh) {
                  const m = obj as THREE.Mesh;
                  const n = m.name || '';
                  const lower = n.toLowerCase();

                  // Shadow casting & receiving discipline:
                  const noCastShadow =
                    lower.includes('glass') ||
                    lower.includes('sky') ||
                    lower.includes('exterior') ||
                    lower.includes('bulb') ||
                    lower.includes('net') ||
                    lower.includes('court') ||
                    lower.includes('floor') ||
                    lower.includes('backdrop') ||
                    (isKamakura &&
                      (lower.includes('ocean') ||
                        lower.includes('water') ||
                        lower.includes('enoshima') ||
                        lower.includes('asphalt') ||
                        lower.includes('staticenv_road') ||
                        lower.includes('crosswalk') ||
                        lower.includes('ballast') ||
                        lower.includes('anim_signalred') ||
                        lower.includes('anim_signalarrow')));
                  const isKamakuraFoliage =
                    isKamakura &&
                    (lower.includes('tree') ||
                      lower.includes('hydrangea') ||
                      lower.includes('shrub') ||
                      lower.includes('foliage') ||
                      lower.includes('leaf') ||
                      lower.includes('flower'));
                  const noReceiveShadow =
                    lower.includes('sky') ||
                    lower.includes('exterior') ||
                    lower.includes('bulb') ||
                    lower.includes('backdrop') ||
                    isKamakuraFoliage ||
                    (isKamakura &&
                      (lower.includes('ocean') ||
                        lower.includes('water') ||
                        lower.includes('enoshima') ||
                        lower.includes('anim_signalred') ||
                        lower.includes('anim_signalarrow')));
                  m.castShadow = !noCastShadow;
                  m.receiveShadow = !noReceiveShadow;

                  // Validate PBR color spaces, anisotropy & double-sidedness
                  if (Array.isArray(m.material)) {
                    m.material.forEach((mat) =>
                      this.configureArenaMaterial(mat, n, maxAniso, nextSceneId)
                    );
                  } else if (m.material) {
                    this.configureArenaMaterial(m.material, n, maxAniso, nextSceneId);
                  }

                  // Attach alpha-tested MeshDepthMaterial to coastal foliage cards so overhanging trees
                  // cast crisp dappled leaf shadows onto the asphalt road with ZERO solid-quad shadow acne!
                  if (isKamakuraFoliage && m.castShadow) {
                    const primaryMat = (
                      Array.isArray(m.material) ? m.material[0] : m.material
                    ) as THREE.MeshStandardMaterial | undefined;
                    if (primaryMat && (primaryMat.map || primaryMat.alphaMap)) {
                      m.customDepthMaterial = new THREE.MeshDepthMaterial({
                        depthPacking: THREE.RGBADepthPacking,
                        map: primaryMat.map ?? null,
                        alphaMap: primaryMat.alphaMap ?? null,
                        alphaTest: Math.max(primaryMat.alphaTest || 0, 0.42),
                        side: THREE.DoubleSide,
                      });
                    }
                  }

                  // Restrained Local NPR Structural Ink Edges (for 'original' fallback mode)
                  const skipInk =
                    lower.includes('net') ||
                    lower.includes('ball') ||
                    lower.includes('cart') ||
                    lower.includes('bulb') ||
                    lower.includes('court') ||
                    lower.includes('floor') ||
                    lower.includes('glass') ||
                    lower.includes('sky') ||
                    lower.includes('exterior') ||
                    lower.includes('curtain') ||
                    lower.includes('banner') ||
                    lower.includes('cloth') ||
                    lower.includes('roofdeck') ||
                    lower.includes('roof_deck') ||
                    lower.includes('clock') ||
                    lower.includes('scroll') ||
                    lower.includes('scoreboard_face') ||
                    (isKamakura &&
                      (lower.includes('ocean') ||
                        lower.includes('water') ||
                        lower.includes('tree') ||
                        lower.includes('hydrangea') ||
                        lower.includes('shrub') ||
                        lower.includes('foliage') ||
                        lower.includes('catenary') ||
                        lower.includes('wire') ||
                        lower.includes('enoshima') ||
                        lower.includes('asphalt') ||
                        lower.includes('road') ||
                        lower.includes('ballast') ||
                        lower.includes('anim_signal')));
                  if (!skipInk && m.geometry) {
                    meshesToOutline.push(m);
                  }
                }
              });

              for (const m of meshesToOutline) {
                const edges = new THREE.EdgesGeometry(m.geometry, 30);
                const line = new THREE.LineSegments(edges, this.nprEdgeMaterial);
                line.renderOrder = 1;
                m.add(line);
                this.nprEdgeLines.push(line);
              }

              this.extractGlbCameras(gltf.scene, gltf.cameras || []);
              this.loadedArenaScene = gltf.scene;
              this.loadedArenaUrl = arenaUrl;
              this.environmentLayer.add(gltf.scene);

              if (isKamakura) {
                this.kamakuraAnimator = new KamakuraCrossingAnimator(
                  gltf.scene,
                  this.lightingLayer
                );
              }

              arenaChanged = true;
              resolve();
            },
            undefined,
            () => {
              // Graceful fallback if GLB fails to load
              resolve();
            }
          );
        })
      );
    }

    const effectiveLightmapUrl = lightmapUrl?.trim() || '';
    if (effectiveLightmapUrl !== (this.loadedLightmapUrl ?? '')) {
      if (!effectiveLightmapUrl) {
        if (this.loadedLightmapTex) {
          this.loadedLightmapTex.dispose();
          this.loadedLightmapTex = null;
        }
        this.loadedLightmapUrl = null;
        lightmapChanged = true;
      } else {
        const resolvedLm = resolveUrl(effectiveLightmapUrl);
        tasks.push(
          new Promise<void>((resolve) => {
            this.textureLoader.load(
              resolvedLm,
              (tex) => {
                if (this.disposed) {
                  tex.dispose();
                  resolve();
                  return;
                }
                if (this.loadedLightmapTex) {
                  this.loadedLightmapTex.dispose();
                }
                tex.flipY = false;
                tex.colorSpace = THREE.SRGBColorSpace;
                tex.channel = 1;
                this.loadedLightmapTex = tex;
                this.loadedLightmapUrl = effectiveLightmapUrl;
                lightmapChanged = true;
                resolve();
              },
              undefined,
              () => {
                // Graceful fallback if baked lightmap hasn't been exported yet
                this.loadedLightmapTex = null;
                this.loadedLightmapUrl = effectiveLightmapUrl;
                lightmapChanged = true;
                resolve();
              }
            );
          })
        );
      }
    }

    if (noteModelUrl && noteModelUrl !== this.loadedNoteUrl) {
      const resolved = resolveUrl(noteModelUrl);
      tasks.push(
        new Promise<void>((resolve) => {
          this.loader.load(
            resolved,
            (gltf) => {
              if (this.disposed) {
                resolve();
                return;
              }
              this.loadedNoteUrl = noteModelUrl;
              let foundGeo: THREE.BufferGeometry | null = null;
              let foundAlbedo: THREE.Texture | null = null;

              gltf.scene.traverse((obj) => {
                if (!foundGeo && (obj as THREE.Mesh).isMesh) {
                  const m = obj as THREE.Mesh;
                  foundGeo = m.geometry.clone();
                  const std = m.material as THREE.MeshStandardMaterial | undefined;
                  if (std && std.isMeshStandardMaterial && std.map) {
                    std.map.colorSpace = THREE.SRGBColorSpace;
                    foundAlbedo = std.map;
                  }
                }
              });

              if (foundGeo) {
                this.basketballNoteLayer.setLoadedBasketballAsset(foundGeo, foundAlbedo);
              }
              resolve();
            },
            undefined,
            () => resolve()
          );
        })
      );
    }

    await Promise.all(tasks);

    // Re-bind UV2 lightmap whenever either the GLB arena or the lightmap texture changes
    if ((arenaChanged || lightmapChanged) && this.loadedArenaScene) {
      if (arenaChanged) {
        // Bind lightmap onto original materials BEFORE snapshotting & cloning anime variants
        this.applyLightmapToArena();
        const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        this.animeMaterialRig = buildAnimeEnvMaterialRig(
          this.loadedArenaScene,
          maxAniso,
          this.activeSceneId
        );
        this.animeEdgeRig = buildAnimeStructuralEdgeRig(
          this.loadedArenaScene,
          this.activeSceneId
        );
        if (this.loadedLightmapTex) {
          this.animeMaterialRig.rebindLightmap(this.loadedLightmapTex, 1.0);
        }
      } else {
        // Restore original materials briefly so applyLightmapToArena binds onto untouched originals, then rebind anime rig
        this.animeMaterialRig?.setRenderMode('original');
        this.applyLightmapToArena();
      }
    }
  }

  private ensureScoreTimedHits(score: DrumScoreJSON): void {
    const nextKey = [
      score.meta.title,
      score.meta.bpm,
      score.meta.totalMeasures,
      score.meta.timeSignature[0],
      score.meta.timeSignature[1],
      score.audio?.startOffsetSec ?? 0,
      score.hits.length,
      score.hits[0]?.id ?? '',
      score.hits[score.hits.length - 1]?.id ?? '',
    ].join('|');

    if (nextKey !== this.scoreKey) {
      this.timedHits = computeTimedHits(score);
      this.scoreKey = nextKey;
    }
  }

  renderFrame(
    frame: number,
    fps: number,
    score: DrumScoreJSON,
    theme: ThemePackageJSON,
    clipStartSec = 0,
    animeStyleOverride?: Partial<AnimeStyleConfig>
  ): void {
    if (this.disposed) return;

    const scene3d = getResolvedScene3D(theme);
    const sceneId = resolveScene3DId(theme);
    const isKamakura = sceneId === 'kamakura_crossing';
    const rhythmTheme = getResolvedRhythmTheme(theme);
    const animeStyle = getResolvedAnimeStyle(theme, animeStyleOverride);
    const isAnimeMode = animeStyle.renderMode !== 'original';

    const currentTimeSec = clipStartSec + frame / fps;
    const currentBeat = timeSecToGlobalBeat(currentTimeSec, score);
    const beatsPerMeasure = getBeatsPerMeasure(score);
    const sectionEnergy = getEnergyAtBeat(currentBeat, score);

    const isEnvPreview = Boolean(scene3d.environmentPreviewMode);
    const gymExposure = THREE.MathUtils.clamp(scene3d.camera3d.gymExposure ?? 1.0, 0.25, 1.8);
    const lightmapIntensity = THREE.MathUtils.clamp(scene3d.lightmapIntensity ?? 1.0, 0, 2.0);
    const nprEdgeOpacity = THREE.MathUtils.clamp(scene3d.nprEdgeOpacity ?? 0.28, 0, 1.0);

    // 0. Color Management & Tone Mapping (AgX matches Blender 5.1, ACESFilmic optional; single OutputPass!)
    const targetToneMapping =
      (scene3d.toneMapping ?? 'agx') === 'aces'
        ? THREE.ACESFilmicToneMapping
        : THREE.AgXToneMapping;
    if (this.renderer.toneMapping !== targetToneMapping) {
      this.renderer.toneMapping = targetToneMapping;
    }

    // 1. Layer 1 & 2 (Environment Materials, Linework & Afternoon Sunlight) — Instant A/B Mode Switch!
    const hasBakedLightmap = Boolean(this.loadedLightmapTex && this.lightmappedMaterials.length > 0);
    this.animeMaterialRig?.setRenderMode(isAnimeMode ? 'anime' : 'original');

    if (isAnimeMode) {
      this.renderer.toneMappingExposure = (isKamakura ? 1.08 : 1.18) * gymExposure;
      (this.scene.background as THREE.Color).set(isKamakura ? '#58A8E6' : '#EEF4F2');
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.set(isKamakura ? '#C2E2F5' : '#F2ECE0');
        this.scene.fog.density = isKamakura ? 0.00042 : 0.0009;
      }

      // Hide legacy original NPR edge lines; AnimeLinework + screen-space edge pass take over cleanly
      for (let i = 0; i < this.nprEdgeLines.length; i++) {
        this.nprEdgeLines[i].visible = false;
      }

      this.animeMaterialRig?.updateFromStyle(animeStyle, lightmapIntensity);
      this.animeEdgeRig?.updateFromStyle(animeStyle);

      // Primary directional sunlight (Shohoku clerestory sun OR Kamakura summer coastal sun)
      const [sx, sy, sz] = animeStyle.sunlightDirection;
      this.tempSunDir.set(sx, sy, sz);
      if (this.tempSunDir.lengthSq() < 1e-4) {
        if (isKamakura) {
          this.tempSunDir.set(0.261, 0.6826, -0.6826);
        } else {
          this.tempSunDir.set(-0.32, 0.39, -0.86);
        }
      }
      this.tempSunDir.normalize();
      this.sunLight.position.copy(this.tempSunDir).multiplyScalar(isKamakura ? 48.0 : 30.0);
      this.sunLight.color.set(isKamakura ? '#FFF3D4' : '#FFE6B2');
      this.sunLight.intensity =
        THREE.MathUtils.clamp(animeStyle.sunlightIntensity, 0.5, 3.5) *
        (isKamakura ? 1.46 : 1.42);
      this.sunLight.shadow.radius = THREE.MathUtils.lerp(
        1.6,
        5.8,
        THREE.MathUtils.clamp(animeStyle.shadowSoftness, 0, 1)
      );

      // Scene-calibrated hemisphere & rim bounce
      const ambMul = THREE.MathUtils.clamp(animeStyle.ambientLightIntensity, 0.3, 2.2);
      if (isKamakura) {
        this.hemiLight.color.set('#A8DCFF');
        this.hemiLight.groundColor.set('#8DA8BC');
        this.hemiLight.intensity = 0.86 * ambMul;
        this.rimLight.color.set('#96DDF0');
        this.rimLight.intensity = 0.32 * ambMul;
      } else {
        this.hemiLight.color.set('#DCEEFB');
        this.hemiLight.groundColor.set('#F0B96B');
        this.hemiLight.intensity = 0.78 * ambMul;
        this.rimLight.color.set('#C4DEF2');
        this.rimLight.intensity = 0.28 * ambMul;
      }
    } else {
      // Exact pre-upgrade 'original' PBR/Cycles-matched lighting & materials for clean A/B comparison
      this.renderer.toneMappingExposure = (isKamakura ? 1.02 : 0.98) * gymExposure;
      (this.scene.background as THREE.Color).set(isKamakura ? '#6AB2E8' : '#CFDCD8');
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.set(isKamakura ? '#C4E0F2' : '#E4DFD2');
        this.scene.fog.density = isKamakura ? 0.0005 : 0.0016;
      }

      this.animeEdgeRig?.setVisible(false);

      for (let i = 0; i < this.lightmappedMaterials.length; i++) {
        this.lightmappedMaterials[i].lightMapIntensity = lightmapIntensity;
      }
      this.nprEdgeMaterial.opacity = nprEdgeOpacity;
      const showEdges = nprEdgeOpacity > 0.005;
      for (let i = 0; i < this.nprEdgeLines.length; i++) {
        this.nprEdgeLines[i].visible = showEdges;
      }

      const fillBalance = hasBakedLightmap
        ? Math.max(0.38, 1.0 - Math.min(0.6, lightmapIntensity * 0.48))
        : 1.0;
      const sunBalance = hasBakedLightmap
        ? Math.max(0.76, 1.0 - Math.min(0.22, lightmapIntensity * 0.16))
        : 1.0;

      if (isKamakura) {
        const [sx, sy, sz] = animeStyle.sunlightDirection;
        this.tempSunDir.set(sx, sy, sz);
        if (this.tempSunDir.lengthSq() < 1e-4) this.tempSunDir.set(0.261, 0.6826, -0.6826);
        this.tempSunDir.normalize();
        this.sunLight.position.copy(this.tempSunDir).multiplyScalar(48.0);
        this.sunLight.color.set('#FFF1CE');
        this.sunLight.intensity = 2.65 * sunBalance;
        this.sunLight.shadow.radius = 2.2;
        this.hemiLight.color.set('#A6D6F8');
        this.hemiLight.groundColor.set('#849AA8');
        this.hemiLight.intensity = 0.82 * fillBalance;
        this.rimLight.color.set('#96D4EC');
        this.rimLight.intensity = 0.30 * fillBalance;
      } else {
        this.tempSunDir.set(-9.6, 11.7, -25.8).normalize();
        this.sunLight.position.set(-9.6, 11.7, -25.8);
        this.sunLight.color.set('#FFE0A8');
        this.sunLight.intensity = 2.25 * sunBalance;
        this.sunLight.shadow.radius = 2.6;
        this.hemiLight.color.set('#CEE2F0');
        this.hemiLight.groundColor.set('#C88B40');
        this.hemiLight.intensity = 0.68 * fillBalance;
        this.rimLight.color.set('#C2D9EB');
        this.rimLight.intensity = 0.28 * fillBalance;
      }
    }

    // Update Kamakura Crossing dynamic animation (100% deterministic from currentTimeSec!)
    if (this.kamakuraAnimator && isKamakura) {
      this.kamakuraAnimator.update(
        currentTimeSec,
        isAnimeMode,
        this.tempSunDir,
        animeStyle.colorWarmth,
        animeStyle.saturation
      );
    }

    // Gentle afternoon dust drift (indoor Shohoku Gym only; hidden in outdoor coastal Kamakura!)
    if (this.dustPoints) {
      this.dustPoints.visible = !isKamakura;
      if (!isKamakura) {
        this.dustPoints.position.y = Math.sin(currentTimeSec * 0.35) * 0.14;
        this.dustPoints.position.x = Math.cos(currentTimeSec * 0.22) * 0.18;
      }
    }

    // 3. Layer 3/4/5 Visibility Gate — Pure Environment Preview Mode cleanly hides all gameplay & VFX layers
    this.scoreRig.visible = !isEnvPreview;
    this.rhythmTrackLayer.visible = !isEnvPreview;
    this.gameplayObjectsLayer.visible = !isEnvPreview;
    this.vfxLayer.visible = !isEnvPreview;

    if (isEnvPreview) {
      this.hitEffectsLayer.resetLights();
    } else {
      this.ensureScoreTimedHits(score);

      // Keep identity rig anchored strictly to camera for RhythmPathMapping camera-local space
      this.scoreRig.position.set(0, 0, 0);
      this.scoreRig.rotation.set(0, 0, 0);
      this.scoreRig.scale.setScalar(1);

      // Layer 5: Evaluate active hit ripples, sparks, silk arcs & localized trigger pulse
      const { triggerPulse } = this.hitEffectsLayer.update(
        this.timedHits,
        currentBeat,
        currentTimeSec,
        rhythmTheme
      );

      // Layer 3: Update 4-layer ethereal champagne-gold silk ribbons & curved measure ticks
      this.flowingStaff.update(
        currentBeat,
        beatsPerMeasure,
        score.meta.totalMeasures,
        currentTimeSec,
        triggerPulse,
        rhythmTheme
      );

      // Layer 4: Update stylized anime rim-lit basketballs, curved trails, hold ribbons & Shohoku 5 Chibi / tactical markers
      this.basketballNoteLayer.update(this.timedHits, currentBeat, currentTimeSec, rhythmTheme);
      this.tacticalMarkerLayer.update(
        this.timedHits,
        currentBeat,
        currentTimeSec,
        rhythmTheme,
        scene3d.hihatStyle
      );
    }

    // 4. Camera (4-Camera Verification Switcher OR Silky 360° Orbit with Measure-End-Only Thump!)
    const measureEnd = isEnvPreview
      ? { pulse: 0, dtSec: 1 }
      : computeMeasureEndPulse(
          currentBeat,
          beatsPerMeasure,
          score.meta.bpm,
          rhythmTheme.measureEndShakeIntensity
        );

    this.updateCinemaCamera(
      currentTimeSec,
      measureEnd.pulse,
      measureEnd.dtSec,
      scene3d,
      rhythmTheme,
      isEnvPreview,
      sceneId
    );

    // 5. Render synchronously for 100% Remotion frame determinism
    const gameplayBloomStrength = isEnvPreview
      ? 0.0
      : THREE.MathUtils.clamp(rhythmTheme.bloomIntensity, 0.0, 1.5) *
        (0.92 + sectionEnergy * 0.12);

    if (isAnimeMode) {
      // Isolated 8-Stage Anime Environment Post-Processing -> Clean Rhythm Foreground Overlay -> Selective Rhythm Bloom -> AgX
      this.animePipeline.render({
        scene: this.scene,
        camera: this.camera,
        environmentLayer: this.environmentLayer,
        scoreRig: this.scoreRig,
        dustPoints: isKamakura ? null : this.dustPoints,
        prepassExcludedMeshes: this.animeMaterialRig
          ? this.animeMaterialRig.getGlassAndHiddenPrepassMeshes()
          : [],
        setStructuralEdgesVisible: (vis: boolean) => {
          this.animeEdgeRig?.setVisible(vis);
        },
        style: animeStyle,
        frame,
        isEnvPreview,
        bloomStrength: gameplayBloomStrength,
        sceneId,
      });
    } else {
      // Exact pre-upgrade 'original' EffectComposer path
      this.bloomPass.threshold = 1.26;
      this.bloomPass.radius = 0.36;
      this.bloomPass.strength = isEnvPreview ? 0.22 : gameplayBloomStrength;

      const enableBokeh = !isEnvPreview && scene3d.camera3d.dofAperture > 0.01;
      this.bokehPass.enabled = enableBokeh;
      if (enableBokeh) {
        const bokehUniforms = this.bokehPass.uniforms as Record<string, { value: number }>;
        if (bokehUniforms.focus) bokehUniforms.focus.value = RHYTHM_TRIGGER_DEPTH;
        if (bokehUniforms.aperture) {
          bokehUniforms.aperture.value = scene3d.camera3d.dofAperture * 0.00012;
        }
      }

      this.composer.render();
    }
  }

  private updateCinemaCamera(
    timeSec: number,
    measureEndPulse: number,
    measureEndDtSec: number,
    scene3d: Scene3DConfig,
    _rhythmTheme: RhythmThemeConfig,
    isEnvPreview: boolean,
    sceneId: Scene3DId = 'shohoku_gym'
  ): void {
    const verificationCam = scene3d.verificationCamera ?? 'game_orbit';
    const isKamakura = sceneId === 'kamakura_crossing';

    if (verificationCam !== 'game_orbit') {
      // Static Verification Camera Pose (1:1 match with @blender-env's 4 Cycles benchmark cameras)
      const glbCam = this.glbCameras.get(verificationCam);
      if (glbCam) {
        this.camera.position.copy(glbCam.position);
        this.camera.quaternion.copy(glbCam.quaternion);
        if (Math.abs(this.camera.fov - glbCam.fov) > 0.05) {
          this.camera.fov = glbCam.fov;
          this.camera.updateProjectionMatrix();
        }
      } else {
        const poseTable = isKamakura ? KAMAKURA_CAMERA_POSES : SHOHOKU_CAMERA_POSES;
        const pose = poseTable[verificationCam];
        this.camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
        this.camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
        if (Math.abs(this.camera.fov - pose.fov) > 0.05) {
          this.camera.fov = pose.fov;
          this.camera.updateProjectionMatrix();
        }
      }
      return;
    }

    const orbitSpeed = scene3d.camera3d.orbitSpeed ?? 1.0;

    if (isKamakura) {
      // Cinematic coastal scenic dolly/pan sweep overlooking the Kamakura crossing,
      // moving Enoden 356 train, flashing red signals, sparkling Shonan sea & Enoshima!
      const baseCam = this.glbCameras.get('cam04_game_still');
      const fallback = KAMAKURA_CAMERA_POSES.cam04_game_still;
      const swayPhase = timeSec * 0.24 * orbitSpeed;
      const driftX = Math.sin(swayPhase) * 1.45;
      const driftY = Math.sin(swayPhase * 0.7 + 0.8) * 0.28;
      const driftZ = Math.cos(swayPhase * 0.5) * 0.85;

      if (baseCam) {
        this.camera.position.set(
          baseCam.position.x + driftX,
          baseCam.position.y + driftY,
          baseCam.position.z + driftZ
        );
        // Compute subtle forward target from GLB Camera_04 orientation so framing stays locked on crossing & sea
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(baseCam.quaternion);
        const lookPt = baseCam.position.clone().addScaledVector(fwd, 18.0);
        lookPt.x += Math.sin(swayPhase * 0.6) * 0.65;
        this.camera.lookAt(lookPt);
      } else {
        this.camera.position.set(
          fallback.position[0] + driftX,
          fallback.position[1] + driftY,
          fallback.position[2] + driftZ
        );
        this.camera.lookAt(
          fallback.target[0] + Math.sin(swayPhase * 0.6) * 0.65,
          fallback.target[1],
          fallback.target[2]
        );
      }

      if (!isEnvPreview && measureEndPulse > 0.002) {
        const vibY = Math.sin(measureEndDtSec * 46.0) * measureEndPulse * 0.032;
        const vibX = Math.cos(measureEndDtSec * 38.0 + 0.7) * measureEndPulse * 0.018;
        this.camera.position.x += vibX;
        this.camera.position.y += vibY;
      }

      const baseFov = baseCam ? baseCam.fov : fallback.fov;
      const targetFov = isEnvPreview ? baseFov : baseFov - measureEndPulse * 0.44;
      if (Math.abs(this.camera.fov - targetFov) > 0.02) {
        this.camera.fov = targetFov;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    // Silky-smooth continuous 360° scenic orbit around the Shohoku Gymnasium
    const theta = 0.55 + timeSec * 0.165 * orbitSpeed;
    const rx = 7.1;
    const rz = 4.6;

    const camX = Math.cos(theta) * rx + 1.0;
    const camZ = Math.sin(theta) * rz;
    const camY = 3.65 + Math.sin(theta * 1.0 + 0.6) * 1.45;

    const lookX = Math.cos(theta + Math.PI * 0.85) * 4.5;
    const lookZ = Math.sin(theta + Math.PI * 0.85) * 2.2;
    const lookY = 2.95 - Math.sin(theta * 1.0 + 0.6) * 0.85;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(lookX, lookY, lookZ);

    // Requirement #1: ONE crisp, tasteful camera punctuation vibration strictly at the end of each measure!
    // Zero frequent every-kick / every-crash shake or dizzying FOV pumping!
    if (!isEnvPreview && measureEndPulse > 0.002) {
      const vibY = Math.sin(measureEndDtSec * 46.0) * measureEndPulse * 0.036;
      const vibX = Math.cos(measureEndDtSec * 38.0 + 0.7) * measureEndPulse * 0.020;
      this.camera.position.x += vibX;
      this.camera.position.y += vibY;
    }

    const targetFov = isEnvPreview ? 42 : 40 - measureEndPulse * 0.48;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.flowingStaff.dispose();
    this.basketballNoteLayer.dispose();
    this.tacticalMarkerLayer.dispose();
    this.hitEffectsLayer.dispose();
    this.glowDiscTex.dispose();
    if (this.dustPoints) {
      this.dustPoints.geometry.dispose();
      (this.dustPoints.material as THREE.Material).dispose();
    }
    if (this.gymEnvRT) {
      this.gymEnvRT.dispose();
      this.gymEnvRT = null;
    }
    if (this.coastalEnvRT) {
      this.coastalEnvRT.dispose();
      this.coastalEnvRT = null;
    }
    if (this.loadedLightmapTex) {
      this.loadedLightmapTex.dispose();
      this.loadedLightmapTex = null;
    }
    this.disposeLoadedArena();
    this.nprEdgeMaterial.dispose();
    this.animePipeline.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
