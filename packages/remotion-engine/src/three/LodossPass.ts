import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { VerificationCameraId } from '@kodo/shared';
import { lodossMist, mistField } from './LodossMist.js';
import { LODOSS_GAIT, adessoLight, atmosphereTime, dragonTime, horseTime } from './LodossMotion.js';

const W = 1902, H = 1209, focal = 2200;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
export const LODOSS_SECONDS = 28;

/** All host times (including nonsequential Remotion frame requests) sample
 * the same closed glTF action. The renderer and playback clock belong to
 * the caller. No independent clock, scene controls or DOM in this pass. */
export class LodossPass extends Pass {
  readonly trim = new THREE.Vector3();
  staffAmount = 0;
  songBeat?: number;
  private readonly air = new THREE.Scene();
  private readonly world = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly tracking: THREE.PerspectiveCamera;
  // Resolve the nearest layer separately so a subpixel hair never inherits
  // colour from the submerged part of the dragon behind it.
  private readonly riders = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, samples: 4,
  });
  private readonly mixer: THREE.AnimationMixer;
  private readonly gait: THREE.AnimationMixer;
  private readonly clipRate: number;
  private readonly sea: THREE.Object3D;
  private readonly horse: THREE.Object3D;
  private readonly dragon: THREE.Object3D;
  private readonly island: THREE.Object3D;
  private readonly flank = new THREE.Group();
  private readonly saddle: THREE.Object3D;
  private readonly eye: THREE.Object3D;
  private readonly sky = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  private readonly cels = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, samples: 4,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
  });
  private readonly u = {
    courser: { value: this.riders.texture },
    subjects: { value: this.cels.texture }, distanceMap: { value: this.cels.depthTexture },
    painting: { value: this.sky.texture }, field: { value: mistField() },
    size: { value: new THREE.Vector2() }, travel: { value: new THREE.Vector2() },
    rider: { value: new THREE.Vector2() }, lightEye: { value: new THREE.Vector2() },
    windowPx: { value: new THREE.Vector4() }, clockSec: { value: 0 },
    dragonSec: { value: 0 }, sunlight: { value: 0 },
    // Normalized clip time, hoof phase, ground travel per texture tile.
    gallop: { value: new THREE.Vector3() },
    goldLevel: { value: 766 }, horseLevel: { value: 1070 }, towerGround: { value: 454 },
    horseScale: { value: 1 }, closeHorse: { value: 0 }, exposure: { value: 1 }, score: { value: 0 },
  };
  private readonly atmosphere = new THREE.ShaderMaterial({
    uniforms: this.u, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: lodossMist,
  });
  private readonly quad = new FullScreenQuad(this.atmosphere);
  private readonly scratch = new THREE.Vector3();
  private readonly priorColor = new THREE.Color();
  private view: VerificationCameraId = 'cam04_game_still';
  private orbit = 0;
  private ended = false;

  constructor(gltf: GLTF, renderer: THREE.WebGLRenderer) {
    super();
    this.needsSwap = false;
    const ref = gltf.cameras[0], clip = gltf.animations[0];
    if (!(ref instanceof THREE.PerspectiveCamera) || !clip || Math.abs(clip.duration - LODOSS_SECONDS) > .002) {
      throw new Error('Lodoss needs its calibrated camera and a 28-second motion clip.');
    }
    this.camera = ref.clone();
    this.tracking = ref.clone();
    this.tracking.layers.set(1);
    const part = (name: string) => {
      const item = gltf.scene.getObjectByName(name);
      if (!item) throw new Error('Missing Lodoss object ' + name);
      return item;
    };
    this.horse = part('WhiteCourser');
    // A tab can temporarily retain the previous 2 Hz GLB during hot reload.
    this.clipRate = this.horse.userData.stridesPerSecond ?? 2;
    const riderNodes = new Set<string>();
    this.horse.traverse(o => {
      riderNodes.add(o.name);
      o.layers.set(1);
    });
    this.dragon = part('Gilded_Sea');
    this.island = part('LastKeep');
    this.flank.add(part('FarShoulder'));
    this.dragon.add(this.flank);
    this.saddle = part('Traverse');
    this.eye = part('Cornea');
    // Keep the translucent guides in the GLB for general-purpose viewers.
    // This renderer uses the actual depth field in their place.
    for (const name of ['Fathom', 'Haar', 'Spindrift']) {
      const guide = gltf.scene.getObjectByName(name);
      if (guide) guide.visible = false;
    }
    this.sea = part('PaintedSea');
    this.sea.matrixAutoUpdate = false;
    this.air.add(this.sea);
    // A thin tapered strand can cover one MSAA sample without containing
    // the pixel centre. Centroid sampling keeps vertex colours and their
    // alpha inside the triangle instead of extrapolating across the tips.
    const paintedMaterials = new Set<THREE.Material>();
    gltf.scene.traverse(node => {
      if (node instanceof THREE.Mesh) {
        for (const m of Array.isArray(node.material) ? node.material : [node.material]) paintedMaterials.add(m);
      }
    });
    for (const m of paintedMaterials) {
      m.onBeforeCompile = shader => {
        for (const stage of ['vertex', 'fragment'] as const) {
          const key = stage === 'vertex' ? 'vertexShader' : 'fragmentShader';
          for (const attr of ['color', 'uv'] as const) {
            const part = `${attr}_pars_${stage}` as const;
            shader[key] = shader[key].replace(`#include <${part}>`,
              THREE.ShaderChunk[part].replace(/\bvarying\b/g, 'centroid varying'));
          }
        }
      };
    }
    this.world.add(gltf.scene);
    this.mixer = new THREE.AnimationMixer(gltf.scene);
    // Partition the original action once. Each animated property belongs
    // to exactly one clock, so scrubbing never blends in an older pose.
    const riderTracks: THREE.KeyframeTrack[] = [], dragonTracks: THREE.KeyframeTrack[] = [];
    for (const track of clip.tracks) {
      const name = THREE.PropertyBinding.parseTrackName(track.name).nodeName;
      (riderNodes.has(name) ? riderTracks : dragonTracks).push(track);
    }
    if (!riderTracks.length || !dragonTracks.length) throw new Error('Incomplete Lodoss animation groups');
    this.gait = new THREE.AnimationMixer(gltf.scene);
    this.gait.clipAction(new THREE.AnimationClip('Gallop', clip.duration, riderTracks)).play();
    this.mixer.clipAction(new THREE.AnimationClip('Ascent', clip.duration, dragonTracks)).play();
    const painted = (this.sea as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.map;
    if (painted) {
      painted.wrapS = painted.wrapT = THREE.MirroredRepeatWrapping;
      painted.needsUpdate = true;
    }
    if (!renderer.extensions.has('EXT_color_buffer_float')) {
      this.riders.texture.type = this.sky.texture.type = this.cels.texture.type = THREE.UnsignedByteType;
      this.cels.samples = 0;
    }
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const levels: number[] = Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) ?? []);
    if (!levels.includes(4)) this.cels.samples = 0;
    this.riders.samples = this.cels.samples;
    this.riders.texture.name = 'Lodoss | courser';
    this.sky.texture.name = 'Lodoss | sea';
    this.cels.texture.name = 'Lodoss | cast';
  }

  update(seconds: number, view: VerificationCameraId = 'cam04_game_still', speed = 1, exposure = 1) {
    const beat = this.songBeat;
    const wrap = THREE.MathUtils.euclideanModulo;
    const nativeTime = beat === undefined ? seconds : horseTime(beat);
    const t = wrap(nativeTime * (LODOSS_GAIT.stridesPerSecond / this.clipRate), LODOSS_SECONDS);
    const rise = wrap(beat === undefined ? seconds : dragonTime(beat), LODOSS_SECONDS);
    this.u.gallop.value.set(t / LODOSS_SECONDS,
      (t * this.clipRate + LODOSS_GAIT.initialStride) % 1,
      LODOSS_GAIT.strideLengthPx * this.clipRate * LODOSS_SECONDS / 128);
    this.gait.setTime(t);
    this.mixer.setTime(rise);
    this.u.dragonSec.value = rise;
    this.u.sunlight.value = beat === undefined ? 0 : adessoLight(beat);
    this.view = view;
    this.orbit = Math.PI * 2 * seconds / LODOSS_SECONDS * speed;
    this.u.clockSec.value = wrap(beat === undefined ? seconds : atmosphereTime(beat), LODOSS_SECONDS);
    this.u.exposure.value = exposure;
  }

  private place(node: THREE.Object3D, px: number, py: number, scale: number) {
    const depth = -node.position.z;
    node.position.x = (px - W / 2) * depth / focal;
    node.position.y = (H / 2 - py) * depth / focal;
    node.scale.setScalar(scale * depth / (focal * .01));
  }

  private locate(obj: THREE.Object3D, target: THREE.Vector2) {
    const p = obj.getWorldPosition(this.scratch);
    const scale = focal / -p.z;
    target.set(W / 2 + (p.x - this.camera.position.x) * scale,
      H / 2 - (p.y - this.camera.position.y) * scale);
  }

  private frame(width: number, height: number) {
    const { u, camera, view, staffAmount, trim } = this;
    const aspect = width / height;
    const narrow = 1 - smoothstep(aspect, .55, W / H);
    const scope = clamp(aspect - W / H, 0, .68);
    const follow = view === 'cam02_courtside', face = view === 'cam01_balcony';
    const high = view === 'cam03_baseline', auto = view === 'game_orbit';
    const a = this.orbit;
    // Re-stage the foreground in portrait orientation, keeping the eye,
    // towers and gallop together in a vertical composition at full height.
    // Limit the horizontal field to the physical extent of the painted sea.
    // On panoramic windows the same three planes are composed closer together.
    const baseH = Math.min(Math.max(1078, H - scope * 236) + narrow * 35, 2310 / aspect);
    const fit = Math.min(1, baseH / 1080);
    const ordinate = (y: number) => H / 2 + (y - H / 2) * fit;
    const horizon = ordinate(lerp(455, 337, staffAmount));
    // Shift the sky, distant shelf and foreground by the same projected
    // amount, even though each lies at a different camera depth.
    this.sea.matrix.identity().elements[9] = (horizon - 455) / focal;
    this.sea.matrixWorldNeedsUpdate = true;
    const horseY = ordinate(lerp(1023, 654, staffAmount)) - (1 - fit) * 56;
    const hScale = lerp(1, .8, staffAmount) * (1 - narrow * .16) * Math.pow(fit, .64);
    const horseX = lerp(1384, 985 - .64 * this.saddle.position.x * hScale / .01, narrow);
    const goldX = lerp(330, 788, narrow);
    const goldY = ordinate(lerp(497, 337, staffAmount));
    const goldScale = lerp(1, .815, staffAmount) * (1 - narrow * .298) * fit;
    const rightMargin = 1816 + .43 * Math.max(0, baseH * aspect - W);
    this.flank.position.x = .01 * Math.max(0, rightMargin - goldX - 1487 * goldScale) / goldScale;
    this.place(this.horse, horseX, horseY, hScale);
    this.place(this.dragon, goldX, goldY, goldScale);
    this.place(this.island, lerp(1338, 1109, narrow), horizon,
      (lerp(1, .741, staffAmount) - .235 * narrow - .09 * scope) * fit);
    const pan = (face ? -1.4 : follow ? 1.17 : high ? -.33 : auto ? .53 * Math.sin(a) : 0) + trim.x;
    const rise = (high ? .86 : face ? .17 : follow ? -.16 : auto ? .29 * Math.sin(a * 2) : 0) + trim.y;
    camera.position.set(clamp(pan, -2.35, 2.35), clamp(rise, -1.48, 1.66), 0);
    u.travel.value.set(-camera.position.x * focal, camera.position.y * focal);
    this.locate(this.saddle, u.rider.value);
    this.locate(this.eye, u.lightEye.value);

    let zoom = 1, focusX = W / 2 - 12 * narrow, focusY = H / 2;
    const onRight = 1 - narrow;
    if (face) {
      zoom = lerp(1.51, 1.13, narrow);
      focusX = u.lightEye.value.x + 180 * onRight + 55;
      focusY = lerp(534, u.lightEye.value.y, .65);
    } else if (follow) {
      zoom = lerp(lerp(2.38, 1.9, staffAmount), 1.28, narrow);
      focusX = u.rider.value.x - 67 * onRight;
      focusY = u.rider.value.y - lerp(70, -54, staffAmount) * onRight - narrow * 120;
    } else {
      if (auto) zoom += .028 * (1 - Math.cos(a));
      focusX += u.travel.value.x / 46;
      focusY += u.travel.value.y / 38;
    }
    zoom *= 1 + clamp(trim.z, -.068, .67);
    const h = baseH / zoom, w = aspect * h;
    if (!follow && !face) {
      focusX += trim.x * 80;
      focusY -= trim.y * 29;
      if (zoom <= 1.08) focusY = Math.max(focusY, u.rider.value.y + 136 * hScale - h / 2);
    }
    focusY += 14 * staffAmount;
    focusY = clamp(focusY, h * .5 - 66, 1325 - h * .5);
    focusX = clamp(focusX, w * .5 - 281, 2160 - w * .5);
    const sx = focusX - w / 2, sy = focusY - h / 2;
    camera.setViewOffset(W, H, sx, sy, w, h);
    u.windowPx.value.set(sx, sy, w, h);
    u.size.value.set(width, height);
    u.towerGround.value = horizon;
    u.horseLevel.value = horseY + 51 * hScale;
    u.goldLevel.value = goldY + goldScale * 270;
    u.horseScale.value = hScale;
    u.closeHorse.value = Number(follow);
    u.score.value = staffAmount;
    const rider = u.rider.value;
    this.tracking.position.copy(camera.position);
    this.tracking.setViewOffset(W, H, rider.x - 190 * hScale, rider.y - 165 * hScale, 470 * hScale, 340 * hScale);
    const density = clamp(Math.ceil(height * hScale * (follow ? 2.4 : 1.2) / baseH), 1, 4);
    this.riders.setSize(470 * density, 340 * density);
  }

  override render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget | undefined,
    read: THREE.WebGLRenderTarget | undefined) {
    if (this.ended) throw new Error('Disposed LodossPass');
    const target = this.renderToScreen ? null : read;
    if (target === undefined) throw new Error('Missing Lodoss output');
    const { width, height } = target ?? renderer.domElement;
    this.frame(width, height);
    this.sky.setSize(width, height);
    this.cels.setSize(width, height);
    const auto = renderer.autoClear;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.priorColor);
    try {
      renderer.autoClear = false;
      renderer.setClearColor(0, 0);
      renderer.setRenderTarget(this.sky);
      renderer.clear(true, true, false);
      renderer.render(this.air, this.camera);
      renderer.setRenderTarget(this.cels);
      renderer.clear(true, true, false);
      renderer.render(this.world, this.camera);
      renderer.setRenderTarget(this.riders);
      renderer.clear(true, true, false);
      renderer.render(this.world, this.tracking);
      renderer.setRenderTarget(target);
      renderer.clear(true, true, false);
      this.quad.render(renderer);
    } finally {
      renderer.setClearColor(this.priorColor, alpha);
      renderer.autoClear = auto;
    }
  }

  override dispose() {
    if (this.ended) return;
    this.ended = true;
    this.gait.stopAllAction();
    this.gait.uncacheRoot(this.gait.getRoot());
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
    const textures = new Set<THREE.Texture>(), meshes = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    for (const scene of [this.air, this.world]) {
      scene.traverse(obj => {
        if (!(obj instanceof THREE.Mesh)) return;
        meshes.add(obj.geometry);
        for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
          mats.add(mat);
          if (mat.map) textures.add(mat.map);
        }
      });
      scene.clear();
    }
    textures.forEach(t => t.dispose());
    meshes.forEach(g => g.dispose());
    mats.forEach(m => m.dispose());
    this.u.field.value.dispose();
    this.sky.dispose();
    this.cels.dispose();
    this.riders.dispose();
    this.atmosphere.dispose();
    this.quad.dispose();
  }
}
