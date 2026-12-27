import * as T from 'three';
import { seededRandom as rand } from '../../utils/deterministic.js';
import { FIELD_WIDTH as W, type Rider, type guard } from './formation.js';

const { euclideanModulo: wrap, smoothstep: ease } = T.MathUtils;
const TAU = Math.PI * 2;
const enum Shape { Shadow, Dust, Leaf, Ray, Flare, Cut, Chip }

// The actor sheets carry no painted shadows or motion blur. Place contact,
// airborne debris and sword light in their own depth layers in world space.
export class FieldEffects {
  private readonly mesh: T.InstancedMesh<T.PlaneGeometry, T.ShaderMaterial>;
  private readonly paint: T.InstancedBufferAttribute;
  private readonly matrix = new T.Matrix4();
  private readonly color = new T.Color();
  private readonly dimensions = new T.Vector3();
  constructor(parent: T.Object3D, order: number, capacity: number) {
    const geo = new T.PlaneGeometry(1, 1);
    this.paint = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.paint.setUsage(T.DynamicDrawUsage);
    geo.setAttribute('brush', this.paint);
    this.mesh = new T.InstancedMesh(geo, new T.ShaderMaterial({
      depthTest: false, depthWrite: false, transparent: true, toneMapped: false,
      vertexShader: `
        attribute vec4 brush;
        varying vec4 pigment;
        varying vec2 p;
        void main(){
          p=uv*2.-1.;
          pigment=brush;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }
      `,
      fragmentShader: `
        varying vec4 pigment;
        varying vec2 p;
        void main(){
          float kind=floor(pigment.a), a=fract(pigment.a);
          vec2 s=abs(p);
          float r=length(p);
          if(kind<.5) a*=1.-smoothstep(.45,1.,r);
          else if(kind<1.5){
            vec2 q=floor(p*5.+.5)*.2;
            a*=(1.-smoothstep(.38,1.1,length(q)));
          }else if(kind<2.5) {
            a*=step(s.y+.9*s.x,.98);
          }else if(kind<3.5) {
            a*=max(0.,1.-s.y-s.x*.86);
          }else if(kind<4.5){
            a*=max(0.,1.-r)*(.52+1.55*pow(1.-min(s.x,s.y),16.));
          }else if(kind<5.5){
            float radius=length(vec2(p.x, p.y+.56));
            a*=(1.-smoothstep(.02,.105,abs(radius-.76)))*smoothstep(-.17,.08,p.y)
              *smoothstep(-.6,-.26,p.x);
          }
          gl_FragColor=vec4(pigment.rgb,min(1.,a));
          #include <colorspace_fragment>
        }`,
    }), capacity);
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    parent.add(this.mesh);
  }

  begin() { this.mesh.count = 0; }
  end() {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.paint.needsUpdate = true;
  }
  private stamp(shape: Shape, x: number, y: number, w: number, h: number, a: number, tint: number, alpha: number) {
    if (alpha < .01 || this.mesh.count >= this.paint.count) return;
    const i = this.mesh.count++;
    this.matrix.makeRotationZ(a).scale(this.dimensions.set(w, h, 1)).setPosition(x, -y, 0);
    this.mesh.setMatrixAt(i, this.matrix);
    const c = this.color.setHex(tint);
    this.paint.setXYZW(i, c.r, c.g, c.b, shape + Math.min(.999, alpha));
  }
  shadow(x: number, y: number, w: number, depth: number, opacity: number) {
    this.stamp(Shape.Shadow, x, y, w, depth, 0, 0x241936, opacity);
  }
  // The blue pennant is planted at the starting line. Extend its short
  // sprite pole into a stepped stone socket, below the fluttering cloth.
  standard(x: number, y: number) {
    this.shadow(x, y, 64, 10, .58);
    const block = (dx: number, h: number, w: number, height: number, color: number) =>
      this.stamp(Shape.Chip, x + dx, y - h, w, height, 0, color, 1);
    block(0, 44, 15, 82, 0x321c1b);
    block(0, 44, 11, 81, 0x864014);
    block(-2, 44, 4, 81, 0xe79827);
    block(0, 18, 21, 11, 0x3d2425);
    block(0, 18, 17, 7, 0xffb32a);
    block(-4, 19, 5, 5, 0xffed8c);
    block(0, 8, 35, 14, 0x27253b);
    block(0, 11, 30, 6, 0x807e8c);
    block(-4, 13, 21, 3, 0xd6c392);
    block(0, 4, 45, 7, 0x323346);
    block(-8, 5, 22, 3, 0x98969b);
  }

  hooves(actor: Rider, beat: number) {
    const { x, y, scale: k, lift, facing, phase, sheet } = actor;
    if (x < -260 || x > W + 260) return;
    this.shadow(x, y, (303 - lift * 2) * k, 25 * k, .54 - lift * .009);
    const moving = sheet === 'gallop' || (phase >= 2.25 && phase < 5);
    if (!moving) return;
    for (let j = 0; j < 24; j++) {
      const seed = 682 + j * 23;
      const age = wrap(beat * (25 / 16) + rand(seed), 1);
      const trail = (78 + 285 * age + 36 * rand(seed+1)) * facing;
      const height = (12 + rand(seed+2)*39) * age;
      const size = (16 + 39 * rand(seed+3)) * (.55 + age);
      const alpha = (1 - age) * .74;
      this.stamp(Shape.Dust, x - k * trail, y - k * height, size * k * 1.34, size * k, 0, 0xffe0a3, alpha);
      const hop = age * (1 - age) * (100 + 190 * rand(seed+4));
      this.stamp(Shape.Chip, x - k * (trail + 9), y - k * hop, 8 * k, 5 * k, age * 8, 0xfff5cb, alpha);
    }
  }

