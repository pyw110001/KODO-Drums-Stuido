import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EclipsePass } from './EclipsePass.js';
import { OfficePass } from './OfficePass.js';
import { DevilArms } from '../rhythm/DevilArms.js';
import { ChamplooPass } from './ChamplooPass.js';
import { KonohaPass } from './KonohaPass.js';
import { AeonNotes } from '../rhythm/AeonNotes.js';
import { TideglassPass } from './tideglass/TideglassPass.js';
import { LodossPass } from './LodossPass.js';
import { adessoBeat } from './LodossMotion.js';
import { Zoe2Pass } from './Zoe2Pass.js';
import { LionPass, battleBeat } from './LionPass.js';
import { LionFieldPass } from './lion/LionFieldPass.js';
import { HD_VALLEY } from './lion/atlas.js';
import { konohaScoreOpacity } from '../utils/konohaScoreOpacity.js';
import { exerciseWindow } from '../utils/exerciseWindow.js';
import { renderTiming } from '../utils/renderTiming.js';
import { readingDeltaAt, type ReadingTheme } from '../rhythm/readingLayout.js';
import { getBeatSpacing } from '../rhythm/RhythmPathMapping.js';
import { RyuPass } from './RyuPass.js';
import { chibiAtlasForStyle } from '../rhythm/ChibiHihatLayer.js';
import {
  LION_BPM, LODOSS_DRAGON_SHEET, AEON_SHEET,
  summerShot,
  getBeatsPerMeasure,
  getEnergyAtBeat,
  getResolvedAnimeStyle,
  getPlaybackRhythmTheme,
  getResolvedScene3D,
  findFirstHitIndexAtOrAfter,
  resolveScene3DId,
  type AnimeStyleConfig,
  type DrumScoreJSON,
  type HiHatVisualStyle,
  type Scene3DConfig,
  type Scene3DId,
  type ThemePackageJSON,
  type TimedDrumHit,
  type VerificationCameraId,
} from '@kodo/shared';
import { seededNoise } from '../utils/deterministic.js';
import { FlowingStaff } from '../rhythm/FlowingStaff.js';
import { BasketballNoteLayer } from '../rhythm/BasketballNoteLayer.js';
import { TacticalMarkerLayer } from '../rhythm/TacticalMarkerLayer.js';
import { HitEffectsLayer } from '../rhythm/HitEffectsLayer.js';
import { buildAnimeEnvMaterialRig, type AnimeEnvMaterialRig } from './AnimeEnvMaterials.js';
import { buildAnimeStructuralEdgeRig, type AnimeStructuralEdgeRig } from './AnimeLinework.js';
import { AnimePostPipeline } from './AnimePostPipeline.js';
import { KamakuraCrossingAnimator } from './KamakuraCrossingAnimator.js';

const DEFAULT_HIHAT_STYLE: Record<Scene3DId, HiHatVisualStyle> = {
  shohoku_gym: 'chibi_shohoku',
  kamakura_crossing: 'chibi_kamakura',
  berserk_eclipse: 'chibi_eclipse',
  dmc_office: 'chibi_dmc',
  champloo_sunset: 'chibi_champloo',
  konoha_village: 'chibi_konoha',
  zanarkand: 'chibi_ff10',
  lodoss_clouds: 'chibi_lodoss',
  zoe2_cockpit: 'chibi_zoe2',
  lion_charge: 'chibi_lion',
  ryu_shrine: 'chibi_ryu',
};

// These scenes bring their own camera, lighting and color grading.
type EnvironmentPassClass = typeof OfficePass | typeof ChamplooPass | typeof KonohaPass | typeof LionPass | typeof EclipsePass | typeof RyuPass | typeof Zoe2Pass | typeof LodossPass | typeof TideglassPass;
const ENVIRONMENT_PASSES: Partial<Record<Scene3DId, EnvironmentPassClass>> = {
  berserk_eclipse: EclipsePass,
  dmc_office: OfficePass,
  champloo_sunset: ChamplooPass,
  konoha_village: KonohaPass,
  zanarkand: TideglassPass,
  lodoss_clouds: LodossPass,
  zoe2_cockpit: Zoe2Pass,
  lion_charge: LionPass,
  ryu_shrine: RyuPass,
};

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

