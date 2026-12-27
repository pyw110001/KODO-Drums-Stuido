import * as THREE from 'three';
import {Pass} from 'three/examples/jsm/postprocessing/Pass.js';
import type {GLTF} from 'three/examples/jsm/loaders/GLTFLoader.js';
import type {DrumScoreJSON, TimedDrumHit, VerificationCameraId, Zoe2Motion} from '@kodo/shared';
import {lightingAt} from './Zoe2Motion.js';
import {embers, lightingGLSL, noiseTile, visor} from './Zoe2Atmosphere.js';

const {sin, cos} = Math;
const {clamp, smoothstep} = THREE.MathUtils;
const views = {
  game_orbit: [0, 0, 0],
  cam01_balcony: [-1, .07, .021],
  cam02_courtside: [1, -.12, .024],
  cam03_baseline: [-.15, 1, .034],
  cam04_game_still: [0, 0, 0],
};

const vertex = /* glsl */ `
  uniform float t, amount, part, fx;
  varying vec2 vUv;
  varying vec3 tint;
  void main() {
    vUv=uv;
    tint=vec3(1.);
    #ifdef USE_COLOR
      tint=color.rgb;
    #endif
    #ifdef USE_COLOR_ALPHA
      tint=color.rgb;
    #endif
    vec4 p=modelMatrix*vec4(position,1.);
    if(part>=1. && part<=2.) {
      // Clip the breathing cycle to the chest. No foot sliding.
      float h=1.-smoothstep(.32,.82,uv.y);
      float b=sin(t*1.27+part*3.4)+.16*sin(2.54*t+part*4.);
      p.y+=h*.0037*b*amount;
      p.z+=h*.0042*b*amount;
    } else if(part>=10.) {
      // Both end conditions are fixed on the heavy central lead. The pilot
      // cords have a free lower end, carried out through the frame edge.
      float s=smoothstep(.48,.99,uv.y);
      float w=sin(1.04*t+part*.62-3.1*s)+.29*sin(.6*t+5.*s);
      if(part==10.) {
        s=clamp((uv.y-.565)/.44,0.,1.);
        float arch=sin(3.14159265*s);
        p.x+=(.010+.005*fx)*arch*w*amount;
        p.z+=.013*arch*sin(.71*t+3.*s)*amount;
        p.y+=.004*arch*cos(.92*t+4.*s)*amount;
      } else {
        p.x+=.0047*s*w*amount;
        p.z+=.005*s*sin(.82*t+part)*amount;
      }
    }
    gl_Position=projectionMatrix*viewMatrix*p;
  }
`;
const fragment = /* glsl */ `
  uniform sampler2D cel;
  uniform float part,amount,accent,exposure,shade,reveal;
  uniform vec2 resolution;
  varying vec2 vUv;
  varying vec3 tint;
  ${lightingGLSL}

  void main(){
    #ifdef ORIGINAL
      vec3 c=texture2D(cel,vUv).rgb;
    #else
      vec3 c=tint;
      #ifdef OCCLUDED
        if(reveal<1.)c=mix(texture2D(cel,vUv).rgb,tint,reveal);
      #endif
    #endif
    vec2 px=vUv*vec2(1800.,999.);
    vec2 p=px*.001;
    vec3 light=vec3(0.);
    float beams=fx>0.?shafts(p):0.;
    if(part==0.) {
      if(fx>0.)c=mix(c,skyLight(c,p,beams),fx);
    } else if(part==3. || part==4. || part==6. || part==7.) {
      float trace=smoothstep(.24,.64,c.r)*smoothstep(.12,.25,c.r-4.05*c.g);
      trace*=1.-smoothstep(.145,.21,c.g);
      float direction=part==4.?-1.:1.;
      float wave=pow(.5+.5*cos(px.x*.018+px.y*.008-t*1.32*direction+part),5.);
      float ember=.27+.24*sin(t*1.65+part)+.73*wave+.32*accent;
      light+=trace*vec3(.208,.045,.002)*ember*(1.-.61*fx);
      float lens=spot(px,vec2(1024.,259.),vec2(27.,15.))
                +spot(px,vec2(682.,497.),vec2(65.,16.));
      light+=vec3(.143,.032,.002)*lens*(.51+.49*sin(t*1.21)+.48*accent);
      if(fx>0.)c=mix(c,armorLight(c,px,part,beams,trace,wave),fx);
    } else if(part==5.) {
      float k=fract(t*.059+.15);
      light+=spot(px,vec2(440.+k*983.,732.-k*161.),vec2(53.,7.))
            *vec3(.29,.134,.018)*sin(3.14159*k);
      c=mix(c,bladeLight(c,px),fx);
    } else if(part==1. || part==2.) {
      float b=.52+.39*sin(.95*t+part*3.14)+.18*accent;
      vec2 center=part==1.?vec2(418.,325.):vec2(1471.,139.);
      float r=length(px-center);
      float ring=exp(-pow(abs(r-(part==1.?8.4:14.8))*.48,2.));
      light+=vec3(.103,.037,.004)*ring*b;
      // Tiny moving reflections. The pilots stay dark against the fog.
      c+=fx*(vec3(.017,.009,.001)*beams+vec3(.31,.092,.005)*ring*(.4+.57*swell+.32*bass));
      c*=1.+fx*(.045*heat-.06+.045*chorus);
    }
    float y=gl_FragCoord.y/resolution.y;
    float falloff=1.-shade*.59*(1.-smoothstep(.045,.51,y));
    float warmth=.030*sin(.55*t+vUv.x*3.-vUv.y*2.)+.014*sin(.84*t+vUv.y*5.);
    c+=amount*(light+c*vec3(.32,1.,.61)*warmth);
    gl_FragColor=vec4(c*exposure*falloff,1.);
    #include <colorspace_fragment>
  }
`;

