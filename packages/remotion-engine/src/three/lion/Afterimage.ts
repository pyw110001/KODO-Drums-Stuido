import * as T from 'three';
import { AtlasPlane, type LionArt } from './atlas.js';
import { chargeEcho, ECHO_OPACITY, type Rider } from './formation.js';

// Purely visual samples of a single path. No contact shadow, hoof emitter,
// sword effect, collisions or AI belong to an afterimage.
export class Afterimage extends AtlasPlane<T.ShaderMaterial> {
  constructor(art: LionArt, parent: T.Object3D, private readonly layer: number) {
    super(art, parent, new T.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: {
        image: { value: art.gallop },
        texel: { value: new T.Vector2() },
        opacity: { value: 0 },
        age: { value: (layer + 1) / ECHO_OPACITY.length },
        saddle: { value: 1 },
      },
      vertexShader: `
        varying vec2 sprite;
        varying vec2 local;
        void main(){
          sprite = uv;
          local = position.xy + .5;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }`,
      fragmentShader: `
        uniform sampler2D image;
        uniform vec2 texel;
        uniform float opacity, age, saddle;
        varying vec2 sprite;
        varying vec2 local;
        void main(){
          vec4 pixel = texture2D(image, sprite);
          if(pixel.a < .18) discard;
          // Keep the hand-drawn highlights, but replace every original hue
          // with the same blue. Brighten just the rim against the foliage.
          float light = sqrt(dot(pixel.rgb, vec3(.25, .64, .11)));
          vec2 dx = vec2(texel.x, 0.);
          vec2 dy = vec2(0., texel.y);
          float edge = 1. - min(
            min(texture2D(image, sprite-dx).a, texture2D(image, sprite+dx).a),
            min(texture2D(image, sprite-dy).a, texture2D(image, sprite+dy).a));
          vec3 blue = mix(vec3(.001,.038,.85), vec3(.002,.68,1.), smoothstep(.06,.9,light));
          blue = mix(blue, vec3(.09,.9,1.), edge * .99);
          // The oldest contour breaks into small pixels at the tail.
          vec2 block = floor(local * vec2(94., 60.));
          vec3 hash = fract(block.xyx * vec3(.1031,.103,.0973));
          hash += dot(hash, hash.yzx + 33.33);
          float noise = fract((hash.x + hash.y) * hash.z);
          float erode = age * age * (1. - smoothstep(.06,.82,local.x));
          float alpha = min(.94, opacity * pixel.a * (.94 + .14 * light + .53 * edge));
          alpha *= smoothstep(-.2,.08,noise - erode * .76);
          // Even a previously raised sword must end behind the real rider.
          alpha *= smoothstep(.025, .215, saddle - local.x);
          gl_FragColor = vec4(blue, alpha);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.visible = false;
  }

  update(beat: number, rider: Rider, overhead: boolean) {
    const echo = chargeEcho(beat, rider, this.layer);
    this.mesh.visible = !!echo;
    if (!echo) return;
    const { past: r, opacity } = echo;
    const y = overhead ? r.y + (r.y - 490) * .37 : r.y;
    const map = this.place(r.sheet, r.frame, r.x, y - r.lift * r.scale, r.scale, r.facing, 285 - this.layer);
    const u = this.mesh.material.uniforms;
    u.image.value = map;
    u.texel.value.set(2 / map.image.width, 2 / map.image.height);
    u.opacity.value = opacity;
    u.saddle.value = .5 + (rider.x - this.mesh.position.x) / this.mesh.scale.x;
    return echo;
  }
}
