import * as THREE from 'three';
import type {GLTF} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {clone} from 'three/examples/jsm/utils/SkeletonUtils.js';
import {Pass} from 'three/examples/jsm/postprocessing/Pass.js';
import {BattleFrame} from './LionFrame.js';
import {BattleEffects} from './LionEffects.js';
import {LANGRESSIA_DURATION,timeSecToGlobalBeat,type DrumScoreJSON} from '@kodo/shared';

export const lionPoses = {
  game_orbit: [0,0,0], cam01_balcony: [-1,-.46,-.035],
  cam02_courtside: [1,-.32,.012], cam03_baseline: [.18,1,0],
  cam04_game_still: [0,0,0],
} as const;
type View=keyof typeof lionPoses;
const {clamp,smoothstep,euclideanModulo:wrap,degToRad}=THREE.MathUtils;
const TAU=2*Math.PI;

// Keep the score and source audio on their native clock. Only the final
// ride home slows into the fade so pose and speed match at the loop point.
export function battleBeat(beat:number,score:DrumScoreJSON){
  if(score.meta.title==='Knights Errant' && score.audio.durationSec===LANGRESSIA_DURATION){
    const last=43*16+4;
    if(beat<=last)return beat;
    const end=timeSecToGlobalBeat(LANGRESSIA_DURATION,score);
    const gap=end-timeSecToGlobalBeat(0,score)-44*16;
    if(end<=last || gap<0 || gap*1.5>=end-last)return beat;
    return beat-gap*smoothstep(beat,last,end);
  }
  // Earlier saved arrangements retain the ending of their own recording.
  if(beat<=960 || score.meta.title!=='LANGRESSIA1' || score.audio.durationSec!==333.368917)return beat;
  const accent=968;
  const marker=score.audio.warpMarkers?.at(-1);
  if(!marker||marker.measure!==243)return beat;
  const tailBeats=(score.audio.durationSec-marker.audioTimeSec)*score.meta.bpm/60;
  const pickup=score.audio.startOffsetSec*score.meta.bpm/60;
  return beat-4*smoothstep(beat,960,accent)
    -(tailBeats-12+pickup)*smoothstep(beat,accent,accent+tailBeats);
}

function actor(root:THREE.Object3D,clip:THREE.AnimationClip){
  const mix=new THREE.AnimationMixer(root);
  mix.clipAction(clip).play();
  return mix;
}

// A depth-only twin keeps the rear triangles of a translucent memory of Lion
// from shining through the knight's face. The four poses share the source skin.
function echoOf(hero:THREE.Object3D,clip:THREE.AnimationClip,i:number){
  const obj=clone(hero);
  const bodies:THREE.SkinnedMesh[]=[];
  obj.traverse(o=>{if(o instanceof THREE.SkinnedMesh)bodies.push(o)});
  const paints=bodies.map(body=>{
    const paint=(body.material as THREE.MeshPhongMaterial).clone();
    paint.transparent=true;paint.depthWrite=false;
    paint.color.lerp(new THREE.Color(0x97cdff),.088*(i+1));
    body.material=paint;body.renderOrder=20-i*2;
    const under=new THREE.SkinnedMesh(body.geometry,new THREE.MeshBasicMaterial({
      transparent:true,colorWrite:false,depthWrite:true,
    }));
    under.bind(body.skeleton,body.bindMatrix);
    under.renderOrder=body.renderOrder-1;
    under.frustumCulled=body.frustumCulled=false;
    body.parent!.add(under);
    return paint;
  });
  return {obj,paints,mix:actor(obj,clip)};
}

