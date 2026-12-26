import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { AnimeStyleConfig, Scene3DId } from '@kodo/shared';
import { createEnvNormalDepthMaterial } from './AnimeLinework.js';

// ---------------------------------------------------------------------------
// Environment-Only 90s Anime Post-Processing Shader
//   - Stage 3: Screen-space Normal + Depth Architectural Linework
//              (1-2px outer contours + 0.5-1px internal creases, grazing-guarded,
//               distance-attenuated, warm slate #35414D / umber #463A31 ink)
//   - Stage 4: Subtle hand-painted animation cel-paper micro-grain
//   - Stage 5: Warm afternoon highlight / cool shadow anime color grading +
//              subtle window daylight halation (strictly <= 1.18 linear)
//   - Stage 6: Deterministic frame-seeded 90s 35mm film grain (NEVER Math.random!)
//
// Strictly applied ONLY to the Environment Layer BEFORE the Rhythm Foreground
// is composited cleanly on top!
// ---------------------------------------------------------------------------
const ANIME_ENV_POST_VERT = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const ANIME_ENV_POST_FRAG = /* glsl */ `
uniform sampler2D tEnvColor;
uniform sampler2D tNormalDepth;
uniform vec2 uResolution;
uniform float uCameraFar;

uniform float uOutlineStrength;
uniform float uOutlineWidth;
uniform float uInternalEdgeStrength;
uniform float uPainterlyStrength;
uniform float uColorWarmth;
uniform float uSaturation;
uniform float uFilmGrain;
uniform float uFrame;
uniform float uClampForBloom;
uniform vec3 uHalationTint;
uniform float uOutdoorScene;
uniform float uSummer;
uniform float uStaffShade;

varying vec2 vUv;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Subtle cold-press cel-background paper micro-tooth (screen-stable, ultra-gentle)
float paperTooth(vec2 px) {
  vec2 cell = px * 0.45;
  float n1 = hash12(floor(cell));
  float n2 = hash12(floor(cell + vec2(1.0, 0.0)));
  float n3 = hash12(floor(cell + vec2(0.0, 1.0)));
  float n4 = hash12(floor(cell + vec2(1.0, 1.0)));
  vec2 f = fract(cell);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(n1, n2, f.x), mix(n3, n4, f.x), f.y) - 0.5;
}

vec3 unpackNormal(vec3 enc) {
  return normalize(enc * 2.0 - 1.0);
}

void main() {
  vec4 envSample = texture2D(tEnvColor, vUv);
  vec3 color = envSample.rgb;

  vec4 ndC = texture2D(tNormalDepth, vUv);
  vec3 nC = unpackNormal(ndC.rgb);
  float dC = ndC.a;
  float viewDist = dC * uCameraFar;

  // Resolution-normalized pixel step (calibrated to reference 1080p!)
  float resScale = uResolution.y / 1080.0;
  vec2 invRes = 1.0 / max(uResolution, vec2(1.0));

  // -------------------------------------------------------------------------
  // STAGE 3: Screen-Space Architectural Normal + Depth Edge Detection
  // -------------------------------------------------------------------------
  float rOuter = clamp(uOutlineWidth, 0.5, 3.0) * 0.92 * resScale;
  float rInner = clamp(uOutlineWidth * 0.52, 0.45, 1.55) * resScale;

  vec2 oX = vec2(rOuter * invRes.x, 0.0);
  vec2 oY = vec2(0.0, rOuter * invRes.y);
  vec2 oD1 = vec2(rOuter * 0.707 * invRes.x, rOuter * 0.707 * invRes.y);
  vec2 oD2 = vec2(rOuter * 0.707 * invRes.x, -rOuter * 0.707 * invRes.y);

  vec4 ndL = texture2D(tNormalDepth, vUv - oX);
  vec4 ndR = texture2D(tNormalDepth, vUv + oX);
  vec4 ndU = texture2D(tNormalDepth, vUv + oY);
  vec4 ndD = texture2D(tNormalDepth, vUv - oY);
  vec4 nd1 = texture2D(tNormalDepth, vUv + oD1);
  vec4 nd2 = texture2D(tNormalDepth, vUv - oD1);
  vec4 nd3 = texture2D(tNormalDepth, vUv + oD2);
  vec4 nd4 = texture2D(tNormalDepth, vUv - oD2);

  // Outer silhouette depth discontinuity (grazing-angle guarded so floors/walls never falsely trigger!)
  float grazing = 1.0 + 3.4 * pow(1.0 - clamp(abs(nC.z), 0.0, 1.0), 2.1);
  float safeDepth = max(dC, 0.012);

  // Measure primarily foreground-over-background depth jumps so silhouettes stay 1-2px razor-crisp
  float ddCross = max(
    max(abs(ndL.a - dC), abs(ndR.a - dC)),
    max(abs(ndU.a - dC), abs(ndD.a - dC))
  );
  float ddDiag = max(
    max(abs(nd1.a - dC), abs(nd2.a - dC)),
    max(abs(nd3.a - dC), abs(nd4.a - dC))
  );
  float depthMetric = max(ddCross, ddDiag * 0.85) / (safeDepth * grazing);
  float depthEdge = smoothstep(0.022, 0.078, depthMetric);

  // Internal architectural crease edges via tighter view-normal angular difference (~0.5-1px)
  vec2 iX = vec2(rInner * invRes.x, 0.0);
  vec2 iY = vec2(0.0, rInner * invRes.y);
  vec4 niL = texture2D(tNormalDepth, vUv - iX);
  vec4 niR = texture2D(tNormalDepth, vUv + iX);
  vec4 niU = texture2D(tNormalDepth, vUv + iY);
  vec4 niD = texture2D(tNormalDepth, vUv - iY);

  float dn1 = 1.0 - dot(nC, unpackNormal(niL.rgb));
  float dn2 = 1.0 - dot(nC, unpackNormal(niR.rgb));
  float dn3 = 1.0 - dot(nC, unpackNormal(niU.rgb));
  float dn4 = 1.0 - dot(nC, unpackNormal(niD.rgb));
  float normalMetric = max(max(dn1, dn2), max(dn3, dn4));

  // Suppress false normal edges on exterior sky backdrop (and fade outlines on distant horizon islands in outdoor scenes)
  float notSky = 1.0 - smoothstep(0.92, 0.99, dC);
  float outdoorFarFade = mix(1.0, 1.0 - smoothstep(45.0, 95.0, viewDist), uOutdoorScene);
  float normalEdge = smoothstep(0.18, 0.56, normalMetric) * notSky * outdoorFarFade;

  // Smooth distance attenuation prevents distant railings/trusses from flickering during 360° orbit
  float distAttenOuter = mix(1.0, 0.48, smoothstep(10.0, 34.0, viewDist)) * outdoorFarFade;
  float distAttenInner = mix(1.0, 0.34, smoothstep(8.0, 28.0, viewDist)) * outdoorFarFade;

  float outerInk = depthEdge * clamp(uOutlineStrength, 0.0, 2.0) * 0.68 * distAttenOuter;
  float innerInk = normalEdge * clamp(uInternalEdgeStrength, 0.0, 2.0) * 0.48 * distAttenInner;
  float totalInk = clamp(max(outerInk, innerInk * 0.92 + outerInk * 0.30), 0.0, 0.82);

  // Warm slate (#35414D) ink on cool steel/teal surfaces, warm umber (#463A31) ink on wood/cream/warm surfaces
  // (Linear space approximations of #35414D and #463A31 — NEVER harsh pure black!)
  float coolness = smoothstep(-0.04, 0.08, color.b - color.r * 0.85);
  vec3 slateInkLinear = vec3(0.036, 0.053, 0.074);
  vec3 umberInkLinear = vec3(0.062, 0.043, 0.032);
  vec3 baseInk = mix(umberInkLinear, slateInkLinear, coolness);
  // Harmonize ink slightly with darkened surface hue for authentic hand-painted cel look
  vec3 adaptedInk = mix(baseInk, color * 0.24, 0.26);

  color = mix(color, adaptedInk, totalInk);

  // -------------------------------------------------------------------------
  // STAGE 4: Luminous Afternoon Window Halation (strictly inside Environment pass)
  // -------------------------------------------------------------------------
  float haloR1 = 3.2 * resScale;
  float haloR2 = 8.5 * resScale;
  vec2 hX1 = vec2(haloR1 * invRes.x, 0.0);
  vec2 hY1 = vec2(0.0, haloR1 * invRes.y);
  vec2 hX2 = vec2(haloR2 * invRes.x, 0.0);
  vec2 hY2 = vec2(0.0, haloR2 * invRes.y);
  vec2 hD2 = vec2(haloR2 * 0.707 * invRes.x, haloR2 * 0.707 * invRes.y);

  vec3 nearBright = (
    max(vec3(0.0), texture2D(tEnvColor, vUv + hX1).rgb - vec3(1.5)) +
    max(vec3(0.0), texture2D(tEnvColor, vUv - hX1).rgb - vec3(1.5)) +
    max(vec3(0.0), texture2D(tEnvColor, vUv + hY1).rgb - vec3(1.5)) +
    max(vec3(0.0), texture2D(tEnvColor, vUv - hY1).rgb - vec3(1.5))
  ) * 0.25;

  vec3 wideBright = (
    max(vec3(0.0), texture2D(tEnvColor, vUv + hX2).rgb - vec3(1.5)) +
    max(vec3(0.0), texture2D(tEnvColor, vUv - hX2).rgb - vec3(1.5)) +
    max(vec3(0.0), texture2D(tEnvColor, vUv + hY2).rgb - vec3(1.5)) +
    max(vec3(0.0), texture2D(tEnvColor, vUv - hY2).rgb - vec3(1.5)) +
    max(vec3(0.0), texture2D(tEnvColor, vUv + hD2).rgb - vec3(1.5)) +
    max(vec3(0.0), texture2D(tEnvColor, vUv - hD2).rgb - vec3(1.5))
  ) * 0.1667;

  // Soft halation spilling gently from bright afternoon windows (gym) or HDR red crossing lights / ocean glints (coastal)
  color += (nearBright * 0.075 + wideBright * 0.055) * uHalationTint;

  // Ultra-subtle cold-press animation background paper tooth in midtones
  if (uPainterlyStrength > 0.001) {
    float lumaP = dot(color, vec3(0.2126, 0.7152, 0.0722));
    float midMask = smoothstep(0.04, 0.24, lumaP) * (1.0 - smoothstep(0.85, 1.35, lumaP));
    float tooth = paperTooth(gl_FragCoord.xy);
    color *= (1.0 + tooth * 0.024 * clamp(uPainterlyStrength, 0.0, 1.5) * midMask);
  }

  // -------------------------------------------------------------------------
  // STAGE 5: 90s Anime Afternoon Color Warmth & Saturation Grading
  // -------------------------------------------------------------------------
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float highlightW = smoothstep(0.14, 0.82, luma) * (1.0 - smoothstep(1.8, 3.6, luma) * 0.55);
  float shadowW = 1.0 - smoothstep(0.05, 0.42, luma);

  // Warmth pushes afternoon sunlight toward golden honey while keeping shadows cool & airy
  float w = clamp(uColorWarmth, -0.5, 0.5);
  vec3 warmMul = vec3(
    1.0 + w * (0.28 * highlightW + 0.07),
    1.0 + w * (0.10 * highlightW + 0.02),
    1.0 - w * (0.28 * highlightW + 0.04)
  );
  color *= warmMul;

  // Preserve cool blue-grey shadow clarity when warming highlights
  if (w > 0.0) {
    color += vec3(-0.003, 0.002, 0.008) * shadowW * w;
  }

  // Clean luma-preserving saturation curve
  float sat = clamp(uSaturation, 0.5, 1.6);
  float gradedLuma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(gradedLuma), color, sat);
  color = max(vec3(0.0), color);

  // In Gameplay Mode (when Rhythm Selective Bloom runs downstream), softly knee-compress
  // extreme exterior sky peaks above 1.24 so windows stay bright warm-white (#F6F4EA) with
  // gentle natural daylight bloom while interior walls/floor stay strictly below 1.26!
  // In Environment Preview Mode (bloom disabled), keep full linear HDR radiance for AgX -> #FFFDF5!
  if (uClampForBloom > 0.5) {
    vec3 excess = max(vec3(0.0), color - vec3(1.24));
    color = min(color, vec3(1.24)) + excess / (vec3(1.0) + excess * 0.72) * 0.92;
  }

  // -------------------------------------------------------------------------
  // STAGE 6: Deterministic Frame-Seeded 90s 35mm Cel Film Grain
  // -------------------------------------------------------------------------
  if (uFilmGrain > 0.0005) {
    float seedFrame = mod(uFrame, 997.0);
    float grain1 = hash12(gl_FragCoord.xy + vec2(seedFrame * 17.31, seedFrame * 43.17));
    float grain2 = hash12(gl_FragCoord.xy * 0.5 + vec2(seedFrame * 29.73, seedFrame * 11.41));
    float grain = (grain1 * 0.65 + grain2 * 0.35) - 0.5;
    float grainMask = smoothstep(0.02, 0.18, gradedLuma) * (1.0 - smoothstep(0.82, 1.18, gradedLuma) * 0.55);
    color = max(vec3(0.0), color + vec3(grain * clamp(uFilmGrain, 0.0, 0.25) * 0.32 * grainMask));
  }

  if(uSummer>.5) {
    // Keep highlights off the sheet. Brightest accents belong to notes and impacts.
    float paper=hash12(floor(gl_FragCoord.xy*1920./uResolution.x))-.5;
    float ink=1.-smoothstep(.09,.38,gradedLuma);
    color=mix(color,color*vec3(.76,.82,.93)+vec3(.003,.008,.021),ink);
    color*=1.+paper*.096*uPainterlyStrength;
    float dy=abs(vUv.y-(.70-.32*vUv.x));
    float staff=1.-smoothstep(.06,.35,dy);
    color*=1.-(staff*uStaffShade*.22);
    float brightness=dot(color,vec3(.2126,.7152,.0722));
    color*=min(1.,(1.21/(brightness+.0001)));
  }
  gl_FragColor = vec4(color, 1.0);
}
`;

