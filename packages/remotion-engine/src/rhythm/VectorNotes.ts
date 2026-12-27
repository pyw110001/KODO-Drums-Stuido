import * as THREE from 'three';
import type { RhythmThemeConfig } from '@kodo/shared';

// Cut the wing panels, thruster shrouds and inset sensor as separate solids.
// Material IDs live on vertices so every projectile takes a single mesh draw.
function vectorShell(light: boolean) {
  type XY = [number, number];
  type XYZ = [number, number, number];
  const pos:number[] = [], finish:number[] = [], idx:number[] = [];
  const ink=0, graphite=1, plate=2, ivory=3, diode=4, crystal=5;
  function face(surface:number, ...vertices:XYZ[]) {
    const start=finish.length;
    vertices.forEach(p=>{pos.push(...p); finish.push(surface);});
    idx.push(start,start+1,start+2);
    if(vertices.length===4) idx.push(start,start+2,start+3);
  }
  function solid(points:XY[], z:number, inset:number, top:number, wall=ink, bevel=plate) {
    if(THREE.ShapeUtils.isClockWise(points.map(([x,y])=>new THREE.Vector2(x,y)))) points.reverse();
    const cx=points.reduce((s,p)=>s+p[0],0)/points.length;
    const cy=points.reduce((s,p)=>s+p[1],0)/points.length;
    const peak:XYZ=[cx,cy,z+.025];
    const base:XYZ=[cx,cy,z-.105];
    const ring=(scale:number, depth:number):XYZ[] => points.map(([x,y])=>[
      cx+(x-cx)*scale,cy+(y-cy)*scale,depth,
    ]);
    const a=ring(1,z-.105), b=ring(1,z-.052), c=ring(inset,z);
    for(let i=0;i<points.length;i++) {
      const j=(i+1)%points.length;
      face(wall,a[j],a[i],base);
      face(wall,a[i],a[j],b[j],b[i]);
      face(bevel,b[i],b[j],c[j],c[i]);
      face(top,c[i],c[j],peak);
    }
  }
  for(const s of [-1,1]) {
    // Paired swept stabilizers lock into the central barrel.
    const wing = light ? .86 : .72;
    solid([[-.76,.1*s],[.94,s*wing],[.67,.31*s],[.16,.07*s]],.015,.83,graphite);
    solid([[-.69,.18*s],[.86,s*(wing-.02)],[.63,.44*s],[.05,.23*s]],.085,.79,ivory,graphite,plate);
    solid([[-.28,.27*s],[.81,s*(wing-.045)],[.59,s*(wing-.055)]],.145,.91,diode,graphite,diode);
    if(light) solid([[.02,.24*s],[.82,.45*s],[1,.25*s],[.38,.13*s]],.055,.76,diode,ink,graphite);
  }
  solid([[-1.18,0],[-.19,.4],[.32,.33],[.81,0],[.32,-.33],[-.19,-.4]],.12,.87,graphite,ink,plate);
  solid([[-1.06,0],[-.31,.23],[-.45,0],[-.31,-.23]],.185,.8,ivory,graphite,plate);
  solid([[.08,0],[.67,.18],[.86,0],[.67,-.18]],.165,.71,diode,plate,ink);
  const n=light ? 4 : 8;
  function lens(radius:number):XY[] {
    return Array.from({length:n},(_,i)=>[
      radius*1.22*Math.cos(i*2*Math.PI/n),radius*Math.sin(i*2*Math.PI/n)
    ]);
  }
  solid(lens(.44),.206,.84,ink,graphite,ivory);
  solid(lens(.335),.263,.74,diode,ink,diode);
  solid(lens(.215),.305,.67,crystal,diode,diode);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('finish',new THREE.Float32BufferAttribute(finish,1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.name=light ? 'Vector_SplitWing' : 'Vector_RadialCore';
  return geo;
}

const shellVert=/* glsl */ `
  attribute float finish;
  varying float vFinish;
  varying vec3 vNormal, vView, vPosition;
  void main(){
    vPosition=position;
    vNormal=normalMatrix*normal;
    vFinish=finish;
    vec4 p=modelViewMatrix*vec4(position,1.);
    vView=-p.xyz;
    gl_Position=projectionMatrix*p;
  }
`;
const shellFrag=/* glsl */ `
  varying float vFinish;
  varying vec3 vNormal, vView, vPosition;
  uniform float uAlpha, uHit, uRim, uApproach;
  uniform vec3 uEdge;
  void main(){
    vec3 n=normalize(vNormal);
    vec3 l=normalize(vec3(-.32,.94,.52));
    float key=smoothstep(-.18,.85,dot(n,l));
    float highlight=pow(max(0.,dot(n,normalize(l+normalize(vView)))),42.);
    float pulse=uHit*uHit;
    vec3 silver=vec3(.69,.83,.91);
    vec3 metal=silver*(.37+.75*key+highlight)+uEdge*(.12+.45*pulse);
    vec3 rgb=vec3(.003,.009,.017);
    if(vFinish>4.5) {
      float radial=length(vPosition.xy*vec2(.82,1.));
      rgb=mix(vec3(1.65),uEdge,.76*smoothstep(.03,.16,radial))+pulse*.48;
    } else if(vFinish>3.5) {
      float rim=.42+.58*key+.46*highlight;
      rgb=uEdge*(.4+.21*uRim+.25*uApproach+.89*pulse)*rim;
    }
    else if(vFinish>2.5) rgb=metal;
    else if(vFinish>1.5) rgb=metal*(.2+.33*key);
    else if(vFinish>.5) rgb=metal*(.038+.06*key)+uEdge*.036;
    gl_FragColor=vec4(rgb,uAlpha);
  }
`;

// A single additive pass carries the tapered exhaust and a split targeting ring.
const wakeFrag=/* glsl */ `
  varying vec2 p;
  uniform vec3 uEdge;
  uniform float uAlpha, uHit, uPulse, uTrail, uLength, uPhase;
  float line(float d,float w) {
    float aa=max(.007,fwidth(d)*.6);
    return 1.-smoothstep(w-aa,w+aa,abs(d));
  }
  void main() {
    float r=length(p), launch=smoothstep(.28,.85,p.x);
    float f=clamp((p.x-.56)/max(.01,uLength),0.,1.);
    float falloff=1.-smoothstep(0.,1.,f);
    float tube=(line(p.y,.057)+.45*exp(-abs(p.y)*9.))*falloff;
    float rails=line(abs(p.y)-.27*(1.-f),.018)*(.8+.2*sin(18.*f+uPhase));
    float trail=(tube+rails)*falloff*uTrail*launch;
    float hit=uPulse*uHit*uHit;
    float radius=1.03+.61*(1.-uHit);
    float sector=step(.22,abs(sin(2.*atan(p.y,p.x)+uPhase*.4)));
    float arc=sector*line(r-radius,.027);
    float flare=exp(-abs(p.y)*28.)*max(0.,1.-abs(p.x)/2.25);
    float glow=exp(-max(0.,r-.36)*3.7)*(1.-smoothstep(1.16,1.85,r));
    float light=trail+glow*.46+hit*(1.85*arc+2.4*flare+1.22*glow);
    if(light<.00002)discard;
    gl_FragColor=vec4(uEdge*1.43+vec3(.42)*hit,min(1.,light)*uAlpha);
  }
`;

export class VectorNotes {
  private kick=vectorShell(false);
  private snare=vectorShell(true);
  private wake=new THREE.PlaneGeometry(8,3.8).translate(1.7,0,0);

  materials(u:THREE.ShaderMaterial['uniforms']) {
    const uniforms={
      uAlpha:u.uAlpha, uRim:u.uRimIntensity, uHit:u.uTriggerGlow, uApproach:u.uApproachT,
      uEdge:{value:new THREE.Color()}, uPulse:{value:0}, uPhase:{value:0},
      uLength:{value:0}, uTrail:{value:0},
    };
    const blade=new THREE.ShaderMaterial({
      uniforms,vertexShader:shellVert,fragmentShader:shellFrag,transparent:true,
    });
    const trail=new THREE.ShaderMaterial({
      uniforms,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
      vertexShader:`varying vec2 p;void main(){
        p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,fragmentShader:wakeFrag,
    });
    return {blade,trail};
  }

  pose(mesh:THREE.Mesh, wake:THREE.Mesh, cool:boolean, age:number, seed:number,
       slope:number, beatWidth:number, nearestGap:number, nextGap:number,
       scale:number, theme:RhythmThemeConfig) {
    const u=(mesh.material as THREE.ShaderMaterial).uniforms;
    const phase=seed+age*(theme.noteRotationSpeed??1.65)*2.75;
    const radius=Math.min(.158*scale,Math.max(.055,.42*nearestGap*beatWidth));
    const angle=Math.atan(slope);
    mesh.geometry=cool ? this.snare : this.kick;
    mesh.scale.setScalar(radius);
    mesh.rotation.set(.34*Math.sin(phase),.15*Math.cos(phase*.73),angle);
    wake.geometry=this.wake;
    wake.position.copy(mesh.position);
    wake.scale.setScalar(radius);
    wake.rotation.set(0,0,angle);
    wake.visible=true;
    u.uEdge.value.setHex(cool ? 0x31ffd4 : 0xff5446);
    u.uPulse.value=theme.pulseIntensity;
    u.uPhase.value=phase;
    u.uLength.value=THREE.MathUtils.clamp(Math.min(nextGap*.74,theme.trailLength)*beatWidth/radius-.56,0,5);
    u.uTrail.value=u.uLength.value>.1 ? theme.trailOpacity : 0;
  }

  dispose() { this.kick.dispose(); this.snare.dispose(); this.wake.dispose(); }
}
