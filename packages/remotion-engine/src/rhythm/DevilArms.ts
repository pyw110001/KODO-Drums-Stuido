import * as THREE from 'three';
import { beatWindow } from '../utils/hitWindow.js';
import type { RhythmThemeConfig, TimedDrumHit } from '@kodo/shared';
import { evaluateLanePoint, getBeatSpacing } from './RhythmPathMapping.js';
import { isChibiHihatPiece } from './ChibiHihatLayer.js';

// Atlas order. The last two numbers describe nominal width (at 1080p) and
// normalized tip height. The tip, not the center of the icon, keeps time.
export const devilArms = ['Rebellion','Beowulf','Cerberus','Agni & Rudra','Ebony & Ivory','Nevan','Yamato','Force Edge','Summoned Swords'];
const boxes=[
 [0,58,553,281,221,.49], [588,25,1060,308,165,.57],[1107,24,1661,315,171,.50],
 [10,333,555,611,189,.49],[592,332,1044,629,151,.4],[1091,336,1672,602,195,.50],
 [2,697,549,851,228,.54],[557,647,1097,907,200,.50],[1111,605,1654,940,163,.5]]

export function weaponFor(hit:TimedDrumHit, gap:number, hr:boolean):number {
  const {piece,measure:m,beat:b,timeSec:t}=hit;
  if(piece==='snare') return (hr && t>=154 && t<166) || gap<.36 ? 8 : (m%4===0 || b>3.6 ? 7 : 6);
  if(piece.startsWith('tom')) return 2;
  if(hr && ((t>=13.35 && t<26.15)||(t>=38.95 && t<51.75)) && b<1.36) return 5;
  if(gap<.34) return (m%2===0 || b>=3) ? 4 : 2;
  if(hr && t>=64.5 && t<74) return 3;
  if(b<1.18) return m%2===0 ? 0 : 1;
  if(hr && t>140 && b>=3.3) return 4;
  return [0,1,3,2,0,5][(m+Math.floor(b))%6];
}