class AnimeEnvCompositePass extends Pass {
  private material: THREE.ShaderMaterial;
  private fsQuad: FullScreenQuad;

  constructor(width: number, height: number) {
    super();
    this.material = new THREE.ShaderMaterial({
      vertexShader: ANIME_ENV_POST_VERT,
      fragmentShader: ANIME_ENV_POST_FRAG,
      uniforms: {
        tEnvColor: { value: null },
        tNormalDepth: { value: null },
        uResolution: { value: new THREE.Vector2(width, height) },
        uCameraFar: { value: 120 },
        uOutlineStrength: { value: 1.0 },
        uOutlineWidth: { value: 1.35 },
        uInternalEdgeStrength: { value: 0.85 },
        uPainterlyStrength: { value: 0.62 },
        uColorWarmth: { value: 0.14 },
        uSaturation: { value: 1.08 },
        uFilmGrain: { value: 0.032 },
        uFrame: { value: 0 },
        uClampForBloom: { value: 0.0 },
        uHalationTint: { value: new THREE.Vector3(1.06, 0.98, 0.84) },
        uSummer: {value:0},
        uStaffShade: {value:0},
        uOutdoorScene: { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.material);
    this.needsSwap = true;
  }

  updateUniforms(
    envColorTex: THREE.Texture,
    normalDepthTex: THREE.Texture,
    style: AnimeStyleConfig,
    frame: number,
    cameraFar: number,
    rtWidth: number,
    rtHeight: number,
    clampForBloom: boolean,
    summer: boolean,
    staffShade: number,
    sceneId: Scene3DId = 'shohoku_gym'
  ): void {
    const isOutdoor = sceneId === 'kamakura_crossing';
    const u = this.material.uniforms;
    u.tEnvColor.value = envColorTex;
    u.tNormalDepth.value = normalDepthTex;
    u.uResolution.value.set(rtWidth, rtHeight);
    u.uCameraFar.value = cameraFar;
    u.uOutlineStrength.value = style.outlineStrength;
    u.uOutlineWidth.value = style.outlineWidth * rtWidth / 1920;
    u.uInternalEdgeStrength.value = style.internalEdgeStrength;
    u.uPainterlyStrength.value = style.painterlyTextureStrength;
    u.uColorWarmth.value = style.colorWarmth;
    u.uSaturation.value = style.saturation;
    u.uFilmGrain.value = style.filmGrain;
    u.uFrame.value = frame;
    u.uClampForBloom.value = clampForBloom ? 1.0 : 0.0;
    (u.uHalationTint.value as THREE.Vector3).set(
      isOutdoor ? 1.02 : 1.06,
      isOutdoor ? 1.0 : 0.98,
      isOutdoor ? 0.98 : 0.84
    );
    u.uSummer.value=summer?1:0;
    u.uStaffShade.value=staffShade;
    u.uOutdoorScene.value = isOutdoor ? 1.0 : 0.0;
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget
  ): void {
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    renderer.clear(true, true, false);
    this.fsQuad.render(renderer);
  }

  override dispose(): void {
    this.material.dispose();
    this.fsQuad.dispose();
  }
}

/**
 * Stage 7 Foreground Pass: renders ONLY the Rhythm Foreground (`scoreRig`)
 * cleanly over the already-graded anime environment buffer, preserving exact
 * AdditiveBlending (silk ribbons, sparks, ripples) and NormalBlending (basketballs,
 * Shohoku 5 Chibi Hi-Hats) with ZERO outlines, ZERO paper grain, and ZERO film grain!
 */
class RhythmForegroundOverlayPass extends Pass {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private onBeforeRenderFg: () => void;
  private onAfterRenderFg: () => void;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    onBeforeRenderFg: () => void,
    onAfterRenderFg: () => void
  ) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.onBeforeRenderFg = onBeforeRenderFg;
    this.onAfterRenderFg = onAfterRenderFg;
    this.needsSwap = false;
  }

  override render(
    renderer: THREE.WebGLRenderer,
    _writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    const prevAutoClear = renderer.autoClear;
    const prevBg = this.scene.background;

    this.onBeforeRenderFg();
    this.scene.background = null;

    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);

    this.scene.background = prevBg;
    renderer.autoClear = prevAutoClear;
    this.onAfterRenderFg();
  }
}