function forest(old:THREE.MeshBasicMaterial,clock:{value:number},shade:{value:number},light:{value:number}){
  const grass=old.name==='Forest_Grass', crown=old.name==='Forest_Crown';
  if(old.map){old.map.magFilter=THREE.NearestFilter;old.map.minFilter=THREE.LinearMipmapLinearFilter}
  return new THREE.ShaderMaterial({
    name:old.name,toneMapped:false,vertexColors:true,side:THREE.DoubleSide,
    defines:{...(grass?{GRASS:1}:{}),...(crown?{CROWN:1}:{}),...(old.map?{MEADOW:1}:{})},
    uniforms:{clock,shade,light,paint:{value:old.map}},
    vertexShader:`
      uniform float clock;
      varying vec3 pigment, world;
      varying vec2 tex, screen;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        pigment=color.rgb; tex=uv;
        #if defined(GRASS) || defined(CROWN)
          float gust=.7*sin(p.x*.83+p.z*1.18-clock*3.)+.3*sin(p.z+1.7*p.x-clock*5.);
          #ifdef GRASS
            p.x+=.105*gust*uv.y;
            p.z+=.024*gust*uv.y;
          #else
            p.x+=.063*gust*uv.y;
            p.y+=.021*gust*uv.y;
          #endif
        #endif
        world=p.xyz;
        gl_Position=projectionMatrix*viewMatrix*p;
        screen=gl_Position.xy/gl_Position.w;
      }`,
    fragmentShader:`
      uniform sampler2D paint;
      uniform float clock,shade,light;
      varying vec2 tex,screen;
      varying vec3 pigment,world;
      void main(){
        vec3 col=pigment;
        #ifdef MEADOW
          col*=texture2D(paint,tex).rgb;
          float sunspot=sin(world.x*1.8+world.z*.8+sin(clock))*.7+.45*sin(world.z*3.4+clock*2.);
          col*=.97+.105*smoothstep(.035,.82,sunspot);
        #endif
        float vignette=1.-.25*smoothstep(.74,1.37,length(screen*vec2(.92,1.)));
        col*=vignette*light;
        float lane=shade*(1.-smoothstep(-.23,.15,screen.y));
        col=mix(col,col*vec3(.16,.21,.30)+vec3(.002,.008,.021),lane);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
}

// Normals from the rig respond to the swing, without flattening the miniature's
// painted albedo. A narrow warm rim distinguishes silver armor from the glade.
function enamel(map:THREE.Texture|null){
  const material=new THREE.MeshPhongMaterial({map,shininess:22,specular:0x232738,toneMapped:false});
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float edge = 1. - max(0., dot(normal, normalize(vViewPosition)));
      outgoingLight=mix(vec3(dot(outgoingLight,vec3(.21,.72,.07))),outgoingLight,1.2);
      outgoingLight=max(outgoingLight,vec3(.004));
      outgoingLight+=vec3(1.,.81,.45)*pow(edge,3.)*.37*max(0.,normal.y+.1);
      #include <opaque_fragment>`);
  };
  return material;
}

export class LionPass extends Pass {
  readonly trim=new THREE.Vector3();
  beat=0;
  withStaff=false;
  private readonly world=new THREE.Scene();
  private readonly camera=new THREE.OrthographicCamera(-10.3,10.3,6.7,-6.7,.1,330);
  private readonly offset=new THREE.Vector3();
  private readonly clock={value:0};
  private readonly shade={value:0};
  private readonly light={value:1};
  private readonly mixer:THREE.AnimationMixer;
  private readonly ghosts:ReturnType<typeof echoOf>[];
  private readonly fx:BattleEffects;
  private readonly border:BattleFrame;
  private readonly materials=new Set<THREE.Material>();
  private readonly textures=new Set<THREE.Texture>();
  private readonly geometry=new Set<THREE.BufferGeometry>();
  private readonly skeletons=new Set<THREE.Skeleton>();
  private ended=false;