// Convert a point on the calibrated 1800x999 artwork into a pivot in metres.
function neck(x:number,y:number,depth:number){
  const group=new THREE.Group();
  group.position.set((x-900)*depth/1780,(499.5-y)*depth/1780,-depth);
  return group;
}

export class Zoe2Pass extends Pass {
  readonly trim=new THREE.Vector3();
  shade=0;
  private readonly camera:THREE.PerspectiveCamera;
  private readonly world=new THREE.Scene();
  private readonly offset=new THREE.Vector3();
  private readonly materials=new Set<THREE.Material>();
  private readonly textures=new Set<THREE.Texture>();
  private readonly geometries=new Set<THREE.BufferGeometry>();
  private readonly east=neck(1510,347,7.12);
  private readonly west=neck(245,592,7.68);
  private readonly u={
    t:{value:0}, reveal:{value:0}, amount:{value:0}, exposure:{value:1}, shade:{value:0},
    resolution:{value:new THREE.Vector2()}, accent:{value:0},
    grainMap:{value:noiseTile()}, fx:{value:0}, power:{value:0}, chorus:{value:0},
    finale:{value:0}, swell:{value:0}, heat:{value:0}, hush:{value:0},
    crashAge:{value:4}, crashTime:{value:0},
    bass:{value:0}, edge:{value:0}, flare:{value:0},
  };
  private readonly eastVisor=visor(this.u,true);
  private readonly westVisor=visor(this.u,false);
  private cue:ReturnType<typeof lightingAt>|undefined;
  private ended=false;

  constructor(gltf:GLTF,_renderer:THREE.WebGLRenderer){
    super();
    this.needsSwap=false;
    const ref=gltf.cameras[0];
    if(!(ref instanceof THREE.PerspectiveCamera)||!gltf.scene.getObjectByName('Pilot_R')){
      throw Error('ZOE2 requires the amber scene and its reference camera');
    }
    this.camera=ref.clone();
    this.world.background=new THREE.Color(0x150d07);
    const partIds:Record<string,number>={
      Pilot_L:1,Pilot_R:2,Jackal:3,West:4,Carapace:6,Wreckage:7,Lance:5,
      Cable_C:10,Cable_L1:11,Cable_L2:12,Cable_L3:13,Cable_L4:14,Cable_R:15,
    };
    let artwork:THREE.Texture|null=null;
    gltf.scene.traverse(o=>{
      if(o instanceof THREE.Mesh && o.material.map)artwork=o.material.map;
    });
    if(!artwork)throw Error('Missing ZOE2 projection texture');
    for(const object of gltf.scene.children){
      const part=partIds[object.name]??0;
      object.traverse(o=>{
        if(!(o instanceof THREE.Mesh))return;
        const old=o.material as THREE.MeshBasicMaterial;
        const map=old.map;
        if(map){
          map.wrapS=map.wrapT=THREE.ClampToEdgeWrapping;
          this.textures.add(map);
        }
        this.materials.add(old);
        this.geometries.add(o.geometry);
        o.material=new THREE.ShaderMaterial({
          name:object.name+' • '+old.name, vertexColors:!!o.geometry.attributes.color,
          uniforms:{...this.u,cel:{value:artwork},part:{value:part}},
          defines:map?{ORIGINAL:1}:old.name.startsWith('Reveal')?{OCCLUDED:1}:{},toneMapped:false,side:THREE.FrontSide,
          vertexShader:vertex,fragmentShader:fragment,
        });
        this.materials.add(o.material);
      });
    }
    const dust=embers(this.u);
    this.world.add(gltf.scene,this.east,this.west,dust);
    this.textures.add(this.u.grainMap.value);
    for(const item of [dust,this.eastVisor,this.westVisor]){
      this.geometries.add(item.geometry);
      this.materials.add(item.material);
    }
    // Rigid head motion about the neck joint. Each visor stays registered to
    // the face as the camera, both chassis and all foreground geometry move.
    this.east.attach(gltf.scene.getObjectByName('Jackal')!);
    this.west.attach(gltf.scene.getObjectByName('West')!);
    this.east.attach(this.eastVisor);
    this.west.attach(this.westVisor);
  }

