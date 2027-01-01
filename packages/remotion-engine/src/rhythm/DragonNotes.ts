import * as THREE from 'three';
import { LODOSS_DRAGONS, type LodossDragon, type RhythmThemeConfig } from '@kodo/shared';

import { evaluateLanePoint, offsetOnBeat, RHYTHM_TRIGGER_DEPTH } from './RhythmPathMapping.js';

export const DRAGON_LIFT = .035;

// Project every non-cymbal anchor into a common plane, including simultaneous
// hits on adjacent lines. Both members of a close pair reserve half the space.
// No horizontal offsets: even a tight fill must cross the center at its onset.
export function dragonRadii(
  drums: readonly { deltaBeat: number; staffSlot: number }[],
  theme: RhythmThemeConfig, time: number,
) {
  const anchors = drums.map(({deltaBeat, staffSlot}) => {
    const sample = evaluateLanePoint(deltaBeat, staffSlot, theme, time);
    const p = offsetOnBeat(sample.position, sample.normal, DRAGON_LIFT);
    return { x: p.x / -p.z, y: p.y / -p.z, depth: -p.z };
  });
  return anchors.map(({x, y, depth}, i) => {
    let gap = Infinity;
    // The surface is monotone in screen x. Stop once an anchor is further
    // away horizontally than the nearest collision we have found.
    for (const step of [-1, 1]) {
      for (let j = i + step; j >= 0 && j < anchors.length; j += step) {
        const dx = Math.abs(x - anchors[j].x);
        if (dx >= gap) break;
        const d = Math.max(dx, Math.abs(y - anchors[j].y));
        if (d > .00001) gap = Math.min(gap, d);
      }
    }
    return depth * gap * .487;
  });
}

// Build the five padded, mipmapped sprites once. A dark ink edge on bright
// clouds and a thin ivory keyline on dark glass keep tiny horns legible.
export function dragonPortrait(image: HTMLImageElement, face: LodossDragon) {
  const [sx, sy, sw, sh] = face.crop;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  const k = (size - 24) / Math.max(sw, sh);
  const w = k * sw, h = k * sh;
  const draw = (dx: number, dy: number) =>
    ctx.drawImage(image, sx, sy, sw, sh, (size-w)/2+dx, (size-h)/2+dy, w, h);
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI / 8;
    draw(7 * Math.cos(angle), 7 * Math.sin(angle));
  }
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#fff1cf';
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';
  ctx.shadowColor = '#150d22';
  ctx.shadowBlur = 3;
  draw(0, 0);
  return canvas;
}

export class DragonNotes {
  private readonly plane = new THREE.PlaneGeometry(2, 2);
  private readonly portraits = new Map<LodossDragon['piece'], THREE.CanvasTexture>();
  private loading?: Promise<void>;
  private disposed = false;

  preload(url: string) {
    return this.loading ??= new THREE.ImageLoader().loadAsync(url).then(image => {
      if (this.disposed) return;
      if (image.naturalWidth !== 1536 || image.naturalHeight !== 1024) {
        throw new Error('Wrong Lodoss dragon sheet');
      }
      for (const face of LODOSS_DRAGONS) {
        const map = new THREE.CanvasTexture(dragonPortrait(image, face));
        map.name = face.en;
        map.colorSpace = THREE.SRGBColorSpace;
        this.portraits.set(face.piece, map);
      }
    }).catch(error => { this.loading = undefined; throw error; });
  }

  material(u: THREE.ShaderMaterial['uniforms']) {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        uFace: { value: null }, uAlpha: u.uAlpha, uHit: u.uTriggerGlow, uRim: u.uRimIntensity,
      },
      vertexShader: `
        varying vec2 coord;
        void main() {
          coord = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying vec2 coord;
        uniform sampler2D uFace;
        uniform float uAlpha, uHit, uRim;
        void main() {
          vec4 face = texture2D(uFace, coord);
          if (face.a < .02) discard;
          vec3 rgb = face.rgb * (1.04 + .24 * uHit * min(1.5, uRim));
          gl_FragColor = vec4(rgb, face.a * uAlpha);
        }`,
    });
  }

  pose(mesh: THREE.Mesh, face: LodossDragon, age: number, seed: number, hit: number,
      maxRadius: number, scale: number, theme: RhythmThemeConfig) {
    mesh.geometry = this.plane;
    const material = mesh.material as THREE.ShaderMaterial;
    material.uniforms.uFace.value = this.portraits.get(face.piece);
    const radius = .19 * scale * (-mesh.position.z / RHYTHM_TRIGGER_DEPTH);
    mesh.scale.setScalar(Math.min(radius, maxRadius));
    // Keep the eyes upright and the center fixed on the exact time column.
    const phase = age * (theme.noteRotationSpeed ?? 1.65);
    mesh.rotation.set(0, 0, .035 * Math.sin(phase + seed) - .067 * hit);
  }

  dispose() {
    this.disposed = true;
    for (const map of this.portraits.values()) map.dispose();
    this.portraits.clear();
    this.plane.dispose();
  }
}
