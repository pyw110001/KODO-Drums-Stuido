import * as THREE from 'three';
import {optics} from './district.js';
import type {AnimateUniforms} from './jets.js';

// Low sheets of particle mist catch the underwater lights. These are centred
// on the actual nozzles and clipped by the coping and the central plinth.
const v=/* glsl */ `
  uniform float seconds;
  attribute vec4 vent;
  attribute vec3 seed;
  varying vec2 local;
  varying float light,theta;
  void main(){
    float u=fract(seconds*(7.+floor(4.*seed.z))/24.+seed.x);
    float wind=sin(vent.w*7.+seconds*1.832595715+seed.x*3.);
    vec3 origin=vec3(vent.x+.41*u+.27*wind,.49+(.18+.33*seed.y)*u,vent.y+.35*seed.y-.125);
    vec4 p=viewMatrix*vec4(origin,1.);
    p.xy+=position.xy*vec2(.74+u*.57,.35+.47*u)*vent.z;
    gl_Position=projectionMatrix*p;
    light=.121*sin(3.14159265*u);
    theta=vent.w;
    local=position.xy;
  }
`;
const f=/* glsl */ `
  ${optics}
  varying vec2 local;
  varying float light,theta;
  void main(){
    float r2=dot(local,local);
    if(r2>1.)discard;
    float fall=pow(1.-r2,2.);
    float detail=drift(local*vec2(5.,4.)+theta*17.,vec2(-.6,.22));
    vec3 color=vec3(.27,.54,.62)*(.37+.68*detail);
    gl_FragColor=vec4(color,light*fall);
  }
`;

export function vapor(json:string,uniforms:AnimateUniforms){
  const g=new THREE.InstancedBufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));
  g.setIndex([0,1,2,2,1,3]);
  const vent:number[]=[],seed:number[]=[];
  let num=0;
  for(const [x,y,,gauge,angle,dx,dy] of JSON.parse(json)){
    for(let i=0;i<6;i++){
      vent.push(i%2?x+dx:x,i%2?-y-dy:-y,gauge,angle);
      seed.push((++num*.618033989)%1,(num*.43721)%1,(num*.18178)%1);
    }
  }
  g.setAttribute('vent',new THREE.InstancedBufferAttribute(new Float32Array(vent),4));
  g.setAttribute('seed',new THREE.InstancedBufferAttribute(new Float32Array(seed),3));
  g.instanceCount=vent.length/4;
  const m=new THREE.ShaderMaterial({uniforms,vertexShader:v,fragmentShader:f,depthWrite:false,
      blending:THREE.AdditiveBlending,transparent:true,toneMapped:false});
  const mist=new THREE.Mesh(g,m);
  mist.frustumCulled=false;mist.renderOrder=5;mist.name='Mist at waterline';
  return mist;
}
