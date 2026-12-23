import * as THREE from 'three';

export interface KamakuraAnimationConfig {
  /** Full repeating crossing cycle length in seconds (default 16.0s) */
  cycleSec: number;
  /** X position where Enoden train enters/starts (default +28m, traveling right->left matching <- arrow) */
  trainStartX: number;
  /** X position where Enoden train exits (default -28m) */
  trainEndX: number;
  /** Cycle timestamp (sec) when train begins visible approach along track */
  trainEnterSec: number;
  /** Cycle timestamp (sec) when train finishes clearing track */
  trainExitSec: number;
  /** Physical wheel radius in meters for rotation = distance / radius (Enoden 300-series: 0.43m) */
  wheelRadius: number;
  /** Local rotation axis for train wheels ('z' for X-axis travel in Three.js Y-up) */
  wheelAxis: 'x' | 'y' | 'z';
  /** Local hinge axis for crossing barrier arms */
  gateHingeAxis: 'x' | 'y' | 'z';
  /** Near gate delta angle (radians) from GLB resting pose to fully raised (~78 deg) */
  nearGateOpenDeltaRad: number;
  /** Far gate delta angle (radians) from GLB resting pose to fully raised (~78 deg) */
  farGateOpenDeltaRad: number;
  /** Whether GLB gates are modeled closed (true) or open (false) */
  gatesModeledClosed: boolean;
  /** Alternating red crossing light frequency in Hz (1.0 Hz = 60 flashes/min, authentic Japanese fumikiri) */
  signalFlashHz: number;
}