const itemFS=`
uniform sampler2D atlas;
uniform vec2 wh;
uniform vec4 bb;
uniform vec2 center;
uniform vec2 dir;
uniform float pin;
uniform float strength;
uniform float op;
uniform float cool;
uniform int weapon;
uniform float trail;
uniform float wake;
uniform vec3 impact;
uniform float phase;
varying vec2 v;
float sq(float x){return x*x;}
float rnd(float n){return fract(sin(n*137.68+8.)*14736.41);}
float aOf(vec2 t){return texture2D(atlas,clamp(t,bb.xy,bb.zw)).a;}
void main(){
 vec2 q=(v*2.-1.)*wh*vec2(1.94,2.3);
 vec2 p=vec2(dot(q,dir),dot(q,vec2(-dir.y,dir.x)));
 vec2 st=p/wh+vec2(0,pin);
 vec2 at=mix(bb.xy,bb.zw,st);
 float mask=step(0.,st.x)*step(st.x,1.)*step(0.,st.y)*step(st.y,1.);
 vec4 tex=texture2D(atlas,clamp(at,bb.xy,bb.zw)); tex.a*=mask;
 vec3 edge=mix(vec3(1.,.042,.004),vec3(.015,.305,1.),cool);
 vec3 ice=mix(impact,vec3(.12,.88,1.),cool);
 float s=p.x/wh.x;
 float fade=smoothstep(.04,.69,s)*(1.-smoothstep(.87,max(.89,.87+trail),s));
 float y=p.y-2.6*sin(s*3.);
 // Leave a dark gap around closely spaced double kicks and snare rolls.
 float room=smoothstep(44.,123.,wh.x);
 float tail=fade*(1.45*exp(-abs(y)/2.4)+.77*exp(-abs(y)*.105)+.14*exp(-abs(y)*.038));
 tail+=.65*fade*exp(-abs(y-7.+6.*sin(s*4.))*.63);
 tail+=.34*fade*exp(-abs(y+12.-5.*cos(s*3.5))*.45);
 vec3 fx=(edge*tail+ice*.65*fade*exp(-abs(y)*.79))*mix(.28,1.,room);
 float rim=0.;
 vec2 samplePx=(bb.zw-bb.xy)/wh;
 for(int n=0;n<16;n++){
  float t=float(n)*2.39996;
  vec2 radial=vec2(cos(t),sin(t));
  rim=max(rim,aOf(at+samplePx*radial*1.75));
 }
 rim*=mask;
 float energy=exp(-sq((s-.42)*2.65)-sq(p.y/wh.y*1.58));
 fx+=(edge*(.20*energy+.64*rim)+ice*(.24*rim))*mix(.67,1.,room);
 fx*=mix(1.,wake,smoothstep(.75,1.0,s));
 float d=length(p);
 vec3 sparks=vec3(0.);
 if(strength>.005){
  float az=atan(p.y,p.x);
  float star=exp(-d*.045)*pow(abs(cos(az*2.-.55)),48.)*1.7;
  float streak=exp(-abs(p.y-.19*p.x+.0009*sq(p.x))*.73-abs(p.x)*.019);
  float pulse=exp(-d*.032);
  float arc=abs(p.x-.57*p.y-.0035*sq(p.y));
  float slash=exp(-.45*arc)*smoothstep(-45.,-6.,p.y)*(1.-smoothstep(9.,94.,p.y));
  sparks+=edge*(2.25*pulse+.47*exp(-d*.012)+star)+ice*(1.17*star+streak+slash)+vec3(1,.92,.8)*(2.75*exp(-d*.12)+.75*streak+.37*slash);
  for(int i=0;i<47;i++){
   float k=float(i);
   float angle=6.28*rnd(k)+.7;
   vec2 axis=vec2(cos(angle),sin(angle));
   float dist=(16.+100.*rnd(k+58.))*(.64+phase*.78);
   vec2 local=vec2(dot(axis,p)-dist,dot(vec2(-axis.y,axis.x),p));
   float flame=exp(-abs(local.y)*1.38-abs(local.x)/(1.2+6.*rnd(k+77.)));
   sparks+=(edge*2.7+ice*1.45+.51)*flame*(1.24-.66*dist/132.);
  }
 }
 if(strength>.005 && cool>.5){
    float fall=1.-smoothstep(30.,152.,d);
    float cut=abs(p.x+.98*p.y-.0034*sq(p.y));
    if(weapon==8){
      // A short, three-pronged thrust.
      for(int i=-1;i<=1;i++){
        float j=float(i);
        float ray=abs(p.y+j*(10.-.16*p.x));
        sparks+=fall*(ice+.57)*(exp(-ray*1.3)+.23*exp(-ray*.34));
      }
    }else{
      sparks+=fall*(ice+vec3(.66,.76,1.))*(exp(-.8*cut)+.29*exp(-.105*cut));
      if(weapon==7)sparks+=fall*ice*.63*exp(-abs(p.x-.27*p.y+9.)*.31);
    }
    sparks*=1.-.89*smoothstep(19.,56.,p.y)*smoothstep(-16.,37.,p.x);
 }else if(strength>.005){
    float fall=1.-smoothstep(18.,101.,d);
    if(weapon==1){
      float hoop=length(vec2(p.x+.36*p.y,p.y*.75))-phase*30.;
      float lit=1.1*exp(-abs(hoop-36.)*.72)+.46*exp(-abs(hoop-42.)*.83);
      sparks+=lit*(vec3(1.,.62,.18)+edge)*(1.-.76*smoothstep(-2.,27.,p.x));
    }else if(weapon==3){
      // Two crossing slashes follow the blades' enamel colours.
      float a=abs(p.x+.92*p.y+.0025*sq(p.y));
      float b=abs(p.x-.84*p.y-.0025*sq(p.y));
      sparks+=fall*(vec3(2.5,.9,.12)*(exp(-.94*a)+.28*exp(-.15*a))+
        vec3(.14,1.24,1.61)*(exp(-.92*b)+.25*exp(-.18*b)));
    }else if(weapon==4){
      float ray=abs(abs(p.y)-.19*wh.y);
      sparks+=vec3(2.2,1.67,.74)*exp(-ray*.68)*fall*(1.-smoothstep(6.,23.,p.x));
    }else if(weapon==2){
      float crystal=pow(abs(cos(atan(p.y,p.x)*3.+.95)),25.);
      sparks+=vec3(.44,1.22,2.)*crystal*fall;
    }else if(weapon==5){
      float wave=abs(p.y-13.*sin(.21*p.x-phase*6.)*sin(.072*p.x));
      sparks+=vec3(1.35,.34,1.76)*fall*(exp(-wave)+.21*exp(-wave*.16));
    }else{
      sparks+=fall*vec3(1.8,.66,.14)*exp(-.9*abs(p.x+.72*p.y-.004*sq(p.y)));
    }
 }
 vec3 body=tex.rgb*1.11;
 float compact=mix(1.-smoothstep(12.,52.,d),1.,room);
 vec3 outCol=body*tex.a+(1.-tex.a)*fx+sparks*strength*.68*compact;
 float alpha=clamp(tex.a+.44*rim+.085*energy,0.,1.);
 if(alpha+dot(outCol,vec3(1.))<.001)discard;
 float border=1.-smoothstep(.78,1.,max(abs(v.x-.5),abs(v.y-.5))*2.);
 gl_FragColor=vec4(op*outCol,alpha*op)*border;
}`;
const vertexShader=`varying vec2 v;uniform vec2 wh;uniform vec2 center;
 void main(){v=uv; gl_Position=vec4(position.xy*wh*vec2(1.94,2.3)/vec2(960.,540.)+center,0.,1.);}`;

