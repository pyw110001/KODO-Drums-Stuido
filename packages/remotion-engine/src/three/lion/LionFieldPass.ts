import * as T from 'three';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import type { DrumScoreJSON, VerificationCameraId } from '@kodo/shared';
import { BattleFrame } from '../LionFrame.js';
import { Actor, loadLionArt, type LionArt } from './atlas.js';
import { ride, guard, GUARD_COUNT, ECHO_OPACITY, FIELD_WIDTH as W, FIELD_HEIGHT as H } from './formation.js';
import { Afterimage } from './Afterimage.js';
import { FieldEffects } from './effects.js';
import { Insignia, troopCounter } from './insignia.js';

const { clamp, euclideanModulo: wrap, smoothstep: ease } = T.MathUtils;
const TAU = 2 * Math.PI;

// A fixed foreground bank conceals the seam between the music rail and
// the tracking landscape. Water glints and sunlight use the battle clock.
function valley(image: T.Texture) {
  const material = new T.ShaderMaterial({
    uniforms: {
      plate: { value: image }, movement: { value: new T.Vector3() },
      beat: { value: 0 }, light: { value: 1 }, warmth: { value: 0 },
    },
    depthWrite: false, depthTest: false, toneMapped: false,
    vertexShader: `
      varying vec2 screen;
      void main(){
        screen=vec2(uv.x,1.-uv.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D plate;
      uniform vec3 movement;
      uniform float beat,light,warmth;
      varying vec2 screen;
      const vec2 size=vec2(1672.,941.);
      vec3 sampleField(vec2 p){return texture2D(plate,vec2(p.x,1.-p.y)).rgb;}
      void main(){
        vec2 px=screen*size;
        vec2 p=(px-movement.xy)/movement.z;
        float edge=smoothstep(585.,624.,px.y);
        vec3 base=sampleField(screen);
        vec3 col=sampleField(p/size);
        float wave=beat*.392699082;
        float glint=.5+.5*sin(wave*2.+sin(p.x*.008)+p.y*.008);
        float streak=sin(p.x*.012+p.y*.008+wave);
        float sun=pow(.5+.5*streak,5.)*glint;
        col=col*light*vec3(1.+.084*warmth,1.+.035*warmth,1.-.06*warmth)
          +sun*vec3(.065,.051,.019);
        vec2 fall=(p-vec2(1106.,320.))/vec2(15.,39.);
        float mask=(1.-smoothstep(.63,1.,abs(fall.x)))*(1.-smoothstep(.80,1.,abs(fall.y)));
        float foam=sin(3.8*sin(floor(p.x*.4)) + floor(p.y*.36)-wave*11.);
        col+=mask*vec3(.14,.21,.32)*(.33+.66*foam);
        float dew=smoothstep(.95,.999,sin(floor(p.x*.45)*1.31+floor(p.y*.39)*4.5+wave*4.));
        col+=dew*max(0.,1.-length((p-vec2(1103.,363.))/vec2(54.,7.)))*.44;
        gl_FragColor=vec4(mix(col,base,edge),1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(W, H), material);
  mesh.position.set(W/2, -H/2, 0);
  return mesh;
}

export class LionFieldPass extends Pass {
  /** Optional framing adjustment for the standalone player. */
  readonly trim = new T.Vector3();
  static async load(resolveUrl: (raw: string) => string) {
    return new LionFieldPass(await loadLionArt(resolveUrl));
  }
  private readonly scene = new T.Scene();
  private readonly camera = new T.OrthographicCamera(0, W, 0, -H, .1, 30);
  private readonly units = new T.Group();
  private readonly terrain: ReturnType<typeof valley>;
  private readonly knight: Actor;
  private readonly trail: Afterimage[];
  private readonly infantry: Actor[];
  private readonly blueFlag: Actor;
  private readonly redFlag: Actor;
  private readonly ground = new FieldEffects(this.units, 1, 128);
  private readonly sky = new FieldEffects(this.units, 1100, 410);
  private readonly heading: Insignia;
  private readonly infantryCount = troopCounter(true);
  private readonly status: BattleFrame;
  private beat = 0;
  private energy = 0;
  private withStaff = true;
  private title = '';
  private bpm = 0;

  private constructor(private readonly art: LionArt) {
    super();
    this.needsSwap = false;
    this.camera.position.z = 10;
    this.terrain = valley(art.field);
    this.heading = new Insignia(art.crests.image);
    this.status = new BattleFrame(art.status, this.infantryCount.mesh);
    this.scene.add(this.terrain, this.units, this.heading.mesh);
    const actor = () => new Actor(art, this.units);
    this.knight = actor();
    this.trail = ECHO_OPACITY.map((_, i) => new Afterimage(art, this.units, i));
    this.infantry = Array.from({ length: GUARD_COUNT }, actor);
    this.blueFlag = actor();
    this.redFlag = actor();
  }

  setBattle(score: DrumScoreJSON, beat: number, energy: number, withStaff: boolean) {
    this.title = score.meta.title;
    this.bpm = score.meta.bpm;
    this.beat = beat;
    this.energy = energy;
    this.withStaff = withStaff;
  }

  update(_time: number, view: VerificationCameraId = 'cam04_game_still', speed = 1, exposure = 1) {
    const { beat, energy } = this;
    const b = wrap(beat, 16);
    const phase = beat * TAU / 16;
    const rider = ride(beat);
    const attack = ease(b, 2, 4) * (1 - ease(b, 4.9, 7.1));
    const impact = ease(b, 3.96, 4.03) * (1 - ease(b, 4.03, 4.46));
    const drift = view === 'game_orbit' ? clamp(speed, 0, 1.5) : 0;
    const knight = view === 'cam01_balcony', defenders = view === 'cam02_courtside';
    const overhead = view === 'cam03_baseline';
    // A static front view keeps the reference framing. Only the field reacts
    // to an impact, with the score and both portrait plates locked to screen.
    const zoom = Math.max(1 + .085 * Math.max(Math.abs(this.trim.x), Math.abs(this.trim.y)),
      1 + (knight || defenders ? .165 : overhead ? .05 : .042 * drift) +
      attack * (.018 + .032 * drift) + impact * .007 + this.trim.z);
    const follow = clamp((W/2 - rider.x) / (W/2), -1, 1);
    const pan = (knight ? 93 * follow : defenders ? -98 : drift * 24 * Math.sin(phase))
      + Math.sin(b * 46) * impact * 2;
    // Leave the HUD fixed. Restrict panning to the painted overscan.
    const tx = clamp((1-zoom) * W/2 + pan - this.trim.x * 145, (1-zoom) * W, 0);
    const lowLimit = Math.min(0, 596 - zoom * (overhead ? 575 : 553));
    const ty = clamp((1-zoom) * 465 + (overhead ? 18 : 0) + Math.sin(b * 33) * impact * 2
      - this.trim.y * 92, (1-zoom) * 626, lowLimit);
    this.units.scale.setScalar(zoom);
    this.units.position.set(tx, -ty, 0);
    const u = this.terrain.material.uniforms;
    u.movement.value.set(tx, ty, zoom);
    u.beat.value = beat;
    u.light.value = exposure * (1 + impact * .09);
    u.warmth.value = Math.sin(phase * .25) * .7 + (energy - .5) * attack;
    this.ground.begin();
    this.sky.begin();
    this.sky.wind(beat);
    const wind = [0, 1, 2, 3, 2, 1][Math.floor(wrap(beat * 4.5, 6))];
    const flagX = 329, flagY = 491;
    this.ground.standard(flagX, flagY);
    this.blueFlag.pose('standards', wind, flagX, flagY - 71, .69, 1, 44, exposure);
    if (overhead) rider.y += (rider.y - 490) * .37;
    for (const image of this.trail) {
      const echo = image.update(beat, rider, overhead);
      if (echo && image === this.trail[0]) this.ground.wake(beat, echo.past.x, rider.y, echo.opacity);
    }
    this.knight.pose(rider.sheet, rider.frame, rider.x, rider.y - rider.lift * rider.scale,
      rider.scale, rider.facing, rider.back ? 310 : 820, exposure * 1.06);
    this.ground.hooves(rider, beat);
    this.sky.sword(rider);

    let standing = GUARD_COUNT;
    for (let i = 0; i < GUARD_COUNT; i++) {
      const s = guard(beat, i);
      if (overhead) s.y += (s.y - 490) * .37;
      if (s.down) standing--;
      this.ground.shadow(s.x, s.y, 185*s.scale, 17*s.scale, .57 - .004*s.lift);
      this.infantry[i].pose('guard', s.frame, s.x, s.y - s.lift, s.scale, 1,
        s.y + (s.down ? -117 : 0), exposure * (s.rear ? .91 : 1.03), s.tilt);
      if (i === 5) {
        // The red flag dips as its bearer goes down and rises on regroup.
        const dip = ease(s.delta, 0, .9) * (1 - ease(b, 10.8, 12.1));
        this.redFlag.pose('standards', 4 + (3-wind), s.x, s.y - 72 + 51*dip, .67,
          1, 212, exposure, .038 - dip * .57);
      }
      this.sky.clash(s, i, energy);
    }
    this.ground.end();
    this.sky.end();
    this.heading.mesh.visible = this.withStaff;
    if (this.withStaff) this.heading.update(this.title, this.bpm, standing);
    else this.infantryCount.set(standing);
  }

  override render(renderer: T.WebGLRenderer, _write: T.WebGLRenderTarget, read: T.WebGLRenderTarget) {
    renderer.setRenderTarget(this.renderToScreen ? null : read);
    if (!renderer.autoClear) renderer.clear(true, true, false);
    renderer.render(this.scene, this.camera);
    if (!this.withStaff) this.status.draw(renderer, 16 / 9);
  }

  override dispose() {
    this.terrain.material.dispose();
    this.terrain.geometry.dispose();
    for (const actor of [this.knight, ...this.trail, ...this.infantry, this.blueFlag, this.redFlag]) actor.dispose();
    this.ground.dispose();
    this.sky.dispose();
    this.heading.dispose();
    this.status.dispose();
    for (const texture of Object.values(this.art)) texture.dispose();
    this.scene.clear();
  }
}
