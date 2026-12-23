import * as THREE from 'three';
import {
  DRUM_PIECE_MAP,
  type DrumPiece,
  type HiHatVisualStyle,
  type RhythmThemeConfig,
  type TimedDrumHit,
} from '@kodo/shared';
import {
  RHYTHM_VISIBLE_AHEAD_BEATS,
  RHYTHM_VISIBLE_BEHIND_BEATS,
  evaluateLanePoint,
  getNoteState,
} from './RhythmPathMapping.js';
import { ChibiHihatLayer, isChibiHihatPiece, type ChibiAtlasId } from './ChibiHihatLayer.js';

const MAX_MARKER_POOL = 72;

type TacticalVariant = 'hihat_closed' | 'hihat_open' | 'hihat_pedal' | 'crash' | 'ride' | 'ride_bell';

const TACTICAL_CARD_VERT = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TACTICAL_CARD_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uRestColor;
  uniform vec3 uTriggerColor;
  uniform float uTriggerGlow;
  uniform float uApproachT;
  uniform float uAlpha;

  varying vec2 vUv;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    float mask = tex.a;
    if (mask < 0.008) discard;

    // Brighten cleanly from warm champagne-ivory (#FFF3D6) to luminous warm gold on trigger
    // NOTE: THREE.AdditiveBlending already multiplies RGB by SrcAlpha -> output vec4(rgb, alpha)!
    float glowMix = clamp(uTriggerGlow * 0.92 + uApproachT * 0.26, 0.0, 1.0);
    vec3 col = mix(uRestColor, uTriggerColor, glowMix);

    // Stay safely below selective bloom threshold (1.26) at rest; gently cross threshold only on trigger peak
    float hdrGain = 0.92 + uApproachT * 0.16 + uTriggerGlow * 0.62;
    float finalAlpha = clamp(mask * uAlpha, 0.0, 0.95);
    if (finalAlpha < 0.005) discard;

    gl_FragColor = vec4(col * tex.rgb * hdrGain, finalAlpha);
  }