export interface AnimePipelineRenderArgs {
  environmentPass?: Pass | null;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  environmentLayer: THREE.Object3D;
  scoreRig: THREE.Object3D;
  dustPoints: THREE.Object3D | null;
  prepassExcludedMeshes: THREE.Mesh[];
  setStructuralEdgesVisible: (visible: boolean) => void;
  style: AnimeStyleConfig;
  frame: number;
  isEnvPreview: boolean;
  bloomStrength: number;
  summer?: boolean;
  staffShade: number;
  sceneId?: Scene3DId;
}

/**
 * Isolated 8-Stage Real-Time 90s Anime Post-Processing & Two-Stage Compositing Pipeline:
 *   Stage A (Environment Only):
 *     1. Env Normal + Linear Depth Prepass (excluding transparent glass & rhythm foreground)
 *     2. Env Color + 3D Structural Architectural Ink Pass (MSAA HalfFloat)
 *     3. Screen-Space Normal + Depth Architectural Linework (1-2px contour / 0.5-1px crease)
 *     4. Hand-Painted Paper Micro-Grain + Subtle Window Daylight Halation
 *     5. 90s Anime Warm Afternoon / Cool Shadow Color & Saturation Grading
 *     6. Deterministic Frame-Seeded 35mm Film Grain
 *   Stage B (Clean Rhythm Foreground + Selective HDR Bloom):
 *     7. Rhythm Foreground Overlay (`scoreRig` only — 100% crisp, un-outlined, un-grained!)
 *     8. Selective Rhythm HDR Bloom (threshold 1.26) + Single-Pass AgX Tone Mapping Output
 */
