import * as THREE from 'three';
import type { RhythmThemeConfig } from '@kodo/shared';

// Each quarter is a solid tapered blade joined to a chamfered, open hub.
// Material zones run across the bevels. The flat normals keep the facets crisp
// as they rotate under a fixed key light, independent of the scene's lights.
function forgedSteel() {
  type XYZ = [number, number, number];
  const pos: number[] = [], zones: number[] = [], indices: number[] = [];
  const ink = 0, iron = 1, steel = 2, silver = 3, enamel = 4;
  const root = .28;
  const edge = [-1, -.87, -.62, -.5, -.26, -.025, .055, .3, .52, .68, .9, 1];
  const profile = [.012, .023, .067, .074, .082, .09, .09, .071, .06, .05, .026, .012];
  const finish = [ink, silver, steel, steel, steel, silver, iron, iron, iron, enamel, ink];

  for (let blade = 0; blade < 4; blade++) {
    const c = [1, 0, -1, 0][blade], s = [0, 1, 0, -1][blade];
    function quad(a: XYZ, b: XYZ, d: XYZ, e: XYZ, zone: number, reverse = false) {
      const i = zones.length;
      for (const [x, y, z] of [a,b,d,e]) {
        pos.push(c*x-s*y, s*x+c*y, z);
        zones.push(zone);
      }
      if (reverse) indices.push(i,i+2,i+1, i+1,i+2,i+3);
      else indices.push(i,i+1,i+2, i+1,i+3,i+2);
    }
    // Sections: distance to center, tangential offset, half width, thickness scale.
    const cuts = [
      [root,0,root,1], [.35,.004,.225,.95], [.46,.022,.185,.87],
      [.63,.056,.134,.72], [.8,.093,.082,.48], [.992,.135,.001,.032],
    ];
    function point(k: number, j: number, side: number): XYZ {
      const [x, mid, w, thickness] = cuts[k];
      return [x, mid+w*edge[j], side*thickness*profile[j]];
    }
    function hub(j: number, r: number, z: number): XYZ {
      const a = Math.atan(edge[j]);
      return [Math.cos(a)*r, Math.sin(a)*r, z];
    }
    const last = edge.length-1;
    for (let j = 0; j < last; j++) {
      // Inner cylinder of the through-hole. There is no textured disc.
      quad(hub(j,.148,-.062),hub(j,.148,.062),hub(j+1,.148,-.062),hub(j+1,.148,.062),ink);
      for (const side of [1,-1]) {
        const rings = (i:number) => [
          hub(i,.148,side*.062), hub(i,.171,side*.089),
          hub(i,.218,side*.089), hub(i,.246,side*.06), point(0,i,side),
        ];
        const a = rings(j), b = rings(j+1);
        for (let k=0;k<a.length-1;k++) {
          quad(a[k],a[k+1],b[k],b[k+1],[silver,enamel,ink,iron][k],side<0);
        }
        for (let k=0;k<cuts.length-1;k++) {
          quad(point(k,j,side),point(k+1,j,side),point(k,j+1,side),point(k+1,j+1,side),finish[j],side<0);
        }
      }
      const end = cuts.length-1;
      quad(point(end,j,1),point(end,j,-1),point(end,j+1,1),point(end,j+1,-1),ink);
    }
    for (let k=0;k<cuts.length-1;k++) {
      for (const j of [0,last]) {
        quad(point(k,j,-1),point(k+1,j,-1),point(k,j,1),point(k+1,j,1),ink,j===last);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.name = 'Konoha_FourBlade';
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('zone', new THREE.Float32BufferAttribute(zones,1));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

const bladeVert = /* glsl */ `
  attribute float zone;
  varying float vZone;
  varying vec3 vN, vPos;
  void main() {
    vN=normalMatrix*normal;
    vZone=zone;
    vec4 p=modelViewMatrix*vec4(position,1.);
    vPos=p.xyz;
    gl_Position=projectionMatrix*p;
  }
`;

const bladeFrag = /* glsl */ `
  uniform float uAlpha, uHit, uApproach, uRim;
  uniform vec3 uEdge;
  varying float vZone;
  varying vec3 vN, vPos;
  void main() {
    vec3 n=normalize(vN);
    vec3 v=normalize(-vPos);
    vec3 light=normalize(vec3(-.72,.76,.45));
    float diffuse=smoothstep(-.05,.78,dot(n,light));
    float glint=pow(max(0.,dot(n,normalize(light+v))),36.);
    float hit=uHit*uHit;
    vec3 dark=vec3(.006,.009,.018);
    vec3 mid=vec3(.055,.079,.132);
    vec3 silver=vec3(.69,.84,.99);
    vec3 rgb=dark*.38;
    if (vZone>3.5) {
      rgb=uEdge*(.88+.32*uRim+.26*uApproach+1.62*hit)+vec3(.11)*glint;
    } else if (vZone>2.5) {
      rgb=silver*(.65+.52*diffuse+glint)+uEdge*(.2+.55*hit);
    } else if (vZone>1.5) {
      rgb=mix(mid,silver,.12+.32*diffuse+.47*glint)+uEdge*(.055+.18*hit);
    } else if (vZone>.5) {
      rgb=mix(dark,mid,.32+.41*diffuse)+uEdge*(.009+.07*hit)+silver*.22*glint;
    }
    gl_FragColor=vec4(rgb,uAlpha);
  }
`;

// A transparent second draw behind the solid. Both its tip streaks and the
// short ink strokes at contact are analytic, so a seek does not leave a ghost.
const wakeFrag = /* glsl */ `
  uniform vec3 uEdge;
  uniform float uAlpha, uSpin, uDir, uHit, uLength, uTrail, uPulse;
  varying vec2 p;
  float stroke(float d,float width) {
    float a=max(.012,fwidth(d)*.58);
    return 1.-smoothstep(width-a,width+a,abs(d));
  }
  void main() {
    float r=length(p);
    if(r<.22) discard;
    float angle=atan(p.y,p.x);
    float behind=fract((uSpin+.135-angle)*uDir*.63661977+.02);
    float shaving=stroke(r-.989+.085*behind,.021)*smoothstep(0.,.022,behind)*(1.-smoothstep(.02,.4,behind));
    float trail=0.;
    if (uLength>.1) {
      float x=clamp((p.x-.18)/uLength,0.,1.);
      float w=1.-x;
      float d=p.y-.052*sin(8.*x+uSpin)*x;
      float a=stroke(d-.39*w,.026*w)+stroke(d+.58*w,.018*w);
      float b=stroke(d+.035*w,.052*w);
      trail=(a+.7*b+.14*exp(-abs(d)*5.))*w*smoothstep(.18,.76,p.x);
    }
    float hit=uHit*uHit*uPulse;
    vec2 ray=vec2(.849*p.x+.528*p.y,-.528*p.x+.849*p.y);
    float crosscut=stroke(min(abs(ray.x),abs(ray.y)),.064*max(0.,1.-r/1.68))*(1.-smoothstep(.75,1.68,r));
    float flash=hit*(1.55*crosscut+.58*exp(-max(0.,r-.37)*2.)*(1.-smoothstep(.82,1.64,r)));
    float light=uTrail*(.85*shaving+1.18*trail)+flash;
    if(light<.0001) discard;
    vec3 color=uEdge+mix(vec3(.08,.045,.02),vec3(.78),clamp(flash,0.,1.));
    gl_FragColor=vec4(color*1.4,min(1.,light)*uAlpha);
  }
`;

export class ShurikenNotes {
  readonly steel = forgedSteel();
  readonly wake = new THREE.PlaneGeometry(7.5,3.5).translate(2,0,0);

  materials(u: THREE.ShaderMaterial['uniforms']) {
    const uniforms = {
      uAlpha:u.uAlpha, uHit:u.uTriggerGlow, uApproach:u.uApproachT, uRim:u.uRimIntensity,
      uEdge:{value:new THREE.Color()}, uSpin:{value:0}, uDir:{value:1}, uLength:{value:1},
      uTrail:{value:1}, uPulse:{value:1},
    };
    const blade = new THREE.ShaderMaterial({
      uniforms, vertexShader:bladeVert, fragmentShader:bladeFrag, transparent:true,
    });
    const trail = new THREE.ShaderMaterial({
      uniforms, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
      vertexShader:`varying vec2 p; void main(){
        p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader:wakeFrag,
    });
    return {blade,trail};
  }

  pose(mesh: THREE.Mesh, wake: THREE.Mesh, cool: boolean, age: number, seed: number,
       slope: number, beatWidth: number, nearestGap: number, nextGap: number,
       scale: number, theme: RhythmThemeConfig) {
    const u=(mesh.material as THREE.ShaderMaterial).uniforms;
    const dir=cool ? -1 : 1;
    const speed=theme.noteRotationSpeed ?? 1.65;
    // Constrain dense same-lane rolls without changing the anchor or note timing.
    const radius=Math.min(.169*scale,Math.max(.063,nearestGap*beatWidth*.46));
    const spin=seed+dir*age*speed*3.35;
    mesh.geometry=this.steel;
    mesh.scale.setScalar(radius);
    mesh.rotation.set(.18*Math.sin(spin*.57)+.07,.21*Math.cos(spin*.43),spin);

    wake.geometry=this.wake;
    wake.position.copy(mesh.position);
    wake.scale.setScalar(radius);
    wake.rotation.set(0,0,Math.atan(slope));
    wake.visible=true;
    u.uEdge.value.setHex(cool ? 0x20baff : 0xff4c0d);
    u.uSpin.value=spin-wake.rotation.z;
    u.uDir.value=dir;
    u.uPulse.value=theme.pulseIntensity;
    u.uLength.value=Math.min(5.4,Math.max(0,Math.min(theme.trailLength,nextGap*.74)*beatWidth/radius-.18));
    u.uTrail.value=theme.trailLength>0 ? theme.trailOpacity : 0;
  }

  dispose() { this.steel.dispose(); this.wake.dispose(); }
}
