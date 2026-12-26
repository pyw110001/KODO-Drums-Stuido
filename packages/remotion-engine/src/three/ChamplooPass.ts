import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';

export const champlooPoses = {
  game_orbit: [0, 0, 0],
  cam01_balcony: [-.90, .10, .15],
  cam02_courtside: [.94, -.06, .19],
  cam03_baseline: [-.12, .92, -.045],
  cam04_game_still: [0, 0, 0],
} as const;
type View = keyof typeof champlooPoses;

// Deformations are applied to modeled strips, from their pin to the loose tip.
// Keep the upper silhouette and the hand-to-guard contact rigid.
const vertex = `
uniform float seconds, wind;
varying vec3 tint;
varying vec2 paper;
void main(){
  vec3 p=position;
  float d=max(.1,-p.z);
  vec2 px=vec2(p.x,-p.y)*(1672./d)+vec2(836.,470.5);
  float t=seconds;
  float u=0.;
  vec2 motion=vec2(0.);
  #if defined(Hair) || defined(Sash)
    #ifdef Hair
      u=clamp((1104.-px.x)/76.,0.,1.);
      float amp=44.;
    #else
      u=clamp((1070.-px.x)/133.,0.,1.);
      float amp=82.;
    #endif
    float wave=sin(t*3.8-4.4*u)+.47*sin(t*6.7-u*7.3);
    motion=vec2(-amp*.35, -amp*.64+amp*.26*wave)*u*wind;
  #elif defined(Coat)
    u=clamp((px.x-644.)/170.,0.,1.);
    motion=vec2(7.+10.*sin(2.2*t-u),-92.+32.*sin(t*3.2-4.7*u))*u*wind;
  #elif defined(Reed)
    float root=d>13.?767.:(d>11.?771.:(d>8.5?810.:(d>7.3?843.:(d>6.?914.:1015.))));
    u=clamp((root-px.y)/(d>6.?158.:235.),0.,1.);
    float a=sin(t*2.64-px.x*.009+d)+.5*sin(t*4.7-px.x*.015);
    motion=vec2(24.+19.*a,12.+9.*a)*wind*u*u;
  #elif defined(Flower)
    motion=vec2(9.,4.)*wind*sin(2.*t+d)*clamp((1180.-px.y)/320.,0.,1.);
  #elif defined(Clouds)
    motion.x=113.*sin(.077*t);
  #endif
  p.xy+=motion*vec2(1.,-1.)*(d/1672.);
  paper=px;
  tint=color.rgb;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const fragment = `
