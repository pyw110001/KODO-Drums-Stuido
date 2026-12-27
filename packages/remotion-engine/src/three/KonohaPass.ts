import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';

export const konohaPoses = {
  game_orbit: [0,0,0],
  cam01_balcony: [-.97,-.27,.26],
  cam02_courtside: [.94,-.14,.19],
  cam03_baseline: [-.04,1,.065],
  cam04_game_still: [0,0,0],
} as const;
type View=keyof typeof konohaPoses;
const vertex=`
uniform float seconds;
varying vec2 tex, screen;
varying vec3 ink, place;
void main(){
  ink=color.rgb;
  vec4 p=modelMatrix*vec4(position,1.);
  place=p.xyz;
  tex=uv;
  #ifdef Leaves
    float wind=.62*sin(.8*p.x+.45*p.z+1.92*seconds)+.34*sin(p.y*1.05+3.7*seconds);
    p.x+=wind*.066;
    p.y+=.023*wind;
  #endif
  #ifdef Ridge
    // The clean sky band ends above the first rock tip.
    tex.x+=.015*sin(seconds*.073)*(1.-smoothstep(.008,.057,tex.y));
  #endif
  vec4 clip=projectionMatrix*viewMatrix*p;
  screen=clip.xy/clip.w;
  gl_Position=clip;
}`;
const fragment=`
uniform float exposure, shade, seconds;
uniform sampler2D paint;
varying vec2 tex,screen;
varying vec3 ink,place;
float hash21(vec2 p){
  vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float fb(vec2 p){
  vec2 a=floor(p), t=fract(p);
  t=t*t*(3.-2.*t);
  return mix(mix(hash21(a),hash21(a+vec2(1,0)),t.x),
    mix(hash21(a+vec2(0,1)),hash21(a+1.),t.x),t.y)-.5;
}
void main(){
  vec3 c=ink;
  vec2 uv=place.xy+vec2(.37,.61)*place.z;
  #ifndef Ochre
    c*=texture2D(paint,tex).rgb;
  #endif
  #ifdef Leaves
    // Dapple across the underlying curved crown, with small high frequency brush marks.
    // Use a stable ray through the authored eye. A single world-plane projection
    // would smear into long streaks on the steep facets of the tree crowns.
    vec2 brush=(place.xy-vec2(0.,26.))*(725./max(1.,-place.z));
    vec2 d=mat2(.91,.4,-.4,.91)*brush;
    float daub=.58*fb(d*vec2(.56,.82))+.48*fb(d*vec2(1.28,1.71))+.28*fb(brush*.26);
    float ripple=fb(brush*.103+vec2(seconds*.23,0.));
    float edge=smoothstep(.24,.52,daub+.25*ripple);
    c=mix(c*max(.15,.83+1.51*daub+.36*ripple),vec3(.61,.88,.14),.30*edge);
    c+=vec3(.003,.008,.013);
  #endif
  #if defined(Ochre) || defined(Crest)
    float pigment=.16*fb(uv*7.)+.13*fb(uv*1.78)+.10*fb(uv*21.);
    float shadow=smoothstep(-.17,.19,fb(uv*.51)+.52*fb(uv*1.1)+fb(uv*4.8)*.25);
    c*=vec3(.96,.94,.86)*(.94+pigment-.19*shadow);
    c=mix(c,vec3(.035,.065,.071),.27*(1.-smoothstep(1.,13.,place.y)));
  #endif
  #ifndef Ridge
    c=mix(c,vec3(.142,.294,.315),.21*smoothstep(56.,126.,-place.z));
  #else
    // Outside the top of the painted panorama, feather the cloud layer into
    // blue sky rather than stretching the top row when zooming back.
    float elevation=(place.y-26.)/max(1.,-place.z);
    float vapor=fb(vec2(place.x*.076,place.y*.157));
    vec3 blue=mix(vec3(.073,.58,.89),vec3(.032,.38,.77),smoothstep(.2,.33,elevation));
    c=mix(c,blue+vapor*.029,smoothstep(.191,.238,elevation+.017*vapor));
    c=mix(c,vec3(.32,.49,.52),.043);
  #endif
  float edgeFade=smoothstep(.72,1.5,length(screen));
  c*=1.-.20*edgeFade;
  c+=vec3(.039,.023,.006)*smoothstep(-.6,1.8,screen.y-screen.x);
  c*=1.+.063*(hash21(floor(gl_FragCoord.xy))-.5);
  // Keep the summit clear. Shade the roof band only while the staff is present.
  c=mix(c,c*vec3(.49,.51,.54)+vec3(.007,.012,.019),shade*(1.-smoothstep(-.32,.17,screen.y)));
  gl_FragColor=vec4(max(c,vec3(0.))*exposure,1.);
  #include <colorspace_fragment>
}`;

// Narrow folded leaves. Local blade geometry carries the midrib and petiole.
// A fixed sequence of absolute-time trajectories survives seeks and reordered frames.
function makeLeaves(){
  const geo=new THREE.BufferGeometry();
  const verts:number[]=[],colors:number[]=[];
  const knots=[[0,-.39,0],[.10,.01,.02],[.28,.36,.11],[.48,.45,.17],[.66,.31,.16],[.82,.18,.13],[1,.003,.05]];
  for(let j=0;j<knots.length;j++){
    const [u,w,h]=knots[j];
    for(const side of [-1,0,1]){
      verts.push((u-.5)*2,Math.max(w,.014)*side,side?h:0);
      colors.push(...new THREE.Color(side===-1?'#5b9539':side===1?'#bdce32':'#eeeb85').toArray());
    }
  }
  const indices:number[]=[];
  for(let i=0;i<knots.length-1;i++)for(let k=0;k<2;k++){
    const a=i*3+k;
    indices.push(a,a+3,a+1,a+1,a+3,a+4);
  }
  geo.setIndex(indices);
  geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,vertexColors:true,toneMapped:false});
  const mesh=new THREE.InstancedMesh(geo,material,38);
  mesh.frustumCulled=false;
  mesh.name='Windborne leaves';
  return mesh;
}

