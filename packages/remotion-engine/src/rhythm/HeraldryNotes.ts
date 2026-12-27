import * as THREE from 'three';
import type { RhythmThemeConfig } from '@kodo/shared';

type Point = [x: number, y: number];
type Vertex = [x: number, y: number, z: number];
type Ring = [scale: number, z: number, finish: number];

const ink = 0x09122c, bronze = 0xa34812, gold = 0xffad24, light = 0xffea84;
const sapphire = 0x1960ef, silver = 0xcce0ff;

// Parts share one draw. Each ring is a bevel or step, wound counterclockwise
// from the reverse of the metalwork to its face. Keep the facet normals flat.
function forge(shield: boolean) {
  const pos: number[] = [], rgb: number[] = [];
  const tint = new THREE.Color();
  function facet(a: Vertex, b: Vertex, c: Vertex, finish: number) {
    pos.push(...a,...b,...c);
    tint.setHex(finish);
    for (let i = 0; i < 3; i++) rgb.push(tint.r, tint.g, tint.b);
  }

  function plate(cx: number, cy: number, outline: Point[], rings: Ring[], crest: number) {
    let lower: Vertex[] = [];
    for (const [r, z, color] of rings) {
      const upper: Vertex[] = outline.map(([x, y]) => [cx + x*r, cy + y*r, z]);
      for (let i = 0; i < upper.length; i++) {
        const j = (i + 1) % upper.length;
        if (lower.length) {
          facet(lower[i], lower[j], upper[i], color);
          facet(lower[j], upper[j], upper[i], color);
        } else {
          facet(upper[j], upper[i], [cx, cy, z], color);
        }
      }
      lower = upper;
    }
    const face = rings[rings.length - 1][2];
    for (let i = 0; i < lower.length; i++) {
      facet(lower[i], lower[(i+1)%lower.length], [cx, cy, crest], face);
    }
  }

  function jewel(x: number, y: number, z: number, r: number, color: number) {
    plate(x, y, [[0,r],[-r*.85,0],[0,-r],[r*.85,0]], [
      [1,z,ink], [.88,z+.025,bronze], [.72,z+.055,light], [.52,z+.06,ink], [.46,z+.07,color],
    ], z+.115);
  }

  if (shield) {
    // Silver escutcheon, rolled gold border and four studs.
    plate(0, 0, [[0,.98],[-.43,.8],[-.85,.74],[-.81,.04],[-.73,-.27],
      [-.54,-.56],[0,-1.02],[.54,-.56],[.73,-.27],[.81,.04],[.85,.74],[.43,.8]], [
      [1,-.11,ink], [1,.01,ink], [.93,.05,ink], [.89,.105,gold],
      [.82,.11,light], [.78,.068,ink], [.73,.09,0x889ebc], [.57,.14,silver],
    ], .195);
    // Raised vermilion cross with a slight flare at the four ends.
    plate(0, .11, [[0,.62],[-.15,.55],[-.125,.12],[-.58,.16],[-.56,-.15],[-.125,-.12],
      [-.13,-.72],[0,-.85],[.13,-.72],[.125,-.12],[.56,-.15],[.58,.16],[.125,.12],[.15,.55]], [
      [1,.076,ink], [1,.148,0x840f1e], [.88,.181,0xff352c],
    ], .245);
    for (const sign of [-1, 1]) {
      jewel(sign*.66,.57,.085,.085,light);
      jewel(sign*.455,-.46,.085,.078,light);
    }
  } else {
    // A broad, faceted blue-steel blade with a bright cutting edge.
    plate(0,.28, [[0,.94],[-.21,.57],[-.255,-.57],[0,-.74],[.255,-.57],[.21,.57]], [
      [1,-.073,ink], [1,.012,ink], [.94,.035,ink], [.86,.055,0xf1fbff],
      [.72,.075,0x84eaff], [.6,.083,0x2875ff],
    ], .16);
    plate(0,-.68, [[-.125,.32],[-.125,-.32],[.125,-.32],[.125,.32]], [
      [1,-.08,ink], [1,.04,ink], [.8,.093,0x112a75], [.56,.11,sapphire],
    ], .112);
    // Flared quillons with gold bevels and a sapphire in the grip.
    plate(0,-.39, [[0,.12],[-.43,.165],[-.61,.32],[-.66,.035],[-.53,-.09],
      [0,-.16],[.53,-.09],[.66,.035],[.61,.32],[.43,.165]], [
      [1,-.075,ink], [1,.087,ink], [.92,.114,bronze], [.81,.142,light], [.71,.15,gold],
    ], .18);
    jewel(0,-.35,.148,.27,sapphire);
    jewel(0,-1,.065,.19,gold);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.name = shield ? 'Lion_InfantryShield' : 'Lion_CavalrySword';
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export class HeraldryNotes {
  readonly sword = forge(false);
  readonly shield = forge(true);

  material(u: THREE.ShaderMaterial['uniforms']) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uAlpha: u.uAlpha, uHit: u.uTriggerGlow, uRim: u.uRimIntensity,
        uSweep: { value: 0 },
      },
      vertexColors: true, transparent: true,
      vertexShader: `
        varying vec3 albedo, n;
        varying float stripe;
        void main() {
          albedo = color;
          n = normalMatrix * normal;
          stripe = position.y - .53 * position.x;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying vec3 albedo, n;
        varying float stripe;
        uniform float uAlpha, uHit, uRim, uSweep;
        void main() {
          vec3 N = normalize(n);
          float lambert = smoothstep(-.24, .82, dot(N, normalize(vec3(-.85,.62,.48))));
          float metal = smoothstep(.035, .28, max(max(albedo.r, albedo.g), albedo.b));
          float gleam = pow(max(0., dot(N, normalize(vec3(-.34,.35,.9)))), 26.);
          float band = 1. - smoothstep(.0, .26, abs(stripe - uSweep));
          vec3 rgb = albedo * (.58 + .64 * lambert + .48 * uHit);
          rgb += metal * vec3(.92, .96, 1.) * (.38 * gleam + .28 * band) * uRim;
          gl_FragColor = vec4(rgb, uAlpha);
        }`,
    });
  }

  pose(mesh: THREE.Mesh, shield: boolean, age: number, seed: number, hit: number,
      beatWidth: number, nearestGap: number, scale: number, theme: RhythmThemeConfig) {
    const phase = age * (theme.noteRotationSpeed ?? 1.65);
    const radius = Math.min((shield ? .151 : .163) * scale, Math.max(.052, nearestGap * beatWidth * .42));
    mesh.geometry = shield ? this.shield : this.sword;
    mesh.scale.setScalar(radius);
    const sway = Math.sin(phase * 1.8 + seed);
    // Recoil about the beat anchor. No translation or incremental rotation.
    mesh.rotation.set(.08 * sway - .22 * hit, .24 * Math.cos(phase + seed),
      shield ? -.11 + .09 * sway - .13 * hit : .58 + .07 * sway + .47 * hit);
    const u = (mesh.material as THREE.ShaderMaterial).uniforms;
    u.uSweep.value = 3 * Math.sin(phase * 1.4);
  }

  dispose() {
    this.sword.dispose();
    this.shield.dispose();
  }
}
