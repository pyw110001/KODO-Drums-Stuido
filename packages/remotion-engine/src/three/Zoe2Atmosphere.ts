import * as THREE from 'three';

type Uniforms = Record<string,THREE.IUniform>;

// A small repeating noise tile for two moving layers. The values are
// identical for each new scene instance and never touch THREE's global seed.
function generator(seed:number) {
  return () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296;
}

export function noiseTile() {
  const random=generator(174613);
  const pixels=new Uint8Array(128*128);
  for(let i=0;i<pixels.length;i++) pixels[i]=Math.floor(random()*256);
  const tile=new THREE.DataTexture(pixels,128,128,THREE.RedFormat);
  tile.wrapS=tile.wrapT=THREE.RepeatWrapping;
  tile.minFilter=tile.magFilter=THREE.LinearFilter;
  tile.needsUpdate=true;
  return tile;
}

export const lightingGLSL=/* glsl */ `
uniform float t,fx,power,chorus,finale,hush,swell,heat,bass,edge,flare,crashAge,crashTime;
uniform sampler2D grainMap;

// Wind carries the two cloud layers across the light at different depths.
// Sample a filtered lattice, rather than generating new noise each frame.
float mist(vec2 p){
  vec2 f=fract(p);
  return texture2D(grainMap,(floor(p)+f*f*(3.-2.*f)+.5)/128.).r;
}
float cloud(vec2 p){
  mat2 m=mat2(1.68,1.11,-1.11,1.68);
  float f=.53*mist(p);
  p=m*p+vec2(13.,t*.082);
  f+=.28*mist(p);
  p=m*p+vec2(.13*t,23.);
  f+=.13*mist(p)+.06*mist(m*p);
  return f;
}

float spot(vec2 p,vec2 center,vec2 radius) {
  vec2 d=(p-center)/radius;
  return exp(-dot(d,d));
}

// A fan of shafts from a light just outside the frame. Occluders drift over
// the source independently of the slower plumes rising below the blade.
float shafts(vec2 p) {
  float sun=.94+.19*sin(t*.183)+.08*sin(.387*t);
  float a=(p.x-sun)/(p.y+.46);
  float s=a*5.8+.52*sin(.25*t);
  float density=mist(vec2(s,.11*t+4.))*.55+mist(vec2(s*3.17+1.35,.15*t))*.29
               +mist(vec2(s*11.74,.17*t-7.))*.16;
  float ray=smoothstep(.43,.86,density);
  return ray*smoothstep(-1.95,-.41,a)*(1.-smoothstep(.09,.92,a))*(1.-.85*hush);
}

vec3 skyLight(vec3 c,vec2 p,float beams) {
  // A lifted antenna uncovers a few dark edge texels on the sky mesh.
  // Continue the flat amber sky through that narrow strip in linear light.
  float tip=smoothstep(.84,.90,p.x)*(1.-smoothstep(1.07,1.12,p.x));
  float under=abs(p.y-(p.x-.79)*.88);
  c=mix(c,vec3(.997,.207,0.),tip*(1.-smoothstep(.013,.03,under)));
  vec2 v=p*vec2(2.9,4.4)+vec2(t*.146,.119*t);
  float cold=cloud(v);
  float wind=cloud(vec2(p.x*4.1+t*.24,p.y*9.+t*.26)+cold*.76);
  float low=cloud(vec2(p.x*2.5+.08*t,p.y*4.1+.099*t)+vec2(17.,23.));
  float veil=smoothstep(.25,.82,wind*.59+.41*cold);
  float billow=smoothstep(.27,.71,low+.16*(wind-.5));
  float plume=spot(p,vec2(.873,.62),vec2(.47,.35));
  float amber=.29+.50*heat+.21*swell;
  float shadow=(.33*billow+.22*(1.-veil))*(1.-.55*plume);
  float center=spot(p,vec2(.81+.15*sin(t*.23),.51+.10*cos(t*.34)),vec2(.38,.34));
  float burst=power*.36+chorus*.33+finale*chorus*.18+.12*flare;
  float backlight=(.06+.19*amber+.26*burst)*plume*(.48+.55*veil);
  float rim=pow(max(0.,1.-abs(.56-cold)*3.35),3.)*plume*.029;
  float glow=beams*(.15+.17*power+.17*chorus+.20*amber)*(.43+.53*wind);
  // The atmospheric reds remain visible through the orange plate, including
  // the original red tail of the eastern frame's visor.
  vec3 sky=c*(vec3(.94,.68,.72)-shadow*vec3(.57,.92,.59));
  sky+=vec3(.21,.096,.007)*(.18+.70*veil+.55*amber);
  sky+=vec3(.39,.50,.065)*(backlight+rim+glow);
  sky+=vec3(.13,.24,.038)*center*(.11+.44*burst+.38*cold);
  sky+=vec3(.05,.032,.002)*beams*beams;
  sky.g+=.064*burst*plume+.038*(heat-.5);
  // Three softly stepped banks of smoke, swept sideways and stretched
  // along the wind. Darken the upper bank when the song drops out.
  float layer=cloud(vec2(5.4*p.x+3.6*p.y+.32*t,15.5*p.y+.14*t)+
                    vec2(1.68*low,.88*wind));
  float front=layer*.61+wind*.25+cold*.14;
  float wisp=smoothstep(.48,.62,front)*.55+smoothstep(.59,.68,front)*.30
            +smoothstep(.66,.72,front)*.15;
  float bank=wisp*(.46+.41*(1.-veil))*(1.-.50*center);
  sky*=vec3(1.)-vec3(.12,.36,.43)*bank;
  sky+=vec3(.057,.056,.009)*smoothstep(.45,.51,front)*(1.-smoothstep(.51,.58,front))*plume;
  float cover=.30*(1.-power)+.15*(1.-heat)+.48*hush;
  sky*=1.-vec3(.21,.76,.72)*cover;
  sky.g*=1.-.25*hush;
  sky*=1.-.10*smoothstep(.40,.98,abs(p.x-.9));
  return max(vec3(0.),sky);
}

// Two narrow illuminated enamel seams, painted across already shaded metal.
float dash(vec2 p,vec2 a,vec2 b,float width){
  vec2 d=b-a;
  float k=clamp(dot(p-a,d)/dot(d,d),0.,1.);
  vec2 v=p-a-d*k;
  return exp(-dot(v,v)/(width*width));
}
vec3 armorLight(vec3 c,vec2 px,float part,float beams,float trace,float wave){
  vec2 p=px*.001;
  float haze=cloud(vec2(p.x*3.4+t*.14,p.y*6.+t*.19));
  float shade=.055+.12*(1.-heat)+.09*(1.-haze)+.12*hush;
  vec3 reflected=vec3(.115,.060,.005)*beams*(.32+.68*heat);
  vec3 pigment=c*(vec3(1.,.95,.92)-shade)*vec3(1.,1.-.31*hush,1.)+reflected;
  float powerline=.09+.18*power+.18*chorus+.60*wave+.38*bass+.22*flare;
  float attenuation=part==4. ? .32 : (part==7. ? .22 : .48);
  vec3 current=vec3(.83,.132,.006)*trace*powerline*attenuation;
  // Local energy lights roll through the giant frame, not across the sky.
  if(part==3.){
    float seam=dash(px,vec2(1259.,263.),vec2(1387.,294.),2.3)
              +dash(px,vec2(1298.,312.),vec2(1382.,323.),1.7)
              +dash(px,vec2(1314.,195.),vec2(1376.,195.),1.5)
              +dash(px,vec2(1123.,240.),vec2(1135.,300.),2.15);
    current+=vec3(.79,.17,.015)*seam*powerline*(.21+.62*wave);
    current+=vec3(.39,.092,.004)*spot(px,vec2(1260.+160.*sin(t*1.31),267.),vec2(142.,84.))
            *(.24+power*.30+bass*.45);
  }
  if(part==6. || part==7. || part==4.){
    float reflection=smoothstep(.43,.79,haze)*smoothstep(.53,1.,p.y);
    pigment+=reflection*vec3(.12,.024,.002)*(.52+.31*chorus+.24*swell);
  }
  float steel=smoothstep(.46,.78,p.y)*(1.-smoothstep(.32,.80,p.x));
  // The far end of the western silhouette intersects the lower armor.
  // Use a common wash where their contours meet in the original cel.
  return mix(pigment+current,c*(.84+.12*heat),steel);
}

vec3 bladeLight(vec3 c,vec2 px){
  // A thin moving specular reflection following the upper edge of the blade.
  float x=px.x;
  float front=fract(.107*t+.08);
  float pos=front*1350.+160.;
  float across=px.y-(720.7-(x-461.)*.16);
  float lobe=exp(-pow(abs(x-pos)*.0068,2.))*sin(3.14159*front);
  float narrow=exp(-pow(abs(across-5.)*.34,2.));
  float broad=exp(-pow(abs(across-7.)*.076,2.));
  float glint=smoothstep(360.,520.,x)*(1.-smoothstep(1340.,1430.,x));
  float impact=exp(-pow(abs(x-(930.+146.*sin(4.31*crashTime)))/88.,2.));
  float spark=impact*exp(-crashAge*3.5)*smoothstep(0.,.05,crashAge);
  float spec=(narrow*1.4+broad*.29)*(.16+.94*lobe+.24*edge+1.55*spark)*glint;
  return c*(.84+.12*heat)+vec3(.81,.38,.083)*spec;
}
`;