export const DEFAULT_KAMAKURA_ANIM_CONFIG: KamakuraAnimationConfig = {
  cycleSec: 16.0,
  trainStartX: 22.0,
  trainEndX: -44.0,
  trainEnterSec: 0.8,
  trainExitSec: 9.6,
  wheelRadius: 0.37,
  wheelAxis: 'z',
  gateHingeAxis: 'z',
  nearGateOpenDeltaRad: 1.38, // +79 deg upright (matches Blender Anim_GateArm_Near)
  farGateOpenDeltaRad: -1.38, // -79 deg upright (matches Blender Anim_GateArm_Far)
  gatesModeledClosed: true,
  signalFlashHz: 1.0,
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

// ---------------------------------------------------------------------------
// Custom Animated 90s Anime Shonan Ocean Shader (Deterministic from uTime!)
// Matches Reference Figure 1: turquoise-to-cerulean depth gradient, rolling
// coastal wave bands, white shoreline surf foam near the seawall, and
// dazzling animated sunlight-glitter sparkles across the water surface.
// ---------------------------------------------------------------------------
const SHONAN_OCEAN_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

uniform float uTime;

void main() {
  vUv = uv;
  vec3 pos = position;
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  // Subtle coastal swell displacement (purely deterministic from world pos & uTime)
  float swell =
    sin(wp.z * 0.28 + uTime * 1.35 + wp.x * 0.05) * 0.032 +
    sin(wp.z * 0.62 - uTime * 1.95 - wp.x * 0.08) * 0.014;
  wp.y += swell;
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SHONAN_OCEAN_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform float uColorWarmth;
uniform float uSaturation;
uniform float uShoreZ;
uniform float uSummer;
uniform float uFarZ;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbmWaves(vec2 p) {
  float v = 0.0;
  v += 0.55 * valueNoise(p);
  v += 0.30 * valueNoise(p * 2.13 + vec2(4.7, 1.9));
  v += 0.15 * valueNoise(p * 4.37 + vec2(-2.3, 6.1));
  return v;
}

void main() {
  // Normalized shore-to-horizon coordinate (0 = seawall edge, 1 = distant horizon)
  float spanZ = max(abs(uFarZ - uShoreZ), 20.0);
  float shoreDist = abs(vWorldPos.z - uShoreZ);
  float depthT = clamp(shoreDist / spanZ, 0.0, 1.0);
  float nearShore = 1.0 - smoothstep(0.0, 0.14, depthT);

  // Shonan coastal summer palette (rich turquoise-azure linear values calibrated for AgX)
  vec3 shallowTurquoise = vec3(0.032, 0.38, 0.52);
  vec3 midCerulean = vec3(0.015, 0.21, 0.46);
  vec3 deepOceanBlue = vec3(0.012, 0.14, 0.40);
  vec3 horizonMist = vec3(0.20, 0.52, 0.82);

  vec3 waterColor = mix(shallowTurquoise, midCerulean, smoothstep(0.02, 0.36, depthT));
  waterColor = mix(waterColor, deepOceanBlue, smoothstep(0.32, 0.78, depthT));

  // Horizontal coastal wave bands rolling gently shoreward
  float zDir = sign(uShoreZ - uFarZ);
  vec2 waveUv = vec2(vWorldPos.x * 0.12, vWorldPos.z * 0.34 - zDir * uTime * 0.48);
  float waveA = fbmWaves(waveUv);
  float waveB = fbmWaves(vec2(vWorldPos.x * 0.24 + 3.1, vWorldPos.z * 0.68 - zDir * uTime * 0.72));
  float waveCombined = waveA * 0.65 + waveB * 0.35;

  // Painterly anime cel wave-crest strips (elongated horizontally like 90s hand-painted sea backgrounds)
  float celWave = smoothstep(0.46, 0.64, waveCombined);
  float smoothWave = clamp((waveCombined - 0.35) * 1.4, 0.0, 1.0);
  float waveMask = mix(smoothWave, celWave, 0.75);

  vec3 crestHighlight = mix(vec3(0.16, 0.62, 0.72), vec3(0.14, 0.46, 0.74), smoothstep(0.05, 0.55, depthT));
  vec3 troughTint = waterColor * 0.74;
  waterColor = mix(troughTint, waterColor, 0.55 + 0.45 * waveA);
  waterColor = mix(waterColor, crestHighlight, waveMask * 0.42);

  // Crisp horizontal sunlit ripple lines (painterly gouache strokes)
  float streakNoise = valueNoise(vec2(vWorldPos.x * 0.22, vWorldPos.z * 1.45 - zDir * uTime * 0.85));
  float streakBand = smoothstep(0.66, 0.78, streakNoise) * (1.0 - smoothstep(0.55, 0.95, depthT));
  waterColor += vec3(0.12, 0.24, 0.28) * streakBand * 0.8;

  // White shoreline surf foam near the seawall
  float foamWave1 = sin(shoreDist * 0.75 - uTime * 2.1 + valueNoise(vec2(vWorldPos.x * 0.28, uTime * 0.35)) * 3.2);
  float foamWave2 = sin(shoreDist * 1.45 - uTime * 2.7 + valueNoise(vec2(vWorldPos.x * 0.55, 1.7)) * 2.6);
  float surfLine = smoothstep(0.58, 0.88, foamWave1) * smoothstep(26.0, 2.0, shoreDist);
  float innerFoam = smoothstep(7.5, 0.8, shoreDist) * (0.55 + 0.45 * smoothstep(0.1, 0.75, foamWave2));
  float foamMask = clamp(max(surfLine * 0.72, innerFoam), 0.0, 0.92);
  vec3 foamColor = vec3(0.86, 0.95, 0.98);
  waterColor = mix(waterColor, foamColor, foamMask);

  // Animated dazzling specular sunlight sparkles (Shonan signature glints matching Figure 1!)
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  vec3 sunDir = normalize(uSunDir);

  // Perturb normal slightly by wave ripples so sparkles dance across wave crests
  float nx = (valueNoise(vec2(vWorldPos.x * 0.75, vWorldPos.z * 1.2 - uTime * 1.4)) - 0.5) * 0.32;
  float nz = (valueNoise(vec2(vWorldPos.x * 0.95 + 7.1, vWorldPos.z * 1.8 - uTime * 1.85)) - 0.5) * 0.38;
  vec3 rippleNormal = normalize(vec3(nx, 1.0, nz));

  vec3 halfVec = normalize(sunDir + viewDir);
  float specBase = max(dot(rippleNormal, halfVec), 0.0);

  // Broad sun-glint corridor + cross-bay summer shimmer (visible cleanly from all 4 cameras)
  float sunPath = pow(specBase, 14.0) * 0.75 + pow(max(dot(vec3(0.0, 1.0, 0.0), halfVec), 0.0), 8.0) * 0.35;
  // Slightly favor the right/center sunlit bay matching Figure 1's sparkling sunlight sheet
  float bayGlint = smoothstep(-24.0, 22.0, vWorldPos.x) * 0.42 + 0.58;
  float glintEnvelope = clamp((sunPath * 1.45 + 0.38 * bayGlint) * (1.0 - smoothstep(0.68, 0.98, depthT)), 0.0, 1.35);

  // Multi-scale crisp twinkling star/diamond water glints
  vec2 spCoord1 = vec2(vWorldPos.x * 0.85, vWorldPos.z * 1.35);
  vec2 spCell1 = floor(spCoord1);
  vec2 spFrac1 = fract(spCoord1) - 0.5;
  float spSeed1 = hash21(spCell1);
  float twinkle1 = pow(max(0.0, sin(uTime * (2.6 + spSeed1 * 3.8) + spSeed1 * 42.0) * 0.5 + 0.5), 4.0);
  float diamond1 = smoothstep(0.32, 0.04, abs(spFrac1.x) * 0.75 + abs(spFrac1.y) * 1.35);
  float glint1 = diamond1 * twinkle1 * step(0.46, spSeed1);

  vec2 spCoord2 = vec2(vWorldPos.x * 1.95 + 13.7, vWorldPos.z * 2.85 - uTime * 0.45);
  vec2 spCell2 = floor(spCoord2);
  vec2 spFrac2 = fract(spCoord2) - 0.5;
  float spSeed2 = hash21(spCell2);
  float twinkle2 = pow(max(0.0, sin(uTime * (3.4 + spSeed2 * 4.5) + spSeed2 * 67.0) * 0.5 + 0.5), 3.0);
  float dot2 = smoothstep(0.36, 0.05, length(spFrac2 * vec2(0.8, 1.35)));
  float glint2 = dot2 * twinkle2 * step(0.54, spSeed2);

  // Fine shimmering glitter blanket on bright crests
  float microSparkle = pow(valueNoise(vec2(vWorldPos.x * 3.6, vWorldPos.z * 5.2 - uTime * 1.9)), 5.5) * 1.65;

  float totalGlint = (glint1 * 1.35 + glint2 * 1.1 + microSparkle * 0.8) * glintEnvelope;
  vec3 sparkleColor = vec3(1.75, 1.70, 1.50); // Crisp bright sun-white under AgX without runaway bloom
  waterColor += sparkleColor * totalGlint;

  // Restrained Fresnel sky sheen toward the distant horizon (keeps rich Shonan blue separation!)
  float fresnel = pow(1.0 - max(dot(vWorldNormal, viewDir), 0.0), 4.0);
  waterColor = mix(waterColor, horizonMist, clamp(fresnel * 0.28 + smoothstep(0.68, 0.99, depthT) * 0.45, 0.0, 0.62));

  if(uSummer>.5){
    vec3 dir=normalize(vWorldPos-cameraPosition);
    float path=exp(-pow(abs(dir.x-.255)*8.0,2.));
    float strip=valueNoise(vec2(vWorldPos.x*.4,vWorldPos.z*2.7-uTime*.85));
    vec3 paint=mix(vec3(.008,.255,.544),vec3(.010,.096,.345),smoothstep(.0,.34,depthT));
    waterColor=mix(paint,waterColor,.042)+vec3(.064,.16,.17)*smoothstep(.59,.72,strip);
    float glints=smoothstep(.69,.87,valueNoise(vec2(vWorldPos.x*2.2,vWorldPos.z*4.2-uTime)));
    waterColor+=vec3(3.72,3.89,3.46)*(path+.018)*(glints*.88+totalGlint*.38);
  }
  // Subtle warmth & saturation harmonization
  float w = clamp(uColorWarmth, -0.5, 0.5);
  waterColor *= vec3(1.0 + w * 0.14, 1.0 + w * 0.05, 1.0 - w * 0.10);
  float luma = dot(waterColor, vec3(0.2126, 0.7152, 0.0722));
  waterColor = mix(vec3(luma), waterColor, clamp(uSaturation, 0.5, 1.6));

  gl_FragColor = vec4(max(vec3(0.0), waterColor), 1.0);
}
`;

interface GateRig {
  node: THREE.Object3D;
  baseRotation: THREE.Euler;
  axis: 'x' | 'y' | 'z';
  openDeltaRad: number;
}

interface WheelRig {
  node: THREE.Object3D;
  baseRotation: THREE.Euler;
}

interface BreezeRig {
  node: THREE.Object3D;
  baseRotation: THREE.Euler;
  amplitude: number;
  speed: number;
  phase: number;
}

/**
 * 100% Deterministic Dynamic Animator for the Slam Dunk Kamakura Crossing (镰仓高校前) scene.
 * Drives:
 *  - Moving 2-car Enoden 356+305 train + physical wheel rotation + subtle rail suspension micro-bob
 *  - Lowering/raising yellow-black crossing barrier arms (with realistic settle bounce)
 *  - Alternating flashing red crossing lamps (~1.0 Hz) + glowing red directional arrow + synchronized red PointLights
 *  - Animated Shonan ocean sparkle & coastal surf shader
 *  - Gentle summer sea breeze on overhanging tree canopy & hydrangeas + subtle sky cloud drift
 */
export class KamakuraCrossingAnimator {
  private config: KamakuraAnimationConfig;
  private root: THREE.Object3D;

  // Moving train & wheels
  private trainRoot: THREE.Object3D | null = null;
  private trainBasePos = new THREE.Vector3();
  private trainBaseRot = new THREE.Euler();
  private wheelRigs: WheelRig[] = [];

  // Crossing barrier gates
  private gateRigs: GateRig[] = [];

  // Crossing warning lights & direction arrows
  private signalRedTopMeshes: THREE.Mesh[] = [];
  private signalRedBotMeshes: THREE.Mesh[] = [];
  private signalArrowMeshes: THREE.Mesh[] = [];
  private signalLights: THREE.PointLight[] = [];

  // Animated ocean water
  private oceanMeshes: THREE.Mesh[] = [];
  private oceanShaderMat: THREE.ShaderMaterial | null = null;

  // Living coastal breeze & sky drift
  private breezeRigs: BreezeRig[] = [];
  private skyDome: THREE.Object3D | null = null;
  private skyBaseRotY = 0;

  // Reusable colors
  private redOnColor = new THREE.Color('#FF443A');
  private redOffColor = new THREE.Color('#380A0D');
  private redEmissive = new THREE.Color('#FF1E18');
  private arrowEmissive = new THREE.Color('#FF2B22');

  constructor(
    arenaScene: THREE.Object3D,
    lightingLayer: THREE.Object3D,
    configOverrides?: Partial<KamakuraAnimationConfig>
  ) {
    this.root = arenaScene;
    this.config = { ...DEFAULT_KAMAKURA_ANIM_CONFIG, ...configOverrides };
    this.bindSceneNodes(lightingLayer);
  }

  private bindSceneNodes(lightingLayer: THREE.Object3D): void {
    this.root.updateMatrixWorld(true);

    // Track signal light anchor positions for synchronized PointLights
    const nearSignalPos = new THREE.Vector3();
    let hasNearSignal = false;
    const farSignalPos = new THREE.Vector3();
    let hasFarSignal = false;

    let breezeIdx = 0;

    this.root.traverse((obj) => {
      const name = obj.name || '';
      const lower = name.toLowerCase();

      // 1. Enoden train root (avoid matching child meshes if root already found)
      if (
        !this.trainRoot &&
        (name === 'Anim_EnodenTrain' ||
          lower === 'anim_enodentrain' ||
          (lower.startsWith('anim_enodentrain') && !lower.includes('wheel')))
      ) {
        this.trainRoot = obj;
        this.trainBasePos.copy(obj.position);
        this.trainBaseRot.copy(obj.rotation);
      }

      // 2. Train wheels
      if (lower.includes('anim_trainwheel') || lower.includes('train_wheel')) {
        this.wheelRigs.push({
          node: obj,
          baseRotation: obj.rotation.clone(),
        });
      }

      // 3. Crossing barrier gate arms
      if (lower.startsWith('anim_gatearm')) {
        const isFar = lower.includes('far');
        // Check optional Blender custom properties if exported in glTF extras/userData
        const ud = (obj.userData ?? {}) as Record<string, unknown>;
        const customAxis = ud.hingeAxis as 'x' | 'y' | 'z' | undefined;
        const customOpenRad = typeof ud.openDeltaRad === 'number' ? ud.openDeltaRad : undefined;

        this.gateRigs.push({
          node: obj,
          baseRotation: obj.rotation.clone(),
          axis: customAxis ?? this.config.gateHingeAxis,
          openDeltaRad:
            customOpenRad ??
            (isFar ? this.config.farGateOpenDeltaRad : this.config.nearGateOpenDeltaRad),
        });
      }

      // 4. Signal red lamps & direction arrows
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;

        if (lower.includes('anim_signalred')) {
          const isTop = lower.includes('top');
          const isBot = lower.includes('bot');
          if (isTop) {
            this.signalRedTopMeshes.push(mesh);
          } else if (isBot) {
            this.signalRedBotMeshes.push(mesh);
          } else {
            // Fallback: alternate by list index
            if (this.signalRedTopMeshes.length <= this.signalRedBotMeshes.length) {
              this.signalRedTopMeshes.push(mesh);
            } else {
              this.signalRedBotMeshes.push(mesh);
            }
          }

          if (lower.includes('near') && !hasNearSignal) {
            mesh.getWorldPosition(nearSignalPos);
            hasNearSignal = true;
          } else if (lower.includes('far') && !hasFarSignal) {
            mesh.getWorldPosition(farSignalPos);
            hasFarSignal = true;
          }
        } else if (lower.includes('anim_signalarrow')) {
          this.signalArrowMeshes.push(mesh);
        } else if (lower.includes('anim_oceanwater') || lower.includes('ocean_water')) {
          this.oceanMeshes.push(mesh);
        }
      }

      // 5. Sky dome
      if (!this.skyDome && (lower.includes('anim_skydome') || lower.includes('skydome'))) {
        this.skyDome = obj;
        this.skyBaseRotY = obj.rotation.y;
      }

      // 6. Coastal breeze foliage (only top-level foliage nodes so we don't double-sway nested children)
      const isFoliage =
        lower === 'summertree_crown' ||
        lower.startsWith('props_overhangtree') ||
        lower.startsWith('props_hydrangea') ||
        lower.startsWith('props_rightshrub') ||
        lower.includes('tree_canopy') ||
        lower.includes('hydrangea') ||
        lower.includes('shrub');
      if (isFoliage) {
        const parentLower = (obj.parent?.name || '').toLowerCase();
        const parentAlreadyFoliage =
          parentLower.startsWith('props_overhangtree') ||
          parentLower.startsWith('props_hydrangea') ||
          parentLower.startsWith('props_rightshrub');
        if (!parentAlreadyFoliage) {
          const isTree = lower.includes('tree');
          this.breezeRigs.push({
            node: obj,
            baseRotation: obj.rotation.clone(),
            amplitude: lower === 'summertree_crown' ? 0.003 : isTree ? 0.016 : 0.022,
            speed: isTree ? 0.85 + (breezeIdx % 3) * 0.14 : 1.15 + (breezeIdx % 4) * 0.16,
            phase: breezeIdx * 1.37,
          });
          breezeIdx++;
        }
      }
    });

    // Build custom animated Shonan ocean shader and attach to Anim_OceanWater
    if (this.oceanMeshes.length > 0) {
      const box = new THREE.Box3();
      for (const m of this.oceanMeshes) {
        box.expandByObject(m);
      }
      // Shore is the Z edge closest to the crossing (z ~ 0); horizon is the farthest Z edge
      const shoreZ = Math.abs(box.min.z) < Math.abs(box.max.z) ? box.min.z : box.max.z;
      const farZ = Math.abs(box.min.z) < Math.abs(box.max.z) ? box.max.z : box.min.z;

      this.oceanShaderMat = new THREE.ShaderMaterial({
        vertexShader: SHONAN_OCEAN_VERT,
        fragmentShader: SHONAN_OCEAN_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uSunDir: { value: new THREE.Vector3(0.261, 0.6826, -0.6826).normalize() },
          uColorWarmth: { value: 0.08 },
          uSaturation: { value: 1.12 },
          uSummer: {value: this.oceanMeshes[0].userData.summer ? 1 : 0},
          uShoreZ: { value: Number.isFinite(shoreZ) ? shoreZ : -10.5 },
          uFarZ: { value: Number.isFinite(farZ) ? farZ : -440.0 },
        },
        side: THREE.DoubleSide,
      });

      for (const mesh of this.oceanMeshes) {
        mesh.material = this.oceanShaderMat;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      }
    }

    // Create subtle synchronized red PointLights offset slightly below/in front of signal lamps
    // (short radius & low peak intensity so yellow crossbuck overhead NEVER tints orange!)
    if (hasNearSignal) {
      const pt = new THREE.PointLight('#FF241E', 0, 2.2, 2.0);
      pt.position.copy(nearSignalPos).add(new THREE.Vector3(0, -0.35, 0.55));
      lightingLayer.add(pt);
      this.signalLights.push(pt);
    }
    if (hasFarSignal) {
      const pt = new THREE.PointLight('#FF241E', 0, 2.2, 2.0);
      pt.position.copy(farSignalPos).add(new THREE.Vector3(0, -0.35, 0.55));
      lightingLayer.add(pt);
      this.signalLights.push(pt);
    }
  }

  /**
   * Returns ocean meshes so AnimeEnvMaterials & AnimeLinework leave the animated ocean shader untouched.
   */
  getOceanMeshes(): THREE.Mesh[] {
    return this.oceanMeshes;
  }

  /**
   * Updates all dynamic crossing elements deterministically for any `timeSec`.
   */
  update(
    timeSec: number,
    sunDir?: THREE.Vector3,
    colorWarmth = 0.08,
    saturation = 1.12
  ): void {
    const cfg = this.config;
    const cycleT = ((timeSec % cfg.cycleSec) + cfg.cycleSec) % cfg.cycleSec;

    // -----------------------------------------------------------------------
    // 1. Crossing Warning State (active 0.0s .. 10.2s, coastal calm 10.2s .. 16.0s)
    // -----------------------------------------------------------------------
    const warningActive = cycleT < 10.2;

    // -----------------------------------------------------------------------
    // 2. Enoden 356 + 305 Train Position, Wheel Rotation & Rail Micro-Bob
    // -----------------------------------------------------------------------
    if (this.trainRoot) {
      const travelDur = Math.max(0.5, cfg.trainExitSec - cfg.trainEnterSec);
      const u = (cycleT - cfg.trainEnterSec) / travelDur;
      const isVisible = cycleT >= cfg.trainEnterSec - 0.6 && cycleT <= cfg.trainExitSec + 0.5;
      this.trainRoot.visible = isVisible;

      const xPos = THREE.MathUtils.lerp(cfg.trainStartX, cfg.trainEndX, u);
      const deltaX = xPos - this.trainBasePos.x;

      // Subtle deterministic rail suspension micro-bob while gliding across tracks
      const bobY =
        Math.sin(timeSec * 14.5) * 0.0045 + Math.sin(timeSec * 23.0 + 1.1) * 0.0022;
      const rollZ = Math.sin(timeSec * 5.2) * 0.0018;

      this.trainRoot.position.set(
        xPos,
        this.trainBasePos.y + bobY,
        this.trainBasePos.z
      );
      this.trainRoot.rotation.set(
        this.trainBaseRot.x,
        this.trainBaseRot.y,
        this.trainBaseRot.z + rollZ
      );

      // Physical wheel rotation proportional to signed X displacement: rotZ = -deltaX / wheelRadius
      const wheelAngle = -deltaX / Math.max(0.1, cfg.wheelRadius);
      for (let i = 0; i < this.wheelRigs.length; i++) {
        const w = this.wheelRigs[i];
        w.node.rotation.copy(w.baseRotation);
        w.node.rotation[cfg.wheelAxis] = w.baseRotation[cfg.wheelAxis] + wheelAngle;
      }
    }

    // -----------------------------------------------------------------------
    // 3. Crossing Barrier Arms (0=closed horizontal, 1=open upright)
    //    - 0.0s .. 1.8s : smoothly lower (1 -> 0) + tiny mechanical bounce 1.8s .. 2.3s
    //    - 1.8s .. 10.0s: closed (0)
    //    - 10.0s .. 12.2s: smoothly raise (0 -> 1)
    //    - 12.2s .. 16.0s: open upright (1)
    // -----------------------------------------------------------------------
    let openFactor = 0.0;
    if (cycleT < 1.8) {
      openFactor = 1.0 - easeInOutCubic(cycleT / 1.8);
    } else if (cycleT < 2.35) {
      // Realistic damped mechanical settle bounce as gate hits stop buffer
      const dt = cycleT - 1.8;
      openFactor = Math.abs(Math.sin(dt * Math.PI * 3.6)) * Math.exp(-dt * 5.5) * 0.045;
    } else if (cycleT < 10.0) {
      openFactor = 0.0;
    } else if (cycleT < 12.2) {
      openFactor = easeInOutCubic((cycleT - 10.0) / 2.2);
    } else {
      openFactor = 1.0;
    }

    for (let i = 0; i < this.gateRigs.length; i++) {
      const g = this.gateRigs[i];
      g.node.rotation.copy(g.baseRotation);
      const delta = cfg.gatesModeledClosed
        ? openFactor * g.openDeltaRad
        : -(1.0 - openFactor) * g.openDeltaRad;
      g.node.rotation[g.axis] = g.baseRotation[g.axis] + delta;
    }

    // -----------------------------------------------------------------------
    // 4. Alternating Flashing Red Crossing Lights (~1.0 Hz) + Direction Arrow
    //    At 1.0 Hz: t=0.5s (Bot), 2.0s (Top), 3.5s (Bot), 5.0s (Top), 6.5s (Bot)
    // -----------------------------------------------------------------------
    const flashWave = Math.cos(timeSec * Math.PI * 2.0 * cfg.signalFlashHz);
    const topGlow = warningActive ? smoothstep(-0.18, 0.34, flashWave) : 0.0;
    const botGlow = warningActive ? smoothstep(-0.18, 0.34, -flashWave) : 0.0;
    const arrowGlow = warningActive
      ? 0.92 + 0.08 * Math.sin(timeSec * 5.0)
      : 0.0;

    this.applySignalLightState(this.signalRedTopMeshes, topGlow);
    this.applySignalLightState(this.signalRedBotMeshes, botGlow);
    this.applySignalArrowState(this.signalArrowMeshes, arrowGlow);

    // Restrained red spill light so yellow-black crossbuck stays 100% crisp yellow/charcoal
    // while adding only a subtle red kiss near the signal lamps & asphalt!
    const pulseIntensity = Math.max(topGlow, botGlow) * 0.14;
    for (let i = 0; i < this.signalLights.length; i++) {
      this.signalLights[i].intensity = pulseIntensity;
    }

    // -----------------------------------------------------------------------
    // 5. Animated Shonan Ocean Sparkle Shader
    // -----------------------------------------------------------------------
    if (this.oceanShaderMat) {
      this.oceanShaderMat.uniforms.uTime.value = timeSec;
      this.oceanShaderMat.uniforms.uColorWarmth.value = colorWarmth;
      this.oceanShaderMat.uniforms.uSaturation.value = saturation;
      if (sunDir && sunDir.lengthSq() > 1e-4) {
        (this.oceanShaderMat.uniforms.uSunDir.value as THREE.Vector3)
          .copy(sunDir)
          .normalize();
      }
      for (let i = 0; i < this.oceanMeshes.length; i++) {
        if (this.oceanMeshes[i].material !== this.oceanShaderMat) {
          this.oceanMeshes[i].material = this.oceanShaderMat;
        }
      }
    }

    // -----------------------------------------------------------------------
    // 6. Living Coastal Breeze (Tree Canopy & Hydrangeas) + Subtle Cloud Drift
    // -----------------------------------------------------------------------
    for (let i = 0; i < this.breezeRigs.length; i++) {
      const b = this.breezeRigs[i];
      const sway1 = Math.sin(timeSec * b.speed + b.phase);
      const sway2 = Math.sin(timeSec * b.speed * 1.73 + b.phase * 0.6) * 0.45;
      const sway = (sway1 + sway2) * b.amplitude;
      b.node.rotation.set(
        b.baseRotation.x + sway * 0.55,
        b.baseRotation.y + sway * 0.35,
        b.baseRotation.z + sway
      );
    }

    if (this.skyDome) {
      this.skyDome.rotation.y = this.skyBaseRotY + timeSec * 0.0022;
    }
  }

  private applySignalLightState(meshes: THREE.Mesh[], glow: number): void {
    const emissiveIntensity = 0.06 + glow * 4.55;
    for (let i = 0; i < meshes.length; i++) {
      const rawMat = meshes[i].material;
      const mats: THREE.Material[] = Array.isArray(rawMat) ? rawMat : [rawMat];
      for (let j = 0; j < mats.length; j++) {
        const std = mats[j] as THREE.MeshStandardMaterial;
        if (!std || !std.isMeshStandardMaterial) continue;
        std.color.copy(this.redOffColor).lerp(this.redOnColor, glow);
        std.emissive.copy(this.redEmissive);
        std.emissiveIntensity = emissiveIntensity;
        std.roughness = 0.22;
      }
    }
  }

  private applySignalArrowState(meshes: THREE.Mesh[], glow: number): void {
    const emissiveIntensity = 0.04 + glow * 3.1;
    for (let i = 0; i < meshes.length; i++) {
      const rawMat = meshes[i].material;
      const mats: THREE.Material[] = Array.isArray(rawMat) ? rawMat : [rawMat];
      for (let j = 0; j < mats.length; j++) {
        const std = mats[j] as THREE.MeshStandardMaterial;
        if (!std || !std.isMeshStandardMaterial) continue;
        if (std.map && !std.emissiveMap) {
          std.emissiveMap = std.map;
        }
        std.emissive.copy(this.arrowEmissive);
        std.emissiveIntensity = emissiveIntensity;
      }
    }
  }

  dispose(): void {
    for (let i = 0; i < this.signalLights.length; i++) {
      const l = this.signalLights[i];
      if (l.parent) l.parent.remove(l);
      l.dispose();
    }
    this.signalLights = [];
    if (this.oceanShaderMat) {
      this.oceanShaderMat.dispose();
      this.oceanShaderMat = null;
    }
  }
}
