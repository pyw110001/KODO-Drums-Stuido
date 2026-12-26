import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Local coordinates, with +Z facing the score camera. The surface and the
 * pigment use the same 200 x 236 drawing space for the sockets and folds. */
function sculptShell() {
  const geometry = new THREE.SphereGeometry(1, 64, 52);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    const taper = 0.977 - 0.164 * y;
    const x = position.getX(i) * taper;
    const depth = position.getZ(i);
    const u = x * 100 + 100;
    const v = 118 - y * 118;
    const mound = (cx: number, cy: number, rx: number, ry: number) =>
      Math.exp(-(((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2));
    const relief =
      // Furrowed brow, deeply set left eye and swollen right eyelid.
      0.085 * mound(56, 62, 30, 10) - 0.11 * mound(56, 85, 33, 21) +
      0.065 * mound(56, 84, 16, 14) + 0.095 * mound(144, 72, 29, 16) +
      0.105 * mound(143, 93, 25, 15) - 0.068 * mound(142, 107, 29, 8) +
      // The bridge, tip and nostrils project past the two cheekbones.
      0.202 * mound(100, 97, 15, 53) + 0.234 * mound(98, 129, 19, 17) +
      0.11 * (mound(77, 133, 10, 10) + mound(120, 133, 10, 10)) +
      0.092 * (mound(41, 121, 21, 24) + mound(155, 124, 22, 27)) -
      0.06 * mound(100, 148, 36, 7) +
      // Project the lips around the recessed teeth.
      0.13 * mound(100, 157, 53, 12) - 0.095 * mound(100, 178, 55, 18) +
      0.12 * mound(100, 200, 46, 11) + 0.092 * mound(100, 217, 35, 14);
    position.setXYZ(i, x, y * 1.18, depth * taper * 0.8 +
      THREE.MathUtils.smoothstep(depth, 0.05, 0.48) * relief);
    uv.setXY(i, u / 200, 1 - v / 236);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function pendantGeometry(radius: number) {
  const shell = sculptShell();
  const collar = new THREE.CylinderGeometry(0.295, 0.378, 0.22, 36, 4);
  const pos = collar.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const angle = Math.atan2(pos.getX(i), pos.getZ(i));
    const edge = (0.11 - pos.getY(i)) / 0.22;
    const flare = 1 + 0.17 * edge * Math.pow(Math.cos(3 * angle), 6);
    pos.setX(i, pos.getX(i) * flare);
    pos.setZ(i, pos.getZ(i) * flare);
    pos.setY(i, pos.getY(i) - 0.106 * edge * Math.pow(Math.cos(3 * angle), 6));
  }
  collar.computeVertexNormals();
  collar.translate(0, 1.156, 0);
  const bead = new THREE.TorusGeometry(0.299, 0.033, 8, 40);
  bead.rotateX(Math.PI / 2).translate(0, 1.25, 0);
  const ring = new THREE.TorusGeometry(0.182, 0.04, 10, 40);
  ring.translate(0, 1.417, 0);
  const parts = [shell, collar, bead, ring];
  for (const [index, part] of parts.entries()) {
    const brass = new Float32Array(part.attributes.position.count);
    if (index) brass.fill(index);
    part.setAttribute('aBrass', new THREE.BufferAttribute(brass, 1));
  }
  const geometry = mergeGeometries(parts)!;
  parts.forEach(part => part.dispose());
  geometry.scale(radius, radius, radius);
  return geometry;
}

// Painted ink and pigment over the sculpt. This texture is shared by all
// visible notes and generated synchronously on first use, including on seek.
function makePigment() {
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 708;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(3, 3);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const ink = '#320709';
  type Paint = string | CanvasGradient;
  const path = (d: string, fill?: Paint, stroke?: Paint, width = 1) => {
    const shape = new Path2D(d);
    if (fill) { ctx.fillStyle = fill; ctx.fill(shape); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(shape); }
  };
  const line = (d: string, color: Paint, w: number) => path(d, undefined, color, w);
  const oval = (x: number, y: number, rx: number, ry: number, color: Paint) => {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
  };
  const shade = (x: number, y: number, r: number, ...colors: string[]) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  };
  const wash = (y1: number, y2: number, ...colors: string[]) => {
    const g = ctx.createLinearGradient(0, y1, 0, y2);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  };
  ctx.fillStyle = shade(72, 62, 172, '#ee7861', '#c44537', '#9f2526', '#691422', '#3d0916');
  ctx.fillRect(0, 0, 200, 236);
  // Grazing reflection on the red shell, with a shadow beneath the brass cap.
  path('M17 96 Q23 46 66 25 Q33 53 17 96', '#ffad83');
  path('M31 63 Q43 33 70 28 Q49 39 31 63', '#ffccb0');
  path('M156 40 Q191 73 190 135 Q178 63 156 40', '#ff8b73');
  line('M17 166 Q28 211 78 225 M128 222 Q176 203 185 158', '#f07058', 2.4);
  oval(101, 9, 41, 22, shade(100, 0, 41, '#280509', '#590911', '#60080c00'));
  oval(44, 122, 35, 40, shade(42, 113, 37, '#ed6951', '#c93b31', '#9c232500'));
  oval(153, 130, 35, 41, shade(154, 115, 45, '#e46147', '#b83b30', '#8f211c00'));

  // Eye sockets. The open eye looks straight ahead under an oblique brow.
  path('M18 93 Q20 64 52 61 Q74 59 77 42 C95 68 75 108 47 109 Q25 106 18 93Z',
    shade(46, 76, 56, '#220307', '#510608', '#aa312b'));
  path('M23 79 C29 60 64 67 77 42 Q75 63 48 68 Q34 68 23 79', '#ff9873');
  line('M24 79 C36 62 71 75 79 44 Q86 58 76 69', '#521010', 4);
  path('M27 90 Q44 61 76 80 Q65 106 38 98Z',
    wash(73, 101, '#d6836b', '#fff3d7', '#efb292'), '#240409', 4.2);
  oval(52, 85, 10.7, 11.7, '#2d0d0c');
  oval(52, 84, 8.3, 9, '#8b4924');
  oval(52, 84, 5.8, 7, '#100307');
  oval(48, 80, 3.1, 3.1, '#fff7dc');
  line('M23 91 Q45 59 76 79', '#31050a', 4.3);
  line('M29 98 Q56 119 77 88', '#5b0a0f', 3.7);
  line('M42 108 Q59 116 72 101', '#f48a66', 2.7);
  // Taut closed lid on the other side.
  path('M119 51 Q118 66 144 71 Q174 73 181 105 Q179 129 151 122 Q116 110 119 51',
    shade(141, 88, 44, '#f58e6d', '#aa3029', '#520a12'), '#590a12', 2.7);
  path('M123 86 Q145 59 175 105 Q143 115 123 86', shade(146, 86, 32, '#f68c6a','#cb4934','#89151a'));
  line('M121 84 Q135 111 176 105', '#320309', 5.5);
  line('M126 101 Q143 119 170 112', '#d55842', 3.6);
  line('M116 44 C108 78 153 59 171 85 M129 55 Q134 62 149 62', '#550b11', 3.6);
  line('M121 51 Q123 64 156 67 M130 79 Q139 74 148 78', '#ff9974', 2.6);

  // Long nose with an asymmetric highlight and a dark folded nostril.
  path('M85 54 C92 100 74 109 68 130 C62 148 80 143 92 149 Q99 154 111 147 C145 149 125 123 121 117 Q108 93 114 60 Q101 35 85 54Z',
    '#6a1114', '#4b080d', 3.4);
  path('M91 52 Q98 95 78 127 Q69 143 99 146 Q120 143 119 130 Q105 96 106 48Z',
    wash(48, 147, '#81141b','#d44832','#d9412b','#fd8960','#82161b'));
  path('M94 55 Q101 69 92 118 L84 129 Q91 106 94 55Z','#ffb07e');
  path('M74 139 Q78 133 90 144 Q74 144 74 139 M108 144 Q118 133 124 138 Q124 145 108 144', '#2c0508');
  oval(93, 128, 9, 4, '#ffb184');
  line('M74 116 Q43 133 37 177 M124 120 Q154 135 162 171', '#630c11', 4.1);
  line('M68 119 Q45 127 39 152 M130 123 Q147 130 155 150', '#f77b5d', 2.3);
  // Thin tear tracks and glints read separately from the ink at stage scale.
  for (const [x, y, end] of [[30,99,147],[171,111,154]]) {
    path(`M${x-2} ${y} q5 11 2 22 L${x+1} ${end} L${x+6} ${y}`, '#6b1017');
    line(`M${x} ${y+3} Q${x+4} ${y+8} ${x+1} ${end}`, '#37060b', 2.3);
    oval(x+1, end, 3.9, 6.9, '#53070c');
    oval(x, end-2, 1.6, 3.1, '#ffc99f');
  }
  // Two curved rows of individual clenched ivory teeth.
  path('M39 179 Q43 151 76 150 L100 155 L117 151 Q151 147 162 180 Q147 215 98 212 Q51 211 39 179',
    wash(150, 213, '#43060c','#c54a40','#530910','#da5442','#450910'), ink, 3.6);
  path('M44 178 Q54 150 99 161 C133 151 149 160 156 178 Q147 202 101 203 Q59 203 44 178', '#210408');
  for (let row = 0; row < 2; row++) {
    const gradient = row === 0
      ? wash(159, 181, '#7d5043','#f4dfb8','#e0b184')
      : wash(184, 201, '#f4dbb5','#d4a482','#7d4e43');
    for (let i = -4; i < 4; i++) {
      const x = 100 + 50 * Math.sin(i * 0.344);
      const next = 100 + 50 * Math.sin((i + 1) * 0.344);
      const lift = 6 * ((i + 0.5) / 3.5) ** 2;
      const top = row ? 184 - lift : 162 + (i === 0 ? 2 : 0);
      const bottom = row ? 199 - 1.6 * lift : 181 - lift;
      const w = next - x - 2.1;
      ctx.beginPath();
      ctx.roundRect(x + 1.05, top, w, bottom - top, Math.min(w / 2, 3.3));
      ctx.fillStyle = gradient;
      ctx.fill();
    }
  }
  line('M75 215 Q92 222 127 213', '#360710', 3.2);
  line('M66 202 Q95 215 133 202', '#ff9578', 2.3);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

const vertexShader = /* glsl */ `
  attribute float aBrass;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vEye;
  varying float vBrass;
  void main() {
    vec4 point = modelViewMatrix * vec4(position, 1.);
    vUv = uv;
    vBrass = aBrass;
    vNormal = normalMatrix * normal;
    vEye = -point.xyz;
    gl_Position = projectionMatrix * point;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uPigment;
  uniform float uTriggerGlow;
  uniform float uAlpha;
  uniform float uRimIntensity;
  uniform vec3 uImpactTint;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vEye;
  varying float vBrass;

  void main() {
    vec3 n = normalize(vNormal);
    vec3 eye = normalize(vEye);
    vec3 key = normalize(vec3(-.53, .72, .52));
    float nl = dot(n, key);
    float nv = clamp(dot(n, eye), 0., 1.);
    float shine = max(0., dot(n, normalize(key+eye)));
    float rim = 1.-smoothstep(.08,.43,nv);
    vec3 pigment = texture2D(uPigment, vUv).rgb;
    vec3 color;
    if (vBrass > .5) {
      float reflected = .13 + .7*smoothstep(-.42,.88,nl) + .16*max(0.,-nl);
      color = mix(vec3(.045,.014,.005), vec3(.6,.353,.118), reflected);
      color += vec3(.95,.73,.41) * (.39*pow(shine, 18.)+.075*nv);
      if (vBrass < 1.5) {
        // Fine flutes run around the collar between the two dark edges.
        color *= .91+.09*cos(100.53*vUv.x);
        color *= .4+.6*smoothstep(.0,.18,min(vUv.y,1.-vUv.y));
      }
      color *= .11 + .89*smoothstep(.05,.52,nv);
    } else {
      float lit = .64 + .44*smoothstep(-.46,.86,nl);
      color = pigment*lit*vec3(1.,.86,.90);
      color += vec3(1.,.60,.39) * pow(shine, 40.) * .155 * smoothstep(.10,.47,pigment.r);
      // Keep an ink contour outside a narrow red-gold rim even on impact.
      color += vec3(.43,.104,.058)*rim*uRimIntensity;
      color = mix(vec3(.036,.003,.007), color, smoothstep(.08,.266,nv));
      color += uTriggerGlow*uImpactTint*(.055+.79*rim);
    }
    gl_FragColor = vec4(color, uAlpha);
  }
`;

/** One indexed draw per visible pendant. The loop, cap and egg follow the
 * same score anchor and inherit the existing note's opacity and hit pulse. */
export class BehelitNote {
  readonly geometry: THREE.BufferGeometry;
  private readonly pigment = makePigment();
  private readonly forward = new THREE.Vector3(0, 0, 1);
  private readonly toEye = new THREE.Vector3();

  constructor(radius: number) {
    this.geometry = pendantGeometry(radius);
  }

  material(uniforms: THREE.ShaderMaterial['uniforms']) {
    return new THREE.ShaderMaterial({
      vertexShader, fragmentShader,
      uniforms: {
        uPigment: { value: this.pigment },
        uAlpha: uniforms.uAlpha,
        uRimIntensity: uniforms.uRimIntensity,
        uTriggerGlow: uniforms.uTriggerGlow,
        uImpactTint: uniforms.uImpactTint,
      },
      transparent: true,
      depthWrite: true,
    });
  }

  pose(mesh: THREE.Mesh, seconds: number, phase: number, hit: number) {
    // The notes live in camera space. Aim +Z at the camera rather than
    // letting the face roll out of view on the far side of the curved staff.
    this.toEye.copy(mesh.position).negate().normalize();
    mesh.quaternion.setFromUnitVectors(this.forward, this.toEye);
    mesh.rotateY(0.065 * Math.sin(2.25 * seconds + phase));
    mesh.rotateZ(0.045 * Math.sin(2.8 * seconds + phase) + 0.04 * hit);
  }

  dispose() {
    this.geometry.dispose();
    this.pigment.dispose();
  }
}
