import * as THREE from 'three';
import {
  DRUM_PIECE_MAP,
  findFirstHitIndexAtOrAfter,
  type DrumPiece,
  type RhythmThemeConfig,
  type TimedDrumHit,
} from '@kodo/shared';
import {
  evaluateLanePoint,
  offsetOnBeat,
  RHYTHM_VISIBLE_AHEAD_BEATS,
  RHYTHM_VISIBLE_BEHIND_BEATS,
} from './RhythmPathMapping.js';
import { hashString, seededRandom } from '../utils/deterministic.js';

const MAX_RIPPLE_POOL = 18;
const MAX_ARC_POOL = 16;
const ARC_SEGMENTS = 22;
const MAX_PARTICLES = 240;
const MAX_HIT_LIGHTS = 3;

// At fractional seconds per beat, the clock and a time-shifted copy of the
// same attack can differ by a few ulps. Both must trigger on the same frame.
function attackAge(now: number, attack: number): number {
  const dt = now - attack;
  return Math.abs(dt) < 1e-9 ? 0 : dt;
}

// ---------------------------------------------------------------------------
// Concentric Double-Ring Golden Contact Halo Shader (flat/tangent to ribbon)
// ---------------------------------------------------------------------------
const RIPPLE_VERT = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIPPLE_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uAccentColor;
  uniform vec3 uHaloColor;
  uniform float uProgress;    // 0 -> 1 over ripple lifetime
  uniform float uIntensity;
  uniform float uIsAccent;

  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    // Smooth ease-out radial expansion for crisp double concentric golden rings
    float ease = 1.0 - pow(1.0 - clamp(uProgress, 0.0, 1.0), 2.35);
    float outerR = mix(0.28, 0.90, ease);
    float innerR = mix(0.16, 0.64, ease);

    float outerRing = exp(-pow((r - outerR) / (0.048 + 0.015 * uIsAccent), 2.0));
    float innerRing = exp(-pow((r - innerR) / 0.036, 2.0)) * 0.85;

    // Warm golden contact pool directly underneath the triggered basketball
    float contactPool = exp(-r * r * mix(6.5, 11.5, ease)) * (1.0 - ease * 0.72) * 0.58;

    // Soft ring aura bridging the concentric rings
    float ringBandAura = exp(-pow((r - (outerR + innerR) * 0.5) / 0.16, 2.0)) * 0.22;

    float fade = pow(max(0.0, 1.0 - uProgress), 1.55);
    float accentBoost = 1.0 + uIsAccent * 0.32;

    // Only the razor-crisp thin ring peaks cross selective bloom threshold (1.26)
    // NOTE: THREE.AdditiveBlending multiplies RGB by SrcAlpha -> output vec4(col, alpha) (no double-alpha!)
    vec3 col = vec3(0.0);
    col += uHaloColor * (contactPool * 0.88 + ringBandAura * 0.95);
    col += uAccentColor * (outerRing * 0.92 + innerRing * 0.78);
    col += uPrimaryColor * (outerRing * 0.68 + innerRing * 0.72) * accentBoost;

    float alpha = clamp((outerRing * 0.88 + innerRing * 0.72 + contactPool * 0.45 + ringBandAura * 0.28) * fade * uIntensity, 0.0, 0.92);
    if (alpha < 0.004) discard;

    gl_FragColor = vec4(col * (1.06 + uIsAccent * 0.20), alpha);
  }
`;

// ---------------------------------------------------------------------------
// Silky Parabolic Connection Arc Shader (thin golden light thread)
// ---------------------------------------------------------------------------
const ARC_VERT = /* glsl */ `
  attribute float aAlpha;
  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    vUv = uv;
    vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ARC_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uAccentColor;
  uniform vec3 uHaloColor;
  uniform float uOpacity;

  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    // vUv.x = 0 (tail) -> 1 (leading pearl head), vUv.y = 0..1 across filament width
    float d = abs(vUv.y - 0.5) * 2.0;
    float core = exp(-pow(d / 0.26, 2.0));
    float halo = exp(-pow(d / 0.78, 1.7)) * smoothstep(1.0, 0.05, d) * 0.45;

    float headHot = smoothstep(0.45, 1.0, vUv.x);
    float tailFade = smoothstep(0.0, 0.28, vUv.x);

    vec3 col = uHaloColor * halo * 0.68 + uAccentColor * core * 0.82 + uPrimaryColor * core * (0.58 + headHot * 0.82);
    float alpha = clamp((core * 0.84 + halo * 0.36) * tailFade * vAlpha * uOpacity, 0.0, 0.92);
    if (alpha < 0.004) discard;

    gl_FragColor = vec4(col, alpha);
  }