export class ScoreWorldEngine {
  private canvas: HTMLCanvasElement;
  private width: number;
  private height: number;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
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
  private readonly aeonNotes = new AeonNotes();
  private basketballNoteLayer: BasketballNoteLayer;
  private tacticalMarkerLayer: TacticalMarkerLayer;
  private hitEffectsLayer: HitEffectsLayer;

  // Loaded GLB & UV2 Lightmap assets
  private loader = new GLTFLoader();
  private textureLoader = new THREE.TextureLoader();
  private gymEnvRT: THREE.WebGLRenderTarget | null = null;
  private coastalEnvRT: THREE.WebGLRenderTarget | null = null;
  private activeSceneId: Scene3DId = 'shohoku_gym';
  private readonly devilArms = new DevilArms();
  private environmentPass: InstanceType<EnvironmentPassClass> | LionFieldPass | null = null;
  private assetGeneration = 0;
  private loadedArenaUrl: string | null = null;
  private loadedArenaScene: THREE.Object3D | null = null;
  private loadedLightmapUrl: string | null = null;
  private loadedLightmapTex: THREE.Texture | null = null;
  private animeMaterialRig: AnimeEnvMaterialRig | null = null;
  private animeEdgeRig: AnimeStructuralEdgeRig | null = null;
  private kamakuraAnimator: KamakuraCrossingAnimator | null = null;
  private tempSunDir = new THREE.Vector3();
  private glbCameras = new Map<Exclude<VerificationCameraId, 'game_orbit'>, CachedGlbCamera>();

  private loadedNoteUrl: string | null = null;