export class DevilArms {
  readonly group=new THREE.Group();
  private texture?:THREE.Texture;
  private geometry=new THREE.PlaneGeometry(2,2);
  private pool:THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>[]=[];
  private cues:{hit:TimedDrumHit,gap:number}[]=[];
  private source?:TimedDrumHit[];
  private loading?: Promise<void>;
  private ended=false;
  preload(url:string){
    return this.loading??=new THREE.TextureLoader().loadAsync(url).then(texture=>{
      if(this.ended){texture.dispose();return;}
      texture.colorSpace=THREE.SRGBColorSpace;
      texture.anisotropy=4;
      this.texture=texture;
    }).catch(err=>{this.loading=undefined;throw err;});
  }
  private allocate(){
    const mat=new THREE.ShaderMaterial({
      uniforms:{atlas:{value:this.texture},wh:{value:new THREE.Vector2()},center:{value:new THREE.Vector2()},
        dir:{value:new THREE.Vector2()},bb:{value:new THREE.Vector4()},strength:{value:0},cool:{value:0},weapon:{value:0},
        op:{value:1},pin:{value:.5},trail:{value:.6},wake:{value:1},impact:{value:new THREE.Color()},phase:{value:0}},
      vertexShader,fragmentShader:itemFS,depthTest:false,depthWrite:false,transparent:true,
      blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
    });
    const mesh=new THREE.Mesh(this.geometry,mat);
    mesh.frustumCulled=false;
    this.group.add(mesh);
    this.pool.push(mesh);
    return mesh;
  }
  update(hits:TimedDrumHit[],beat:number,t:number,theme:RhythmThemeConfig,camera:THREE.Camera,hr:boolean){
    if(hits!==this.source){
      this.source=hits;
      const next=[Infinity,Infinity];
      this.cues=[];
      for(let i=hits.length-1;i>=0;i--){
        const hit=hits[i];
        if(isChibiHihatPiece(hit.piece))continue;
        const lane=Number(hit.piece==='snare');
        this.cues.push({hit,gap:next[lane]-hit.globalBeat});
        next[lane]=hit.globalBeat;
      }
      this.cues.reverse();
    }
    let n=0;
    const spacing=getBeatSpacing(theme);
    const range = beatWindow(this.cues, beat - 3.1 / spacing, beat + 8.6 / spacing);
    for(let i=range.first; i<range.end; i++){
      const {hit,gap}=this.cues[i];
      const db=hit.globalBeat-beat;
      if(db*spacing>8.6)break;
      if(db*spacing< -3.1 || !this.texture)continue;
      const id=weaponFor(hit,gap,hr), cool=id>=6,slot=cool?5.56:1.69;
      const sample=evaluateLanePoint(db,slot,theme,t);
      if(sample.alphaFade<.005)continue;
      const a=sample.position.project(camera);
      const b=evaluateLanePoint(db+.025,slot,theme,t).position.project(camera);
      const [l,top,r,bot,width,pin]=boxes[id];
      const age=t-hit.timeSec;
      const strength=age<-.018?0:Math.exp(-Math.max(0,age)*13.7)*hit.velocity;
      const maxW=Math.max(34,193*spacing*gap);
      const w=Math.min(width*theme.noteScale*(1+db*.026)*(1+.12*strength),maxW*.87);
      const mesh=this.pool[n]??this.allocate();
      mesh.name=devilArms[id];
      mesh.visible=true;mesh.renderOrder=strength>.15?14:10;
      const u=mesh.material.uniforms;
      u.wh.value.set(w,w*(bot-top)/(r-l));
      u.bb.value.set(l/1672,1-bot/941,r/1672,1-top/941);
      u.center.value.set(a.x,a.y);
      u.dir.value.set((b.x-a.x)*1920,(b.y-a.y)*1080).normalize();
      u.pin.value=pin;u.cool.value=+cool;u.weapon.value=id;
      u.op.value=sample.alphaFade*(1-THREE.MathUtils.smoothstep(age,.065,.51));
      u.trail.value=Math.min(theme.trailLength,maxW/w-.9);
      u.wake.value=theme.trailOpacity*1.48;
      u.strength.value=strength*(theme.arcGain??1);
      u.phase.value=THREE.MathUtils.clamp(age*5,0,1);
      u.impact.value.set(theme.hitColor??'#FF9534');
      n++;
    }
    for(;n<this.pool.length;n++)this.pool[n].visible=false;
  }
  dispose(){
    this.ended=true;this.texture?.dispose();this.geometry.dispose();
    this.pool.forEach(m=>m.material.dispose());this.group.clear();
  }
}
