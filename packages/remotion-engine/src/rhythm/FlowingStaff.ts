import * as THREE from 'three';
import type { RhythmThemeConfig } from '@kodo/shared';
import {
  RHYTHM_STAFF_LINE_SLOTS,
  RHYTHM_VISIBLE_AHEAD_BEATS,
  getBeatSpacing,
  offsetOnBeat,
  evaluateLanePoint,
  rhythmPhase,
  sampleRibbonCurve,
} from './RhythmPathMapping.js';

const RIBBON_SEGMENTS = 96;
const VEIL_SEGMENTS = 72;
const MAX_MEASURE_TICKS = 10;

// ---------------------------------------------------------------------------
// 4-Layer Ethereal Champagne-Gold Silk Ribbon Shader
//   1. Core Line    (#FFF0CE crisp warm-white luminous filament)
//   2. Ribbon Body  (#E9BA73 soft silky champagne-gold gradient, feathered edges)
//   3. Soft Halo    (#FFAD55 low-intensity warm orange outer aura)
//   4. Flow Texture (deterministic silk light streaks driven by two phases)
// ---------------------------------------------------------------------------
const SILK_RIBBON_VERT = /* glsl */ `
  attribute float aAlphaFade;
  varying vec2 vUv;
  varying float vAlphaFade;

  void main() {
    vUv = uv;
    vAlphaFade = aAlphaFade;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SILK_RIBBON_FRAG = /* glsl */ `
  uniform vec2 uPhase;
  uniform vec3 uPrimaryColor;
  uniform vec3 uAccentColor;
  uniform vec3 uHaloColor;
  uniform float uCoreWidth;
  uniform float uLaneOpacity;
  uniform float uPulseIntensity;
  uniform float uTriggerPulse;
  uniform float uEnvironmentBlend;
  uniform float uOpacityScale;
  uniform float uLaneSeed;

  varying vec2 vUv;
  varying float vAlphaFade;

  void main() {
    // vUv.x = deltaBeat (-behind .. +ahead), vUv.y = 0..1 across ribbon width
    float d = abs(vUv.y - 0.5) * 2.0; // 0 at ribbon center, 1 at outer edge

    // 1. Core Line: crisp luminous warm-white filament (fine & sleek, never chalky white slab)
    float coreSigma = max(0.055, uCoreWidth * 0.82);
    float core = exp(-pow(d / coreSigma, 2.0));

    // 2. Ribbon Body: rich silky champagne-gold feathered body (zero hard edges)
    float body = exp(-pow(d / 0.40, 1.80)) * smoothstep(1.0, 0.18, d);

    // 3. Soft Halo: warm golden-orange outer aura bridging into the sunlit gym floor
    float halo = exp(-pow(d / 0.82, 1.48)) * smoothstep(1.0, 0.02, d) * 0.55;

    // 4. Deterministic Flow Texture: drifting silk light filaments along deltaBeat
    float phaseA = vUv.x * 1.9 + uPhase.x + uLaneSeed * 2.1 + vUv.y * 2.8;
    float phaseB = vUv.x * 4.3 + uPhase.y - uLaneSeed * 1.7 - vUv.y * 3.4;
    float waveA = 0.5 + 0.5 * sin(phaseA);
    float waveB = 0.5 + 0.5 * sin(phaseB);
    float silkStreak = smoothstep(0.28, 0.96, waveA * 0.62 + waveB * 0.38);
    float flowMod = 0.80 + 0.38 * silkStreak;

    // Localized Trigger Zone energy pulse strictly centered at deltaBeat = 0
    float tzFocus = exp(-pow(vUv.x / 0.55, 2.0));
    float tzAmbientCue = 0.14 * tzFocus;
    float tzBeatPulse = tzFocus * uTriggerPulse * uPulseIntensity * 0.78;

    // Foreground clarity ramp (crisp around trigger & upcoming, soft fade on far ends)
    float readability = mix(0.84, 1.08, smoothstep(-2.4, 1.8, vUv.x));

    // Compose warm champagne-gold HDR color cleanly (AdditiveBlending multiplies by alpha once -> vec4(col, alpha)):
    // - Body & Halo deliver rich golden-amber silkiness (#E9BA73 / #FFAD55) below selective bloom threshold
    // - Only the razor-thin ivory core filament (#FFF0CE) gently kisses 1.26 for silky anime shimmer
    vec3 col = vec3(0.0);
    col += uHaloColor * (0.48 + halo * 0.78) * (0.68 + tzAmbientCue * 0.55 + tzBeatPulse * 0.60) * flowMod;
    col += uAccentColor * body * (0.95 + tzAmbientCue * 0.65 + tzBeatPulse * 0.72) * flowMod;
    col += uPrimaryColor * core * (0.92 + silkStreak * 0.24 + tzAmbientCue * 0.36 + tzBeatPulse * 0.72);

    // Environment blend keeps ribbons harmonious with sunlit Shohoku hardwood
    float envScale = mix(0.75, 1.05, clamp(uEnvironmentBlend, 0.0, 1.2));
    float alpha = clamp((core * 0.84 + body * 0.44 + halo * 0.24) * uLaneOpacity * uOpacityScale * vAlphaFade * readability * envScale, 0.0, 0.90);

    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

// ---------------------------------------------------------------------------
// Subtle Translucent Champagne-Gold Connecting Silk Veil (Replaces Dark Glass!)
// Pure additive luminous silk haze — ZERO dark occlusion of the gymnasium!
// ---------------------------------------------------------------------------
const SILK_VEIL_FRAG = /* glsl */ `
  uniform vec2 uPhase;
  uniform vec3 uPrimaryColor;
  uniform vec3 uAccentColor;
  uniform vec3 uHaloColor;
  uniform float uRibbonOpacity;
  uniform float uTriggerPulse;
  uniform float uPulseIntensity;

  varying vec2 vUv;
  varying float vAlphaFade;

  void main() {
    // Feather gracefully at top & bottom boundaries of the 5-line staff
    float edgeV = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.82, vUv.y);

    // Delicate diagonal silk sheen threads running through the translucent band
    float sheen1 = 0.5 + 0.5 * sin(vUv.x * 1.45 + uPhase.x + vUv.y * 7.5);
    float sheen2 = 0.5 + 0.5 * sin(vUv.x * 3.10 + uPhase.y - vUv.y * 11.0 + 1.3);
    float silkPattern = smoothstep(0.35, 0.95, sheen1 * 0.65 + sheen2 * 0.35);

    // Subtle localized trigger shimmer wave across the staff at deltaBeat = 0
    float tzBand = exp(-pow(vUv.x / 0.42, 2.0));
    float tzBoost = tzBand * (0.28 + uTriggerPulse * uPulseIntensity * 0.85);

    vec3 col = mix(uHaloColor, uAccentColor, 0.52) * (0.58 + silkPattern * 0.42);
    col += uPrimaryColor * (silkPattern * 0.14 + tzBoost * 0.30);

    float alpha = clamp(edgeV * vAlphaFade * uRibbonOpacity * (0.16 + silkPattern * 0.14 + tzBoost * 0.16), 0.0, 0.42);
    if (alpha < 0.003) discard;

    gl_FragColor = vec4(col, alpha);
  }
`;

// ---------------------------------------------------------------------------
// Delicate Curved Hairline Measure Tick / Trigger Filament Shader
// ---------------------------------------------------------------------------
const HAIRLINE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;

  varying vec2 vUv;
  varying float vAlphaFade;

  void main() {
    float across = exp(-pow((abs(vUv.x - 0.5) * 2.0) / 0.48, 2.0));
    float along = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
    float alpha = across * along * uOpacity * vAlphaFade;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

interface RibbonMeshEntry {
  slot: number;
  opacityScale: number;
  widthScale: number;
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  positions: Float32Array;
  uvs: Float32Array;
  alphaFades: Float32Array;
  material: THREE.ShaderMaterial;
}

interface MeasureTickEntry {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  positions: Float32Array;
  alphaFades: Float32Array;
  material: THREE.ShaderMaterial;
}

function createStripIndices(segments: number): Uint16Array {
  const indices = new Uint16Array(segments * 6);
  for (let i = 0; i < segments; i++) {
    const base = i * 2;
    const o = i * 6;
    indices[o] = base;
    indices[o + 1] = base + 1;
    indices[o + 2] = base + 2;
    indices[o + 3] = base + 2;
    indices[o + 4] = base + 1;
    indices[o + 5] = base + 3;
  }
  return indices;
}

export class FlowingStaff {
  public readonly group = new THREE.Group();

  private ribbons: RibbonMeshEntry[] = [];
  private veilMesh!: THREE.Mesh;
  private veilGeo!: THREE.BufferGeometry;
  private veilPositions!: Float32Array;
  private veilUvs!: Float32Array;
  private veilAlphaFades!: Float32Array;
  private veilMat!: THREE.ShaderMaterial;

  private triggerFilament!: MeasureTickEntry;
  private measureTicks: MeasureTickEntry[] = [];

  private tmpPosA = new THREE.Vector3();
  private tmpPosB = new THREE.Vector3();

  constructor() {
    this.group.name = 'FlowingStaff_SilkRibbons';
    this.initSilkVeil();
    this.initStaffRibbons();
    this.initTriggerFilament();
    this.initMeasureTicks();
  }

  private initSilkVeil(): void {
    const vertCount = (VEIL_SEGMENTS + 1) * 2;
    this.veilPositions = new Float32Array(vertCount * 3);
    this.veilUvs = new Float32Array(vertCount * 2);
    this.veilAlphaFades = new Float32Array(vertCount);

    this.veilGeo = new THREE.BufferGeometry();
    this.veilGeo.setAttribute('position', new THREE.BufferAttribute(this.veilPositions, 3));
    this.veilGeo.setAttribute('uv', new THREE.BufferAttribute(this.veilUvs, 2));
    this.veilGeo.setAttribute('aAlphaFade', new THREE.BufferAttribute(this.veilAlphaFades, 1));
    this.veilGeo.setIndex(new THREE.BufferAttribute(createStripIndices(VEIL_SEGMENTS), 1));

    this.veilMat = new THREE.ShaderMaterial({
      vertexShader: SILK_RIBBON_VERT,
      fragmentShader: SILK_VEIL_FRAG,
      uniforms: {
        uPhase: { value: new THREE.Vector2() },
        uPrimaryColor: { value: new THREE.Color('#FFF0CE') },
        uAccentColor: { value: new THREE.Color('#E9BA73') },
        uHaloColor: { value: new THREE.Color('#FFAD55') },
        uRibbonOpacity: { value: 0.24 },
        uTriggerPulse: { value: 0 },
        uPulseIntensity: { value: 0.72 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.veilMesh = new THREE.Mesh(this.veilGeo, this.veilMat);
    this.veilMesh.frustumCulled = false;
    this.veilMesh.renderOrder = 2;
    this.group.add(this.veilMesh);
  }

  private initStaffRibbons(): void {
    // 5 primary musical staff lines [0, 2, 4, 6, 8] + 1 delicate upper tactical guide filament at slot 11.15
    const ribbonSpecs: { slot: number; opacityScale: number; widthScale: number; seed: number }[] = [
      ...RHYTHM_STAFF_LINE_SLOTS.map((slot, idx) => ({
        slot,
        opacityScale: slot === 0 || slot === 8 ? 1.06 : 0.94,
        widthScale: slot === 0 || slot === 8 ? 1.08 : 0.96,
        seed: idx * 1.37 + 0.5,
      })),
      {
        slot: 11.15,
        opacityScale: 0.34,
        widthScale: 0.62,
        seed: 8.13,
      },
    ];

    const sharedIndices = createStripIndices(RIBBON_SEGMENTS);

    for (const spec of ribbonSpecs) {
      const vertCount = (RIBBON_SEGMENTS + 1) * 2;
      const positions = new Float32Array(vertCount * 3);
      const uvs = new Float32Array(vertCount * 2);
      const alphaFades = new Float32Array(vertCount);

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geometry.setAttribute('aAlphaFade', new THREE.BufferAttribute(alphaFades, 1));
      geometry.setIndex(new THREE.BufferAttribute(sharedIndices, 1));

      const material = new THREE.ShaderMaterial({
        vertexShader: SILK_RIBBON_VERT,
        fragmentShader: SILK_RIBBON_FRAG,
        uniforms: {
          uPhase: { value: new THREE.Vector2() },
          uPrimaryColor: { value: new THREE.Color('#FFF0CE') },
          uAccentColor: { value: new THREE.Color('#E9BA73') },
          uHaloColor: { value: new THREE.Color('#FFAD55') },
          uCoreWidth: { value: 0.14 },
          uLaneOpacity: { value: 0.78 },
          uPulseIntensity: { value: 0.72 },
          uTriggerPulse: { value: 0 },
          uEnvironmentBlend: { value: 0.88 },
          uOpacityScale: { value: spec.opacityScale },
          uLaneSeed: { value: spec.seed },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      this.group.add(mesh);

      this.ribbons.push({
        slot: spec.slot,
        opacityScale: spec.opacityScale,
        widthScale: spec.widthScale,
        mesh,
        geometry,
        positions,
        uvs,
        alphaFades,
        material,
      });
    }
  }

  private createHairlineEntry(colorHex: string, renderOrder: number): MeasureTickEntry {
    // 1 quad (4 vertices) spanning from bottom staff slot to top staff slot
    const positions = new Float32Array(4 * 3);
    const uvs = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
    const alphaFades = new Float32Array([1, 1, 1, 1]);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setAttribute('aAlphaFade', new THREE.BufferAttribute(alphaFades, 1));
    geometry.setIndex([0, 1, 2, 2, 1, 3]);

    const material = new THREE.ShaderMaterial({
      vertexShader: SILK_RIBBON_VERT,
      fragmentShader: HAIRLINE_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(colorHex) },
        uOpacity: { value: 0.25 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    mesh.visible = false;
    this.group.add(mesh);

    return { mesh, geometry, positions, alphaFades, material };
  }

  private initTriggerFilament(): void {
    this.triggerFilament = this.createHairlineEntry('#FFF0CE', 4);
  }

  private initMeasureTicks(): void {
    for (let i = 0; i < MAX_MEASURE_TICKS; i++) {
      this.measureTicks.push(this.createHairlineEntry('#E9BA73', 3));
    }
  }

  private updateHairlineQuad(
    entry: MeasureTickEntry,
    deltaBeat: number,
    slotLow: number,
    slotHigh: number,
    halfWidthAlongTangent: number,
    normalLift: number,
    theme: RhythmThemeConfig,
    timeSec: number
  ): number {
    const low = evaluateLanePoint(deltaBeat, slotLow, theme, timeSec);
    const high = evaluateLanePoint(deltaBeat, slotHigh, theme, timeSec);
    const alpha = Math.min(low.alphaFade, high.alphaFade);

    if (alpha <= 0.005) {
      entry.mesh.visible = false;
      return 0;
    }

    const pos = entry.positions;
    // Bottom-left / Bottom-right
    offsetOnBeat(low.position, low.normal, normalLift, this.tmpPosA)
      .addScaledVector(low.tangent, -halfWidthAlongTangent);
    offsetOnBeat(low.position, low.normal, normalLift, this.tmpPosB)
      .addScaledVector(low.tangent, halfWidthAlongTangent);
    pos[0] = this.tmpPosA.x;
    pos[1] = this.tmpPosA.y;
    pos[2] = this.tmpPosA.z;
    pos[3] = this.tmpPosB.x;
    pos[4] = this.tmpPosB.y;
    pos[5] = this.tmpPosB.z;

    // Top-left / Top-right
    offsetOnBeat(high.position, high.normal, normalLift, this.tmpPosA)
      .addScaledVector(high.tangent, -halfWidthAlongTangent);
    offsetOnBeat(high.position, high.normal, normalLift, this.tmpPosB)
      .addScaledVector(high.tangent, halfWidthAlongTangent);
    pos[6] = this.tmpPosA.x;
    pos[7] = this.tmpPosA.y;
    pos[8] = this.tmpPosA.z;
    pos[9] = this.tmpPosB.x;
    pos[10] = this.tmpPosB.y;
    pos[11] = this.tmpPosB.z;

    entry.alphaFades[0] = alpha;
    entry.alphaFades[1] = alpha;
    entry.alphaFades[2] = alpha;
    entry.alphaFades[3] = alpha;

    (entry.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (entry.geometry.attributes.aAlphaFade as THREE.BufferAttribute).needsUpdate = true;
    entry.mesh.visible = true;
    return alpha;
  }

  public update(
    currentBeat: number,
    beatsPerMeasure: number,
    totalMeasures: number,
    timeSec: number,
    triggerPulse: number,
    theme: RhythmThemeConfig
  ): void {
    // The staff continues past the last released note. Equal extents keep
    // a curve vertex at beat zero and avoid oversampling offscreen sections.
    const maxBeat = RHYTHM_VISIBLE_AHEAD_BEATS / getBeatSpacing(theme);
    const minBeat = -maxBeat;

    const primaryColor = new THREE.Color(theme.primaryColor || '#FFF0CE');
    const accentColor = new THREE.Color(theme.accentColor || '#E9BA73');
    const haloColor = new THREE.Color(theme.haloColor || '#FFAD55');

    // 1. Update translucent champagne-gold connecting silk veil (slots -0.45 .. 8.55)
    const veilBottom = sampleRibbonCurve(-0.45, minBeat, maxBeat, VEIL_SEGMENTS, theme, timeSec);
    const veilTop = sampleRibbonCurve(8.55, minBeat, maxBeat, VEIL_SEGMENTS, theme, timeSec);
    for (let i = 0; i <= VEIL_SEGMENTS; i++) {
      const b = veilBottom[i];
      const t = veilTop[i];
      const v0 = i * 2;
      const v1 = v0 + 1;

      // Seat veil hair-thin below the 5 ribbons along -normal so ribbons shimmer cleanly on top
      this.veilPositions[v0 * 3] = b.position.x - b.normal.x * 0.008;
      this.veilPositions[v0 * 3 + 1] = b.position.y - b.normal.y * 0.008;
      this.veilPositions[v0 * 3 + 2] = b.position.z - b.normal.z * 0.008;

      this.veilPositions[v1 * 3] = t.position.x - t.normal.x * 0.008;
      this.veilPositions[v1 * 3 + 1] = t.position.y - t.normal.y * 0.008;
      this.veilPositions[v1 * 3 + 2] = t.position.z - t.normal.z * 0.008;

      this.veilUvs[v0 * 2] = b.deltaBeat;
      this.veilUvs[v0 * 2 + 1] = 0;
      this.veilUvs[v1 * 2] = t.deltaBeat;
      this.veilUvs[v1 * 2 + 1] = 1;

      this.veilAlphaFades[v0] = b.alphaFade;
      this.veilAlphaFades[v1] = t.alphaFade;
    }
    (this.veilGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.veilGeo.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
    (this.veilGeo.attributes.aAlphaFade as THREE.BufferAttribute).needsUpdate = true;

    const loop = theme.loopDurationSec;
    this.veilMat.uniforms.uPhase.value.set(rhythmPhase(timeSec, 1.75, loop), rhythmPhase(timeSec, 2.95, loop));
    this.veilMat.uniforms.uPrimaryColor.value.copy(primaryColor);
    this.veilMat.uniforms.uAccentColor.value.copy(accentColor);
    this.veilMat.uniforms.uHaloColor.value.copy(haloColor);
    this.veilMat.uniforms.uRibbonOpacity.value = Math.max(0, theme.ribbonOpacity);
    this.veilMat.uniforms.uTriggerPulse.value = triggerPulse;
    this.veilMat.uniforms.uPulseIntensity.value = theme.pulseIntensity;
    this.veilMesh.visible = theme.ribbonOpacity > 0.005;

    // 2. Update 5 primary curved 4-layer silk staff ribbons (+ delicate upper tactical guide)
    const laneWidth = Math.max(0.035, theme.laneWidth || 0.115);
    const coreWidthRatio = THREE.MathUtils.clamp(
      (theme.coreLineWidth || 0.014) / laneWidth,
      0.06,
      0.38
    );

    for (let r = 0; r < this.ribbons.length; r++) {
      const entry = this.ribbons[r];
      // Hide upper tactical guide filament cleanly if tactical markers are disabled
      if (entry.slot > 8.5 && (!theme.showTacticalMarkers || theme.id === 'CHAMPLOO' || theme.id === 'DMC' || theme.id === 'KONOHA' || theme.id === 'LION' || theme.id === 'ZOE2' || theme.id === 'LODOSS' || theme.id === 'ZANARKAND')) {
        entry.mesh.visible = false;
        continue;
      }
      entry.mesh.visible = true;

      const samples = sampleRibbonCurve(entry.slot, minBeat, maxBeat, RIBBON_SEGMENTS, theme, timeSec);
      const halfW = laneWidth * 0.5 * entry.widthScale;

      for (let i = 0; i <= RIBBON_SEGMENTS; i++) {
        const s = samples[i];
        const v0 = i * 2;
        const v1 = v0 + 1;

        entry.positions[v0 * 3] = s.position.x - s.binormal.x * halfW;
        entry.positions[v0 * 3 + 1] = s.position.y - s.binormal.y * halfW;
        entry.positions[v0 * 3 + 2] = s.position.z - s.binormal.z * halfW;

        entry.positions[v1 * 3] = s.position.x + s.binormal.x * halfW;
        entry.positions[v1 * 3 + 1] = s.position.y + s.binormal.y * halfW;
        entry.positions[v1 * 3 + 2] = s.position.z + s.binormal.z * halfW;

        entry.uvs[v0 * 2] = s.deltaBeat;
        entry.uvs[v0 * 2 + 1] = 0;
        entry.uvs[v1 * 2] = s.deltaBeat;
        entry.uvs[v1 * 2 + 1] = 1;

        entry.alphaFades[v0] = s.alphaFade;
        entry.alphaFades[v1] = s.alphaFade;
      }

      (entry.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (entry.geometry.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
      (entry.geometry.attributes.aAlphaFade as THREE.BufferAttribute).needsUpdate = true;

      const u = entry.material.uniforms;
      u.uPhase.value.set(rhythmPhase(timeSec, 2.35, loop), rhythmPhase(timeSec, 4.10, loop));
      u.uPrimaryColor.value.copy(primaryColor);
      u.uAccentColor.value.copy(accentColor);
      u.uHaloColor.value.copy(haloColor);
      u.uCoreWidth.value = coreWidthRatio;
      u.uLaneOpacity.value = theme.laneOpacity;
      u.uPulseIntensity.value = theme.pulseIntensity;
      u.uTriggerPulse.value = triggerPulse;
      u.uEnvironmentBlend.value = theme.environmentBlend;
      u.uOpacityScale.value = entry.opacityScale * (theme.adaptiveSpacing ? .88 : 1);
    }

    // 3. Delicate curved trigger-zone filament (subtle luminous cue, NEVER a hard bar)
    this.updateHairlineQuad(
      this.triggerFilament,
      0,
      -0.35,
      8.45,
      0.036 + triggerPulse * 0.018,
      0.004,
      theme,
      timeSec
    );
    this.triggerFilament.material.uniforms.uColor.value
      .copy(primaryColor)
      .multiplyScalar(0.95 + triggerPulse * 0.32);
    this.triggerFilament.material.uniforms.uOpacity.value =
      (0.14 + triggerPulse * theme.pulseIntensity * 0.24) * theme.laneOpacity;

    // 4. Subtle curved measure bar hairlines crossing the 5-line silk staff
    const firstMeasureIdx = Math.max(0, Math.floor((currentBeat + minBeat) / beatsPerMeasure));
    const lastMeasureIdx = Math.min(
      totalMeasures,
      Math.ceil((currentBeat + maxBeat) / beatsPerMeasure)
    );

    let tickIdx = 0;
    for (let m = firstMeasureIdx; m <= lastMeasureIdx && tickIdx < MAX_MEASURE_TICKS; m++) {
      const mBeat = m * beatsPerMeasure;
      const dBeat = mBeat - currentBeat;
      if (dBeat < minBeat || dBeat > maxBeat) continue;

      const tick = this.measureTicks[tickIdx++];
      this.updateHairlineQuad(tick, dBeat, -0.1, 8.1, 0.016, 0.002, theme, timeSec);
      tick.material.uniforms.uColor.value.copy(accentColor);
      tick.material.uniforms.uOpacity.value = 0.14 * theme.laneOpacity;
    }

    for (let i = tickIdx; i < MAX_MEASURE_TICKS; i++) {
      this.measureTicks[i].mesh.visible = false;
    }
  }

  public dispose(): void {
    this.veilGeo.dispose();
    this.veilMat.dispose();
    for (const r of this.ribbons) {
      r.geometry.dispose();
      r.material.dispose();
    }
    this.triggerFilament.geometry.dispose();
    this.triggerFilament.material.dispose();
    for (const t of this.measureTicks) {
      t.geometry.dispose();
      t.material.dispose();
    }
  }
}
