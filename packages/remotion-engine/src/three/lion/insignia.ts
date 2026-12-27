import * as T from 'three';
import { LION_FULL_HP } from '../LionFrame.js';
import { FIELD_WIDTH as W, GUARD_COUNT } from './formation.js';

// Rasterize the eleven possible values once. A change during a clash only
// selects a new cell, avoiding repeated uploads of the full-width banner.
export function troopCounter(battleBar = false) {
  const count = GUARD_COUNT + 1;
  const canvas = document.createElement('canvas');
  canvas.width = 240 * count;
  canvas.height = 220;
  const c = canvas.getContext('2d')!;
  c.scale(2, 2);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.shadowColor = '#050923';
  c.shadowBlur = 8;
  c.shadowOffsetY = 4;
  c.font = battleBar ? '900 94px Georgia, "Times New Roman", serif' : 'bold 94px "Times New Roman", serif';
  for (let n = 0; n < count; n++) {
    const x = n * 120 + 60;
    if (battleBar) {
      c.lineWidth = 6;
      c.strokeStyle = '#10092d';
      c.strokeText(String(n), x, 56, 115);
      c.fillStyle = '#af4716';
      c.fillText(String(n), x + 1.8, 58, 115);
    }
    c.fillStyle = n < 4 ? '#ffb64a' : battleBar ? '#ffcf18' : '#ffdf44';
    c.fillText(String(n), x, battleBar ? 55 : 59, battleBar ? 115 : 99);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = T.LinearFilter;
  map.repeat.x = 1 / count;
  const mesh = new T.Mesh(new T.PlaneGeometry(120, 110), new T.MeshBasicMaterial({
    map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
  }));
  mesh.renderOrder = 2001;
  return {
    mesh,
    set(standing: number) { map.offset.x = standing / count; },
    dispose() { mesh.geometry.dispose(); mesh.material.dispose(); map.dispose(); },
  };
}

// Neither camera moves nor the scene's impact shake reach this layer.
export class Insignia {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly map: T.CanvasTexture;
  readonly mesh: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>;
  private readonly infantry = troopCounter();
  private last = '';
  constructor(private readonly art: HTMLImageElement) {
    const h = 174;
    this.canvas.width = W * 2;
    this.canvas.height = h * 2;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.scale(2, 2);
    this.map = new T.CanvasTexture(this.canvas);
    this.map.colorSpace = T.SRGBColorSpace;
    this.map.generateMipmaps = false;
    this.map.minFilter = T.LinearFilter;
    this.mesh = new T.Mesh(new T.PlaneGeometry(W, h), new T.MeshBasicMaterial({
      map: this.map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    }));
    this.mesh.renderOrder = 2000;
    this.mesh.position.set(W / 2, -h / 2, 0);
    this.infantry.mesh.position.set(W / 2 - 248, h / 2 - 79, 0);
    this.mesh.add(this.infantry.mesh);
  }
  update(title: string, bpm: number, standing: number) {
    this.infantry.set(standing);
    const key = [title, bpm].join('|');
    if (key === this.last) return;
    this.last = key;
    const c = this.ctx;
    c.clearRect(0, 0, W, 174);
    c.save();
    c.translate(W / 2, 2);
    c.scale(3.6, 1);
    const g = c.createRadialGradient(0, 0, 18, 0, 0, 145);
    g.addColorStop(0, '#071343f8');
    g.addColorStop(.56, '#08103fdb');
    g.addColorStop(1, '#00104100');
    c.fillStyle = g;
    c.fillRect(-150, -2, 300, 152);
    c.restore();
    c.save();
    c.shadowColor = '#050923';
    c.shadowBlur = 8;
    c.shadowOffsetY = 4;
    c.drawImage(this.art, 28, 78, 831, 377, 17, 15, 304, 132);
    c.drawImage(this.art, 915, 78, 831, 377, W - 321, 15, 304, 132);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffdf44';
    c.font = 'bold 94px "Times New Roman", serif';
    c.fillText(LION_FULL_HP, 248, 83, 99);
    c.font = 'italic bold 53px Georgia, "Times New Roman", serif';
    c.fillStyle = '#fff3d2';
    const width = Math.min(594, c.measureText(title).width);
    c.drawImage(this.art, 271, 558, 447, 225, W/2 - width/2 - 107, 20, 88, 45);
    c.drawImage(this.art, 1055, 558, 447, 225, W/2 + width/2 + 19, 20, 88, 45);
    c.fillText(title, W / 2, 43, 594);
    c.font = 'italic bold 26px Georgia, "Times New Roman", serif';
    c.fillText(bpm + ' BPM', W / 2, 83, 134);
    c.fillStyle = '#e8b747';
    c.fillRect(W/2-177, 80, 103, 2);
    c.fillRect(W/2+74, 80, 103, 2);
    c.restore();
    this.map.needsUpdate = true;
  }
  dispose() {
    this.infantry.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.map.dispose();
  }
}