uniform float exposure;
varying vec3 tint;
varying vec2 paper;
float grain(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z)-.5;
}
void main(){
  vec3 c=tint;
  float fine=grain(floor(gl_FragCoord.xy))+.4*grain(floor(gl_FragCoord.xy*.55));
  #if defined(Sky)
    c.g*=.86+.28*smoothstep(270.,630.,paper.y);
  #elif defined(Town) || defined(Haze)
    c=mix(c,vec3(1.,.208,.008),.075+.21*smoothstep(540.,694.,paper.y));
    fine+=.85*grain(floor(paper*.58));
  #endif
  c=max(vec3(0.),c*(1.+fine*.078)+fine*.0018);
  gl_FragColor=vec4(c*exposure,1.);
  #include <colorspace_fragment>
}`;

function flakes(){
  const geo = new THREE.PlaneGeometry(1,1);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, toneMapped:false,
    vertexShader:`varying vec2 pt; varying float ink;
    void main(){ink=mod(float(gl_InstanceID),3.);pt=2.*uv-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 pt; varying float ink;
    void main(){
      float u=pt.x;
      float v=pt.y-.26*(1.-u*u);
      float leaf=abs(v)-.64*(1.-u*u);
      if(leaf>0.)discard;
      vec3 c=leaf>-.115? vec3(.154,.042,.001) : (v>0.?vec3(1.,.455,.012):vec3(.94,.262,.002));
      if(ink<.5)c=vec3(.018,.006,.009);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`
  });
  const mesh=new THREE.InstancedMesh(geo,mat,64);
  mesh.frustumCulled=false;
  mesh.name='Himawari_petals';
  return mesh;
}

export class ChamplooPass extends Pass {
  private readonly world = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly offset = new THREE.Vector3();
  private readonly petal = new THREE.Object3D();
  private readonly petals=flakes();
  private readonly uniforms={seconds:{value:0},wind:{value:0},exposure:{value:1}};
  private readonly materials=new Map<string, THREE.ShaderMaterial>();
  private readonly geometry=new Set<THREE.BufferGeometry>();
  private readonly fov:number;
  private ended=false;
  /** Optional trim for the standalone viewer, in normalized orbit units. */
  readonly trim=new THREE.Vector3();
  luvSic=false;

  constructor(gltf:GLTF,_renderer:THREE.WebGLRenderer) {
    super();
    this.needsSwap=false;
    const cam=gltf.cameras[0];
    if (!(cam instanceof THREE.PerspectiveCamera)) throw Error('Missing CAM_REFERENCE');
    this.fov=cam.fov;
    this.camera.near=cam.near; this.camera.far=cam.far;
    const original = new Set<THREE.Material>();
    gltf.scene.traverse(obj=>{
      if(!(obj instanceof THREE.Mesh))return;
      const src=obj.material as THREE.Material;
      if(!obj.geometry.attributes.color)throw Error('Missing Ink colors on '+obj.name);
      original.add(src);
      this.geometry.add(obj.geometry);
      let m=this.materials.get(src.name);
      if(!m){
        m=new THREE.ShaderMaterial({
          name:src.name, vertexColors:true, side:THREE.DoubleSide, toneMapped:false,
          vertexShader:vertex,fragmentShader:fragment,defines:{[src.name]:1},uniforms:this.uniforms
        });
        this.materials.set(src.name,m);
      }
      obj.material=m;
      obj.frustumCulled=false;
    });
    original.forEach(m=>m.dispose());
    this.world.add(gltf.scene,this.petals);
  }

  update(t:number,view:View='game_orbit',speed=1,exposure=1){
    const [x,y,z]=champlooPoses[view]??champlooPoses.game_orbit;
    const clock=view==='game_orbit'?t*speed:0;
    this.offset.set(x+.49*Math.sin(clock*.224),y+.11*Math.sin(clock*.323),z+.031*Math.sin(clock*.19)).add(this.trim);
    const {clamp,smoothstep}=THREE.MathUtils;
    // Four bars of piano and a gust on the return. Other songs using the
    // theme keep their own timing and only share the ambient motion.
    const hush=this.luvSic?smoothstep(t,199.9,201.5)*(1-smoothstep(t,210.3,210.81)):0;
    const gust=this.luvSic?Math.exp(-Math.pow((t-211.45)/1.07,2)):0;
    const swell=.5+.5*Math.sin(t*Math.PI*95/480-.8);
    const wind=(.32+.54*swell+.15*Math.sin(t*2.2)+.7*gust)*(1-.64*hush);
    this.uniforms.seconds.value=t;
    this.uniforms.wind.value=wind;
    this.uniforms.exposure.value=exposure;
    const {petals,petal}=this;
    const travel=t+.49*Math.sin(.62*t)+1.6*(this.luvSic?smoothstep(t,210.35,212.85):0);
    for(let i=0;i<petals.count;i++){
      const isInk=i%3===0;
      const seed=(i*.618034+.371)%1;
      const d=3.07+((i*.43791+.043)%1)*8.8;
      const u=(travel*(.053+.063*seed)+i*.75487)%1;
      const v=((.3671*i+.19)%1)*1.27-.16-(u-.5)*(.16+.23*seed)+.043*Math.sin(i+t*1.81);
      const flutter=Math.sin(t*(3.02+seed)+i*17.9);
      const alpha=i<23?1:clamp(swell*1.4+gust*1.6-(i-23)/29-.55*hush,0,1);
      const size=d*(.012+.019*seed)*alpha*(d<4.1?1.44:1);
      petal.position.set((u-.5)*d*1.38,(.5-v)*d*.5625,-d);
      petal.rotation.set(flutter*.98,.38*Math.sin(t+i),.43+.21*flutter+.17*Math.sin(i*5.8+t));
      petal.scale.set(size,size*(isInk?.088:.416),1);
      petal.updateMatrix();
      petals.setMatrixAt(i,petal.matrix);
    }
    petals.instanceMatrix.needsUpdate=true;
  }

  override render(renderer:THREE.WebGLRenderer,_write:THREE.WebGLRenderTarget|undefined,read:THREE.WebGLRenderTarget|undefined){
    if(this.ended)throw Error('Disposed ChamplooPass');
    const target=this.renderToScreen?null:read;
    if(target===undefined)throw Error('Missing read buffer');
    const {camera,offset}=this;
    const {clamp}=THREE.MathUtils;
    const x=clamp(offset.x,-1.28,1.28),y=clamp(offset.y,-1,1),z=clamp(offset.z,-.085,.38);
    const aspect=target?target.width/target.height:renderer.domElement.width/renderer.domElement.height;
    const portrait=clamp((1.56-aspect)/.99,0,1);
    camera.aspect=aspect;
    camera.fov=this.fov*(1+.21*portrait)*Math.min(1,2.25/aspect);
    camera.zoom=1+z;
    camera.position.set(x*.57,y*.29,.08*y);
    camera.lookAt(x*.43-1.16*portrait,-.053*y+.36*z,-6.37);
    camera.updateProjectionMatrix();
    renderer.setRenderTarget(target);
    if(!renderer.autoClear)renderer.clear(true,true,false);
    renderer.render(this.world,camera);
  }

  override dispose(){
    if(this.ended)return;
    this.ended=true;
    this.world.clear();
    this.materials.forEach(m=>m.dispose());
    this.geometry.forEach(g=>g.dispose());
    this.petals.geometry.dispose(); this.petals.material.dispose(); this.petals.dispose();
    this.materials.clear(); this.geometry.clear();
  }
}
