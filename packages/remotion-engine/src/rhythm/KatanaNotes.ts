import * as THREE from 'three';
import type { RhythmThemeConfig } from '@kodo/shared';

// Camber, bevels, spine, open tsuba and braided grip share one indexed
// draw per hit. Local origin (0,0,0) is the kissaki, never the guard.
function bladeGeometry(jin:boolean) {
  const pos:number[] = [], colors:number[] = [], kind:number[] = [], indices:number[] = [];
  const ink=0x160f15, edge=jin?0x65d9ff:0xff321b, handle=jin?0x263e73:0xc32816;
  const brass=jin?0xfbc05c:0xb79668;
  function v(x:number,y:number,z:number,c:number,k=0){
    const rgb=new THREE.Color(c);
    pos.push(x,y,z);colors.push(rgb.r,rgb.g,rgb.b);kind.push(k);
    return kind.length-1;
  }
  function strip(a:number,b:number,c:number,d:number){
    indices.push(a,b,c,c,b,d);
  }
  function quad(x:number,y:number,w:number,h:number,z:number,col:number,k=0){
    strip(v(x,y,z,col,k),v(x+w,y,z,col,k),v(x,y+h,z,col,k),v(x+w,y+h,z,col,k));
  }
  const guard=jin?.737:.698;
  const width=jin?.046:.061;
  for(let i=0;i<=36;i++){
    const u=i/36, x=u*guard;
    const spine=-(jin?.029:.032)*Math.sin(u*Math.PI)+.016*u;
    const w=width*Math.min(1,Math.pow(u*9,.67));
    const n=kind.length;
    for (const [p,z,c] of [[.24,0,ink],[.17,.014,0x3d4d5f],[.03,.018,0xa7baca],[-.1,.018,0xffffff],
      [-.57,.015,0xfff7d9],[-.62,.014,edge],[-.83,.006,edge],[-.98,0,ink],[-.76,-.014,edge],[.24,-.014,ink],[.24,0,ink]]){
      v(x,spine+p*w,z,c);
    }
    if(i)for(let k=0;k<10;k++)strip(n+k-11,n+k,n+k-10,n+k+1);
  }
  // Solid grip and ferrule.
  function barrel(x:number,length:number,rx:number,ry:number,col:number){
    const n=kind.length;
    for(let i=0;i<=24;i++){
      const a=i*Math.PI/12, y=Math.cos(a)*ry,z=Math.sin(a)*rx;
      const c=col===ink?ink:(y<-.25*ry?0x493236:col);
      v(x,y,z,c);v(x+length,y,z,c);
      if(i)strip(n+2*i-2,n+2*i-1,n+2*i,n+2*i+1);
    }
    for(let i=1;i<24;i++)indices.push(n+1,n+i*2+1,n+i*2+3,n,n+i*2,n+i*2+2);
  }
  barrel(guard-.04,.04,.022,.032,brass);
  barrel(guard,.99-guard,.026,.032,ink);
  barrel(.97,.027,.027,.031,brass);
  quad(guard+.023,-.021,.941-guard,.042,.028,handle);
  for(let k=0;k<6;k++){
    const x=guard+.042+(.927-guard)*k/5;
    const c=jin?0xffdfaa:ink;
    strip(v(x-.014,0,.031,c),v(x,.019,.031,c),v(x,-.019,.031,c),v(x+.014,0,.031,c));
  }
  if(jin){
    barrel(guard-.015,.037,.035,.102,ink);
    barrel(guard-.009,.023,.04,.096,brass);
    quad(guard-.008,-.067,.009,.143,.043,0xfff2a4);
  }else{
    // Distinctive angular open guard with two hollow slots.
    for(const x of [guard-.087,guard+.012]){
      barrel(x,.022,.032,.100,ink);
      quad(x+.004,-.093,.009,.186,.036,brass);
    }
    for(const y of [-.105,.081]){
      quad(guard-.087,y,.118,.026,.032,ink);
      quad(guard-.085,y+.015,.112,.006,.036,brass);
    }
  }
  // Procedural tapered ink wake, flash and slash. Drawn after the blade.
  quad(-.19,-.185,1.82,.61,.051,0xffffff,1);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('effect',new THREE.Float32BufferAttribute(kind,1));
  g.setIndex(indices);
  return g;
}