export class KonohaPass extends Pass {
  readonly trim=new THREE.Vector3();
  shade=0;
  private readonly world=new THREE.Scene();
  private readonly camera=new THREE.PerspectiveCamera();
  private readonly home=new THREE.Vector3();
  private readonly focus=new THREE.Vector3();
  private readonly offset=new THREE.Vector3();
  private readonly uniforms={seconds:{value:0},exposure:{value:1},shade:{value:0}};
  private readonly leaf=new THREE.Object3D();
  private readonly leaves=makeLeaves();
  private readonly materials=new Map<THREE.Material,THREE.ShaderMaterial>();
  private readonly textures=new Set<THREE.Texture>();
  private readonly geometry=new Set<THREE.BufferGeometry>();
  private readonly fov:number;
  private ended=false;

  constructor(gltf:GLTF,_renderer:THREE.WebGLRenderer){
    super();
    this.needsSwap=false;
    const ref=gltf.cameras[0];
    if(!(ref instanceof THREE.PerspectiveCamera))throw Error('Missing CAM_REFERENCE');
    ref.getWorldPosition(this.home);
    ref.getWorldDirection(this.focus).multiplyScalar(87).add(this.home);
    this.fov=ref.fov;
    this.camera.near=ref.near;
    this.camera.far=ref.far;
    gltf.scene.traverse(o=>{
      if(!(o instanceof THREE.Mesh))return;
      const old=o.material as THREE.MeshBasicMaterial;
      if(!o.geometry.attributes.color)throw Error('Missing Pigment on '+o.name);
      this.geometry.add(o.geometry);
      let m=this.materials.get(old);
      if(!m){
        if(old.map){
          this.textures.add(old.map);
          old.map.anisotropy=4;
        }
        m=new THREE.ShaderMaterial({
          name:old.name,vertexColors:true,side:THREE.DoubleSide,toneMapped:false,
          defines:{[old.name]:1},uniforms:{...this.uniforms,paint:{value:old.map}},
          vertexShader:vertex,fragmentShader:fragment,
        });
        this.materials.set(old,m);
      }
      o.material=m;
    });
    this.world.add(gltf.scene,this.leaves);
  }
  update(t:number,view:View='game_orbit',speed=1,exposure=1){
    const [x,y,z]=konohaPoses[view]??konohaPoses.game_orbit;
    const a=view==='game_orbit'?t*speed:0;
    this.offset.set(x+.55*Math.sin(.184*a),y+.21*Math.sin(.287*a),z+.055*(1-Math.cos(.152*a))).add(this.trim);
    this.uniforms.seconds.value=t;
    this.uniforms.exposure.value=exposure;
    this.uniforms.shade.value=this.shade;
    const {leaf,leaves}=this;
    for(let i=0;i<leaves.count;i++){
      const u=(i*.61803399+.177)%1;
      const d=12+((i*.43781+.021)%1)*69;
      const move=t+.72*Math.sin(.57*t);
      const phase=(i*.319742+move*(.052+.043*u))%1;
      const v=(i*.79194+.327)%1;
      const spin=t*(1.58+u*1.7)+i*2.19;
      const size=d*(.003+.005*u)*(d<22?1.72:1)*Math.min(1,phase*8,(1-phase)*9);
      leaf.position.set((phase-.5)*d*1.98,26+d*(.14-.7*v+.057*Math.sin(phase*9+i)-.13*(phase-.5)),-d);
      leaf.rotation.set(spin,.42*Math.sin(t+u*13),.82*Math.cos(spin*.65)+.44);
      leaf.scale.setScalar(size);
      leaf.updateMatrix();
      leaves.setMatrixAt(i,leaf.matrix);
    }
    leaves.instanceMatrix.needsUpdate=true;
  }

  override render(renderer:THREE.WebGLRenderer,_write:THREE.WebGLRenderTarget|undefined,read:THREE.WebGLRenderTarget|undefined){
    if(this.ended)throw Error('Disposed KonohaPass');
    const target=this.renderToScreen?null:read;
    if(target===undefined)throw Error('Missing read buffer');
    const {camera,offset,focus,home}=this;
    const {clamp}=THREE.MathUtils;
    const x=clamp(offset.x,-1.3,1.3),y=clamp(offset.y,-1,1.2),z=clamp(offset.z,-.075,.46);
    const aspect=target?target.width/target.height:renderer.domElement.width/renderer.domElement.height;
    camera.aspect=aspect;
    camera.fov=this.fov*Math.min(1,1.85/aspect)*(1+.10*clamp(1.22-aspect,0,1));
    camera.zoom=1+z;
    camera.position.set(home.x+8.75*x,home.y+6*y,home.z+y);
    camera.lookAt(focus.x+x*7.8,focus.y+y*.4-z*3.9,focus.z);
    camera.updateProjectionMatrix();
    renderer.setRenderTarget(target);
    if(!renderer.autoClear)renderer.clear(true,true,false);
    renderer.render(this.world,camera);
  }

  override dispose(){
    if(this.ended)return;
    this.ended=true;
    this.world.clear();
    this.materials.forEach((m,old)=>{m.dispose();old.dispose()});
    this.textures.forEach(t=>t.dispose());
    this.geometry.forEach(g=>g.dispose());
    this.leaves.geometry.dispose();this.leaves.material.dispose();this.leaves.dispose();
    this.materials.clear();this.textures.clear();this.geometry.clear();
  }
}
