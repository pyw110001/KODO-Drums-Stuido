import * as THREE from 'three';
import { aeonForPiece, DRUM_PIECE_MAP, type TimedDrumHit } from '@kodo/shared';
import { beatWindow } from '../utils/hitWindow.js';
import { evaluateLanePoint, getBeatSpacing, getNoteState, RHYTHM_VISIBLE_AHEAD_BEATS, RHYTHM_VISIBLE_BEHIND_BEATS } from './RhythmPathMapping.js';
import type { ReadingTheme } from './readingLayout.js';

const { clamp, smoothstep } = THREE.MathUtils;
type Layout = { column: number; lane: number; gap: number };

// Only the drum lanes use the aeon sheet. Keep an empty entry for each
// cymbal so the shared time window still indexes the unmodified score.
export function arrangeAeons(hits: readonly TimedDrumHit[], spacing: number) {
  const previous = new Map<number, number>();
  const items: (Layout | undefined)[] = [];
  for (const hit of hits) {
    const face = aeonForPiece(hit.piece);
    if (!face) { items.push(undefined); continue; }
    const lane = DRUM_PIECE_MAP[hit.piece].staffSlot;
    const prev = previous.get(lane);
    const gap = prev === undefined ? Infinity : (hit.globalBeat - hits[prev].globalBeat)*spacing;
    if (prev !== undefined) items[prev]!.gap = Math.min(items[prev]!.gap,gap);
    previous.set(lane, items.length);
    items.push({ column: face.column, lane, gap });
  }
  return items;
}

// Each quad uses its own two expressions from one transparent, original-size
// sprite sheet. The six silhouettes have slightly different visual centers.
const vert = /* glsl */ `
attribute vec4 seat;
attribute vec4 cue;
attribute vec4 light;
varying vec2 p;
varying vec4 fade;
varying vec3 key;
void main() {
  float c=cos(cue.w), s=sin(cue.w);
  p=position.xy*2.02;
  vec2 d=mat2(c,s,-s,c)*p*seat.w;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(seat.xyz+vec3(d,0.),1.);
  fade=vec4(cue.xyz,light.x);
  key=light.yzw;
}`;
const frag = /* glsl */ `
uniform sampler2D sheet;
varying vec2 p;
varying vec4 fade;
varying vec3 key;
float spark(vec2 uv) {
  vec2 a=abs(uv);
  float edge=a.x*a.y*64.+length(a)*.62;
  return 1.-smoothstep(.008,.13,edge);
}
void main(){
  float col=fade.x, age=fade.y;
  float happy=step(-.000001,age);
  vec2 ctr=col<.5?vec2(263.5,247.5):col<1.5?vec2(769.,266.):vec2(1276.,267.5);
  if(happy>.5) ctr=col<.5?vec2(264.,744.):col<1.5?vec2(769.,766.):vec2(1277.,767.);
  float halfSize=col<.5?227.:col<1.5?254.:229.;
  vec2 pixel=ctr+vec2(p.x,-p.y)*halfSize;
  vec2 local=pixel-vec2(col,happy)*512.;
  float inCell=step(1.,min(local.x,local.y))*step(max(local.x,local.y),511.);
  vec2 st=vec2(pixel.x/1536.,1.-pixel.y/1024.);
  vec4 ink=texture2D(sheet,st);
  float a=inCell*smoothstep(.065,.951,ink.a);
  float progress=clamp(age/.32,0.,1.);
  float hit=fade.w, life=happy*(1.-smoothstep(.03,.32,age));
  float r=length(p);
  float halo=exp(-2.3*r*r)*(.25+.85*hit);
  float dark=(1.-smoothstep(.66,1.19,r))*.54;
  float ring=exp(-abs(r-(.79+progress*1.09))*31.)*life;
  float d=.74+.67*progress;
  float stars=(spark(p-vec2(-d,d*.69))+spark(p-vec2(d,d*.39))+spark(p-vec2(d*.67,-d)))*life;
  vec3 glow=key*(halo+ring*1.43)+vec3(2.1,1.85,1.49)*stars;
  float b=clamp(dark+.55*halo+.85*ring+stars,0.,1.);
  vec3 bg=glow/max(.001,b);
  float alpha=a+(1.-a)*b;
  vec3 rgb=(ink.rgb*(1.05+.24*hit)*a+bg*(1.-a)*b)/max(.0001,alpha);
  if (alpha<.005) discard;
  gl_FragColor=vec4(rgb,alpha*fade.z);
}`;

