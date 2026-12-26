import * as THREE from 'three';

const vertexShader = `
varying vec2 p;
uniform float uReach;
void main(){
  p = uv*vec2(6.35,3.7) - vec2(1.85);
  vec3 local = position;
  // Expand the rear edge only. The interpolated coordinates keep the core pinned.
  if (uv.x > .5 && uReach > 1.) {
    p.x = .58 + (p.x-.58)*uReach;
    local.x *= p.x/4.5;
  }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(local,1.);
}`;

// The emitter stays at the beat, and only the wake stretches. Values are in
// note radii. Coordinates run from the leading edge towards the next hit.
const fragmentShader = `
varying vec2 p;
uniform float uPhase, uAlpha, uTriggerGlow, uReach, uRimIntensity;
uniform vec3 uImpactTint;
float sat(float n){return clamp(n,0.,1.);}
float sq(float x){return x*x;}
float paint(float d){
  float w=max(.014,.605*fwidth(d));
  return 1.-smoothstep(-w,w,d);
}
float tongue(vec2 v,float x0,float y0,float tip,float tipY,float size,float curl) {
  float u=(v.x-x0)/(tip-x0);
  float m=clamp(u,0.,1.);
  float y=mix(y0,tipY,m)+m*(1.-m)*curl;
  float edge=abs(v.y-y)-size*pow(1.-m,1.25);
  return max(edge,max(-u,u-1.));
}
float spark(vec2 v,vec2 at,float a,float b,float slope){
  v-=at;
  v.y-=slope*v.x;
  return paint((abs(v.x/a)+abs(v.y/b)-1.)*b);
}
float flame(vec2 v,float t) {
  float f=length(v*vec2(1.01,1.))-.97;
  float h=sin(t), j=cos(t*.85);
  f=min(f,tongue(v,-.23, .25,2.78+.28*h, .84+.19*j,.57,-.18));
  f=min(f,tongue(v,-.28,-.04,3.52+.24*j, .03+.18*h,.67, .06));
  f=min(f,tongue(v, .05,-.42,2.32-.16*h,-.68+.16*j,.48,-.31));
  f=min(f,tongue(v, .00, .64,1.52+.15*j,1.10+.1*h,.32, .20));
  f=min(f,tongue(v,-.15,-.70,1.62+.16*j,-1.12-.10*h,.27,-.27));
  return f;
}
void main() {
  float t=uPhase;
  float hit=uTriggerGlow;
  float r=length(p);
  float a=atan(p.y,p.x+.0001);
  float sx=smoothstep(.15,1.,p.x);
  vec2 v=p;
  v.x+=max(0.,p.x-.58)*(1./uReach-1.);
  v.y+=(.032*sin(v.x*4.7-t)+.028*sin(v.x*8.6-t*1.61))*sx;
  vec3 ink=vec3(.001,.009,.125);
  vec3 lapis=vec3(.004,.034,.63);
  vec3 blue=vec3(.001,.21,1.04);
  vec3 sky=vec3(.002,.565,1.06);
  vec3 ice=vec3(.09,.82,1.10);
  vec3 white=vec3(1.1,1.33,1.46);
  vec3 col=ink;
  float body=0.;
  float halo=exp(-2.85*sq(r-.70))*.40+exp(-1.45*sq(v.y)-.39*sq(v.x-1.))*.22;
  // Classic faceted comet. Interleave streaks of ink with the plasma.
  float edge=flame(v,t);
  float border=length(v)+.014*sin(a*9.-t)-1.;
  float contour=min(border,edge);
  body=paint(contour-.047);
  col=mix(ink,lapis,paint(contour+.001));
  col=mix(col,blue,paint(edge+.046));
  col=mix(col,sky,paint(flame((v+vec2(.025,.012))*vec2(1.06,1.13),t+.52)+.038));
  float l=length(v+vec2(.13,0.));
  float center=l-.445-.065*sin(a*3.+5.7*l-t)-.018*cos(a*6.-t);
  center=min(center,tongue(v,-.19,.14,1.99+.26*sin(t), .36+.11*cos(t),.305,-.3));
  center=min(center,tongue(v,-.07,-.20,1.85+.32*cos(t),-.46+.09*sin(t),.275,-.03));
  center=min(center,tongue(v,.00,-.02,2.82+.3*sin(t),-.01+.12*cos(t),.20,.16));
  col=mix(col,ice,paint(center-.069));
  col=mix(col,white,paint(center+.078));
  float lip=abs(l-.639-.119*sin(a*2.+l*6.-t))-.048;
  col=mix(col,lapis,paint(max(lip,p.x-.21-.14*sin(a+t))));
  float backwash=max(abs(r-.58-.12*sin(a*3.+r*7.1-t))-.069,max(-.13-p.x,p.y-.45));
  col=mix(col,blue,paint(backwash));
  float flare=cos(2.*a+7.1*l-t*.91);
  float strand=abs(l-.671-.099*flare)-.061;
  col=mix(col,blue,paint(max(max(strand,flare*.12),p.x-.37)));
  col=mix(col,ice,paint(max(abs(l-.61-.14*flare)-.033,p.x-.31)));
  col=mix(col,white,paint(max(abs(l-.635+.148*flare)-.041,max(p.x-.53,p.y+.11))));
  col=mix(col,sky,paint(max(abs(l-.46+.13*flare)-.049,max(p.x+.02,-p.y-.12))));
  float flume=tongue(v,.56,.53,1.76+.15*sin(t),.68,.104,-.57);
  flume=min(flume,tongue(v,.41,-.59,1.34,-.79,.093,.12));
  col=mix(col,blue,paint(flume));
  // Crescent on the leading surface, a small negative-space cut in the core
  float sweep=length((p+vec2(.04,.0))*vec2(1.,1.01));
  col=mix(col,ice,paint(max(abs(sweep-.884)-.028,p.x+.21+.21*p.y)));

  col=mix(col,white,paint(max(abs(r-.805)-.04,p.x+.53-.33*p.y)));
  float dust=spark(v,vec2(1.82+.2*cos(t),-.94+.11*sin(t)),.31,.061,-.19)
            +spark(v,vec2(2.35+.25*sin(t),.39+.15*cos(t)),.23,.055,.15)
            +spark(v,vec2(1.21+.14*sin(t),1.15),.16,.04,.16)
            +spark(v,vec2(3.73+.18*sin(t),.17*cos(t)),.17,.055,.0);
  col=mix(col,sky,sat(dust)); body=max(body,sat(dust));
  // HDR values feed the scene's shared bloom once.
  body=sat(body);
  col=mix(col,uImpactTint*1.12,hit*.16);
  halo=sat(halo*(.53+hit*.50)*(uRimIntensity/1.15));
  halo*=1.-smoothstep(1.36,1.84,max(abs(p.y),-p.x));
  halo*=1.-smoothstep(3.81,4.48,v.x);
  float alpha=body+(1.-body)*halo;
  if(alpha<.007)discard;
  vec3 rgb=(col*body+blue*halo*(1.-body))/alpha;
  rgb*=1.-.24*smoothstep(.1,1.,-p.y);
  rgb+=vec3(.022,.095,.18)*exp(-9.*sq(r-.65))*body*(uRimIntensity/1.15);
  gl_FragColor=vec4(rgb*(1.+.22*hit),alpha*uAlpha);
}`;