  // Cached deterministic score timing table
  private cachedScore?: DrumScoreJSON;
  private marginBars = 0;
  public assetWarning='';
  private timedHits: TimedDrumHit[] = [];
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, width: number, height: number, previewMode: boolean, renderScale: 1 | 2 = 1) {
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
    const dpr = previewMode ? 0.85 : renderScale;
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
    this.gameplayObjectsLayer.add(this.basketballNoteLayer.group, this.devilArms.group);
    this.gameplayObjectsLayer.add(this.tacticalMarkerLayer.group, this.aeonNotes.group);

    // Layer 5: Concentric Contact Halos, Delicate Sparks, Silky Connection Arcs & Warm Floor Lights
    this.hitEffectsLayer = new HitEffectsLayer();
    this.vfxLayer.add(this.hitEffectsLayer.group);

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
    if (!this.loadedArenaScene) return;

    const lmTex = this.loadedLightmapTex;
    if (lmTex) {
      lmTex.flipY = false;
      lmTex.colorSpace = THREE.SRGBColorSpace;
      lmTex.channel = 1; // Explicit glTF TEXCOORD_1 -> Three.js uv1
      lmTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      lmTex.needsUpdate = true;
    }

    // Only anime variants with a second UV set receive the lightmap.
    this.animeMaterialRig?.rebindLightmap(lmTex, 1.0);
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

  private disposeModel(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (m.customDepthMaterial) {
          m.customDepthMaterial.dispose();
          m.customDepthMaterial = undefined;
        }
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (mat) {
            for(const tex of Object.values(mat)) {
              if(tex instanceof THREE.Texture && !tex.isRenderTargetTexture) tex.dispose();
            }
            mat.dispose();
          }
        }
      }
    });
  }

  private disposeLoadedArena(): void {
    this.environmentPass?.dispose();
    this.environmentPass = null;
    this.loadedArenaUrl = null;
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
    this.glbCameras.clear();

    if (this.loadedArenaScene) {
      this.environmentLayer.remove(this.loadedArenaScene);
      this.disposeModel(this.loadedArenaScene);
      this.loadedArenaScene = null;
    }
  }

  setOfficeView(x:number, y:number, zoom:number): void {
    if(this.environmentPass instanceof OfficePass)this.environmentPass.trim.set(x,y,zoom);
  }

  setChamplooView(x: number, y: number, zoom: number): void {
    if (this.environmentPass instanceof ChamplooPass) this.environmentPass.trim.set(x, y, zoom);
  }

  setKonohaView(x: number, y: number, zoom: number): void {
    if (this.environmentPass instanceof KonohaPass) this.environmentPass.trim.set(x, y, zoom);
  }

  setTideglassView(x: number, y: number, zoom: number): void {
    if (this.environmentPass instanceof TideglassPass) this.environmentPass.trim.set(x, y, zoom);
  }

  private timeTideglass(pass: TideglassPass, score: DrumScoreJSON, time: number, config: Scene3DConfig) {
    this.ensureScoreTimedHits(score);
    pass.programme = config.tideglassProgramme ?? 0;
    // A short attack and a longer release let the water respond without
    // giving every high-frequency stroke a full-height pressure change.
    let pulse = 0;
    const first = findFirstHitIndexAtOrAfter(this.timedHits, time - .58);
    for (let i = first; i < this.timedHits.length; i++) {
      const {timeSec, velocity, piece} = this.timedHits[i];
      const age = time-timeSec;
      if (age < 0) break;
      const gain = piece === 'kick' ? 1 : piece === 'snare' ? .68 :
        piece.startsWith('tom') ? .51 : piece.startsWith('crash') ? .66 : .085;
      const energy = velocity*gain*(1-Math.exp(-age*48))*Math.exp(-age*7.6);
      pulse = Math.max(pulse, energy);
    }
    pass.pulse = pulse;
  }

  renderTideglassLandscape(time: number, config: Scene3DConfig, width: number, height: number, score: DrumScoreJSON): void {
    const pass = this.environmentPass;
    if (!(pass instanceof TideglassPass)) return;
    this.timeTideglass(pass, score, time, config);
    pass.shade = 0;
    this.drawLandscape(pass, time, config, width, height);
  }

  setLodossView(x: number, y: number, zoom: number): void {
    if (this.environmentPass instanceof LodossPass) this.environmentPass.trim.set(x, y, zoom);
  }

  renderLodossLandscape(
    time: number, config: Scene3DConfig, width: number, height: number, score: DrumScoreJSON
  ): void {
    const pass = this.environmentPass;
    if (!(pass instanceof LodossPass)) return;
    pass.songBeat = adessoBeat(score, renderTiming(score).clock.toBeat(time));
    pass.staffAmount = 0;
    this.drawLandscape(pass, time, config, width, height);
  }

  setZoe2View(x: number, y: number, zoom: number): void {
    if (this.environmentPass instanceof Zoe2Pass) this.environmentPass.trim.set(x, y, zoom);
  }

  renderZoe2Landscape(
    time: number, config: Scene3DConfig, width: number, height: number, score: DrumScoreJSON
  ): void {
    const pass = this.environmentPass;
    if (!(pass instanceof Zoe2Pass)) return;
    this.ensureScoreTimedHits(score);
    pass.setScore(score, this.timedHits, config.zoe2Motion, time, renderTiming(score).clock.toBeat(time));
    pass.shade = 0;
    this.drawLandscape(pass, time, config, width, height);
  }

  setLionView(x: number, y: number, zoom: number): void {
    const pass = this.environmentPass;
    if (pass instanceof LionPass || pass instanceof LionFieldPass) pass.trim.set(x, y, zoom);
  }

  renderLionLandscape(
    time: number, config: Scene3DConfig, width: number, height: number, score?: DrumScoreJSON
  ): void {
    const pass = this.environmentPass;
    if (!(pass instanceof LionPass)) return;
    pass.beat = score ? battleBeat(renderTiming(score).clock.toBeat(time), score) : time * LION_BPM / 60;
    pass.withStaff = false;
    this.drawLandscape(pass, time, config, width, height);
  }

  /** Standalone landscape view uses the full window, including the reference 4:3
   * and portrait. The scored edit and its render targets stay at project size. */
  renderKonohaLandscape(time: number, config: Scene3DConfig, width: number, height: number): void {
    const pass = this.environmentPass;
    if (!(pass instanceof KonohaPass)) return;
    pass.shade = 0;
    this.drawLandscape(pass, time, config, width, height);
  }

  private drawLandscape(
    pass: KonohaPass | LionPass | Zoe2Pass | LodossPass | TideglassPass, time: number, config: Scene3DConfig, width: number, height: number
  ): void {
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.renderer.setSize(width, height, false);
    }
    pass.update(time, config.verificationCamera, config.camera3d.orbitSpeed, config.camera3d.gymExposure);
    const toScreen = pass.renderToScreen;
    const target = this.renderer.getRenderTarget();
    try {
      pass.renderToScreen = true;
      pass.render(this.renderer, undefined, undefined);
    } finally {
      pass.renderToScreen = toScreen;
      this.renderer.setRenderTarget(target);
    }
  }

  restoreStageSize(): void {
    this.renderer.setSize(this.width, this.height, false);
  }

  async ensureAssetsLoaded(
    arenaUrl: string | undefined,
    noteModelUrl: string | undefined,
    resolveUrl: (raw: string) => string,
    lightmapUrl?: string,
    sceneIdHint?: Scene3DId,
    hihatStyle?: Scene3DConfig["hihatStyle"]
  ): Promise<void> {
    const generation = ++this.assetGeneration;
    const stale = () => this.disposed || generation !== this.assetGeneration;
    const nextSceneId = sceneIdHint ?? resolveScene3DId({ arenaModelUrl: arenaUrl } as Scene3DConfig);
    const EnvironmentPass = ENVIRONMENT_PASSES[nextSceneId];
    const atlas = chibiAtlasForStyle(hihatStyle ?? DEFAULT_HIHAT_STYLE[nextSceneId]);
    const hasSpriteFile = atlas === 'champloo' || atlas === 'dmc' || atlas === 'konoha' || atlas === 'lion' || atlas === 'zoe2' || atlas === 'lodoss' || atlas === 'ff10';
    const tasks: Promise<void>[] = atlas ? [this.tacticalMarkerLayer.preloadChibiAtlas(
      atlas, hasSpriteFile ? resolveUrl('/sprites/' + atlas + '.png') : undefined
    )] : [];
    if (nextSceneId === 'zanarkand') {
      tasks.push(this.aeonNotes.preload(resolveUrl(AEON_SHEET)));
    }
    if (nextSceneId === 'lodoss_clouds') {
      tasks.push(this.basketballNoteLayer.preloadDragons(resolveUrl(LODOSS_DRAGON_SHEET)));
    }
    if(nextSceneId==='dmc_office') tasks.push(this.devilArms.preload(resolveUrl('/sprites/dmc-arsenal.png')));
    let arenaChanged = false;
    let lightmapChanged = false;

    if (nextSceneId === 'lion_charge' && arenaUrl === HD_VALLEY && arenaUrl !== this.loadedArenaUrl) {
      tasks.push(LionFieldPass.load(resolveUrl).then(pass => {
        if (stale()) {
          pass.dispose();
          return;
        }
        this.disposeLoadedArena();
        this.environmentPass = pass;
        this.activeSceneId = nextSceneId;
        this.loadedArenaUrl = arenaUrl;
      }));
    } else if (arenaUrl && arenaUrl !== this.loadedArenaUrl) {
      const resolved = resolveUrl(arenaUrl);
      tasks.push(
        new Promise<void>((resolve,reject) => {
          this.loader.load(
            resolved,
            (gltf) => {
              if (stale()) {
                this.disposeModel(gltf.scene);
                resolve();
                return;
              }
              this.disposeLoadedArena();
              this.activeSceneId = nextSceneId;
              if (EnvironmentPass) {
                try {
                  this.environmentPass = new EnvironmentPass(gltf, this.renderer);
                  this.loadedArenaUrl = arenaUrl;
                  resolve();
                } catch (error) {
                  this.disposeModel(gltf.scene);
                  reject(error);
                }
                return;
              }
              this.configureSceneShadowAndFar(nextSceneId);

              const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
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
                  if (lower.includes('ocean')) m.userData.summer = arenaUrl.includes('_summer.glb');
                  m.castShadow = !noCastShadow;
                  m.receiveShadow = !noReceiveShadow;

                  // Prepare GLB textures and preserve double-sided geometry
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
                }
              });

              if(!gltf.scene.getObjectByProperty('isMesh',true)) {
                reject(new Error('场景中没有可渲染的网格'));
                return;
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
              if (stale()) return resolve();
              reject(new Error('无法加载场景模型 '+arenaUrl));
            }
          );
        })
      );
    }

    const effectiveLightmapUrl = EnvironmentPass ? '' : lightmapUrl?.trim() || '';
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
                if (stale()) {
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
                if (stale()) return resolve();
                this.assetWarning='光照贴图不可用，已使用实时光照';
                console.warn('[Kodo] '+this.assetWarning,effectiveLightmapUrl);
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
              if (stale()) {
                this.disposeModel(gltf.scene);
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
    if (stale()) return;

    // Re-bind UV2 lightmap whenever either the GLB arena or the lightmap texture changes
    if ((arenaChanged || lightmapChanged) && this.loadedArenaScene) {
      if (arenaChanged) {
        const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        this.animeMaterialRig = buildAnimeEnvMaterialRig(
          this.loadedArenaScene,
          maxAniso,
          this.activeSceneId,
          this.loadedArenaUrl?.includes("_summer.glb")
        );
        this.animeEdgeRig = buildAnimeStructuralEdgeRig(
          this.loadedArenaScene,
          this.activeSceneId
        );
      }
      this.applyLightmapToArena();
    }
  }

  private ensureScoreTimedHits(score: DrumScoreJSON): void {
    // Immutable React score changes invalidate middle hits and every warp marker.
    if (score !== this.cachedScore) {
      const window = exerciseWindow(score);
      this.timedHits = window.hits;
      this.marginBars = window.marginBars;
      this.cachedScore = score;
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
    if (this.activeSceneId !== sceneId) return;
    const isKamakura = sceneId === 'kamakura_crossing';
    const rhythmTheme: ReadingTheme = getPlaybackRhythmTheme(theme, sceneId, score);
    rhythmTheme.ballStyle = scene3d.noteStyle;
    if (scene3d.edition) {
      rhythmTheme.arcGain = scene3d.camera3d.arcGlowIntensity ?? 1;
      rhythmTheme.hitColor=scene3d.noteMaterial.hitEmissiveColor;
      rhythmTheme.cymbalGlow=scene3d.noteMaterial.cymbalHitColor;
    }
    const animeStyle = getResolvedAnimeStyle(theme, animeStyleOverride);

    const currentTimeSec = clipStartSec + frame / fps;
    const timing = renderTiming(score);
    const currentBeat = timing.clock.toBeat(currentTimeSec);
    const beatsPerMeasure = getBeatsPerMeasure(score);
    const sectionEnergy = getEnergyAtBeat(currentBeat, score);

    const isEnvPreview = Boolean(scene3d.environmentPreviewMode);
    const gymExposure = THREE.MathUtils.clamp(scene3d.camera3d.gymExposure ?? 1.0, 0.25, 1.8);
    const lightmapIntensity = THREE.MathUtils.clamp(scene3d.lightmapIntensity ?? 1.0, 0, 2.0);

    const arms = scene3d.noteStyle==='devil_arms' && sceneId==='dmc_office';
    const hr = sceneId==='dmc_office' && score.meta.title==='Devils Never Cry (HR Ver.)' && score.audio.durationSec===216.479;
    if (ENVIRONMENT_PASSES[sceneId]) {
      if (!this.environmentPass) return;
      if (this.environmentPass instanceof ChamplooPass) {
        this.environmentPass.luvSic = score.meta.title === 'Luv Sic Part 3' && score.audio.durationSec === 299.642;
        if (this.environmentPass.luvSic) {
          // The last pickup leaves the frame before the staff dissolves.
          const fadeOut = THREE.MathUtils.smoothstep(currentTimeSec, 201.35, 202.75);
          const fadeIn = THREE.MathUtils.smoothstep(currentTimeSec, 207.12, 208.58);
          // Let the silhouettes carry the final silence after the recording fades.
          const outro = THREE.MathUtils.smoothstep(currentTimeSec, 292.2, 299.1);
          rhythmTheme.scoreOpacity = (1 - fadeOut * (1 - fadeIn)) * (1 - outro);
          rhythmTheme.laneOpacity *= rhythmTheme.scoreOpacity;
          rhythmTheme.ribbonOpacity *= rhythmTheme.scoreOpacity;
          rhythmTheme.bloomIntensity *= rhythmTheme.scoreOpacity;
        }
      }
      if (this.environmentPass instanceof LionFieldPass) {
        rhythmTheme.lionField = true;
        this.environmentPass.setBattle(score, battleBeat(currentBeat, score), sectionEnergy, !isEnvPreview);
      } else if (this.environmentPass instanceof LionPass) {
        // Seek and render jobs use the same beat, including any per-song warp points.
        this.environmentPass.beat = battleBeat(currentBeat, score);
        this.environmentPass.withStaff = !isEnvPreview;
      }
      if (this.environmentPass instanceof TideglassPass) {
        this.timeTideglass(this.environmentPass, score, currentTimeSec, scene3d);
        const opacity = konohaScoreOpacity(this.timedHits, currentTimeSec);
        this.environmentPass.shade = isEnvPreview ? 0 : scene3d.scoreSurface.glassOpacity * opacity;
        rhythmTheme.scoreOpacity = opacity;
        rhythmTheme.laneOpacity *= opacity;
        rhythmTheme.ribbonOpacity *= opacity;
        rhythmTheme.bloomIntensity *= opacity;
      }
      if (this.environmentPass instanceof LodossPass) {
        const beat = adessoBeat(score, currentBeat);
        this.environmentPass.songBeat = beat;
        let opacity = 1;
        if (beat !== undefined) {
          const hits = timing.hits;
          const untilFirst = (hits[0]?.timeSec ?? Infinity) - currentTimeSec;
          opacity = konohaScoreOpacity(hits, currentTimeSec)
            * (1 - THREE.MathUtils.smoothstep(untilFirst, 1.1, 2.15));
          rhythmTheme.scoreOpacity = opacity;
          rhythmTheme.laneOpacity *= opacity;
          rhythmTheme.ribbonOpacity *= opacity;
          rhythmTheme.bloomIntensity *= opacity;
        }
        this.environmentPass.staffAmount = isEnvPreview ? 0 : opacity;
      }
      if (this.environmentPass instanceof KonohaPass || this.environmentPass instanceof Zoe2Pass) {
        this.ensureScoreTimedHits(score);
        let opacity = konohaScoreOpacity(this.timedHits, currentTimeSec);
        if (this.environmentPass instanceof Zoe2Pass) {
          this.environmentPass.setScore(score, this.timedHits, scene3d.zoe2Motion, currentTimeSec, currentBeat);
          // During the long vocal introduction, keep both silhouettes unobstructed.
          const first = this.timedHits[0]?.timeSec ?? Infinity;
          opacity *= 1 - THREE.MathUtils.smoothstep(first - currentTimeSec, 1.2, 3.15);
        }
        this.environmentPass.shade = isEnvPreview ? 0 : opacity;
        rhythmTheme.scoreOpacity = opacity;
        rhythmTheme.laneOpacity *= opacity;
        rhythmTheme.ribbonOpacity *= opacity;
        rhythmTheme.bloomIntensity *= opacity;
      }
      if(this.environmentPass instanceof OfficePass) {
        const s=THREE.MathUtils.smoothstep;
        const opacity=hr?(1-s(currentTimeSec,90.2,91.8)*(1-s(currentTimeSec,126.1,127.9)))*(1-s(currentTimeSec,193,195.6)):1;
        rhythmTheme.scoreOpacity=opacity;
        rhythmTheme.bloomIntensity*=opacity;
        this.environmentPass.shade = isEnvPreview?0:scene3d.scoreSurface.glassOpacity*opacity;
        this.ensureScoreTimedHits(score);
        let pulse = 0;
        const first = findFirstHitIndexAtOrAfter(this.timedHits, currentTimeSec - .36 - 1e-7);
        for (let i = first; i < this.timedHits.length; i++) {
          const hit = this.timedHits[i];
          const age = currentTimeSec - hit.timeSec;
          if (age < 0) break;
          if (age < .36 && (hit.piece === 'kick' || hit.piece === 'snare')) {
            pulse = Math.max(pulse, hit.velocity * Math.exp(-age * 10));
          }
        }
        this.environmentPass.pulse = pulse;
      }
      this.environmentPass.update(currentTimeSec, scene3d.verificationCamera,
        scene3d.camera3d.orbitSpeed ?? 1, gymExposure);
      // The GLB owns its framing. Keep the score in stable camera space.
      this.camera.position.set(0, 0, 0);
      this.camera.quaternion.identity();
      // Match the gym's 40° score projection independently of the background lens.
      const lowStaff = sceneId === 'champloo_sunset' || sceneId === 'konoha_village' || sceneId === 'lion_charge' || sceneId === 'zoe2_cockpit' || sceneId === 'lodoss_clouds' || sceneId === 'zanarkand';
      this.camera.fov = sceneId === 'dmc_office' || lowStaff ? 40 : 41;
      // Leave room for the bass lane and the progress strip at the bottom.
      this.camera.setViewOffset(this.width, this.height, 0, sceneId==='dmc_office' ? -.009*this.height : lowStaff ? 0 : this.height * 0.085, this.width, this.height);
    } else {
      if (this.camera.view?.enabled) this.camera.clearViewOffset();
      // 0. Color Management & Tone Mapping (AgX or ACESFilmic)
      const targetToneMapping =
        (scene3d.toneMapping ?? 'agx') === 'aces'
          ? THREE.ACESFilmicToneMapping
          : THREE.AgXToneMapping;
      if (this.renderer.toneMapping !== targetToneMapping) {
        this.renderer.toneMapping = targetToneMapping;
      }

      // Hand-painted environment, contour lines and afternoon sunlight.
      this.renderer.toneMappingExposure = (isKamakura ? 1.08 : 1.18) * gymExposure;
      (this.scene.background as THREE.Color).set(isKamakura ? '#58A8E6' : '#EEF4F2');
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.set(isKamakura ? '#C2E2F5' : '#F2ECE0');
        this.scene.fog.density = isKamakura ? 0.00042 : 0.0009;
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

      // Update Kamakura Crossing dynamic animation (100% deterministic from currentTimeSec!)
      if (this.kamakuraAnimator && isKamakura) {
        this.kamakuraAnimator.update(
          currentTimeSec,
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

      // Resolve the current projection before sizing camera-local rhythm sprites.
      const shot = scene3d.edition === 'summer' ? summerShot(score, currentBeat, scene3d) : null;
      if (shot) {
        this.camera.position.set(shot[0], shot[1], shot[2]);
        this.camera.lookAt(shot[3], shot[4], shot[5]);
        this.camera.fov = shot[6];
        this.camera.updateProjectionMatrix();
      } else {
        this.updateCinemaCamera(currentTimeSec, scene3d, isEnvPreview, sceneId);
      }
    }

    // Hide the score and effects when previewing the environment alone.
    this.scoreRig.visible = !isEnvPreview;
    this.rhythmTrackLayer.visible = !isEnvPreview;
    this.gameplayObjectsLayer.visible = !isEnvPreview;
    this.vfxLayer.visible = !isEnvPreview && !arms;
    this.devilArms.group.visible=arms;
    const aeonDrums = sceneId === 'zanarkand' && scene3d.noteStyle === 'aeon_heads';
    this.aeonNotes.group.visible = aeonDrums;
    this.basketballNoteLayer.group.visible = !arms && !aeonDrums;

    if (isEnvPreview) {
      this.hitEffectsLayer.resetLights();
    } else {
      this.ensureScoreTimedHits(score);
      if (this.marginBars) rhythmTheme.loopDurationSec = timing.duration;
      if (!score.audio.metronomeExercise && rhythmTheme.adaptiveSpacing !== false) {
        rhythmTheme.readingDelta = readingDeltaAt(this.timedHits, currentBeat, getBeatSpacing(rhythmTheme));
      }

      // Keep identity rig anchored strictly to camera for RhythmPathMapping camera-local space
      this.scoreRig.position.set(0, 0, 0);
      this.scoreRig.rotation.set(0, 0, 0);
      this.scoreRig.scale.setScalar(1);

      // Layer 5: Evaluate active hit ripples, sparks, silk arcs & localized trigger pulse
      const { triggerPulse } = arms && this.environmentPass instanceof OfficePass
        ? {triggerPulse:this.environmentPass.pulse}
        : this.hitEffectsLayer.update(
        this.timedHits,
        currentBeat,
        currentTimeSec,
        rhythmTheme,
        scene3d.hihatStyle !== 'tactical'
      );

      // Layer 3: Update 4-layer ethereal champagne-gold silk ribbons & curved measure ticks
      this.flowingStaff.update(
        currentBeat + this.marginBars * beatsPerMeasure,
        beatsPerMeasure,
        score.meta.totalMeasures + 2 * this.marginBars,
        currentTimeSec,
        triggerPulse,
        rhythmTheme
      );

      // Layer 4: Update stylized anime rim-lit basketballs, curved trails, hold ribbons & Shohoku 5 Chibi / tactical markers
      if(arms)this.devilArms.update(this.timedHits,currentBeat,currentTimeSec,rhythmTheme,this.camera,hr);
      else if (!aeonDrums) this.basketballNoteLayer.update(this.timedHits, currentBeat, currentTimeSec, rhythmTheme);
      if (aeonDrums) {
        this.aeonNotes.update(this.timedHits, currentBeat, currentTimeSec, rhythmTheme,
          this.camera.projectionMatrix.elements[5]);
      }
      this.tacticalMarkerLayer.update(
        this.timedHits,
        currentBeat,
        currentTimeSec,
        rhythmTheme,
        scene3d.hihatStyle,
        this.camera.projectionMatrix.elements[5]
      );
    }

    // Render synchronously for 100% Remotion frame determinism
    const gameplayBloomStrength = isEnvPreview
      ? 0.0
      : THREE.MathUtils.clamp(rhythmTheme.bloomIntensity, 0.0, 1.5) *
        (0.92 + sectionEnergy * 0.12);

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
      frame: Math.round(currentTimeSec * 60),
      isEnvPreview,
      bloomStrength: gameplayBloomStrength,
      summer: scene3d.edition === "summer",
      staffShade: scene3d.scoreSurface.glassOpacity,
      environmentPass: this.environmentPass,
      sceneId,
    });
  }

  private updateCinemaCamera(
    timeSec: number,
    scene3d: Scene3DConfig,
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

      const targetFov = baseCam?.fov ?? fallback.fov;
      if (Math.abs(this.camera.fov - targetFov) > 0.000001) {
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

    const targetFov = isEnvPreview ? 42 : 40;
    if (Math.abs(this.camera.fov - targetFov) > 0.000001) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.flowingStaff.dispose();
    this.devilArms.dispose();
    this.aeonNotes.dispose();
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
    this.sunLight.shadow.dispose();
    this.animePipeline.dispose();
    // StrictMode can construct another renderer on the same canvas.
    const gl = this.renderer.getContext();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this.renderer.dispose();
  }
}