`;

function drawPlaybookFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isCrash: boolean,
  isPedal: boolean
): void {
  const padX = isPedal ? 68 : 42;
  const padY = isPedal ? 76 : 36;
  const rw = w - padX * 2;
  const rh = h - padY * 2;

  // Ultra-light translucent warm champagne tactical slate fill (airy, zero gym occlusion!)
  const fillGrad = ctx.createLinearGradient(0, padY, 0, padY + rh);
  fillGrad.addColorStop(0.0, 'rgba(255, 236, 194, 0.14)');
  fillGrad.addColorStop(0.5, 'rgba(255, 224, 168, 0.06)');
  fillGrad.addColorStop(1.0, 'rgba(255, 212, 145, 0.11)');
  ctx.fillStyle = fillGrad;
  ctx.fillRect(padX, padY, rw, rh);

  // Delicate outer warm-gold wireframe card border
  ctx.strokeStyle = 'rgba(255, 238, 198, 0.80)';
  ctx.lineWidth = isCrash ? 5.8 : 4.6;
  ctx.lineJoin = 'round';
  ctx.strokeRect(padX, padY, rw, rh);

  // Crisp brighter top tactical header bar hairline (matches coach clipboard silhouette in reference)
  ctx.strokeStyle = 'rgba(255, 246, 220, 0.98)';
  ctx.lineWidth = isCrash ? 9.5 : 7.5;
  ctx.beginPath();
  ctx.moveTo(padX, padY);
  ctx.lineTo(padX + rw, padY);
  ctx.stroke();

  // Subtle corner playbook registration ticks
  const tick = 22;
  ctx.strokeStyle = 'rgba(255, 244, 220, 0.88)';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  // Bottom-left
  ctx.moveTo(padX, padY + rh - tick);
  ctx.lineTo(padX, padY + rh);
  ctx.lineTo(padX + tick, padY + rh);
  // Bottom-right
  ctx.moveTo(padX + rw - tick, padY + rh);
  ctx.lineTo(padX + rw, padY + rh);
  ctx.lineTo(padX + rw, padY + rh - tick);
  ctx.stroke();

  if (isCrash) {
    // Extra subtle inner tactical framing dashes for big crash impacts
    ctx.strokeStyle = 'rgba(255, 230, 175, 0.52)';
    ctx.lineWidth = 3.0;
    ctx.setLineDash([12, 10]);
    ctx.strokeRect(padX + 18, padY + 18, rw - 36, rh - 36);
    ctx.setLineDash([]);
  }
}

function drawTacticalX(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  arm: number,
  lineWidth: number
): void {
  ctx.save();
  ctx.strokeStyle = '#FFF4DC';
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255, 210, 130, 0.65)';
  ctx.shadowBlur = 14;

  // Slight organic coach-playbook hand-drawn taper via dual strokes
  ctx.beginPath();
  ctx.moveTo(cx - arm, cy - arm * 0.92);
  ctx.lineTo(cx + arm, cy + arm * 0.92);
  ctx.moveTo(cx + arm * 0.96, cy - arm * 0.94);
  ctx.lineTo(cx - arm * 0.96, cy + arm * 0.94);
  ctx.stroke();
  ctx.restore();
}

function drawTacticalCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  lineWidth: number
): void {
  ctx.save();
  ctx.strokeStyle = '#FFF4DC';
  ctx.lineWidth = lineWidth;
  ctx.shadowColor = 'rgba(255, 210, 130, 0.65)';
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawTacticalDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  lineWidth: number
): void {
  ctx.save();
  ctx.strokeStyle = '#FFF4DC';
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'miter';
  ctx.shadowColor = 'rgba(255, 210, 130, 0.68)';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(cx, cy - ry);
  ctx.lineTo(cx + rx, cy);
  ctx.lineTo(cx, cy + ry);
  ctx.lineTo(cx - rx, cy);
  ctx.closePath();
  ctx.stroke();

  // Crisp center bell dot
  ctx.fillStyle = '#FFF4DC';
  ctx.beginPath();
  ctx.arc(cx, cy, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function createTacticalTexture(variant: TacticalVariant): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;

  drawPlaybookFrame(ctx, size, size, variant === 'crash', variant === 'hihat_pedal');

  if (variant === 'hihat_closed') {
    drawTacticalX(ctx, cx, cy + 8, 90, 24);
  } else if (variant === 'hihat_open') {
    // Matches the exact ○ over × basketball tactical cards in the reference image!
    drawTacticalCircle(ctx, cx, cy - 86, 48, 18);
    drawTacticalX(ctx, cx, cy + 72, 80, 23);
  } else if (variant === 'crash') {
    // Bold ⊗ crash symbol
    drawTacticalCircle(ctx, cx, cy, 120, 18);
    drawTacticalX(ctx, cx, cy, 80, 23);
  } else if (variant === 'ride_bell') {
    // Crisp ◇ ride bell symbol
    drawTacticalDiamond(ctx, cx, cy, 100, 110, 20);
  } else if (variant === 'ride') {
    drawTacticalX(ctx, cx, cy - 8, 84, 22);
    // Subtle playbook baseline underline distinguishing ride from closed hi-hat
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 244, 220, 0.86)';
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 64, cy + 108);
    ctx.lineTo(cx + 64, cy + 108);
    ctx.stroke();
    ctx.restore();
  } else {
    // hihat_pedal
    drawTacticalX(ctx, cx, cy, 66, 20);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function resolveTacticalVariant(piece: DrumPiece, articulation?: string): TacticalVariant {
  if (piece === 'crash_1' || piece === 'crash_2') return 'crash';
  if (piece === 'hihat_open' || articulation === 'open') return 'hihat_open';
  if (piece === 'hihat_pedal') return 'hihat_pedal';
  if (piece === 'ride_bell') return 'ride_bell';
  if (piece === 'ride') return 'ride';
  return 'hihat_closed';
}

function resolveTacticalSlot(piece: DrumPiece): number {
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

interface MarkerPoolEntry {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
}

export class TacticalMarkerLayer {
  public readonly group = new THREE.Group();

  private quadGeo: THREE.PlaneGeometry;
  private textures: Record<TacticalVariant, THREE.CanvasTexture>;
  private pool: MarkerPoolEntry[] = [];
  private chibiHihatLayer: ChibiHihatLayer;

  private tmpBasis = new THREE.Matrix4();
  private tmpQuat = new THREE.Quaternion();
  private restColor = new THREE.Color('#FFF0CC');
  private triggerColor = new THREE.Color('#FFD984');

  constructor() {
    this.group.name = 'TacticalMarkerLayer_PlaybookCards';
    // Base 1x1 plane; scaled per marker variant along tangent (X) and binormal (Y)
    this.quadGeo = new THREE.PlaneGeometry(1, 1);

    this.textures = {
      hihat_closed: createTacticalTexture('hihat_closed'),
      hihat_open: createTacticalTexture('hihat_open'),
      hihat_pedal: createTacticalTexture('hihat_pedal'),
      crash: createTacticalTexture('crash'),
      ride: createTacticalTexture('ride'),
      ride_bell: createTacticalTexture('ride_bell'),
    };

    for (let i = 0; i < MAX_MARKER_POOL; i++) {
      const material = new THREE.ShaderMaterial({
        vertexShader: TACTICAL_CARD_VERT,
        fragmentShader: TACTICAL_CARD_FRAG,
        uniforms: {
          uMap: { value: this.textures.hihat_closed },
          uRestColor: { value: this.restColor.clone() },
          uTriggerColor: { value: this.triggerColor.clone() },
          uTriggerGlow: { value: 0 },
          uApproachT: { value: 0 },
          uAlpha: { value: 0.68 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(this.quadGeo, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 5;
      this.group.add(mesh);
      this.pool.push({ mesh, material });
    }

    this.chibiHihatLayer = new ChibiHihatLayer();
    this.group.add(this.chibiHihatLayer.group);
  }

  public update(
    timedHits: TimedDrumHit[],
    currentBeat: number,
    currentTimeSec: number,
    theme: RhythmThemeConfig,
    hihatStyle: HiHatVisualStyle = 'chibi_shohoku',
    projectionY: number
  ): void {
    const show = theme.showTacticalMarkers !== false;
    this.group.visible = show;
    if (!show) {
      this.chibiHihatLayer.hideAll();
      return;
    }

    const useChibiHihats = hihatStyle === 'chibi_shohoku' || hihatStyle === 'chibi_kamakura';
    const chibiAtlasId: ChibiAtlasId =
      hihatStyle === 'chibi_kamakura' ? 'kamakura' : 'shohoku';
    const noteScale = THREE.MathUtils.clamp(theme.noteScale ?? 1.0, 0.6, 1.5);
    const laneOpacity = THREE.MathUtils.clamp(theme.laneOpacity ?? 0.78, 0.25, 1.0);
    const primaryCol = new THREE.Color(theme.primaryColor || '#FFF0CE');
    const accentCol = new THREE.Color(theme.accentColor || '#E9BA73');
    this.triggerColor.copy(primaryCol).lerp(accentCol, 0.25);
    if (theme.cymbalGlow) this.triggerColor.set(theme.cymbalGlow);

    let slotIdx = 0;

    for (let i = 0; i < timedHits.length && slotIdx < MAX_MARKER_POOL; i++) {
      const hit = timedHits[i];
      const meta = DRUM_PIECE_MAP[hit.piece];
      const isCymbal = meta.group === 'hihat' || meta.group === 'crash' || meta.group === 'ride';
      if (!isCymbal) continue;

      // In Shohoku Chibi mode, all cymbal-line markers (hi-hat / crash / ride) render as
      // alpha-cutout Shohoku Starting 5 chibi sprites with NO rectangular card backing!
      if (useChibiHihats && isChibiHihatPiece(hit.piece)) continue;

      const deltaBeat = hit.globalBeat - currentBeat;
      if (deltaBeat < -RHYTHM_VISIBLE_BEHIND_BEATS || deltaBeat > RHYTHM_VISIBLE_AHEAD_BEATS) {
        continue;
      }

      const ageSec = currentTimeSec - hit.timeSec;
      const stateInfo = getNoteState(ageSec, deltaBeat);
      const variant = resolveTacticalVariant(hit.piece, hit.articulation);
      const cardSlot = resolveTacticalSlot(hit.piece);

      const sample = evaluateLanePoint(deltaBeat, cardSlot, theme, currentTimeSec);
      const visibility = sample.alphaFade * stateInfo.releaseFade;
      if (visibility < 0.01) continue;

      const entry = this.pool[slotIdx++];

      // Align card cleanly flat along the curved silk ribbon surface:
      // +X = tangent (along flow), +Y = binormal (up the staff), +Z = normal (facing camera hemisphere)
      this.tmpBasis.makeBasis(sample.tangent, sample.binormal, sample.normal);
      this.tmpQuat.setFromRotationMatrix(this.tmpBasis);

      const isCrash = variant === 'crash';
      const isPedal = variant === 'hihat_pedal';
      const baseW = (isCrash ? 0.37 : isPedal ? 0.24 : 0.32) * noteScale;
      const baseH = (isCrash ? 0.45 : isPedal ? 0.28 : 0.41) * noteScale;
      const pop =
        1.0 +
        (stateInfo.state === 'approaching' ? stateInfo.approachT * 0.04 : 0) +
        stateInfo.triggerGlow * (isCrash ? 0.14 : 0.09);

      entry.mesh.position
        .copy(sample.position)
        .addScaledVector(sample.normal, 0.018 + stateInfo.triggerGlow * 0.025);
      entry.mesh.quaternion.copy(this.tmpQuat);
      entry.mesh.scale.set(baseW * pop, baseH * pop, 1);

      // Airy warm resting opacity (~0.56 single-alpha additive) briefly brightening to crisp gold on trigger
      const restingOpacity = 0.56 * (0.78 + 0.22 * laneOpacity);
      const alpha = Math.min(
        0.92,
        (restingOpacity + stateInfo.triggerGlow * 0.34) * visibility
      );

      const u = entry.material.uniforms;
      u.uMap.value = this.textures[variant];
      u.uTriggerColor.value.copy(this.triggerColor);
      u.uTriggerGlow.value = stateInfo.triggerGlow;
      u.uApproachT.value = stateInfo.approachT;
      u.uAlpha.value = alpha;
      entry.mesh.visible = true;
    }

    for (let i = slotIdx; i < MAX_MARKER_POOL; i++) {
      this.pool[i].mesh.visible = false;
    }

    if (useChibiHihats) {
      this.chibiHihatLayer.update(
        timedHits, currentBeat, currentTimeSec, theme, chibiAtlasId, projectionY
      );
    } else {
      this.chibiHihatLayer.hideAll();
    }
  }

  public preloadChibiAtlas(atlasId: ChibiAtlasId): Promise<void> {
    return this.chibiHihatLayer.preloadAtlas(atlasId);
  }

  public dispose(): void {
    this.chibiHihatLayer.dispose();
    this.quadGeo.dispose();
    for (const tex of Object.values(this.textures)) {
      tex.dispose();
    }
    for (const entry of this.pool) {
      entry.material.dispose();
    }
  }
}
