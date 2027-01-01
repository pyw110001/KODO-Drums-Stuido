import * as THREE from 'three';
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js';

const vertex=/* glsl */ `
varying vec2 st;
void main(){
  st=uv;
  gl_Position=vec4(position.xy,0.,1.);
}`;
const downsample=/* glsl */ `
varying vec2 st;
uniform sampler2D inputMap;
uniform vec2 stepSize;
uniform float threshold;
vec3 tap(vec2 delta){
  vec3 c=clamp(texture2D(inputMap,st+delta*stepSize).rgb,vec3(.0),vec3(5.));
  float peak=max(c.r,max(c.g,c.b));
  return c*mix(1.,smoothstep(.11,.67,peak),threshold);
}
void main(){
  vec3 color=tap(vec2(0.))*.20;
  color+=.11*(tap(vec2(-.71,-.71))+tap(vec2(.71,-.71))+tap(vec2(-.71,.71))+tap(vec2(.71,.71)));
  color+=.09*(tap(vec2(-1.5,0.))+tap(vec2(1.5,0.))+tap(vec2(0.,-1.5))+tap(vec2(0.,1.5)));
  gl_FragColor=vec4(color,1.);
}`;
const combine=/* glsl */ `
varying vec2 st;
uniform sampler2D base,thin,small,medium,wide,halo;
uniform float exposure,shade;
uniform sampler2D depthMap;
uniform vec4 projection;
uniform vec2 viewport;
float zAt(vec2 uv){
  // Single-level attachment. Use an explicit level inside the contact loop
  // where silhouettes may have returned before the other pixels in a quad.
  float depth=textureLod(depthMap,uv,0.).r;
  return projection.z*projection.w/max(.00001,projection.w+(projection.z-projection.w)*depth);
}
vec3 viewAt(vec2 uv){
  return vec3((uv*2.-1.)*projection.xy,-1.)*zAt(uv);
}
vec3 derivativeOf(vec3 p,vec2 d){
  vec3 a=viewAt(st+d)-p,b=p-viewAt(st-d);
  return abs(a.z)<abs(b.z)?a:b;
}
// Sample in metric view space. Use the shallower depth derivative at
// silhouettes to avoid haloing against the sky or behind a billboard.
float contact(float jitter){
  vec3 p=viewAt(st);
  if(p.z < -132.)return 1.;
  vec3 a=derivativeOf(p,vec2(1./viewport.x,0.));
  vec3 b=derivativeOf(p,vec2(0.,1./viewport.y));
  vec3 n=cross(a,b);
  n*=inversesqrt(max(1e-18,dot(n,n)));
  float radius=clamp(-p.z*.055,.35,2.65);
  vec2 footprint=radius/(-2.*p.z*projection.xy);
  float rotation=jitter*1.46;
  vec2 dir=vec2(cos(rotation),sin(rotation));
  float occ=0.;
  for(int i=0;i<14;i++){
    float u=(float(i)+1.)/14.;
    vec2 q=st+dir*footprint*u;
    vec3 vec=viewAt(q)-p;
    float len=length(vec);
    float rise=max(0.,dot(n,vec)/max(.0004,len)-.095);
    occ+=rise*(1.-smoothstep(.0,radius*1.47,len))*smoothstep(.009,.054,len);
    dir=mat2(-.73737,-.67549,.67549,-.73737)*dir;
  }
  return max(.40,1.-.253*occ);
}
vec3 sampleScene(){
  vec2 d=1./viewport;
  vec3 m=texture2D(base,st).rgb;
  vec3 left=texture2D(base,st-vec2(d.x,0.)).rgb;
  vec3 right=texture2D(base,st+vec2(d.x,0.)).rgb;
  vec3 above=texture2D(base,st+vec2(0.,d.y)).rgb;
  vec3 below=texture2D(base,st-vec2(0.,d.y)).rgb;
  vec3 avg=.25*(above+below+left+right);
  vec3 luma=vec3(.23,.64,.13);
  float contrast=abs(dot(m-avg,luma));
  float strength=.33*smoothstep(.025,.38,contrast);
  vec3 softer=.26*avg+.37*(abs(dot(above-below,luma))<abs(dot(left-right,luma))?
     above+below:left+right);
  return mix(m,softer,strength);
}
float grain(vec2 p){
  return fract(52.982*.999*fract(dot(p,vec2(.06711056,.00583715))));
}
vec3 shoulder(vec3 x){
  // Preserve low-intensity cobalt values. Roll off the LEDs towards paper white.
  vec3 high=max(vec3(0.),x-.39);
  return min(x,vec3(.39))+.61*high/(high+.61);
}
void main(){
  vec2 p=(st-.5)*2.;
  vec3 rgb=sampleScene();
  float ao=contact(grain(gl_FragCoord.xy));
  rgb*=vec3(ao,ao,mix(ao,1.,.12));
  vec3 b=texture2D(thin,st).rgb*.105+texture2D(small,st).rgb*.15+
      texture2D(medium,st).rgb*.245+texture2D(wide,st).rgb*.33+
      texture2D(halo,st).rgb*.42;
  rgb+=b*vec3(.342,.352,.368)*mix(ao,1.,.69);
  rgb=mix(rgb,vec3(dot(rgb,vec3(.2126,.7152,.0722))),.052);
  rgb*=1.-.265*smoothstep(.29,1.96,dot(p,p));
  rgb*=exposure*vec3(1.02,.985,.954);
  rgb=max(rgb-.0043,vec3(.0));
  rgb*=mix(vec3(.83,.89,.98),vec3(1.09,1.1,1.07),smoothstep(.014,.19,rgb));
  rgb=shoulder(rgb);
  rgb=mix(rgb,rgb*vec3(.32,.36,.4)+vec3(.004,.007,.017),shade*(1.-smoothstep(.18,.56,st.y)));
  rgb+=(grain(gl_FragCoord.xy)-.5)*min(vec3(.004),.084*rgb);
  gl_FragColor=vec4(max(rgb,vec3(.0)),1.);
  #include <colorspace_fragment>
}`;