/** A single shared quad, offset so that the emitting core stays on its score event. */
export class HadokenNote {
  readonly geometry: THREE.PlaneGeometry;

  constructor(radius: number) {
    this.geometry = new THREE.PlaneGeometry(radius * 6.35, radius * 3.7);
    this.geometry.translate(radius * 1.325, 0, 0);
  }

  material(uniforms: THREE.ShaderMaterial['uniforms']) {
    return new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uAlpha: uniforms.uAlpha,
        uTriggerGlow: uniforms.uTriggerGlow,
        uRimIntensity: uniforms.uRimIntensity,
        uImpactTint: uniforms.uImpactTint,
        uReach: { value: 1 },
        uPhase: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
    });
  }

  pose(
    mesh: THREE.Mesh,
    seconds: number,
    seed: number,
    hit: number,
    tangent: THREE.Vector3,
    nextGap: number,
    trailLength: number
  ) {
    // Project the 3D tangent into the camera plane. The tips always follow
    // the staff, even where the lane bends towards the viewer.
    const { x, y, z } = mesh.position;
    const dx = tangent.x - tangent.z * x / z;
    const dy = tangent.y - tangent.z * y / z;
    mesh.rotation.set(0, 0, Math.atan2(dy, dx));
    const u = (mesh.material as THREE.ShaderMaterial).uniforms;
    u.uPhase.value = seed + seconds * 11;
    const reach = Math.max(0.315, nextGap * 1.69 - 0.19);
    u.uReach.value = Math.min(reach, 0.15 + trailLength) * (1 + 0.06 * hit);
  }

  dispose() {
    this.geometry.dispose();
  }
}
