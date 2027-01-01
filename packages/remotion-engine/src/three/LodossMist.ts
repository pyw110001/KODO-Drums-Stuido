import * as THREE from 'three';

/** Each octave samples a periodic field. Integer travel along X and a
 * closed path along Y preserve both the value and velocity at the splice. */
export function mistField() {
  let seed = 321287;
  const bytes = new Uint8Array(128 * 128);
  for (let i = 0; i < bytes.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    bytes[i] = seed >>> 24;
  }
  const t = new THREE.DataTexture(bytes, 128, 128, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

export const lodossMist = /* glsl */`
uniform sampler2D painting, subjects, courser, distanceMap, field;
uniform vec2 size, travel, rider, lightEye;
uniform vec4 windowPx;
uniform vec3 gallop;
uniform float clockSec, dragonSec, sunlight, exposure, score, closeHorse, horseScale, towerGround, goldLevel, horseLevel;
varying vec2 vUv;
const float tau=6.28318530718;
const vec2 pivot=vec2(951.,604.5);

float noise2(vec2 q){
  vec2 f=fract(q);
  vec2 lattice=floor(q)+f*f*(3.-2.*f);
  return texture2D(field,(lattice+.5)/128.).r-.5;
}
float turbulence(vec2 p,float s){
  vec2 q=vec2(sin(s),cos(s));
  float a=noise2(p+.36*q);
  p=p*2.+vec2(-19.,13.)-.63*q.yx;
  float b=noise2(p+a*.76);
  p=p*2.+vec2(49.,38.)+.52*q;
  float c=noise2(p+b*.86);
  return .54*a+.255*b+.132*c+.073*noise2(2.*p+.68*q.yx+c*.6);
}
float bell(vec2 p,vec2 r){
  p/=r;
  return exp(-dot(p,p));
}
float linearZ(vec2 p) {
  float z=texture2D(distanceMap,p).x;
  return 26./(260.-z*259.9);
}
// Distinct levels of condensation sit at the foot of the island, around
// the dragon and in front of the galloping horse. All heights are in the
// locked camera's pixel units and receive camera parallax at their depth.
void main(){
  vec2 stepPx=1./size;
  vec2 uv=vUv;
  vec2 p=windowPx.xy+vec2(uv.x,1.-uv.y)*windowPx.zw;
  vec2 gazep=p-travel/46.;
  vec2 skyP=p-travel/132.+vec2(0.,455.-towerGround);
  vec2 nearP=(p-rider)/horseScale;
  vec2 fore=p-travel/18.;
  float phase=clockSec/28.;
  float a=tau*phase;
  float z=linearZ(uv);

  // The camera negative is printed with a small amount of optical spread.
  // Filter the foreground in premultiplied linear light, before the haze.
  float r=.78;
  vec2 d=r*stepPx;
  vec4 ink=texture2D(subjects,uv)*.44;
  ink+=.14*(texture2D(subjects,uv+d)+texture2D(subjects,uv-d)
       +texture2D(subjects,uv+vec2(d.x,-d.y))+texture2D(subjects,uv+vec2(-d.x,d.y)));
  vec3 surface=texture2D(painting,uv).rgb;
  vec3 paper=surface;
  float warm=smoothstep(330.,2070.,p.x);
  float sky=1.-smoothstep(417.,489.,skyP.y);
  float dawn=.5+.5*cos(a-3.52);
  float wind=turbulence(skyP/vec2(567.,228.)+vec2(.46*sin(a),.55*cos(a)),a);
  paper*=1.+(.16*wind+.039*dawn)*sky;
  paper+=sky*vec3(.018,.011,.007)*dawn*bell(skyP-vec2(1180.,315.),vec2(900.,285.));
  // The far horizon. Its threads travel much more slowly than the wake.
  vec2 distant=skyP/vec2(232.,51.);
  float high=turbulence(distant+vec2(-.84*sin(a),cos(a)*.3),a*2.);
  float horizon=smoothstep(410.,493.,skyP.y)*(1.-smoothstep(820.,953.,skyP.y));
  paper+=horizon*(high*.061+vec3(.006,.006,.008)*dawn);

  float pulse=smoothstep(23.35,25.66,dragonSec)*(1.-smoothstep(26.38,27.94,dragonSec));
  // Wind shear pushes the upper wisps slowly right. Lower eddies run
  // faster. Integer numbers of periods avoid noise jumps at 28 s.
  vec2 q=gazep/vec2(194.,65.)-vec2(128.*phase,0.);
  float longWave=turbulence(gazep/vec2(420.,146.)+vec2(-1.04*sin(a),.54*cos(a)),2.*a);
  float air=turbulence(q*.5+vec2(.44*sin(a*2.),1.8*longWave)+vec2(64.*phase,0.),a*2.);
  float fleck=turbulence(gazep/vec2(91.,22.)-vec2(128.*phase,0.)+air*.84,3.*a);
  float cloud=longWave*.58+air*.29+fleck*.13;
  float line=goldLevel-gazep.y-220.*pulse+cloud*100.+fleck*21.;
  float low=1.-smoothstep(-40.,43.,line);
  float mist=exp(-pow(abs(line-38.)*.0102,2.));
  float eddy=.42*mist*smoothstep(-.18,.35,air+fleck*.47);
  float veil=clamp(low+(1.-low)*eddy,0.,1.);
  vec3 blush=mix(vec3(.51,.48,.395),vec3(.723,.44,.41),warm);
  vec3 edgeLight=blush+vec3(.078,.07,.061)*mist+cloud*.185;
  float coat=exp(-pow(abs(line+16.)*.0071,2.));
  vec3 fog=mix(paper,edgeLight,clamp(coat*(.50+.44*cloud)+.11*pulse,0.,.92));
  float weight=.73*coat*smoothstep(-.48,.34,air+longWave*.58);
  paper=mix(paper,fog,weight);
  // Texture depths in metres. The keep is at 129 and the dragon at 47.
  // For antialiased edge pixels pick the nearest occupied neighbour.
  if(z>185. && ink.a>.0001) {
    z=min(min(linearZ(uv+stepPx),linearZ(uv-stepPx)),
          min(linearZ(uv+stepPx*vec2(1.,-1.)),linearZ(uv+stepPx*vec2(-1.,1.))));
    if(z>185.)z=47.;
  }
  bool tower=z>95.;
  vec3 art=ink.rgb/max(.0001,ink.a);
  float mask=ink.a;
  if(tower){
    float feet=skyP.y-455.+high*16.;
    mask*=1.-smoothstep(-34.,19.,feet);
    art=mix(art*vec3(.9,1.02,1.15),vec3(.061,.044,.057),.14);
    art+=.007*wind;
  } else {
    float value=dot(art,vec3(.299,.587,.114));
    float sun=bell(gazep-vec2(550.+680.*cos(a+.8),430.+81.*sin(a)),vec2(529.,218.));
    float shimmer=pow(max(0.,.5+.5*cos(.008*gazep.x+.02*gazep.y-a*3.)),6.);
    art=1.084*mix(art,vec3(value),.114);
    art*=mix(vec3(.884,.927,.861),vec3(1.06,1.12,1.05),.63*dawn+.37*warm);
    art+=vec3(.063,.042,.012)*sun*shimmer*smoothstep(.14,.51,value);
    art+=vec3(.006,.003,.006);
    // A brief reflected light follows the animated cornea in world space.
    art+=vec3(.097,.079,.055)*bell(p-lightEye,vec2(21.,7.))*pow(.5+.5*sin(5.*a+.4),7.);
    mask*=1.-veil;
  }
  vec3 c=mix(paper,art,mask);
  // Advected sheets behind the running pair. Near-bank speed gradually
  // takes over the slower, larger currents on the open sea.
  float bank = smoothstep(goldLevel-41.,horseLevel+65.,fore.y);
  float swell=turbulence((p-travel/30.)/vec2(99.,36.)-vec2(128.*phase,0.)+.61*cloud,3.*a);
  float tide=turbulence((p-travel/23.)/vec2(146.,43.)-vec2(128.*phase,0.)+swell*.55,4.*a);
  float relief=.64*swell+.36*tide;
  c+=bank*(.128*relief+.058*smoothstep(.03,.44,tide+relief));
  vec2 tile=vec2(470.,340.);
  vec2 mark=(nearP+vec2(190.,165.))/tile;
  mark.y=1.-mark.y;
  if(all(greaterThan(mark,vec2(0.)))&&all(lessThan(mark,vec2(1.)))){
    vec2 h=.65*stepPx*windowPx.zw/(tile*horseScale);
    vec4 mount=.44*texture2D(courser,mark);
    mount+=.14*(texture2D(courser,mark+h)+texture2D(courser,mark-h)
      +texture2D(courser,mark+vec2(h.x,-h.y))+texture2D(courser,mark+vec2(-h.x,h.y)));
    float side=1.-smoothstep(-105.,10.,nearP.y);
    vec3 silver=mount.rgb*(vec3(.685,.697,.78)+.082*side)+vec3(.005,.003,.009)*mount.a;
    c=c*(1.-mount.a)+silver;
  }
  // A shallow band of luminous vapour crosses the nearest plane.
  // The ground moves in the horse's local coordinates, including when the
  // staff changes its scale. Advance one 128-cell tile per 28 s gait clip.
  float groundX=(nearP.x+1384.)/gallop.z;
  vec2 puff=vec2(groundX-128.*gallop.x,fore.y/77.);
  float rush=turbulence(puff,a*4.);
  float foam=turbulence(vec2(groundX*1.906-256.*gallop.x,fore.y/31.)+.89*rush,5.*a);
  float rise=31.*sin(4.*a+1.8)+23.*cos(7.*a)+16.*(1.-cos(5.*a+.2));
  float rim=horseLevel-fore.y+horseScale*(rise+69.*rush+24.*foam+closeHorse*53.);
  float front=1.-smoothstep(-71.*horseScale,43.*horseScale,rim);
  float froth=exp(-pow(abs(rim/horseScale+19.)/77.,2.));
  vec3 milk=mix(vec3(.679,.63,.535),vec3(.88,.54,.562),warm);
  milk+=(rush*.269+foam*.155)+.042*froth;
  float trace=bell(nearP-vec2(81.,126.),vec2(218.,41.));
  float spray=0.;
  // Hoof-strike plumes leave the feet at the same ground speed as the gait.
  for(int i=0;i<4;++i) {
    float when=i==0?0.:i==1?.125:i==2?.31:.455;
    float age=fract(gallop.y-when);
    vec2 source=vec2(i<2?8.:-95.,120.)+vec2(age*440.,-38.*age);
    spray+=bell(nearP-source,vec2(13.+68.*age,6.+26.*age))*sin(age*3.14159)*(1.-age);
  }
  float white=froth*(.20+.16*foam)+.15*trace+.78*spray;
  float cold=bell(vec2(0.,rim-58.)/horseScale,vec2(1.,76.));
  float skim=.46*cold*smoothstep(.01,.38,foam+.42*rush);
  float threads=turbulence(vec2(2.*puff.x,fore.y/15.)+rush*.45,6.*a);
  skim+=.23*cold*smoothstep(.05,.35,threads+.32*foam);
  float cover=clamp(.80*front+white+skim,0.,1.);
  c=mix(c,milk,cover);
  c+=.022*vec3(1.,.68,.56)*froth;
  // Slow reflected light from the cloud bank, strongest around the two refrains.
  float glow=bell(p,vec2(1800.,1390.))*.28+bell(p-vec2(1510.,545.),vec2(815.,380.));
  c+=sunlight*(glow*vec3(.062,.028,.014)+c*vec3(.073,.043,.018));
  c+=sunlight*bell(p-lightEye,vec2(24.,8.))*vec3(.074,.048,.019)*mask*(tower?0.:1.);
  // A silk-dark underpinning keeps the notated staff legible.
  c=mix(c,vec3(.012,.009,.019)+.122*c,score*smoothstep(.546,.87,1.-vUv.y));
  // A fine stationary grain, shared by pauses, scrubbing and frame exports.
  float grain=texture2D(field,(gl_FragCoord.xy+.5)/128.).r-.5;
  vec2 lens=(vUv-.5)*vec2(1.22,1.);
  c*=exposure*(1.-.179*dot(lens,lens))*(1.+.028*grain);
  gl_FragColor=vec4(max(c,vec3(0.)),1.);
  #include <colorspace_fragment>
}`;