export function buffer(name:string,hdr:boolean,depth=true,mips=false){
  const target=new THREE.WebGLRenderTarget(1,1,{
    type:hdr?THREE.HalfFloatType:THREE.UnsignedByteType,depthBuffer:depth,
    minFilter:mips?THREE.LinearMipmapLinearFilter:THREE.LinearFilter,
    magFilter:THREE.LinearFilter,generateMipmaps:mips,stencilBuffer:false,
  });
  target.texture.name=name;
  return target;
}

export class Lens {
  readonly main:THREE.WebGLRenderTarget;
  private readonly chain:THREE.WebGLRenderTarget[];
  private readonly reduce:THREE.ShaderMaterial;
  private readonly output:THREE.ShaderMaterial;
  private readonly screen:FullScreenQuad;
  constructor(hdr:boolean,samples:number){
    this.main=buffer('Tideglass radiance',hdr);
    this.main.samples=samples;
    const depth=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);
    depth.name='Tideglass · scene depth';
    this.main.depthTexture=depth;
    this.chain=Array.from({length:5},(_,i)=>buffer('Tideglass scatter '+i,hdr,false));
    const simple={vertexShader:vertex,depthWrite:false,depthTest:false,toneMapped:false};
    this.reduce=new THREE.ShaderMaterial({...simple,fragmentShader:downsample,
      uniforms:{inputMap:{value:null},stepSize:{value:new THREE.Vector2()},threshold:{value:0}}});
    const [thin,small,medium,wide,halo]=this.chain.map(rt=>({value:rt.texture}));
    this.output=new THREE.ShaderMaterial({...simple,fragmentShader:combine,uniforms:{
      base:{value:this.main.texture},depthMap:{value:depth},
      projection:{value:new THREE.Vector4()},viewport:{value:new THREE.Vector2()},thin,small,medium,wide,halo,exposure:{value:1},shade:{value:0}
    }});
    this.screen=new FullScreenQuad(this.reduce);
  }
  setSize(w:number,h:number,cam:THREE.PerspectiveCamera){
    this.main.setSize(w,h);
    const pv=cam.projectionMatrix.elements;
    this.output.uniforms.projection.value.set(1/pv[0],1/pv[5],cam.near,cam.far);
    this.output.uniforms.viewport.value.set(w,h);
    for(const rt of this.chain){
      w=Math.max(1,Math.ceil(w/2));h=Math.max(1,Math.ceil(h/2));
      rt.setSize(w,h);
    }
  }
  finish(renderer:THREE.WebGLRenderer,target:THREE.WebGLRenderTarget|null,exposure:number,shade:number){
    let prev=this.main;
    this.screen.material=this.reduce;
    for(const rt of this.chain){
      const u=this.reduce.uniforms;
      u.stepSize.value.set(1/prev.width,1/prev.height);
      u.inputMap.value=prev.texture;
      u.threshold.value=prev===this.main?1:0;
      renderer.setRenderTarget(rt);
      this.screen.render(renderer);
      prev=rt;
    }
    this.output.uniforms.exposure.value=exposure;
    this.output.uniforms.shade.value=shade;
    this.screen.material=this.output;
    renderer.setRenderTarget(target);
    this.screen.render(renderer);
  }
  dispose(){
    this.screen.dispose();this.main.dispose();this.chain.forEach(t=>t.dispose());
    this.reduce.dispose();this.output.dispose();
  }
}
