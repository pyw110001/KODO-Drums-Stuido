import { beatWindow } from '../utils/hitWindow.js';
import * as THREE from 'three';
import {
  DRUM_PIECE_MAP, lodossDragon,
  type RhythmThemeConfig,
  type TimedDrumHit,
} from '@kodo/shared';
import {
  RHYTHM_VISIBLE_AHEAD_BEATS,
  RHYTHM_VISIBLE_BEHIND_BEATS,
  evaluateLanePoint,
  getBeatSpacing,
  offsetOnBeat,
  getNoteState,
  sampleRibbonCurve,
  sampleTrailPoints,
} from './RhythmPathMapping.js';
import { hashString, seededRandom } from '../utils/deterministic.js';
import { KatanaNotes } from './KatanaNotes.js';
import { ShurikenNotes } from './ShurikenNotes.js';
import { VectorNotes } from './VectorNotes.js';
import { DragonNotes, dragonRadii, DRAGON_LIFT } from './DragonNotes.js';
import { HeraldryNotes } from './HeraldryNotes.js';
import { HadokenNote } from './HadokenNote.js';
import { BehelitNote } from './BehelitNote.js';

const MAX_BALL_POOL = 72;
const MAX_HOLD_POOL = 24;
const TRAIL_SAMPLES = 14;
const HOLD_SEGMENTS = 18;
const BASE_BALL_RADIUS = 0.136;

// ---------------------------------------------------------------------------
// Stylized 90s Anime Rim-Lit Orange Basketball Shader
//   - Rich warm anime orange leather (#E57322) & crisp dark-brown seams (#3A1806)
//   - Warm sunlit upper-left hemisphere & burnt-sienna lower shadow bounce
//   - Golden Fresnel Rim Light (#FFE5A3 / #FFAD55) strictly on silhouette & glint
//   - Ball interior NEVER blows out pure white even at peak trigger!
// ---------------------------------------------------------------------------
const ANIME_BASKETBALL_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewPos;

  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mvPos.xyz;
    vViewNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const ANIME_BASKETBALL_FRAG = /* glsl */ `
  uniform sampler2D uAlbedoMap;
  uniform vec3 uLeatherColor;
  uniform vec3 uSeamColor;
  uniform vec3 uRimColor;
  uniform vec3 uHaloColor;
  uniform float uRimIntensity;
  uniform float uInk;
  uniform float uVariant;
  uniform vec3 uImpactTint;
  uniform float uApproachT;
  uniform float uTriggerGlow;
  uniform float uAccentBoost;
  uniform float uAlpha;

  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewPos;

  void main() {
    if (uAlpha < 0.008) discard;

    vec3 N = normalize(vViewNormal);
    vec3 V = normalize(-vViewPos);

    // Sample basketball texture (GLB leather map or procedural fallback)
    vec3 texSample = texture2D(uAlbedoMap, vUv).rgb;
    float luma = dot(texSample, vec3(0.299, 0.587, 0.114));

    // Separate crisp dark seams from pebbled leather cleanly (works for both GLB & procedural textures)
    float seamMask = smoothstep(0.155, 0.048, luma);
    float pebbleDetail = clamp((luma - 0.15) * 1.15, -0.14, 0.16);

    // Rich deep Slam Dunk anime mandarin-orange leather (kept < 0.92 linear so AgX preserves vivid saturation!)
    vec3 leather = uLeatherColor * (0.94 + pebbleDetail * 0.58);
    vec3 baseColor = mix(leather, uSeamColor, seamMask);

    // Sculpted 90s anime side-top sunlight for authentic spherical volume & deep shadow crescent
    vec3 L = normalize(vec3(-0.62, 0.72, 0.24));
    float ndotl = dot(N, L);
    float litRamp = smoothstep(-0.24, 0.68, ndotl);

    // Deep burnt-mahogany/amber shadow -> vibrant glossy anime orange highlight (zero pastel peach!)
    vec3 shadowTint = vec3(0.082, 0.022, 0.004);
    vec3 litTint = vec3(1.06, 0.92, 0.42);
    vec3 shaded = baseColor * mix(shadowTint, litTint, litRamp);

    // Subtle warm amber bounce from the glowing silk ribbon directly underneath
    vec3 B = normalize(vec3(0.10, -0.88, 0.46));
    float underBounce = max(0.0, dot(N, B)) * (1.0 - seamMask * 0.92);
    shaded += vec3(0.72, 0.24, 0.02) * underBounce * (0.14 + uApproachT * 0.09 + uTriggerGlow * 0.12);

    // Crisp glossy anime specular highlight on sunlit upper-left leather
    vec3 H = normalize(L + V);
    float specRaw = pow(max(dot(N, H), 0.0), 42.0) * (1.0 - seamMask * 0.92);
    float specAnime = smoothstep(0.22, 0.72, specRaw) * 0.68 + specRaw * 0.32;
    vec3 specular = vec3(1.22, 0.98, 0.56) * specAnime * (0.44 + uTriggerGlow * 0.48 + uAccentBoost * 0.18);

    // Unmistakable Warm Golden Fresnel Rim Light hugging the silhouette contour (reaches 1.45-1.85 HDR!)
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.35);
    float rimOuter = smoothstep(0.24, 0.76, fresnel);
    float rimCore = smoothstep(0.54, 0.93, fresnel);

    // Emphasize lower & side silhouette where the basketball glides over the champagne-gold silk ribbon
    float lowerBias = 0.76 + 0.38 * clamp(-N.y * 0.65 + 0.35, 0.0, 1.0);
    float rimEnv = uRimIntensity * lowerBias * (0.64 + uApproachT * 0.48 + uTriggerGlow * 0.85 + uAccentBoost * 0.32);
    vec3 rimGoldCore = vec3(1.52, 1.22, 0.52);
    vec3 rimLight = (uHaloColor * rimOuter * 0.54 + rimGoldCore * rimCore * 1.12) * rimEnv * (1.0 - seamMask * 0.40);

    // Restrained warm orange-gold trigger lift (interior stays strictly < 0.92 linear — NEVER washes out white!)
    float triggerWarmLift = uTriggerGlow * (0.07 + 0.06 * litRamp) * (1.0 - seamMask);
    vec3 interior = min(shaded + vec3(0.82, 0.30, 0.03) * triggerWarmLift, vec3(0.90, 0.38, 0.06));

    // Final linear HDR output: rich glossy anime orange interior + crisp blooming golden Fresnel rim!
    vec3 finalRgb = interior + specular + rimLight;
    float contour = 1.0-smoothstep(.12,.34,ndotv);
    finalRgb = mix(finalRgb,vec3(.056,.013,.011),contour*uInk*(1.-uTriggerGlow*.87));
    if(uVariant>.5){
      vec3 aura = uVariant>1.5 ? vec3(.025,.80,1.35) : vec3(1.55,.24,.036);
      float band = abs(fract(vUv.y*4.0+vUv.x*2.0)-.5);
      float line=1.-smoothstep(.025,.061,band);
      finalRgb = aura*(.14+.42*litRamp+.34*line+.8*rimOuter)+specular;
    }
    finalRgb += uTriggerGlow * uImpactTint * (.16+.48*rimCore);
    gl_FragColor = vec4(finalRgb, uAlpha);
  }
`;