export class AnimePostPipeline {
  private renderer: THREE.WebGLRenderer;
  private rtWidth: number;
  private rtHeight: number;
  private envNormalDepthRT: THREE.WebGLRenderTarget;
  private envColorRT: THREE.WebGLRenderTarget;
  private envNormalDepthMat: THREE.ShaderMaterial;
  private composer: EffectComposer;
  private envPostPass: AnimeEnvCompositePass;
  private fgOverlayPass: RhythmForegroundOverlayPass;
  private bloomPass: UnrealBloomPass;
  private outputPass: OutputPass;

  private activeRenderState: {
    environmentLayer: THREE.Object3D;
    scoreRig: THREE.Object3D;
    dustPoints: THREE.Object3D | null;
  } | null = null;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    dpr: number,
    previewMode: boolean
  ) {
    this.renderer = renderer;
    this.rtWidth = Math.max(1, Math.round(width * dpr));
    this.rtHeight = Math.max(1, Math.round(height * dpr));

    this.envNormalDepthRT = new THREE.WebGLRenderTarget(this.rtWidth, this.rtHeight, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    });

    this.envColorRT = new THREE.WebGLRenderTarget(this.rtWidth, this.rtHeight, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      samples: previewMode || dpr>=2 ? 0 : 4,
      depthBuffer: true,
    });

    this.envNormalDepthMat = createEnvNormalDepthMaterial(camera.far);

    const composerRT = new THREE.WebGLRenderTarget(this.rtWidth, this.rtHeight, {
      type: THREE.HalfFloatType,
      samples: previewMode || dpr>=2 ? 0 : 4,
      depthBuffer: true,
    });
    this.composer = new EffectComposer(renderer, composerRT);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);

    if(!previewMode) {
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      const dims=[this.envColorRT,this.envNormalDepthRT,this.composer.readBuffer,this.composer.writeBuffer]
        .map(rt=>[rt.width,rt.height]);
      if(size.x!==this.rtWidth||size.y!==this.rtHeight||dims.some(([w,h])=>w!==size.x||h!==size.y))
        throw new Error('WebGL render target dimensions disagree');
      console.info('[Kodo] '+JSON.stringify({canvas:[size.x,size.y],targets:dims}));
    }
    this.envPostPass = new AnimeEnvCompositePass(this.rtWidth, this.rtHeight);
    this.composer.addPass(this.envPostPass);

    this.fgOverlayPass = new RhythmForegroundOverlayPass(
      scene,
      camera,
      () => {
        if (!this.activeRenderState) return;
        this.activeRenderState.environmentLayer.visible = false;
        if (this.activeRenderState.dustPoints) {
          this.activeRenderState.dustPoints.visible = false;
        }
        this.activeRenderState.scoreRig.visible = true;
      },
      () => {
        if (!this.activeRenderState) return;
        this.activeRenderState.environmentLayer.visible = true;
        if (this.activeRenderState.dustPoints) {
          this.activeRenderState.dustPoints.visible = true;
        }
      }
    );
    this.composer.addPass(this.fgOverlayPass);

    // Strict selective bloom (threshold 1.26): ONLY HDR rhythm highlights bloom, ZERO env bleed!
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.rtWidth, this.rtHeight),
      0.52,
      0.36,
      1.26
    );
    this.composer.addPass(this.bloomPass);

    // Single-pass AgX / ACESFilmic tone mapping + Linear -> sRGB
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  render(args: AnimePipelineRenderArgs): void {
    const {
      scene,
      camera,
      environmentLayer,
      scoreRig,
      dustPoints,
      prepassExcludedMeshes,
      setStructuralEdgesVisible,
      style,
      frame,
      isEnvPreview,
      bloomStrength,
      sceneId = 'shohoku_gym',
    } = args;

    if (args.environmentPass) {
      // The scene shader owns its shading and grading. Share the foreground
      // and OutputPass, bypassing the architectural color and depth passes.
      const renderer = this.renderer;
      const first = this.composer.passes[0];
      const mapping = renderer.toneMapping;
      const exposure = renderer.toneMappingExposure;
      const colorSpace = renderer.outputColorSpace;
      const target = renderer.getRenderTarget();
      const autoClear = renderer.autoClear;
      const background = scene.background;
      try {
        this.composer.passes[0] = args.environmentPass;
        renderer.toneMapping = THREE.NoToneMapping;
        renderer.toneMappingExposure = 1;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.composite(args);
      } finally {
        this.composer.passes[0] = first;
        renderer.toneMapping = mapping;
        renderer.toneMappingExposure = exposure;
        renderer.outputColorSpace = colorSpace;
        renderer.setRenderTarget(target);
        renderer.autoClear = autoClear;
        scene.background = background;
      }
      return;
    }

    const prevScoreVisible = scoreRig.visible;
    const prevEnvVisible = environmentLayer.visible;
    const prevDustVisible = dustPoints ? dustPoints.visible : false;
    const prevOverride = scene.overrideMaterial;
    const prevBg = scene.background;
    const prevFog = scene.fog;
    const prevClearColor = new THREE.Color();
    this.renderer.getClearColor(prevClearColor);
    const prevClearAlpha = this.renderer.getClearAlpha();

    // -----------------------------------------------------------------------
    // STAGE 1: Environment-Only Normal + Linear Depth Prepass
    // -----------------------------------------------------------------------
    scoreRig.visible = false;
    environmentLayer.visible = true;
    if (dustPoints) dustPoints.visible = false;
    setStructuralEdgesVisible(false);

    const savedExclVis: boolean[] = [];
    for (let i = 0; i < prepassExcludedMeshes.length; i++) {
      savedExclVis.push(prepassExcludedMeshes[i].visible);
      prepassExcludedMeshes[i].visible = false;
    }

    this.envNormalDepthMat.uniforms.uFar.value = camera.far;
    scene.overrideMaterial = this.envNormalDepthMat;
    scene.background = null;
    scene.fog = null;

    this.renderer.setRenderTarget(this.envNormalDepthRT);
    // Clear to forward-facing normal (0.5, 0.5, 1.0) & far depth (1.0)
    this.renderer.setClearColor(new THREE.Color(0.5, 0.5, 1.0), 1.0);
    this.renderer.clear(true, true, false);
    this.renderer.render(scene, camera);

    // Restore scene state & excluded meshes
    scene.overrideMaterial = prevOverride;
    scene.background = prevBg;
    scene.fog = prevFog;
    this.renderer.setClearColor(prevClearColor, prevClearAlpha);
    for (let i = 0; i < prepassExcludedMeshes.length; i++) {
      prepassExcludedMeshes[i].visible = savedExclVis[i];
    }
    if (dustPoints) dustPoints.visible = prevDustVisible;

    // -----------------------------------------------------------------------
    // STAGE 2: Environment-Only Color + 3D Structural Architectural Ink Pass
    // -----------------------------------------------------------------------
    const show3DEdges = style.outlineStrength > 0.01 || style.internalEdgeStrength > 0.01;
    setStructuralEdgesVisible(show3DEdges);
    scoreRig.visible = false;
    environmentLayer.visible = true;

    this.renderer.setRenderTarget(this.envColorRT);
    this.renderer.clear(true, true, false);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);

    // -----------------------------------------------------------------------
    // STAGES 3–8: Env-Only Anime Post -> Clean Rhythm Foreground -> Bloom -> AgX
    // -----------------------------------------------------------------------
    const useBloom = !isEnvPreview && bloomStrength > 0.005;
    this.envPostPass.updateUniforms(
      this.envColorRT.texture,
      this.envNormalDepthRT.texture,
      style,
      frame,
      camera.far,
      this.rtWidth,
      this.rtHeight,
      useBloom,
      args.summer ?? false,
      isEnvPreview?0:args.staffShade,
      sceneId
    );

    environmentLayer.visible = prevEnvVisible;
    scoreRig.visible = prevScoreVisible;
    if (dustPoints) dustPoints.visible = prevDustVisible;
    this.composite(args);
  }

  private composite(args: AnimePipelineRenderArgs): void {
    const { environmentLayer, scoreRig, dustPoints, isEnvPreview, bloomStrength } = args;
    const prevEnvVisible = environmentLayer.visible;
    const prevScoreVisible = scoreRig.visible;
    const prevDustVisible = dustPoints?.visible ?? false;
    const useBloom = !isEnvPreview && bloomStrength > 0.005;
    this.fgOverlayPass.enabled = !isEnvPreview;
    this.bloomPass.enabled = useBloom;
    this.bloomPass.threshold = 1.26;
    this.bloomPass.radius = 0.36;
    this.bloomPass.strength = bloomStrength;

    this.activeRenderState = { environmentLayer, scoreRig, dustPoints };
    try {
      this.composer.render(0);
    } finally {
      this.activeRenderState = null;
      environmentLayer.visible = prevEnvVisible;
      scoreRig.visible = prevScoreVisible;
      if (dustPoints) dustPoints.visible = prevDustVisible;
    }
  }

  dispose(): void {
    this.envNormalDepthRT.dispose();
    this.envColorRT.dispose();
    this.envNormalDepthMat.dispose();
    this.bloomPass.dispose();
    this.envPostPass.dispose();
    this.composer.dispose();
  }
}