  setScore(score:DrumScoreJSON,hits:readonly TimedDrumHit[],mode:Zoe2Motion|undefined,t:number,beat:number){
    this.cue=lightingAt(score,hits,mode??'music',t,beat);
  }

  update(t:number,view:VerificationCameraId='game_orbit',speed=1,exposure=1){
    const [x,y,z]=views[view]??views.game_orbit;
    const a=view==='game_orbit'?t*speed:0;
    this.offset.set(x+.34*sin(.294*a)+.069*sin(.47*a),y+.18*sin(.38*a),
      z+.005*(1-cos(.309*a))).add(this.trim);
    this.u.t.value=t;
    this.u.amount.value=smoothstep(t,0,1.8);
    // At registration use the source colours right up to the contact edge.
    // Switch the hidden border to its fill as soon as the camera separates.
    this.u.reveal.value=smoothstep(Math.max(t,Math.abs(this.offset.x)*6,Math.abs(this.offset.y)*6),0,.76);
    this.u.exposure.value=exposure;
    this.u.shade.value=this.shade;
    const cue=this.cue;
    if(!cue)throw Error('Missing ZOE2 score time');
    const {u}=this;
    const enhance=cue.gain*(view==='cam04_game_still'?u.amount.value:.68+.32*u.amount.value);
    u.fx.value=enhance;
    u.power.value=cue.power;
    u.chorus.value=cue.chorus;
    u.finale.value=cue.finale;
    u.hush.value=cue.hush;
    u.crashAge.value=cue.crashAge;
    u.crashTime.value=cue.crashTime;
    u.swell.value=cue.swell;
    u.heat.value=cue.heat;
    u.accent.value=cue.accent;
    u.bass.value=cue.bass;
    u.edge.value=cue.edge;
    u.flare.value=cue.flare;
    const lift=cue.gain*u.amount.value;
    const east=lift*cue.eastLift, west=lift*cue.westLift;
    this.east.rotation.set(.012*east,-.015*east,-.030*east);
    this.east.position.y=(499.5-347)*7.12/1780+.028*east;
    this.west.rotation.set(-.011*west,.018*west,.024*west);
    this.eastVisor.visible=this.westVisor.visible=enhance>0;
    this.eastVisor.material.uniforms.intensity.value=cue.eastLens;
    this.westVisor.material.uniforms.intensity.value=cue.westLens;
  }

  override render(renderer:THREE.WebGLRenderer,_write:THREE.WebGLRenderTarget|undefined,read:THREE.WebGLRenderTarget|undefined){
    if(this.ended)throw Error('Disposed Zoe2Pass');
    const target=this.renderToScreen?null:read;
    if(target===undefined)throw Error('Missing read buffer');
    const {width,height}=target??renderer.domElement;
    const {camera,offset}=this;
    // A finite off-axis viewing window preserves straight cel outlines. On
    // portrait screens keep both pilots in a single wide shot.
    const aspect=clamp(width/height,1.68,1.91);
    const w=Math.min(width,Math.round(height*aspect)), h=Math.min(height,Math.round(width/aspect));
    this.u.resolution.value.set(w,h);
    const x=clamp(offset.x,-1.15,1.15), y=clamp(offset.y,-1,1);
    camera.position.set(x*.034,y*.026,0);
    camera.zoom=Math.max(1.,aspect/(1800/999))*(1+clamp(offset.z,0,.215)+.013*Math.abs(x)+.023*Math.abs(y));
    const scale=h*camera.zoom/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov)*.5));
    camera.setViewOffset(w,h,-camera.position.x*scale/7.1,camera.position.y*scale/7.1,w,h);
    const auto=renderer.autoClear;
    const saved=renderer.getViewport(new THREE.Vector4());
    const matte=w!==width||h!==height;
    try{
      renderer.setRenderTarget(target);
      renderer.autoClear=false;
      renderer.clear(true,true,false);
      if(matte)renderer.setViewport(Math.floor((width-w)/2),Math.floor((height-h)/2),w,h);
      renderer.render(this.world,camera);
    }finally{
      if(matte)renderer.setViewport(saved);
      renderer.autoClear=auto;
    }
  }
  override dispose(){
    if(this.ended)return;
    this.ended=true;
    this.world.clear();
    this.geometries.forEach(g=>g.dispose());
    this.materials.forEach(m=>m.dispose());
    this.textures.forEach(t=>t.dispose());
    this.geometries.clear();
    this.materials.clear();
    this.textures.clear();
  }
}