// ---------------------------------------------------------------------------
// Deterministic Curved Comet Trail & Hold Ribbon Shader
// ---------------------------------------------------------------------------
const TRAIL_VERT = /* glsl */ `
  attribute float aAlpha;
  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    vUv = uv;
    vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TRAIL_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uAccentColor;
  uniform vec3 uHaloColor;
  uniform float uOpacity;
  uniform float uHdrBoost;

  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    // vUv.x = 0 at note head -> 1 at tail tip; vUv.y = 0..1 across trail width
    float d = abs(vUv.y - 0.5) * 2.0;
    float core = exp(-pow(d / 0.24, 2.0));
    float body = exp(-pow(d / 0.62, 1.8)) * smoothstep(1.0, 0.08, d);

    // Bright warm-white filament near the ball head tapering into rich golden-amber swoosh tail
    // NOTE: THREE.AdditiveBlending multiplies RGB by SrcAlpha automatically -> output vec4(col, alpha) (no double-alpha!)
    float headHot = exp(-vUv.x * 3.0);
    vec3 col = mix(uHaloColor, uAccentColor, smoothstep(1.0, 0.18, vUv.x)) * (0.55 + body * 0.85);
    col += mix(uAccentColor, uPrimaryColor, headHot) * core * (0.68 + headHot * 0.75) * uHdrBoost;

    float headFade = smoothstep(0.0, 0.035, vUv.x);
    float alpha = clamp((core * 0.78 + body * 0.46) * vAlpha * uOpacity * (0.42 + 0.58 * headFade), 0.0, 0.92);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const HOLD_RIBBON_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uPrimaryColor;
  uniform vec3 uAccentColor;
  uniform vec3 uHaloColor;
  uniform float uOpacity;

  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    float d = abs(vUv.y - 0.5) * 2.0;
    float edgeRail = exp(-pow((d - 0.72) / 0.18, 2.0)) * 0.75;
    float centerCore = exp(-pow(d / 0.26, 2.0)) * 0.55;
    float fill = smoothstep(1.0, 0.15, d) * 0.36;

    float shimmer = 0.82 + 0.24 * sin(vUv.x * 16.0 - uTime * 5.2);
    float endFade = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.78, vUv.x);

    vec3 col = uHaloColor * (0.42 + fill) + uAccentColor * (fill + edgeRail) * shimmer + uPrimaryColor * centerCore * 0.85;
    float alpha = clamp((fill + edgeRail * 0.55 + centerCore * 0.45) * vAlpha * endFade * uOpacity, 0.0, 0.65);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

function createStripIndices(segments: number): Uint16Array {
  const indices = new Uint16Array(segments * 6);
  for (let i = 0; i < segments; i++) {
    const b = i * 2;
    const o = i * 6;
    indices[o] = b;
    indices[o + 1] = b + 1;
    indices[o + 2] = b + 2;
    indices[o + 3] = b + 2;
    indices[o + 4] = b + 1;
    indices[o + 5] = b + 3;
  }
  return indices;
}

function createHighResAnimeBasketballTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const lat = (v - 0.5) * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);

    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const lon = (u - 0.5) * Math.PI * 2;
      const sx = cosLat * Math.cos(lon);
      const sy = cosLat * Math.sin(lon);
      const sz = sinLat;

      // Subtle deterministic pebbled basketball leather micro-grain
      const pebble =
        Math.sin(u * 320.0) * Math.sin(v * 160.0) * 0.5 +
        Math.sin(u * 510.0 + 1.3) * Math.cos(v * 255.0 - 0.7) * 0.5;

      // Authentic 8-panel basketball rubber ribs/seams
      const seamHalfW = 0.032;
      const ribDist = Math.min(
        Math.abs(sz),
        Math.abs(sy),
        Math.abs(Math.abs(sx) - (0.48 + 0.25 * (sz * sz - sy * sy)))
      );

      // Soft anti-aliased edge transition for crisp anime linework
      const seamBlend = THREE.MathUtils.smoothstep(ribDist, seamHalfW * 0.55, seamHalfW * 1.15);

      const idx = (y * w + x) * 4;
      const leatherR = 229 + pebble * 14;
      const leatherG = 115 + pebble * 9;
      const leatherB = 34 + pebble * 5;

      const seamR = 32;
      const seamG = 14;
      const seamB = 6;

      data[idx] = Math.min(255, Math.max(0, Math.round(seamR + (leatherR - seamR) * seamBlend)));
      data[idx + 1] = Math.min(255, Math.max(0, Math.round(seamG + (leatherG - seamG) * seamBlend)));
      data[idx + 2] = Math.min(255, Math.max(0, Math.round(seamB + (leatherB - seamB) * seamBlend)));
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

interface BallPoolEntry {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  bladeMaterial?: THREE.ShaderMaterial;
  shuriken?: ReturnType<ShurikenNotes['materials']>;
  vector?: ReturnType<VectorNotes['materials']>;
  heraldryMaterial?: THREE.ShaderMaterial;
  dragonMaterial?: THREE.ShaderMaterial;
  waveMaterial?: THREE.ShaderMaterial;
  pendantMaterial?: THREE.ShaderMaterial;
  trailMesh: THREE.Mesh;
  trailGeo: THREE.BufferGeometry;
  trailPositions: Float32Array;
  trailUvs: Float32Array;
  trailAlphas: Float32Array;
  trailMat: THREE.ShaderMaterial;
}

interface HoldPoolEntry {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  positions: Float32Array;
  uvs: Float32Array;
  alphas: Float32Array;
  material: THREE.ShaderMaterial;
}

export class BasketballNoteLayer {
  public readonly group = new THREE.Group();

  private ballsGroup = new THREE.Group();
  private trailsGroup = new THREE.Group();
  private holdsGroup = new THREE.Group();

  private fallbackGeometry: THREE.SphereGeometry;
  private fallbackTexture: THREE.CanvasTexture;
  private activeGeometry: THREE.BufferGeometry;
  private activeTexture: THREE.Texture;

  private blades?: KatanaNotes;
  private shuriken?: ShurikenNotes;
  private vector?: VectorNotes;
  private heraldry?: HeraldryNotes;
  private dragons?: DragonNotes;
  private wave?: HadokenNote;
  private pendant?: BehelitNote;
  private ballPool: BallPoolEntry[] = [];
  private holdPool: HoldPoolEntry[] = [];

  private leatherColor = new THREE.Color('#E35C0A');
  private seamColor = new THREE.Color('#1E0A02');
  private tmpRimColor = new THREE.Color('#FFE5A3');
  private tmpPrimaryColor = new THREE.Color('#FFF0CE');
  private tmpAccentColor = new THREE.Color('#E9BA73');
  private tmpHaloColor = new THREE.Color('#FFAD55');

  constructor() {
    this.group.name = 'BasketballNoteLayer';
    this.holdsGroup.name = 'HoldRibbons';
    this.trailsGroup.name = 'NoteTrails';
    this.ballsGroup.name = 'AnimeBasketballs';

    this.group.add(this.holdsGroup);
    this.group.add(this.trailsGroup);
    this.group.add(this.ballsGroup);

    this.fallbackGeometry = new THREE.SphereGeometry(BASE_BALL_RADIUS, 28, 20);
    this.fallbackTexture = createHighResAnimeBasketballTexture();
    this.activeGeometry = this.fallbackGeometry;
    this.activeTexture = this.fallbackTexture;

    this.initPools();
  }

  private initPools(): void {
    const trailIndices = createStripIndices(TRAIL_SAMPLES - 1);

    for (let i = 0; i < MAX_BALL_POOL; i++) {
      const material = new THREE.ShaderMaterial({
        vertexShader: ANIME_BASKETBALL_VERT,
        fragmentShader: ANIME_BASKETBALL_FRAG,
        uniforms: {
          uAlbedoMap: { value: this.activeTexture },
          uLeatherColor: { value: this.leatherColor.clone() },
          uSeamColor: { value: this.seamColor.clone() },
          uRimColor: { value: this.tmpRimColor.clone() },
          uHaloColor: { value: this.tmpHaloColor.clone() },
          uInk: {value:0},
          uVariant:{value:0},
          uImpactTint:{value:new THREE.Color(0)},
          uRimIntensity: { value: 1.15 },
          uApproachT: { value: 0 },
          uTriggerGlow: { value: 0 },
          uAccentBoost: { value: 0 },
          uAlpha: { value: 1.0 },
        },
        transparent: true,
        depthWrite: true,
      });

      const mesh = new THREE.Mesh(this.activeGeometry, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      this.ballsGroup.add(mesh);

      // Curved NoteTrail mesh paired 1:1 with pool slot
      const vertCount = TRAIL_SAMPLES * 2;
      const trailPositions = new Float32Array(vertCount * 3);
      const trailUvs = new Float32Array(vertCount * 2);
      const trailAlphas = new Float32Array(vertCount);

      const trailGeo = new THREE.BufferGeometry();
      trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
      trailGeo.setAttribute('uv', new THREE.BufferAttribute(trailUvs, 2));
      trailGeo.setAttribute('aAlpha', new THREE.BufferAttribute(trailAlphas, 1));
      trailGeo.setIndex(new THREE.BufferAttribute(trailIndices, 1));

      const trailMat = new THREE.ShaderMaterial({
        vertexShader: TRAIL_VERT,
        fragmentShader: TRAIL_FRAG,
        uniforms: {
          uPrimaryColor: { value: this.tmpPrimaryColor.clone() },
          uAccentColor: { value: this.tmpAccentColor.clone() },
          uHaloColor: { value: this.tmpHaloColor.clone() },
          uOpacity: { value: 0.68 },
          uHdrBoost: { value: 1.1 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const trailMesh = new THREE.Mesh(trailGeo, trailMat);
      trailMesh.visible = false;
      trailMesh.frustumCulled = false;
      trailMesh.renderOrder = 4;
      this.trailsGroup.add(trailMesh);

      this.ballPool.push({
        mesh,
        material,
        trailMesh,
        trailGeo,
        trailPositions,
        trailUvs,
        trailAlphas,
        trailMat,
      });
    }

    // HoldRibbon pool for sustained/quarter-or-longer drum notes
    const holdIndices = createStripIndices(HOLD_SEGMENTS);
    for (let i = 0; i < MAX_HOLD_POOL; i++) {
      const vertCount = (HOLD_SEGMENTS + 1) * 2;
      const positions = new Float32Array(vertCount * 3);
      const uvs = new Float32Array(vertCount * 2);
      const alphas = new Float32Array(vertCount);

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
      geometry.setIndex(new THREE.BufferAttribute(holdIndices, 1));

      const material = new THREE.ShaderMaterial({
        vertexShader: TRAIL_VERT,
        fragmentShader: HOLD_RIBBON_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uPrimaryColor: { value: this.tmpPrimaryColor.clone() },
          uAccentColor: { value: this.tmpAccentColor.clone() },
          uHaloColor: { value: this.tmpHaloColor.clone() },
          uOpacity: { value: 0.36 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(geometry, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      this.holdsGroup.add(mesh);

      this.holdPool.push({
        mesh,
        geometry,
        positions,
        uvs,
        alphas,
        material,
      });
    }
  }

  /**
   * Adopts the Blender-sculpted `basketball_note.glb` geometry & leather albedo map once loaded.
   * Normalizes geometry radius cleanly to `BASE_BALL_RADIUS` so scale remains uniform.
   */
  public setLoadedBasketballAsset(
    geometry: THREE.BufferGeometry | null,
    albedoMap: THREE.Texture | null
  ): void {
    if (geometry) {
      const normalized = geometry.clone();
      normalized.computeBoundingSphere();
      const r = normalized.boundingSphere?.radius || BASE_BALL_RADIUS;
      if (Math.abs(r - BASE_BALL_RADIUS) > 0.002) {
        const s = BASE_BALL_RADIUS / r;
        normalized.scale(s, s, s);
      }
      this.activeGeometry = normalized;
    } else {
      this.activeGeometry = this.fallbackGeometry;
    }

    this.activeTexture = albedoMap ?? this.fallbackTexture;

    for (const entry of this.ballPool) {
      entry.mesh.geometry = this.activeGeometry;
      entry.material.uniforms.uAlbedoMap.value = this.activeTexture;
    }
  }

  public preloadDragons(url: string) {
    return (this.dragons ??= new DragonNotes()).preload(url);
  }

  public update(
    timedHits: TimedDrumHit[],
    currentBeat: number,
    currentTimeSec: number,
    theme: RhythmThemeConfig
  ): void {
    const blades = theme.ballStyle === 'dual_katana' ? (this.blades ??= new KatanaNotes()) : null;
    const projectile = theme.ballStyle === 'shuriken' ? (this.shuriken ??= new ShurikenNotes())
      : theme.ballStyle === 'vector' ? (this.vector ??= new VectorNotes()) : null;
    const dragons = theme.ballStyle === 'lodoss_dragons' ? this.dragons : null;
    const heraldry = theme.ballStyle === 'heraldry' ? (this.heraldry ??= new HeraldryNotes()) : null;
    const wave = theme.ballStyle === 'hadoken'
      ? (this.wave ??= new HadokenNote(BASE_BALL_RADIUS))
      : null;
    const pendant = theme.ballStyle === 'behelit'
      ? (this.pendant ??= new BehelitNote(BASE_BALL_RADIUS))
      : null;
    this.tmpPrimaryColor.set(theme.primaryColor || '#FFF0CE');
    this.tmpAccentColor.set(theme.accentColor || '#E9BA73');
    this.tmpHaloColor.set(theme.haloColor || '#FFAD55');
    this.tmpRimColor.set('#FFE5A3').lerp(this.tmpPrimaryColor, 0.35);

    const noteScaleCfg = THREE.MathUtils.clamp(theme.noteScale ?? 1.0, 0.6, 1.5);
    const rimIntensity = THREE.MathUtils.clamp(theme.noteRimIntensity ?? 1.15, 0.1, 2.5);
    const rotSpeed = theme.noteRotationSpeed ?? 1.65;
    const scrollRate = theme.noteScrollRate ?? 1;
    const baseTrailBeats = THREE.MathUtils.clamp(theme.trailLength ?? 0.85, 0.0, 2.5);
    const baseTrailOpacity = wave || blades ? 0 : THREE.MathUtils.clamp(theme.trailOpacity ?? 0.68, 0.0, 1.0);

    // Pre-collect visible drum (non-cymbal) hits for clean neighbor spacing analysis (16th-note runs vs sparse hits)
    const visibleDrums: { hit: TimedDrumHit; index: number; staffSlot: number; deltaBeat: number }[] = [];

    const range = beatWindow(
      timedHits, currentBeat - RHYTHM_VISIBLE_BEHIND_BEATS,
      currentBeat + RHYTHM_VISIBLE_AHEAD_BEATS, true
    );
    for (let i = range.first; i < range.end; i++) {
      const hit = timedHits[i];
      const meta = DRUM_PIECE_MAP[hit.piece];
      const isCymbal = meta.group === 'hihat' || meta.group === 'crash' || meta.group === 'ride';
      if (isCymbal) continue;

      const deltaBeat = hit.globalBeat - currentBeat;
      const dur = hit.durationBeats ?? 0.5;
      // Keep hold notes visible until their tail clears the left exit
      if (deltaBeat + dur < -RHYTHM_VISIBLE_BEHIND_BEATS || deltaBeat > RHYTHM_VISIBLE_AHEAD_BEATS) {
        continue;
      }

      visibleDrums.push({
        hit,
        index: i,
        staffSlot: meta.staffSlot,
        deltaBeat,
      });
    }

    const dragonSizes = dragons ? dragonRadii(visibleDrums, theme, currentTimeSec) : null;
    let ballIdx = 0;
    let holdIdx = 0;

    for (let k = 0; k < visibleDrums.length && ballIdx < MAX_BALL_POOL; k++) {
      const item = visibleDrums[k];
      const { hit, index, staffSlot, deltaBeat } = item;
      const ageSec = currentTimeSec - hit.timeSec;
      const stateInfo = getNoteState(ageSec, deltaBeat, scrollRate);

      // Detect dense rapid 16th-note runs (neighbor drum hit within 0.30 beats) to prevent visual clumping
      let minNeighborBeats = 99;
      let nextGap = Infinity;
      for (let j = Math.max(0, k - 4); j < Math.min(visibleDrums.length, k + 5); j++) {
        if (j === k) continue;
        const other = visibleDrums[j];
        // Only a note in the same lane can collide with this wave's wake.
        if ((blades || projectile || heraldry || dragons) && other.staffSlot !== staffSlot) continue;
        if (wave && Math.abs(other.staffSlot - staffSlot) > 1) continue;
        const dt = other.hit.globalBeat - hit.globalBeat;
        if (dt > 0.02) nextGap = Math.min(nextGap, dt);
        const dtB = Math.abs(dt);
        if (dtB > 0.02 && dtB < minNeighborBeats) {
          minNeighborBeats = dtB;
        }
      }
      const isRapidRun = minNeighborBeats * getBeatSpacing(theme) <= 0.32;

      const sample = evaluateLanePoint(deltaBeat, staffSlot, theme, currentTimeSec);
      const visibilityAlpha = sample.alphaFade * stateInfo.releaseFade;

      if (visibilityAlpha > 0.01 && deltaBeat >= -RHYTHM_VISIBLE_BEHIND_BEATS) {
        const entry = this.ballPool[ballIdx++];
        const isAccent = hit.velocity >= 0.9 || hit.articulation === 'accent';

        // Scale discipline: kick slightly fuller, rapid 16th-note runs slightly sleeker for sharp countability
        const pieceScale = hit.piece === 'kick' ? 1.07 : hit.piece === 'snare' ? 1.02 : 0.98;
        const runCompact = wave
          ? Math.min(isRapidRun ? 0.90 : 1, (isRapidRun ? 0.88 : 1.16) / sample.perspectiveScale)
          : isRapidRun ? 0.9 : 1.0;

        // 4-state subtle scale choreography:
        // - upcoming: 1.0
        // - approaching: smooth tasteful anticipation 1.0 -> 1.06
        // - triggered: crisp localized pop 1.06 -> 1.11 (restrained, never bloating into neighbors!)
        // - released: settles gently back to 0.96 as it fades out
        let stateScale = 1.0;
        let recoil = stateInfo.triggerGlow;
        if (scrollRate < 1) {
          // Ease into contact over several frames instead of snapping the sword
          // and shield to the short flash. Both still peak at the actual hit.
          const pulse = Math.exp(-((ageSec / (ageSec < 0 ? 0.075 : 0.165)) ** 2));
          recoil = pulse * 0.55;
          stateScale = 1 + pulse * (isAccent ? 0.065 : 0.05);
        } else if (stateInfo.state === 'approaching') {
          stateScale = 1.0 + stateInfo.approachT * 0.06;
        } else if (stateInfo.state === 'triggered') {
          stateScale = 1.03 + stateInfo.triggerGlow * (isAccent ? 0.095 : 0.065);
        } else if (stateInfo.state === 'released') {
          stateScale = 0.94 + stateInfo.releaseFade * 0.08;
        }

        // Leave room for the pendant cap or the outer plasma contour.
        const finalScale = noteScaleCfg * pieceScale * runCompact * stateScale * (pendant || wave ? 0.957 : 1);
        // Keep the note seated on its ribbon and contact halo.
        const seatedLift = blades ? 0 : dragons ? DRAGON_LIFT : projectile || heraldry ? .035 : BASE_BALL_RADIUS * finalScale * 0.94;

        // Logical center strictly locked to RhythmPathMapping (spin NEVER shifts timing or center!)
        offsetOnBeat(sample.position, sample.normal, seatedLift, entry.mesh.position);
        entry.mesh.scale.setScalar(finalScale);

        const seedA = seededRandom(theme.loopDurationSec ? hashString(hit.id) : index * 13.7 + 1.1) * Math.PI * 2;
        if (!projectile && entry.trailMesh.material !== entry.trailMat) {
          entry.trailMesh.geometry = entry.trailGeo;
          entry.trailMesh.material = entry.trailMat;
          entry.trailMesh.position.set(0,0,0);
          entry.trailMesh.rotation.set(0,0,0);
          entry.trailMesh.scale.setScalar(1);
        }
        const face = dragons && lodossDragon(hit.piece);
        if (dragons && face && dragonSizes) {
          entry.dragonMaterial ??= dragons.material(entry.material.uniforms);
          entry.mesh.material = entry.dragonMaterial;
          dragons.pose(entry.mesh, face, ageSec, seedA, recoil, dragonSizes[k], finalScale, theme);
        } else if (heraldry) {
          entry.heraldryMaterial ??= heraldry.material(entry.material.uniforms);
          entry.mesh.material = entry.heraldryMaterial;
          heraldry.pose(entry.mesh, hit.piece !== 'kick', ageSec, seedA, recoil,
            getBeatSpacing(theme) * (-sample.position.z) * .134, minNeighborBeats, finalScale, theme);
        } else if (projectile) {
          const kind = theme.ballStyle === 'vector' ? 'vector' : 'shuriken';
          const materials = entry[kind] ??= projectile.materials(entry.material.uniforms);
          entry.mesh.material = materials.blade;
          entry.trailMesh.material = materials.trail;
          const {x,y,z} = sample.position;
          const dir = sample.tangent;
          const slope = (dir.y-dir.z*y/z)/(dir.x-dir.z*x/z);
          const beatWidth = getBeatSpacing(theme)*(-z)*.134;
          projectile.pose(entry.mesh, entry.trailMesh, staffSlot >= 4, ageSec, seedA, slope,
            beatWidth, minNeighborBeats, nextGap, finalScale, theme);
        } else if (blades) {
          entry.bladeMaterial ??= blades.material(entry.material.uniforms);
          entry.mesh.material = entry.bladeMaterial;
          const { x,y,z } = sample.position;
          const dir = sample.tangent;
          const slope = (dir.y-dir.z*y/z)/(dir.x-dir.z*x/z);
          blades.pose(entry.mesh, staffSlot >= 4, currentTimeSec, stateInfo.triggerGlow, slope,
            getBeatSpacing(theme), nextGap, theme, noteScaleCfg);
        } else if (wave) {
          entry.mesh.geometry = wave.geometry;
          entry.waveMaterial ??= wave.material(entry.material.uniforms);
          entry.mesh.material = entry.waveMaterial;
          wave.pose(entry.mesh, currentTimeSec, seedA, stateInfo.triggerGlow, sample.tangent, nextGap, baseTrailBeats);
        } else if (pendant) {
          entry.mesh.geometry = pendant.geometry;
          entry.pendantMaterial ??= pendant.material(entry.material.uniforms);
          entry.mesh.material = entry.pendantMaterial;
          pendant.pose(entry.mesh, currentTimeSec, seedA, stateInfo.triggerGlow);
        } else {
          entry.mesh.geometry = this.activeGeometry;
          entry.mesh.material = entry.material;
          const seedB = seededRandom(index * 29.3 + 4.7) * Math.PI * 2;
          const spinBoost = stateInfo.state === 'triggered' ? 0.45 * (1.0 - stateInfo.triggerGlow) : 0;
          entry.mesh.rotation.set(
            0.35 + seedA * 0.25 + currentTimeSec * rotSpeed * 0.95 + spinBoost,
            0.45 + seedB * 0.35 + currentTimeSec * rotSpeed * 1.35 + spinBoost * 1.4,
            -0.24 + Math.sin(currentTimeSec * rotSpeed * 0.55 + seedA) * 0.16
          );
        }

        const u = entry.material.uniforms;
        u.uRimColor.value.copy(this.tmpRimColor);
        u.uHaloColor.value.copy(this.tmpHaloColor);
        u.uVariant.value = theme.ballStyle==='cyber_core'?2:theme.ballStyle==='flame_orb'?1:0;
        u.uImpactTint.value.set(theme.hitColor??'#000000');
        u.uInk.value = theme.adaptiveSpacing ? .89 : 0;
        u.uRimIntensity.value = rimIntensity;
        u.uApproachT.value = stateInfo.approachT;
        u.uTriggerGlow.value = stateInfo.triggerGlow;
        u.uAccentBoost.value = isAccent ? 1.0 : 0.0;
        u.uAlpha.value = visibilityAlpha;
        entry.mesh.visible = true;

        // Deterministic Curved Comet Trail (sampled strictly from RhythmPathMapping!)
        let trailStateFactor = 0.0;
        if (stateInfo.state === 'upcoming') {
          // Sleek short golden swoosh behind upcoming basketballs (matches reference chord swooshes)
          trailStateFactor = 0.34;
        } else if (stateInfo.state === 'approaching') {
          trailStateFactor = 0.40 + stateInfo.approachT * 0.60;
        } else if (stateInfo.state === 'triggered') {
          trailStateFactor = 0.95 + stateInfo.triggerGlow * 0.20;
        } else {
          trailStateFactor = stateInfo.releaseFade * 0.72;
        }

        const effectiveTrailLen = Math.min(heraldry || dragons || (isRapidRun && !theme.loopDurationSec) ? nextGap * .8 : Infinity,
          baseTrailBeats * (isRapidRun ? 0.38 : isAccent ? 1.12 : 0.92));
        const trailOpacity = Math.min(0.92, baseTrailOpacity * trailStateFactor * 0.95) * visibilityAlpha;

        if (!projectile && effectiveTrailLen > 0.04 && trailOpacity > 0.015) {
          const pts = sampleTrailPoints(
            deltaBeat,
            staffSlot,
            effectiveTrailLen,
            TRAIL_SAMPLES,
            theme,
            currentTimeSec
          );
          const headHalfW = BASE_BALL_RADIUS * finalScale * (isRapidRun ? 0.50 : 0.78);

          for (let s = 0; s < TRAIL_SAMPLES; s++) {
            const p = pts[s];
            const taper = Math.pow(1.0 - p.t, 1.35);
            const hw = Math.max(0.005, headHalfW * taper);
            const lift = 0.015 + seatedLift * 0.24 * (1.0 - p.t);
            const center = offsetOnBeat(p.position, p.normal, lift, p.position);

            const v0 = s * 2;
            const v1 = v0 + 1;

            entry.trailPositions[v0 * 3] = center.x - p.binormal.x * hw;
            entry.trailPositions[v0 * 3 + 1] = center.y - p.binormal.y * hw;
            entry.trailPositions[v0 * 3 + 2] = center.z - p.binormal.z * hw;

            entry.trailPositions[v1 * 3] = center.x + p.binormal.x * hw;
            entry.trailPositions[v1 * 3 + 1] = center.y + p.binormal.y * hw;
            entry.trailPositions[v1 * 3 + 2] = center.z + p.binormal.z * hw;

            entry.trailUvs[v0 * 2] = p.t;
            entry.trailUvs[v0 * 2 + 1] = 0;
            entry.trailUvs[v1 * 2] = p.t;
            entry.trailUvs[v1 * 2 + 1] = 1;

            entry.trailAlphas[v0] = p.alphaFade;
            entry.trailAlphas[v1] = p.alphaFade;
          }

          (entry.trailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
          (entry.trailGeo.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
          (entry.trailGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;

          entry.trailMat.uniforms.uPrimaryColor.value.copy(this.tmpPrimaryColor);
          if (face) {
            entry.trailMat.uniforms.uAccentColor.value.set(face.color);
          } else if (heraldry) {
            entry.trailMat.uniforms.uAccentColor.value.setHex(hit.piece === 'kick' ? 0x458bff : 0xf05446);
          } else {
            entry.trailMat.uniforms.uAccentColor.value.copy(this.tmpAccentColor);
          }
          entry.trailMat.uniforms.uHaloColor.value.copy(this.tmpHaloColor);
          entry.trailMat.uniforms.uOpacity.value = trailOpacity;
          entry.trailMat.uniforms.uHdrBoost.value =
            1.02 + stateInfo.triggerGlow * 0.35 + (isAccent ? 0.14 : 0);
          entry.trailMesh.visible = true;
        } else if (!projectile) {
          entry.trailMesh.visible = false;
        }
      }

      // Sleek Translucent Champagne-Gold HoldRibbon for sustained/long drum hits (durationBeats >= 1.0)
      const durationBeats = hit.durationBeats ?? 0.5;
      if (durationBeats >= 1.0 && holdIdx < MAX_HOLD_POOL) {
        const startB = Math.max(-RHYTHM_VISIBLE_BEHIND_BEATS, deltaBeat);
        const endB = Math.min(RHYTHM_VISIBLE_AHEAD_BEATS, deltaBeat + durationBeats);
        if (endB - startB > 0.08) {
          const hold = this.holdPool[holdIdx++];
          const holdSamples = sampleRibbonCurve(
            staffSlot,
            startB,
            endB,
            HOLD_SEGMENTS,
            theme,
            currentTimeSec
          );
          const halfW = BASE_BALL_RADIUS * noteScaleCfg * 0.42;

          for (let s = 0; s <= HOLD_SEGMENTS; s++) {
            const p = holdSamples[s];
            const frac = s / HOLD_SEGMENTS;
            const center = offsetOnBeat(p.position, p.normal, 0.014, p.position);
            const v0 = s * 2;
            const v1 = v0 + 1;

            hold.positions[v0 * 3] = center.x - p.binormal.x * halfW;
            hold.positions[v0 * 3 + 1] = center.y - p.binormal.y * halfW;
            hold.positions[v0 * 3 + 2] = center.z - p.binormal.z * halfW;

            hold.positions[v1 * 3] = center.x + p.binormal.x * halfW;
            hold.positions[v1 * 3 + 1] = center.y + p.binormal.y * halfW;
            hold.positions[v1 * 3 + 2] = center.z + p.binormal.z * halfW;

            hold.uvs[v0 * 2] = frac;
            hold.uvs[v0 * 2 + 1] = 0;
            hold.uvs[v1 * 2] = frac;
            hold.uvs[v1 * 2 + 1] = 1;

            hold.alphas[v0] = p.alphaFade;
            hold.alphas[v1] = p.alphaFade;
          }

          (hold.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
          (hold.geometry.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
          (hold.geometry.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;

          hold.material.uniforms.uTime.value = currentTimeSec;
          hold.material.uniforms.uPrimaryColor.value.copy(this.tmpPrimaryColor);
          hold.material.uniforms.uAccentColor.value.copy(this.tmpAccentColor);
          hold.material.uniforms.uHaloColor.value.copy(this.tmpHaloColor);
          hold.material.uniforms.uOpacity.value =
            (0.15 + stateInfo.triggerGlow * 0.16) * Math.max(0.5, theme.laneOpacity);
          hold.mesh.visible = true;
        }
      }
    }

    // Hide unused pool entries
    for (let i = ballIdx; i < MAX_BALL_POOL; i++) {
      this.ballPool[i].mesh.visible = false;
      this.ballPool[i].trailMesh.visible = false;
    }
    for (let i = holdIdx; i < MAX_HOLD_POOL; i++) {
      this.holdPool[i].mesh.visible = false;
    }
  }

  public dispose(): void {
    this.blades?.dispose();
    this.shuriken?.dispose();
    this.vector?.dispose();
    this.heraldry?.dispose();
    this.dragons?.dispose();
    this.wave?.dispose();
    this.pendant?.dispose();
    this.fallbackGeometry.dispose();
    this.fallbackTexture.dispose();
    if (this.activeGeometry !== this.fallbackGeometry) {
      this.activeGeometry.dispose();
    }
    for (const entry of this.ballPool) {
      entry.material.dispose();
      entry.bladeMaterial?.dispose();
      entry.shuriken?.blade.dispose();
      entry.shuriken?.trail.dispose();
      entry.vector?.blade.dispose();
      entry.vector?.trail.dispose();
      entry.heraldryMaterial?.dispose();
      entry.dragonMaterial?.dispose();
      entry.waveMaterial?.dispose();
      entry.pendantMaterial?.dispose();
      entry.trailGeo.dispose();
      entry.trailMat.dispose();
    }
    for (const hold of this.holdPool) {
      hold.geometry.dispose();
      hold.material.dispose();
    }
  }
}