  // A single spray of lit pixels breaks up the end of the trail. Fade the
  // particles in and out around the cape, well above the contact shadow.
  wake(beat: number, x: number, y: number, strength: number) {
    for (let i = 0; i < 38; i++) {
      const seed = 2718 + i * 13;
      const age = wrap(beat * 1.375 + rand(seed), 1);
      const alpha = strength * 1.25 * Math.sin(age * Math.PI);
      const size = 2 + 4 * rand(seed + 1);
      const h = 40 + rand(seed + 2) * 162;
      const px = x - 134 - age * (145 + 160 * rand(seed + 3));
      const py = y - h + (rand(seed + 4) - .5) * age * 64;
      this.stamp(Shape.Chip, px, py, i % 5 ? size : size * 4, size * .85, 0,
        i % 3 ? 0x39dfff : 0x95ffff, alpha);
    }
  }

  sword(r: Rider) {
    if (r.sheet !== 'action' || r.frame !== 3) return;
    const glow = ease(r.phase, 1.15, 1.41) * (1 - ease(r.phase, 1.41, 1.78));
    const x = r.x + 123 * r.scale;
    const y = r.y - (330 + r.lift) * r.scale;
    this.stamp(Shape.Flare, x, y, 91, 91, .16, 0xffda70, glow);
    this.stamp(Shape.Ray, x, y, 32 + glow * 64, 6, .16, 0xfffbd2, glow);
    this.stamp(Shape.Ray, x, y, 24 + glow * 41, 6, .16 + TAU / 4, 0xfffbd2, glow);
  }

  clash(s: ReturnType<typeof guard>, i: number, energy: number) {
    const t = s.delta;
    if (t < -.065 || t > 1.52) return;
    const x = s.x - 16, y = s.y - 143 * s.scale;
    const main = i === 0;
    const k = (main ? 1 : .61) * (.83 + energy * .26);
    const light = ease(t, -.065, .016) * (1 - ease(t, .016, .44));
    this.stamp(Shape.Flare, x, y, 231*k, 231*k, -.2, 0xffc453, light * .84);
    this.stamp(Shape.Flare, x, y, 136*k, 149*k, .26, 0xfffee6, light * 1.18);
    if (main) {
      const sweep = ease(t, -.065, .39);
      this.stamp(Shape.Cut, x - 51 + sweep * 130, y - 21, 408, 227, -.65 - sweep, 0x68d3ff, light * .86);
      this.stamp(Shape.Cut, x - 51 + sweep * 130, y - 18, 394, 228, -.65 - sweep, 0xffffea, light);
    }
    for (let j = 0; j < (main ? 33 : 13); j++) {
      const seed = i * 50 + j * 7 + 96;
      const angle = -.58 + rand(seed) * 4;
      const life = .29 + rand(seed+1) * .61;
      const p = t / life;
      if (p < 0 || p >= 1) continue;
      const distance = k * (53 + 167 * rand(seed+2)) * p;
      const hue = j%3 === 0 ? 0xffffde : j%3 === 1 ? 0xffb42c : 0xffec82;
      this.stamp(Shape.Ray, x + Math.cos(angle)*distance, y - Math.sin(angle)*distance + p*p*48,
        k * (1-p) * 53 + 3, 4 + 6*(1-p), angle, hue, 1-p*p);
    }
    if (t > .78) {
      const p = (t - .78) / .74;
      for (let j = -2; j <= 2; j++) {
        this.stamp(Shape.Dust, s.x + j * (17 + p * 39), s.y - 10 - p * (36 - Math.abs(j)*7),
          60+p*44, 52+p*15, .1*j, 0xffedbf, .78*(1-p));
      }
    }
  }

  wind(beat: number) {
    const phase = beat * TAU / 16;
    for (let i = 0; i < 52; i++) {
      const a = 907 + i*13;
      const drifting = i < 17;
      const u = wrap(rand(a) + beat / (drifting ? 16 : 32), 1);
      const x = W * u;
      const y = 85 + 445 * rand(a+1) + Math.sin(phase + i) * 27;
      const spin = phase * (2 + i % 3) + i * .8;
      const size = (drifting ? 8 : 2.5) + 4 * rand(a+2);
      const alpha = (.55 + .35 * Math.cos(spin)) * ease(u, 0, .065) * (1 - ease(u, .935, 1));
      this.stamp(drifting ? Shape.Leaf : Shape.Chip, x, y, size, size * (.21 + .6*Math.abs(Math.sin(spin))),
        spin*.5, i % 3 === 0 ? 0xe8ff70 : 0xfff8ab, alpha);
    }
  }
  dispose() { this.mesh.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