function buffer(capacity:number) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex([0,1,2,0,2,3]);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3));
  const setup=()=>new THREE.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(THREE.DynamicDrawUsage);
  const seat=setup(),cue=setup(),light=setup();
  geometry.setAttribute('seat',seat);geometry.setAttribute('cue',cue);geometry.setAttribute('light',light);
  geometry.instanceCount=0;
  return {geometry,seat,cue,light};
}

export class AeonNotes {
  readonly group=new THREE.Group();
  private gpu=buffer(64);
  private readonly material = new THREE.ShaderMaterial({
    uniforms: {sheet:{value:null}},
    transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:vert,fragmentShader:frag,
  });
  private readonly batch = new THREE.Mesh(this.gpu.geometry,this.material);
  private readonly palette=[new THREE.Color('#cba3ff'),new THREE.Color('#ff8639'),new THREE.Color('#80eaff')];
  private loaded?: Promise<void>;
  private texture?: THREE.Texture;
  private disposed=false;
  private layout: (Layout | undefined)[]=[];
  private last?: readonly TimedDrumHit[];
  private spacing=0;

  constructor() {
    this.group.name='FFX · Aeon portraits';
    this.group.visible=false;
    this.batch.name='AeonNotes';
    this.batch.frustumCulled=false;
    this.batch.renderOrder=7;
    this.group.add(this.batch);
  }
  preload(url:string) {
    return this.loaded ??= new THREE.TextureLoader().loadAsync(url).then(map=>{
      if (this.disposed) { map.dispose();return; }
      if (map.image.width!==1536 || map.image.height!==1024) {
        map.dispose();throw new Error('Expected a 3 by 2 aeon portrait atlas');
      }
      map.colorSpace=THREE.SRGBColorSpace;
      map.wrapS=map.wrapT=THREE.ClampToEdgeWrapping;
      map.name='FFX · Bahamut / Ifrit / Shiva';
      this.texture=map;
      this.material.uniforms.sheet.value=map;
    }).catch(error=>{this.loaded=undefined;throw error;});
  }
  update(hits: readonly TimedDrumHit[], beat:number, time:number, theme:ReadingTheme,
         projectionY:number) {
    const spacing=getBeatSpacing(theme);
    if (hits!==this.last || this.spacing!==spacing) {
      this.last=hits;this.spacing=spacing;
      this.layout=arrangeAeons(hits,spacing);
    }
    const {first,end}=beatWindow(hits,beat-RHYTHM_VISIBLE_BEHIND_BEATS,beat+RHYTHM_VISIBLE_AHEAD_BEATS);
    if(end-first>this.gpu.seat.count) {
      this.gpu.geometry.dispose();this.gpu=buffer(2*(end-first));this.batch.geometry=this.gpu.geometry;
    }
    const {geometry,seat,cue,light}=this.gpu;
    let n=0;
    for(let k=first;k<end;k++){
      const note=this.layout[k];
      if(!note)continue;
      const hit=hits[k], {column,lane,gap}=note;
      const delta=hit.globalBeat-beat,age=time-hit.timeSec;
      const path=evaluateLanePoint(delta,lane,theme,time);
      const state=getNoteState(age,delta,theme.noteScrollRate??1);
      const opacity=path.alphaFade*state.releaseFade*(1.-.7*smoothstep(age,.12,.55));
      if(opacity<.006)continue;
      const {x,y,z}=path.position;
      const impact=age<0?0:Math.exp(-age*10)*hit.velocity;
      const height=hit.piece==='kick' ? .087 : hit.piece==='snare' ? .082 : .065;
      // Preserve the actual projected time column even on the alternating
      // row. Size is a fraction of viewport height, capped by the next note.
      const wanted=height*clamp(theme.noteScale??1,.6,1.5)*(.96+.05*hit.velocity+.115*impact);
      const size=Math.min(wanted,Math.max(.024,.167*gap));
      const radius=-z*size/projectionY;
      const tilt=.032*Math.sin(k*3.7+age*(theme.noteRotationSpeed??1.65))-.066*impact;
      const tint=this.palette[column];
      seat.setXYZW(n,x,y,z,radius);
      cue.setXYZW(n,column,age,opacity,tilt);
      light.setXYZW(n,impact,tint.r,tint.g,tint.b);
      n++;
    }
    seat.needsUpdate=cue.needsUpdate=light.needsUpdate=true;
    geometry.instanceCount=n;
  }
  dispose(){
    this.disposed=true;
    this.texture?.dispose();this.material.dispose();
    this.gpu.geometry.dispose();this.group.clear();
    this.last=undefined;this.layout=[];
  }
}