const flareFragment=/* glsl */ `
  uniform float fx, exposure, intensity;
  varying vec2 vUv;
  void main(){
    vec2 d=(vUv-.5)*2.;
    float halo=exp(-dot(d*vec2(3.4,2.8),d*vec2(3.4,2.8)));
    float ghost=exp(-abs(d.y)*37.-abs(d.x)*3.5);
    float beam=exp(-abs(d.y)*168.-abs(d.x)*2.52);
    float kernel=exp(-dot(d*vec2(12.,28.),d*vec2(12.,28.)));
    float heart=exp(-dot(d*vec2(18.,67.),d*vec2(18.,67.)));
    float blade=exp(-abs(d.y+d.x*.08)*117.-abs(d.x)*7.6);
    vec3 col=vec3(1.,.15,.006)*(halo*.42+ghost*.67+kernel*.73)
            +vec3(1.,.62,.22)*(beam*.80+blade*.22+kernel*.47+heart*1.86);
    float alpha=fx*intensity*(1.-smoothstep(.65,1.,max(abs(d.x),abs(d.y))));
    gl_FragColor=vec4(col*exposure,alpha);
    #include <colorspace_fragment>
  }
`;

// One emissive air layer per visor, attached to its chassis in 3D. The depth
// buffer keeps these lens streaks behind the pilots, their leads and the blade.
export function visor(uniforms:Uniforms, east:boolean) {
  const mat=new THREE.ShaderMaterial({
    transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, toneMapped:false,
    uniforms:{...uniforms,intensity:{value:0}},
    vertexShader:`varying vec2 vUv;
      void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:flareFragment,
  });
  const z=east?6.80:7.30;
  const m=new THREE.Mesh(new THREE.PlaneGeometry(1,1),mat);
  m.name=east?'East visor':'West visor';
  m.position.set(((east?1020:685)-900)*z/1780,(499.5-(east?261:497))*z/1780,-z);
  m.scale.set((east?576:482)*z/1780,213*z/1780,1);
  m.rotation.z=east ? .035 : -.045;
  return m;
}

const moteVertex=/* glsl */ `
  uniform float t,amount,fx,shade,power,chorus,flare,swell,crashAge,crashTime;
  uniform vec2 resolution;
  attribute vec4 seed;
  varying float gain,angle,kind,elongation,defocus,fire;
  void main(){
    vec3 p=position;
    float z=-p.z;
    kind=seed.w;
    if(kind>1.){
      // A crash releases a short spray from a different point on the blade.
      // There is enough room between the blade and pilots to keep the whole
      // trajectory behind the foreground, even at the side camera limits.
      float start=930.+146.*sin(4.31*crashTime);
      float age=max(0.,crashAge-seed.x*.12);
      float progress=clamp(age/(.46+.86*seed.y),0.,1.);
      float heading=6.2831853*seed.y+crashTime*.78;
      float vx=cos(heading)*(58.+183.*seed.z);
      float vy=141.+243.*seed.x;
      float x=start+vx*age+46.*age*age;
      float y=720.7-(start-461.)*.16-vy*age+182.*age*age;
      z=5.44+.34*sin(heading)*age;
      p=vec3((x-900.)*z/1780.,(499.5-y)*z/1780.,-z);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      gl_PointSize=max(2.,(9.+16.*seed.z)*resolution.y/999.);
      angle=atan(vy-364.*age,vx+92.*age);
      elongation=1.5+4.6*(1.-progress);
      defocus=0.;
      fire=.92-.25*progress;
      gain=fx*(1.-shade*.23)*smoothstep(0.,.038,age)*(1.-smoothstep(.1,.98,progress));
      kind=.20;
      return;
    }
    float rate=mix(.017,.069,seed.y);
    float slow=step(.86,kind);
    float ash=step(.52,kind)*(1.-slow);
    float speed=mix(rate,.005+.016*seed.y,slow);
    float lifetime=fract(seed.x+t*speed);
    float rise=sin(3.14159*lifetime);
    float spin=t*(1.17+seed.z*1.20)+seed.x*49.;
    float drift=sin(lifetime*5.7+seed.z*8.4+sin(.57*t)*.42);
    // Large, out of focus flecks cross in front of the camera. More distant
    // embers float through the gap between the characters and the machines.
    float nearField=1.-smoothstep(2.,4.5,z);
    float wind=seed.y*.24+.074;
    p.y+=(lifetime-.5)*.74*z;
    p.x+=z*(wind*(lifetime-.5)+.045*drift+.008*sin(spin*.59));
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    angle=.77+.46*drift+.41*sin(spin*.75);
    elongation=1.15+2.17*seed.y+1.63*abs(sin(spin))*seed.z;
    defocus=nearField;
    float pulse=.5+.5*sin(spin*1.71);
    fire=.27+.42*seed.z+.31*pulse;
    float facing=abs(cos(spin));
    float spread=6.4+seed.z*10.3+4.*seed.y;
    if(ash>.5){
      spread=3.+seed.z*7.;
      angle=spin;elongation=1.17+.74*facing;
    }else if(slow>.5){
      spread=2.1+5.*seed.z;elongation=1.;
    }
    gl_PointSize=max(1.8,spread*5.75/z*resolution.y/999.);
    float quiet=slow>.5 ? amount*.77 : fx*(.33+.33*power+.48*chorus+.26*flare);
    float stroke=ash>.5 ? .24+.62*facing : .48+.4*pulse+.12*swell;
    // Reserve a little contrast for the title and the moving notation.
    float header=1.-smoothstep(.22,.38,position.x/z+.50);
    float clear=1.-shade*.69*(1.-smoothstep(.18,.54,lifetime));
    clear*=1.-.72*header*smoothstep(.72,1.,lifetime);
    gain=quiet*stroke*rise*clear*(1.-.61*nearField);
  }
`;
const moteFragment=/* glsl */ `
  uniform float exposure;
  varying float gain,angle,kind,elongation,defocus,fire;
  void main(){
    vec2 d=gl_PointCoord-.5;
    float c=cos(angle),s=sin(angle);
    vec2 q=mat2(c,s,-s,c)*d;
    q.y*=mix(elongation,1.0,defocus);
    float r=dot(q,q);
    float glow=exp(-r*18.);
    float focus=mix(105.,21.,defocus);
    float core=exp(-r*focus);
    float alpha;
    vec3 ink;
    if(kind>.86){
      ink=vec3(1.,.87,.44);
      alpha=.21*glow+.91*core;
    }else if(kind>.52){
      float shard=abs(q.x)+abs(q.y)*.97;
      alpha=.71*(1.-smoothstep(.12,.34+defocus*.14,shard));
      ink=mix(vec3(.105,.022,.001),vec3(.46,.128,.021),fire);
    }else{
      ink=mix(vec3(1.,.34,.028),vec3(1.,.97,.55),fire);
      alpha=1.51*core+.42*glow+.075*exp(-dot(d,d)*22.);
    }
    gl_FragColor=vec4(ink*exposure,clamp(alpha*gain,0.,1.));
    #include <colorspace_fragment>
  }
`;

export function embers(uniforms:Uniforms) {
  const random=generator(781239);
  const positions:number[]=[], seeds:number[]=[];
  for(let i=0;i<574;i++){
    const speck=i<110;
    const z=speck?3.45+random()*5.6:i%15===0?2+random()*1.93:4.73+random()*5.25;
    positions.push((random()-.5)*1.33*z,0,-z);
    seeds.push(random(),random(),random(),i>=530?2:speck ? .89 : random()*.85);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('seed',new THREE.Float32BufferAttribute(seeds,4));
  const m=new THREE.Points(geometry,new THREE.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:moteVertex,fragmentShader:moteFragment,
  }));
  m.name='Suspended cinders';
  m.frustumCulled=false;
  m.renderOrder=2;
  return m;
}