  constructor(gltf:GLTF,_renderer:THREE.WebGLRenderer){
    super();
    this.needsSwap=false;
    const root=gltf.scene, full=gltf.animations[0], hero=root.getObjectByName('Lion');
    if(!hero || !full || !(gltf.cameras[0] instanceof THREE.OrthographicCamera))throw Error('Incomplete Lion stage');
    const archive=root.getObjectByName('HUD_Archive') as THREE.Mesh;
    const faces=(archive.material as THREE.MeshBasicMaterial).map!;
    archive.visible=false;
    root.traverse(o=>{
      if(o instanceof THREE.Light)o.visible=false;
      if(!(o instanceof THREE.Mesh))return;
      const old=o.material as THREE.MeshBasicMaterial;
      this.materials.add(old);
      if(old.map)this.textures.add(old.map);
      if(o===archive)return;
      if(o instanceof THREE.SkinnedMesh){
        const coat=enamel(old.map);
        coat.vertexColors=!!o.geometry.getAttribute('color');
        o.material=coat;o.frustumCulled=false;
      }else o.material=forest(old,this.clock,this.shade,this.light);
    });
    this.world.background=new THREE.Color('#113b32');
    const sun=new THREE.DirectionalLight(0xfff3d5,2.08);
    sun.position.set(-4,8,4);
    const rim=new THREE.DirectionalLight(0xffeac5,1.37);
    rim.position.set(2,5,-4);
    this.world.add(root,sun,rim,new THREE.HemisphereLight(0xfffbfe,0xa8a8cf,2.31));
    this.border=new BattleFrame(faces);this.mixer=actor(root,full);
    const clip=new THREE.AnimationClip('Charge',full.duration,full.tracks.filter(t=>/^Lion[_.]/.test(t.name)));
    this.ghosts=Array.from({length:4},(_,i)=>echoOf(hero,clip,i));
    this.world.add(...this.ghosts.map(t=>t.obj));
    this.fx=new BattleEffects(this.world,root);
    this.world.traverse(o=>{
      if(o instanceof THREE.Mesh){
        this.geometry.add(o.geometry);this.materials.add(o.material);
        if(o instanceof THREE.SkinnedMesh)this.skeletons.add(o.skeleton);
      }
    });
  }

  update(_t:number,view:View='game_orbit',speed=1,exposure=1){
    const b=wrap(this.beat,16), phase=b*TAU/16;
    this.mixer.setTime(b/2);
    const rush=smoothstep(b,1.66,2.98)*(1-smoothstep(b,4.07,5.45));
    this.ghosts.forEach(({obj,mix,paints},i)=>{
      obj.visible=rush>.002;
      if(!obj.visible)return;
      mix.setTime((b-.38*(i+1))/2);
      for(const paint of paints)paint.opacity=rush*[.81,.66,.49,.32][i];
    });
    this.fx.update(b);
    this.clock.value=phase;
    this.light.value=exposure;
    this.shade.value=Number(this.withStaff);
    const [x,y,z]=lionPoses[view]??lionPoses.cam04_game_still;
    const motion=view==='game_orbit'?clamp(speed,0,1.6):0;
    this.offset.set(x+motion*.53*Math.sin(phase),y+motion*.28*Math.sin(phase*2),z+motion*.038*(1-Math.cos(phase))).add(this.trim);
  }

  override render(renderer:THREE.WebGLRenderer,_write:THREE.WebGLRenderTarget|undefined,read:THREE.WebGLRenderTarget|undefined){
    if(this.ended)throw Error('Disposed Lion stage');
    const target=this.renderToScreen?null:read;
    if(target===undefined)throw Error('Missing Lion buffer');
    const {camera,offset}=this;
    const w=target?.width??renderer.domElement.width,h=target?.height??renderer.domElement.height;
    const aspect=w/h;
    const x=clamp(offset.x,-1.2,1.2),y=clamp(offset.y,-1,1),zoom=clamp(offset.z,-.08,.4);
    const pitch=degToRad(17+(y<0?7:10)*y);
    const yaw=degToRad(12.5*x);
    const width=Math.max(22.48,aspect*11.85)/(1+zoom),height=width/aspect;
    const cy=this.withStaff?-.044*height:.056*height;
    const cx=.91+x*.28;
    camera.left=-width/2;camera.right=width/2;camera.top=height/2;camera.bottom=-height/2;
    camera.position.set(cx+190*Math.sin(yaw)*Math.cos(pitch),cy+190*Math.sin(pitch),190*Math.cos(yaw)*Math.cos(pitch));
    camera.lookAt(cx,cy,0);camera.updateProjectionMatrix();
    renderer.setRenderTarget(target);
    if(!renderer.autoClear)renderer.clear(true,true,false);
    renderer.render(this.world,camera);
    if(!this.withStaff)this.border.draw(renderer,aspect);
  }

  override dispose(){
    if(this.ended)return;
    this.ended=true;
    for(const mix of [this.mixer,...this.ghosts.map(g=>g.mix)]){
      mix.stopAllAction();mix.uncacheRoot(mix.getRoot());
    }
    this.border.dispose();this.fx.dispose();
    this.skeletons.forEach(s=>s.dispose());
    this.materials.forEach(m=>m.dispose());this.geometry.forEach(g=>g.dispose());this.textures.forEach(t=>t.dispose());
    this.world.clear();
  }
}