`;

function createSoftSparkTexture(): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0.0, 'rgba(255, 255, 245, 1.0)');
  g.addColorStop(0.24, 'rgba(255, 240, 206, 0.82)');
  g.addColorStop(0.58, 'rgba(255, 173, 85, 0.22)');
  g.addColorStop(1.0, 'rgba(255, 150, 60, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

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

function resolveEffectSlot(piece: DrumPiece): number {
  const meta = DRUM_PIECE_MAP[piece];
  const isCymbal = meta.group === 'hihat' || meta.group === 'crash' || meta.group === 'ride';
  if (!isCymbal) return meta.staffSlot;
  switch (piece) {
    case 'crash_2':
      return 10.65;
    case 'crash_1':
      return 10.45;
    case 'hihat_open':
    case 'hihat_closed':
      return 9.95;
    case 'ride_bell':
    case 'ride':
      return 9.75;
    case 'hihat_pedal':
      return -1.05;
    default:
      return 9.9;
  }
}

interface VoiceArcLink {
  from: TimedDrumHit;
  to: TimedDrumHit;
  isCymbal: boolean;
  arcHeight: number;
}

interface RippleSlot {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
}

interface ArcSlot {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  positions: Float32Array;
  uvs: Float32Array;
  alphas: Float32Array;
  material: THREE.ShaderMaterial;
  pearlMesh: THREE.Mesh;
  pearlMat: THREE.MeshBasicMaterial;
}

export interface HitEffectsUpdateResult {
  triggerPulse: number;
}

export class HitEffectsLayer {
  public readonly group = new THREE.Group();

  private rippleGroup = new THREE.Group();
  private arcGroup = new THREE.Group();
  private sparkPoints!: THREE.Points;
  private sparkPositions!: Float32Array;
  private sparkColors!: Float32Array;
  private sparkTex: THREE.CanvasTexture;

  private rippleGeo: THREE.PlaneGeometry;
  private ripplePool: RippleSlot[] = [];

  private pearlGeo: THREE.SphereGeometry;
  private arcPool: ArcSlot[] = [];
  private hitLights: THREE.PointLight[] = [];

  private cachedHitsRef: TimedDrumHit[] | null = null;
  private voiceLinks: VoiceArcLink[][] = [];

  private tmpBasis = new THREE.Matrix4();
  private tmpQuat = new THREE.Quaternion();
  private tmpPrimary = new THREE.Color('#FFF0CE');
  private tmpAccent = new THREE.Color('#E9BA73');
  private tmpHalo = new THREE.Color('#FFAD55');
  private tmpP0 = new THREE.Vector3();
  private tmpP1 = new THREE.Vector3();
  private tmpCtrl = new THREE.Vector3();
  private tmpCurvePts: THREE.Vector3[] = [];
  private tmpTangent = new THREE.Vector3();
  private tmpView = new THREE.Vector3();
  private tmpSide = new THREE.Vector3();

  constructor() {
    this.group.name = 'HitEffectsLayer';
    this.rippleGroup.name = 'ConcentricHitRipples';
    this.arcGroup.name = 'SilkyConnectionArcs';

    this.group.add(this.rippleGroup);
    this.group.add(this.arcGroup);

    this.sparkTex = createSoftSparkTexture();
    this.rippleGeo = new THREE.PlaneGeometry(1, 1);
    this.pearlGeo = new THREE.SphereGeometry(0.032, 12, 10);

    for (let i = 0; i <= ARC_SEGMENTS; i++) {
      this.tmpCurvePts.push(new THREE.Vector3());
    }

    this.initRipples();
    this.initArcs();
    this.initParticles();
    this.initContactLights();
  }

  private initRipples(): void {
    for (let i = 0; i < MAX_RIPPLE_POOL; i++) {
      const material = new THREE.ShaderMaterial({
        vertexShader: RIPPLE_VERT,
        fragmentShader: RIPPLE_FRAG,
        uniforms: {
          uPrimaryColor: { value: this.tmpPrimary.clone() },
          uAccentColor: { value: this.tmpAccent.clone() },
          uHaloColor: { value: this.tmpHalo.clone() },
          uProgress: { value: 0 },
          uIntensity: { value: 0.9 },
          uIsAccent: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(this.rippleGeo, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      this.rippleGroup.add(mesh);
      this.ripplePool.push({ mesh, material });
    }
  }

  private initArcs(): void {
    const indices = createStripIndices(ARC_SEGMENTS);
    const vertCount = (ARC_SEGMENTS + 1) * 2;

    for (let i = 0; i < MAX_ARC_POOL; i++) {
      const positions = new Float32Array(vertCount * 3);
      const uvs = new Float32Array(vertCount * 2);
      const alphas = new Float32Array(vertCount);

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));

      const material = new THREE.ShaderMaterial({
        vertexShader: ARC_VERT,
        fragmentShader: ARC_FRAG,
        uniforms: {
          uPrimaryColor: { value: this.tmpPrimary.clone() },
          uAccentColor: { value: this.tmpAccent.clone() },
          uHaloColor: { value: this.tmpHalo.clone() },
          uOpacity: { value: 0.85 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(geometry, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 7;

      const pearlMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(2.2, 1.85, 1.25),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pearlMesh = new THREE.Mesh(this.pearlGeo, pearlMat);
      pearlMesh.visible = false;
      pearlMesh.renderOrder = 8;

      this.arcGroup.add(mesh, pearlMesh);
      this.arcPool.push({
        mesh,
        geometry,
        positions,
        uvs,
        alphas,
        material,
        pearlMesh,
        pearlMat,
      });
    }
  }

  private initParticles(): void {
    this.sparkPositions = new Float32Array(MAX_PARTICLES * 3);
    this.sparkColors = new Float32Array(MAX_PARTICLES * 3);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.sparkPositions[i * 3 + 1] = -999;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.sparkColors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.068,
      map: this.sparkTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });

    this.sparkPoints = new THREE.Points(geo, mat);
    this.sparkPoints.frustumCulled = false;
    this.sparkPoints.renderOrder = 7;
    this.group.add(this.sparkPoints);
  }

  private initContactLights(): void {
    // Restrained warm amber contact lights (gently warm nearby hardwood floor without washing it out!)
    for (let i = 0; i < MAX_HIT_LIGHTS; i++) {
      const pl = new THREE.PointLight('#FFAA4C', 0, 4.8, 1.9);
      pl.position.set(0, 0, -6.3);
      this.group.add(pl);
      this.hitLights.push(pl);
    }
  }

  private rebuildVoiceLinks(hits: TimedDrumHit[]): void {
    const cymbalHits: TimedDrumHit[] = [];
    const drumHits: TimedDrumHit[] = [];

    const pushDedup = (arr: TimedDrumHit[], hit: TimedDrumHit) => {
      const prev = arr[arr.length - 1];
      if (prev && Math.abs(prev.globalBeat - hit.globalBeat) < 0.04) {
        if (hit.velocity >= prev.velocity) {
          arr[arr.length - 1] = hit;
        }
        return;
      }
      arr.push(hit);
    };

    for (const h of hits) {
      const meta = DRUM_PIECE_MAP[h.piece];
      const isCymbal = meta.group === 'hihat' || meta.group === 'crash' || meta.group === 'ride';
      if (isCymbal) {
        pushDedup(cymbalHits, h);
      } else {
        pushDedup(drumHits, h);
      }
    }

    const buildChain = (arr: TimedDrumHit[], isCymbal: boolean) => {
      const links: VoiceArcLink[] = [];
      for (let i = 0; i < arr.length - 1; i++) {
        const a = arr[i];
        const b = arr[i + 1];
        const dtBeats = b.globalBeat - a.globalBeat;
        if (dtBeats > 0.06 && dtBeats <= 2.1) {
          // Delicate graceful arc height (cymbal arcs arch cleanly above the tactical cards!)
          const arcHeight = Math.min(0.62, Math.max(0.20, dtBeats * 0.30 + (isCymbal ? 0.12 : 0.04)));
          links.push({ from: a, to: b, isCymbal, arcHeight });
        }
      }
      return links;
    };

    this.voiceLinks = [buildChain(cymbalHits, true), buildChain(drumHits, false)];
  }

  private *visibleLinks(seconds: number) {
    // Arrival times are sorted within each voice. Keep cymbal-first pool order.
    for (const voice of this.voiceLinks) {
      let lo = 0, hi = voice.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (seconds - voice[mid].to.timeSec > 0.36) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo; i < voice.length; i++) {
        if (attackAge(seconds, voice[i].from.timeSec) < 0) break;
        yield voice[i];
      }
    }
  }

  public resetLights(): void {
    for (let i = 0; i < this.hitLights.length; i++) {
      this.hitLights[i].intensity = 0;
    }
  }

  public update(
    timedHits: TimedDrumHit[],
    currentBeat: number,
    currentTimeSec: number,
    theme: RhythmThemeConfig,
    hasChibiHalos: boolean
  ): HitEffectsUpdateResult {
    if (timedHits !== this.cachedHitsRef) {
      this.cachedHitsRef = timedHits;
      this.rebuildVoiceLinks(timedHits);
    }

    this.tmpPrimary.set(theme.primaryColor || '#FFF0CE');
    this.tmpAccent.set(theme.accentColor || '#E9BA73');
    this.tmpHalo.set(theme.haloColor || '#FFAD55');

    const pulseScale = THREE.MathUtils.clamp(theme.pulseIntensity ?? 0.72, 0.1, 2.0);
    const rippleRadiusCfg = THREE.MathUtils.clamp(theme.rippleRadius ?? 1.0, 0.3, 2.0);
    const noteScale = THREE.MathUtils.clamp(theme.noteScale ?? 1.0, 0.6, 1.5);
    const particleBudget = Math.max(0, Math.round(theme.particleCount ?? 16));

    let triggerPulse = 0;

    interface ActiveRipple {
      position: THREE.Vector3;
      tangent: THREE.Vector3;
      binormal: THREE.Vector3;
      normal: THREE.Vector3;
      progress: number;
      radius: number;
      intensity: number;
      isAccent: boolean;
    }

    interface ActiveSparkSource {
      position: THREE.Vector3;
      tangent: THREE.Vector3;
      binormal: THREE.Vector3;
      normal: THREE.Vector3;
      ageSec: number;
      seed: number;
      isAccent: boolean;
    }

    interface ActiveLight {
      position: THREE.Vector3;
      intensity: number;
    }

    const activeRipples: ActiveRipple[] = [];
    const activeSparkSources: ActiveSparkSource[] = [];
    const activeLights: ActiveLight[] = [];

    const RIPPLE_LIFE = 0.54;
    const SPARK_LIFE = 0.68;

    const first = findFirstHitIndexAtOrAfter(timedHits, currentTimeSec - SPARK_LIFE - 1e-7);
    for (let i = first; i < timedHits.length; i++) {
      const hit = timedHits[i];
      if (hit.timeSec - currentTimeSec > 0.025) break;
      const deltaBeat = hit.globalBeat - currentBeat;
      if (deltaBeat < -RHYTHM_VISIBLE_BEHIND_BEATS || deltaBeat > RHYTHM_VISIBLE_AHEAD_BEATS) {
        continue;
      }

      const ageSec = attackAge(currentTimeSec, hit.timeSec);
      if (ageSec < -0.025 || ageSec > SPARK_LIFE) continue;

      const meta = DRUM_PIECE_MAP[hit.piece];
      const isCymbal = meta.group === 'hihat' || meta.group === 'crash' || meta.group === 'ride';
      if (isCymbal && theme.showTacticalMarkers === false) continue;

      const isAccent =
        hit.velocity >= 0.9 ||
        hit.articulation === 'accent' ||
        hit.piece === 'kick' ||
        hit.piece.startsWith('crash');

      const crash = hit.piece.startsWith('crash');
      const impact = theme.adaptiveSpacing ? (crash ? 1 : isAccent ? .8 : .58) : 1;
      let life = RIPPLE_LIFE;
      if (theme.adaptiveSpacing) {
        life = crash ? .46 : isAccent ? .32 : .21;
        for (let j=i+1; j<timedHits.length && timedHits[j].timeSec-hit.timeSec<life; j++) {
          const dt=timedHits[j].timeSec-hit.timeSec;
          if(dt>.012){life=Math.max(.1,dt);break;}
        }
      }
      // Contribute to localized trigger-zone pulse for FlowingStaff
      if (ageSec >= -0.02 && ageSec <= 0.36) {
        const attack = ageSec < 0 ? 1.0 + ageSec / 0.02 : 1.0;
        const decay = ageSec > 0 ? Math.exp(-ageSec * 7.2) : attack;
        const weight = isCymbal ? 0.55 : isAccent ? 1.0 : 0.78;
        triggerPulse = Math.max(triggerPulse, decay * hit.velocity * weight);
      }

      const slot = resolveEffectSlot(hit.piece);
      // Leave the strike on the playhead as the released note travels left.
      const sample = evaluateLanePoint(0, slot, theme, currentTimeSec);
      if (sample.alphaFade < 0.02) continue;

      // Chibi sprites draw a separate halo at each face, including simultaneous crashes.
      const bladeFlash = theme.ballStyle === 'dual_katana' || theme.ballStyle === 'shuriken' || theme.ballStyle === 'vector';
      if (!bladeFlash && (!isCymbal || (crash && !hasChibiHalos)) && ageSec >= -0.02 && ageSec <= life) {
        const progress = THREE.MathUtils.clamp((ageSec + 0.02) / (life + 0.02), 0, 1);
        const pieceRadius = hit.piece.startsWith('crash')
          ? 0.96
          : hit.piece === 'kick'
            ? 0.88
            : hit.piece === 'snare'
              ? 0.78
              : 0.68;

        activeRipples.push({
          position: sample.position,
          tangent: sample.tangent,
          binormal: sample.binormal,
          normal: sample.normal,
          progress,
          radius: pieceRadius * impact * rippleRadiusCfg * noteScale * (isAccent ? 1.12 : 1.0),
          intensity: impact * (0.76 + pulseScale * 0.28) * sample.alphaFade,
          isAccent,
        });
      }

      // 2. Restrained Warm Contact Light (subtly illuminates nearby gym floor without washout)
      if (ageSec >= 0 && ageSec <= 0.34) {
        const lightDecay = impact * Math.exp(-ageSec * 7.5 / impact);
        const lum = lightDecay * hit.velocity * (isAccent ? 1.05 : 0.72) * (0.65 + pulseScale * 0.35);
        if (lum > 0.04) {
          activeLights.push({
            position: offsetOnBeat(sample.position, sample.normal, 0.22),
            intensity: Math.min(1.15, lum),
          });
        }
      }

      // 3. Delicate Warm-Gold Dust Sparks
      if (particleBudget > 0 && ageSec >= 0 && ageSec <= SPARK_LIFE && (!isCymbal || isAccent)) {
        activeSparkSources.push({
          position: sample.position,
          tangent: sample.tangent,
          binormal: sample.binormal,
          normal: sample.normal,
          ageSec,
          seed: theme.loopDurationSec ? hashString(hit.id) : i * 19.37 + 3.1,
          isAccent,
        });
      }
    }

    // Update Concentric Golden HitRipple pool
    for (let i = 0; i < MAX_RIPPLE_POOL; i++) {
      const slot = this.ripplePool[i];
      const src = activeRipples[i];
      if (!src) {
        slot.mesh.visible = false;
        continue;
      }

      this.tmpBasis.makeBasis(src.tangent, src.binormal, src.normal);
      this.tmpQuat.setFromRotationMatrix(this.tmpBasis);

      offsetOnBeat(src.position, src.normal, 0.008, slot.mesh.position);
      slot.mesh.quaternion.copy(this.tmpQuat);
      slot.mesh.scale.set(src.radius, src.radius, 1);

      const u = slot.material.uniforms;
      u.uPrimaryColor.value.copy(this.tmpPrimary);
      u.uAccentColor.value.copy(this.tmpAccent);
      u.uHaloColor.value.copy(this.tmpHalo);
      u.uProgress.value = src.progress;
      u.uIntensity.value = src.intensity;
      u.uIsAccent.value = src.isAccent ? 1.0 : 0.0;
      slot.mesh.visible = true;
    }

    // Update Restrained Warm Contact Lights (top 3 strongest active hits)
    activeLights.sort((a, b) => b.intensity - a.intensity);
    for (let i = 0; i < MAX_HIT_LIGHTS; i++) {
      const pl = this.hitLights[i];
      const src = activeLights[i];
      if (src) {
        pl.position.copy(src.position);
        pl.color.copy(this.tmpHalo);
        pl.intensity = src.intensity;
      } else {
        pl.intensity = 0;
      }
    }

    // Update Delicate Warm-Gold Dust Sparks (100% deterministic!)
    let pIdx = 0;
    const perSource =
      activeSparkSources.length > 0 && particleBudget > 0
        ? Math.max(1, Math.min(particleBudget, Math.floor(MAX_PARTICLES / activeSparkSources.length)))
        : 0;

    for (let s = 0; s < activeSparkSources.length && pIdx < MAX_PARTICLES; s++) {
      const src = activeSparkSources[s];
      const lifeNorm = src.ageSec / SPARK_LIFE;
      const fade = Math.pow(Math.max(0, 1.0 - lifeNorm), 1.65);

      for (let k = 0; k < perSource && pIdx < MAX_PARTICLES; k++) {
        const r1 = seededRandom(src.seed + k * 2.17) * 2 - 1;
        const r2 = seededRandom(src.seed + k * 5.43) * 2 - 1;
        const r3 = 0.4 + seededRandom(src.seed + k * 8.91) * 0.9;

        const spreadT = (r1 * 0.24 - 0.18 * src.ageSec) * (0.5 + src.ageSec * 1.4);
        const spreadB = r2 * (0.14 + src.ageSec * 0.42);
        const liftN = 0.05 + src.ageSec * (0.48 + r3 * 0.56) - src.ageSec * src.ageSec * 0.28;

        const px =
          src.position.x +
          src.tangent.x * spreadT +
          src.binormal.x * spreadB +
          src.normal.x * liftN;
        const py =
          src.position.y +
          src.tangent.y * spreadT +
          src.binormal.y * spreadB +
          src.normal.y * liftN;
        const pz =
          src.position.z +
          src.tangent.z * spreadT +
          src.binormal.z * spreadB +
          src.normal.z * liftN;

        this.sparkPositions[pIdx * 3] = px;
        this.sparkPositions[pIdx * 3 + 1] = py;
        this.sparkPositions[pIdx * 3 + 2] = pz;

        // Warm-white to champagne-gold twinkle (delicate selective bloom on youngest sparks)
        const hot = Math.pow(Math.max(0, 1.0 - lifeNorm), 2.0);
        const hdr = (1.05 + hot * 0.65) * fade * (src.isAccent ? 1.18 : 0.92);
        this.sparkColors[pIdx * 3] = THREE.MathUtils.lerp(this.tmpHalo.r, this.tmpPrimary.r, hot) * hdr;
        this.sparkColors[pIdx * 3 + 1] = THREE.MathUtils.lerp(this.tmpHalo.g, this.tmpPrimary.g, hot) * hdr;
        this.sparkColors[pIdx * 3 + 2] = THREE.MathUtils.lerp(this.tmpHalo.b, this.tmpPrimary.b, hot) * hdr;
        pIdx++;
      }
    }

    for (let i = pIdx; i < MAX_PARTICLES; i++) {
      this.sparkPositions[i * 3 + 1] = -999;
    }
    (this.sparkPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.sparkPoints.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;

    // Update Silky Parabolic Connection Arcs (matches the thin golden arc above X markers in reference!)
    this.updateSilkyArcs(currentBeat, currentTimeSec, theme, pulseScale);

    return { triggerPulse };
  }

  private updateSilkyArcs(
    currentBeat: number,
    currentTimeSec: number,
    theme: RhythmThemeConfig,
    pulseScale: number
  ): void {
    let slotIdx = 0;

    const weaponTrail = theme.ballStyle === 'shuriken' || theme.ballStyle === 'vector' || theme.ballStyle === 'heraldry'
      || theme.ballStyle === 'lodoss_dragons' || theme.ballStyle === 'aeon_heads';
    const bladeFlash = theme.ballStyle === 'dual_katana' || weaponTrail;
    for (const link of this.visibleLinks(currentTimeSec)) {
      if (slotIdx >= MAX_ARC_POOL) break;
      if (link.isCymbal && (theme.showTacticalMarkers === false || bladeFlash)) continue;

      const dur = Math.max(0.06, link.to.timeSec - link.from.timeSec);
      const rawT = attackAge(currentTimeSec, link.from.timeSec) / dur;
      const postArrival = attackAge(currentTimeSec, link.to.timeSec);
      if (rawT < 0 || postArrival > 0.36) continue;

      const dBeatFrom = link.from.globalBeat - currentBeat;
      const dBeatTo = link.to.globalBeat - currentBeat;
      if (dBeatTo < -RHYTHM_VISIBLE_BEHIND_BEATS || dBeatFrom > RHYTHM_VISIBLE_AHEAD_BEATS) {
        continue;
      }

      const headT = Math.min(1.0, rawT);
      const tailT = postArrival > 0 ? Math.min(1.0, postArrival / 0.36) : Math.max(0, headT - 0.78);
      if (headT - tailT < 0.02) continue;

      const s0 = evaluateLanePoint(dBeatFrom, resolveEffectSlot(link.from.piece), theme, currentTimeSec);
      const s1 = evaluateLanePoint(dBeatTo, resolveEffectSlot(link.to.piece), theme, currentTimeSec);
      const curveAlpha = Math.min(s0.alphaFade, s1.alphaFade) * (theme.arcGain ?? 1) *
        (bladeFlash ? .28 : 1) * (theme.adaptiveSpacing && dur<.17 ? .48 : 1);
      if (curveAlpha < 0.02) continue;

      const lift = link.isCymbal ? 0.04 : 0.14;
      offsetOnBeat(s0.position, s0.normal, lift, this.tmpP0);
      offsetOnBeat(s1.position, s1.normal, lift, this.tmpP1);

      // Parabolic apex lifted smoothly along average ribbon normal
      this.tmpCtrl
        .copy(this.tmpP0)
        .add(this.tmpP1)
        .multiplyScalar(0.5);
      const avgNx = s0.normal.x + s1.normal.x;
      const avgNy = s0.normal.y + s1.normal.y;
      const avgNz = s0.normal.z + s1.normal.z;
      const invLen = 1.0 / Math.max(1e-5, Math.hypot(avgNx, avgNy, avgNz));
      this.tmpCtrl.x += avgNx * invLen * link.arcHeight;
      this.tmpCtrl.y += avgNy * invLen * link.arcHeight;
      this.tmpCtrl.z += avgNz * invLen * link.arcHeight;

      // Sample quadratic Bezier points over [tailT, headT]
      for (let s = 0; s <= ARC_SEGMENTS; s++) {
        const frac = s / ARC_SEGMENTS;
        const u = tailT + (headT - tailT) * frac;
        const om = 1.0 - u;
        const w0 = om * om;
        const w1 = 2 * om * u;
        const w2 = u * u;
        this.tmpCurvePts[s].set(
          w0 * this.tmpP0.x + w1 * this.tmpCtrl.x + w2 * this.tmpP1.x,
          w0 * this.tmpP0.y + w1 * this.tmpCtrl.y + w2 * this.tmpP1.y,
          w0 * this.tmpP0.z + w1 * this.tmpCtrl.z + w2 * this.tmpP1.z
        );
      }

      const slot = this.arcPool[slotIdx++];
      const baseHalfW = link.isCymbal ? 0.021 : 0.017;

      // Build ultra-sleek camera-facing filament ribbon (zero Geometry allocation!)
      for (let s = 0; s <= ARC_SEGMENTS; s++) {
        const frac = s / ARC_SEGMENTS;
        const p = this.tmpCurvePts[s];
        const pPrev = this.tmpCurvePts[Math.max(0, s - 1)];
        const pNext = this.tmpCurvePts[Math.min(ARC_SEGMENTS, s + 1)];

        this.tmpTangent.subVectors(pNext, pPrev).normalize();
        // In camera-local space, camera sits at origin (0,0,0), so view vector toward camera is -p
        this.tmpView.copy(p).negate().normalize();
        this.tmpSide.crossVectors(this.tmpTangent, this.tmpView);
        if (this.tmpSide.lengthSq() < 1e-6) {
          this.tmpSide.set(0, 1, 0);
        } else {
          this.tmpSide.normalize();
        }

        const hw = baseHalfW * (0.28 + 0.72 * Math.sin(frac * Math.PI * 0.85 + 0.15));
        const v0 = s * 2;
        const v1 = v0 + 1;

        slot.positions[v0 * 3] = p.x - this.tmpSide.x * hw;
        slot.positions[v0 * 3 + 1] = p.y - this.tmpSide.y * hw;
        slot.positions[v0 * 3 + 2] = p.z - this.tmpSide.z * hw;

        slot.positions[v1 * 3] = p.x + this.tmpSide.x * hw;
        slot.positions[v1 * 3 + 1] = p.y + this.tmpSide.y * hw;
        slot.positions[v1 * 3 + 2] = p.z + this.tmpSide.z * hw;

        slot.uvs[v0 * 2] = frac;
        slot.uvs[v0 * 2 + 1] = 0;
        slot.uvs[v1 * 2] = frac;
        slot.uvs[v1 * 2 + 1] = 1;

        slot.alphas[v0] = curveAlpha;
        slot.alphas[v1] = curveAlpha;
      }

      (slot.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (slot.geometry.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
      (slot.geometry.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;

      const fade = postArrival > 0 ? Math.pow(1.0 - postArrival / 0.36, 1.55) : 1.0;
      const u = slot.material.uniforms;
      u.uPrimaryColor.value.copy(this.tmpPrimary);
      u.uAccentColor.value.copy(this.tmpAccent);
      u.uHaloColor.value.copy(this.tmpHalo);
      u.uOpacity.value = Math.min(0.92, fade * (0.65 + pulseScale * 0.25) * (link.isCymbal ? 1.0 : 0.78));
      slot.mesh.visible = true;

      // Luminous leading pearl spark flying along the thin golden arc
      if (rawT <= 1.04 && !weaponTrail) {
        const tip = this.tmpCurvePts[ARC_SEGMENTS];
        slot.pearlMesh.position.copy(tip);
        slot.pearlMesh.scale.setScalar(
          (link.isCymbal ? 0.92 : 0.72) * (0.75 + 0.28 * Math.sin(headT * Math.PI))
        );
        const hdr = 1.65 + pulseScale * 0.45;
        slot.pearlMat.color.setRGB(
          this.tmpPrimary.r * hdr,
          this.tmpPrimary.g * hdr,
          this.tmpPrimary.b * hdr
        );
        slot.pearlMat.opacity = Math.min(0.95, curveAlpha * fade);
        slot.pearlMesh.visible = true;
      } else {
        slot.pearlMesh.visible = false;
      }
    }

    for (let i = slotIdx; i < MAX_ARC_POOL; i++) {
      this.arcPool[i].mesh.visible = false;
      this.arcPool[i].pearlMesh.visible = false;
    }
  }

  public dispose(): void {
    this.sparkTex.dispose();
    this.rippleGeo.dispose();
    this.pearlGeo.dispose();
    this.sparkPoints.geometry.dispose();
    (this.sparkPoints.material as THREE.Material).dispose();
    for (const r of this.ripplePool) {
      r.material.dispose();
    }
    for (const a of this.arcPool) {
      a.geometry.dispose();
      a.material.dispose();
      a.pearlMat.dispose();
    }
  }
}
