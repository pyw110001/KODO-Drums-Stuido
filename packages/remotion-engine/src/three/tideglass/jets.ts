import * as THREE from 'three';
import {optics} from './district.js';

type Nozzle = [number,number,number,number,number,number,number];
export type AnimateUniforms={seconds:{value:number};pulse:{value:number}};
// A new packet samples its launch pressure in absolute time. No integration
// history is needed, so frames remain identical when rendered out of order.
const pressure=/* glsl */ `
float flow(float a,float t) {
  t*=.2617993877991494;
  float swell=.5-.5*cos(2.*t);
  return 1.+(.043+.042*swell)*sin(t*7.-a*4.+1.15)+.043*sin(t*11.+a*3.+.2)
            +.127*swell*sin(t*5.+a*2.+2.)+.105*pulse;
}
`;

export const columnVertex=/* glsl */ `
uniform float seconds,pulse;
varying vec2 st;
varying vec3 tint,world,N;
${pressure}
void main(){
  st=vec2(uv.x,1.-uv.y);tint=color.rgb;
  vec3 p=(modelMatrix*vec4(position,1.)).xyz;
  vec2 delta=p.xz-vec2(1.93,-29.);
  float a=atan(delta.x,delta.y);
  float base=p.y-.477;
  float u=st.x*6.283185;
  float h=clamp(base/max(.088,4.*st.y*(1.-st.y)),.25,4.);
  float flight=sqrt(8.*h/9.81);
  float launch=seconds-flight*st.y;
  float wave=flow(a,launch);
  p.y=.477+base*wave;
  float twitch=sin(st.y*33.-seconds*26.96533694+a*17.);
  p.xz+=vec2(cos(u),sin(u))*.011*twitch;
  p.xz+=vec2(.026*sin(6.*a+2.8797933*launch),.036*cos(4.*a+launch*2.8797933))*sin(3.14159265*st.y);
  N=mat3(modelMatrix)*normal;
  world=p;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;

export const columnFragment=/* glsl */ `
${optics}
varying vec2 st;
varying vec3 tint,world,N;
void main(){
  vec3 eye=normalize(cameraPosition-world);
  vec3 n=normalize(N);
  vec2 p=vec2(st.x*11.,st.y*18.);
  float a=drift(p,vec2(0.,-14.));
  float b=drift(p*2.72+a*.34,vec2(0.,-38.08));
  float v=drift(p*4.37+1.4*b,vec2(0.,-61.18));
  float rim=pow(clamp(1.-abs(dot(n,eye)),0.,1.),2.);
  float strand=smoothstep(.26,.81,a*.43+b*.37+v*.2);
  vec3 c=mix(vec3(.033,.17,.22),vec3(.75,1.04,1.14),strand*.7+rim*.3);
  c+=vec3(1.05,1.33,1.41)*(pow(b,5.)+pow(a,4.));
  // At the edge of a very thin multisampled triangle, a pixel centre
  // can extrapolate beyond the segment. Bound the falloff before exp.
  c+=vec3(.22,.47,.51)*exp(-11.*clamp(min(st.y,1.-st.y),0.,.5));
  c*=.91+.16*pulse;
  gl_FragColor=vec4(c,(.26+.43*strand)*(1.-smoothstep(.29,.94,st.y)*.79));
}`;

const sprayVertex=/* glsl */ `
uniform float seconds,pulse;
attribute vec4 nozzle;
attribute vec4 sample4;
attribute vec2 run;
attribute vec4 aux;
varying vec2 local;
varying float alpha,energy;
const float g=9.81;
${pressure}
void main(){
  // x,z are the position on the basin. h is the ballistic height and
  // gauge controls both the outlet size and the amount of aeration.
  vec2 xz=nozzle.xy;
  float h=nozzle.z;
  float gauge=nozzle.w;
  float a=aux.x;
  bool foam=aux.y<.16;
  bool mist=aux.y>.91;
  float designHeight=h*(.96+.073*sample4.y);
  if(mist)designHeight*=.97+.094*sample4.z;
  if(foam)designHeight=.015+.23*pow(sample4.y,2.);
  if(mist)designHeight*=1.04;
  // Reserve enough time for the tallest arc. Each launch uses a single
  // pressure sample, followed by free fall at 9.81 m/s^2 until impact.
  float cycles=floor(24./sqrt(8.*designHeight*1.62/g));
  float age=fract(seconds*cycles/24.+sample4.x)*(24./cycles);
  float launch=seconds-age;
  float H=designHeight*flow(a,launch);
  float u=age/sqrt(8.*H/g);
  if(u>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  float phase=sample4.z*6.283185;
  float radius=.043+pow(sample4.w,1.67)*(mist?.57:.235);
  vec2 radial=vec2(cos(phase),sin(phase));
  vec3 p=vec3(xz.x,.484,xz.y);
  float fall=smoothstep(.27,.93,u);
  float offset=(.026+.045*u+radius*fall)*gauge;
  if(foam)offset=(.08+.34*sample4.w+u*.22)*gauge;
  p.xz+=radial*offset+vec2(.049,-.026)*u*u+run*(foam?step(.069,aux.y):u);
  if(mist)p.xz+=radial*.16*u;
  float y=4.*u*(1.-u);
  p.y+=sqrt(2.*g*H)*age-.5*g*age*age;
  p.xz+=vec2(.039*sin(5.*a+3.92699082*launch),.03*cos(4.*a+2.8797933*launch))*y*y;
  float size=(.006+.017*aux.z)*gauge;
  if(foam)size*=1.36;
  if(mist)size*=.52;
  vec4 v=viewMatrix*vec4(p,1.);
  vec2 tangent=radial*radius+(foam?vec2(0.):run);
  vec3 vel=mat3(viewMatrix)*vec3(tangent.x,(4.-8.*u)*H,tangent.y);
  vec2 along=normalize(vel.xy+vec2(.0001));
  float stretch=length(vel.xy)*.004*(.55+aux.w*.74);
  v.xy+=along*(size+stretch)*position.y+vec2(along.y,-along.x)*position.x*size;
  gl_Position=projectionMatrix*v;
  local=position.xy;
  alpha=(mist?.45:.14+.218*aux.w)*(1.-smoothstep(.95,1.,u));
  energy=(.72+.37*sample4.y+.26*aux.w+.36*pulse)*(foam?1.05:1.);
}`;
const sprayFragment=/* glsl */ `
varying vec2 local;
varying float alpha,energy;
void main(){
  float r2=dot(local,local);
  if(r2>1.)discard;
  float a=1.-r2;
  vec3 c=mix(vec3(.092,.29,.39),vec3(.8,1.13,1.31),a*a)*energy;
  gl_FragColor=vec4(c,alpha*a);
}`;

function seedStream(){
  let state=73687;
  return ()=>{ state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296; };
}
export function makeSpray(raw:string,uniforms:AnimateUniforms){
  const layout=JSON.parse(raw) as Nozzle[];
  if(layout.length!==56)throw new Error('Missing nozzle coordinates');
  const g=new THREE.InstancedBufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));
  g.setIndex([0,1,2,2,1,3]);
  const rand=seedStream();
  const run:number[]=[];
  const nozzle:number[]=[],sample4:number[]=[],aux:number[]=[];
  for(const [x,y,h,gauge,a,dx,dy] of layout){
    const count=Math.round(1680*gauge);
    for(let i=0;i<count;i++){
      nozzle.push(x,-y,h,gauge);run.push(dx,-dy);
      sample4.push((i+rand())/count,rand(),rand(),rand());
      aux.push(a,rand(),rand(),rand());
    }
  }
  for(const [k,v] of Object.entries({nozzle,sample4,aux})){
    g.setAttribute(k,new THREE.InstancedBufferAttribute(new Float32Array(v),4));
  }
  g.setAttribute('run',new THREE.InstancedBufferAttribute(new Float32Array(run),2));
  g.instanceCount=nozzle.length/4;
  const m=new THREE.ShaderMaterial({uniforms,transparent:true,depthTest:true,depthWrite:false,
    vertexShader:sprayVertex,fragmentShader:sprayFragment,toneMapped:false});
  const mesh=new THREE.Mesh(g,m);
  mesh.frustumCulled=false;mesh.renderOrder=4;mesh.name='Prismatic mist';
  return mesh;
}