export class KatanaNotes {
  readonly mugen=bladeGeometry(false);
  readonly jin=bladeGeometry(true);
  material(u:THREE.ShaderMaterial['uniforms']){
    return new THREE.ShaderMaterial({
      uniforms:{ uAlpha:u.uAlpha,uHit:u.uTriggerGlow,uRim:u.uRimIntensity,uImpact:u.uImpactTint,
        uBlue:{value:0},uT:{value:0},uTail:{value:.48},uWake:{value:.74} },
      transparent:true, vertexColors:true, depthWrite:true,side:THREE.DoubleSide,forceSinglePass:true,
      vertexShader:`
        attribute float effect;
        varying vec3 tint;
        varying vec2 p;
        varying float layer;
        void main(){
          p=position.xy;tint=color.rgb;layer=effect;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        uniform float uAlpha,uHit,uBlue,uT,uTail,uWake,uRim;
        uniform vec3 uImpact;
        varying vec2 p;
        varying vec3 tint;
        varying float layer;
        void main(){
          vec3 edge=mix(vec3(1.,.026,.002),vec3(.055,.49,1.),uBlue);
          if(layer<.5){
            float glint=exp(-450.*pow(abs(p.x-mod(uT*.72,1.55)+.34),2.));
            gl_FragColor=vec4(tint*(1.+.36*uHit+.61*glint),uAlpha);
            return;
          }
          float t=clamp((p.x-.985)/max(uTail,.001),0.,1.);
          float w=max(.001,.048*(1.-t));
          float oy=p.y-.011*sin(14.*p.x+uT*10.)*t;
          float wake=(1.-smoothstep(0.,1.,abs(oy)/w))+.5*exp(-330.*abs(oy-.032+.06*t));
          wake*=step(.986,p.x)*(1.-t)*uWake;
          float glow=.20*exp(-27.*abs(p.y+.039))*smoothstep(0.,.12,p.x)*(1.-smoothstep(.55,.73,p.x))*uRim;
          glow*=1.-smoothstep(.055,.135,abs(p.y+.039));
          float r=length(p);
          float star=exp(-20.*r)*(1.3+3.*exp(-180.*min(abs(p.x-.45*p.y),abs(p.y+.22*p.x))));
          star*=1.-smoothstep(.06,.175,r);
          float arc=abs(p.x-(.36*p.y+1.48*p.y*p.y));
          float slash=(1.-smoothstep(.0,.016,arc))*step(0.,p.y)*(1.-smoothstep(.06,.36,p.y));
          vec3 hot=mix(uImpact,vec3(.29,.75,1.),uBlue);
          float a=clamp(glow+wake+uHit*(star+slash),0.,1.);
          if(a<.001) discard;
          vec3 fx=1.4*edge*(glow+wake)+uHit*(hot*3.*slash+(hot*1.65+vec3(1.))*star);
          gl_FragColor=vec4(fx/a,uAlpha*a);
        }`,
    });
  }

  pose(mesh:THREE.Mesh,jin:boolean,t:number,hit:number,slope:number,spacing:number,
    nextGap:number,theme:RhythmThemeConfig,scale:number){
    mesh.geometry=jin?this.jin:this.mugen;
    const u=(mesh.material as THREE.ShaderMaterial).uniforms;
    u.uBlue.value=jin?1:0;
    u.uT.value=t;
    // Scale only about the tip, including during rapid 106 ms doubles.
    const room=Math.max(.065,nextGap*spacing*(-mesh.position.z)*.122);
    const w=Math.min(scale,room);
    const h=scale*Math.max(.57,Math.min(1,w/scale*1.55));
    mesh.scale.set(w,h,h);
    mesh.rotation.set(.15*Math.sin(3*t+slope)+hit*.28,0,Math.atan2(slope,1)+.035*hit);
    u.uTail.value=Math.min(.59, Math.max(0,room/w-1),theme.trailLength*.73);
    u.uWake.value=theme.trailOpacity*1.8;
  }
  dispose(){ this.mugen.dispose(); this.jin.dispose(); }
}
