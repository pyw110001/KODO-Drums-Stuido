import {mediaUniforms,mediaFragment} from './programme.js';
/** All scene shaders write linear-light HDR. Only the last pass encodes sRGB. */
export const optics = /* glsl */ `
uniform float seconds;
uniform float pulse;
uniform sampler2D coast;
const float TAU=6.28318530718;
const vec2 CENTER=vec2(1.93,-29.);
float hash(vec2 q){
  vec3 p=fract(q.xyx*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float noise2(vec2 p){
  vec2 a=floor(p),u=fract(p);u=u*u*(3.-2.*u);
  return mix(mix(hash(a),hash(a+vec2(1,0)),u.x),
             mix(hash(a+vec2(0,1)),hash(a+vec2(1)),u.x),u.y);
}
const float OMEGA=TAU/24.;
// Advect noise at its original velocity through a pair of time-shifted
// samples. Both the value and advection speed agree at the 24 s seam.
float drift(vec2 p,vec2 velocity){
  vec2 a=p+velocity*seconds;
  float w=smoothstep(3.,21.,seconds);
  return mix(noise2(a),noise2(a-velocity*24.),w);
}
vec3 environment(vec3 dir,float lod){
  float a=atan(dir.x,-dir.z);
  vec2 st=vec2(.5+a/2.13,(dir.y/max(.1,length(dir.xz))+.095)/.705);
  st.x=1.-abs(1.-mod(st.x,2.));
  st.y=clamp(st.y,.02,.997);
  return textureLod(coast,st,lod).rgb;
}
vec3 mist(vec3 rgb,vec3 w){
  float d=distance(cameraPosition,w);
  float haze=smoothstep(44.,153.,d);
  vec3 fog=mix(vec3(.079,.121,.188),vec3(.034,.067,.132),smoothstep(1.,32.,w.y));
  return mix(rgb,fog,.57*haze)+.012*haze*vec3(.38,.74,1.);
}
`;

export const meshVertex = /* glsl */ `
varying vec2 st;
varying vec3 tint,world,N;
void main(){
  tint=color.rgb;
  st=uv;
  world=(modelMatrix*vec4(position,1.)).xyz;
  N=mat3(modelMatrix)*normal;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;

export const district = /* glsl */ `
${optics}
varying vec2 st;
varying vec3 tint,world,N;
uniform sampler2D image;
uniform samplerCube cityProbe;
${mediaUniforms}
void main(){
  vec3 n=normalize(N);
  vec3 eye=normalize(cameraPosition-world);
  if(dot(n,eye)<0.) n=-n;
  vec3 refl=reflect(-eye,n);
  float fre=pow(clamp(1.-dot(eye,n),0.,1.),3.);
  vec3 col=tint;
  vec2 p=vec2(world.x+.63*world.z,world.y);
  float depth=distance(world,cameraPosition);
  #ifdef Midnight
    // The distant coast ends well outside the allowed viewing arc.
    vec3 plate=texture2D(image,st).rgb*tint;
    float elev=(world.y-1.52)/max(.01,length(world.xz));
    float flicker=sin(hash(floor(st*vec2(2172,724)))*35.+seconds*OMEGA*5.);
    col=plate*vec3(1.12,1.23,1.31)*(1.+.14*flicker*smoothstep(.15,.47,plate.b)*(1.-smoothstep(.06,.14,elev)));
    col+=vec3(.0027,.004,.011)*(.57+.43*smoothstep(.45,.7,st.y));
    col=mix(col,vec3(.002,.004,.018),smoothstep(.48,.61,elev));
  #endif
  #if defined(Facade) || defined(Alloy) || defined(Glass) || defined(Brass)
    // Brushed bands carry coloured, view-dependent reflections. Shadow inside
    // a recess is baked into the vertex paint, independent of the live light.
    float rough=.5*noise2(p*vec2(2.4,.9))+.3*noise2(p*vec2(8.,19.))+.2*noise2(p*vec2(41.,98.));
    float anodized=noise2(world.xz*vec2(1.85,1.21)+world.y*.005);
    float fres=.04+.88*fre;
    float shift=(rough-.5)*.018;
    vec3 sky=environment(refl,2.8);
    vec3 mirror=normalize(refl+vec3(shift,-shift*1.82,.0));
    vec3 local=localSky(cityProbe,mirror,1.51+.85*rough);
    // Add broken illumination along the vertical mullions, where the
    // building's polished glass catches neighbouring tower lights.
    float panel=noise2(vec2(floor(p.x*6.25),p.y*.096));
    float longGlint=pow(panel,6.)*smoothstep(.21,.77,abs(eye.z));
    float catchlight=pow(.5+.5*sin(48.*refl.x+11.*world.y),65.);
    vec3 cyan=vec3(.063,.153,.367);
    vec3 amber=vec3(.64,.29,.113);
    float longline=pow(max(0.,1.-abs(refl.y-.036)*1.87),9.);
    float ring=abs(length(world.xz-CENTER)-12.92);
    float border=exp(-.20*ring*ring)*exp(-.43*max(.0,world.y));
    vec3 neon=vec3(.12,.18,.44)*pow(.5+.5*sin(refl.x*24.+refl.z*1.72),11.);
    neon+=vec3(.39,.16,.25)*pow(.5+.5*sin(refl.z*12.-.83),17.);
    neon+=vec3(.34,.55,.76)*pow(.5+.5*sin(refl.z*55.+refl.x*3.1),42.);
    neon*=longline;
    vec3 soft=vec3(.55,.68,.98)*pow(max(0.,dot(refl,normalize(vec3(.32,.53,-.87)))),36.);
    soft+=vec3(.91,.64,.58)*pow(max(0.,dot(refl,normalize(vec3(-.78,.31,.63)))),57.);
    float skyward=clamp(.5+.5*n.y,0.,1.);
    vec3 metal=mix(vec3(.75,.85,1.),vec3(1.,.86,.78),.15+.33*anodized);
    // Warm down-light and cool reflection from the wet city. Geometry facets
    // retain shadow on their undersides, with individual specular highlights.
    float down=pow(max(0.,-n.y),3.);
    vec3 fresnelGlow=pow(max(0.,dot(refl,normalize(vec3(.22,.35,-.94)))),182.)*vec3(1.33,1.69,2.);
    fresnelGlow+=pow(max(0.,dot(refl,normalize(vec3(-.47,.38,.76)))),157.)*vec3(1.67,1.07,.58);
    fresnelGlow+=pow(max(0.,dot(refl,normalize(vec3(.76,.36,.34)))),232.)*vec3(1.8,1.1,.61);
    #ifdef Facade
      vec2 grid=vec2(atan(n.x,n.z)*26.,world.y*.94);
      vec2 edge=abs(fract(grid)-.5);
      float glass=mix(.55,1.11,hash(floor(grid)));
      float seam=smoothstep(.41,.49,edge.y);
      col*=vec3(.22,.29,.46)*mix(.42,1.15,rough)*glass*(1.-.36*seam);
      col+=sky*(.008+.047*fre)+.023*neon+soft*.021;
      col+=(.087*local+.22*cyan*longGlint)*(.23+.77*panel);
    #endif
    #ifdef Alloy
      col*=vec3(.39,.408,.42)*(.41+.62*rough+.35*anodized)*(.25+.99*skyward);
      col+=(sky*(.027+.071*fres)+neon*.192+soft*.093)*metal*mix(.12,1.17,anodized);
      col+=local*(.28+.39*fre)*(.48+.68*panel);
      col+=fresnelGlow*.38+down*vec3(.046,.026,.011);
      col+=cyan*longGlint*(.44+.16*fre)*skyward;
      col+=border*vec3(.019,.043,.085)*(.2+.8*skyward);
    #endif
    #ifdef Glass
      col*=vec3(.116,.155,.291)*(.46+.61*rough);
      col+=vec3(.61,.73,1.)*((.011+.082*fres)*sky+neon*.057+soft*.085);
      col+=local*(.12+.33*fre)*(.16+1.08*panel);
      col+=cyan*.53*longGlint;
      col+=vec3(.018,.031,.07)*pow(.5+.5*sin(world.y*6.24),14.);
    #endif
    #ifdef Brass
      vec3 gilded=mix(vec3(1.,.68,.29),vec3(1.,.84,.59),.16+.45*anodized);
      vec3 reflectedCity=localSky(cityProbe,mirror,.62+rough*.79);
      float lightband=pow(max(0.,1.-abs(refl.y-.13)*4.3),5.);
      float waterband=pow(clamp(1.-abs(refl.y+.23)*5.,0.,1.),7.);
      vec3 studio=vec3(.97,1.,1.14)*(lightband*.46+.97*waterband*max(.0,abs(refl.x)));
      col=tint*(.034+.083*rough+.089*skyward);
      col+=gilded*(.38*sky+.52*soft+neon*.33+fresnelGlow+.94*reflectedCity+studio);
      col+=vec3(1.,.56,.216)*(.047*down+.28*longGlint)+catchlight*neon*.5;
      col*=mix(.71,1.09,rough);
      if(distance(world.xz,CENTER)<4.1){
        col*=vec3(.97,.82,.58);
        col+=gilded*vec3(.39,.27,.12)*pow(max(0.,dot(n,normalize(vec3(.12,.88,.25)))),3.);
        col+=vec3(.38,.164,.046)*max(0.,dot(n,normalize(vec3(-.89,-.19,.52))))*exp(-abs(world.y-1.39));
      }
    #endif
    col+=vec3(.060,.105,.246)*pow(max(0.,dot(n,normalize(vec3(-.7,.19,.73)))),17.)*(.1+fre);
    // Blue spill from the moving jets, confined to the basin surround.
    float dist=length(world.xz-CENTER);
    float a=atan(world.x-CENTER.x,world.z-CENTER.y);
    float wet=(1.-smoothstep(3.45,5.6,dist))+.73*(1.-smoothstep(.05,1.17,ring));
    float ray=pow(.5+.5*sin(a*36.+1.4*sin(a*12.+seconds*OMEGA*7.)),4.);
    col+=wet*vec3(.038,.111,.163)*(.25+.43*ray)*(.19+abs(n.y)*.63);
    col+=spill(world)*(.049+.08*fre);
    col*=mix(.33,1.,smoothstep(.0,.39,world.y));
    float under=(1.-smoothstep(.61,1.31,abs(dist-13.11)));
    col+=under*exp(-abs(world.y-.45)*2.6)*vec3(.082,.051,.024);
    col*=mix(vec3(.91,.99,1.07),vec3(1.,.83,.71),.82*down);
    #ifndef Brass
      float meanL=dot(col,vec3(.2126,.7152,.0722));
      col=mix(col,vec3(meanL),.38);
    #endif
  #endif
  #ifdef Aquarium
    vec2 roof=vec2(st.x*52.,st.y*12.);
    vec2 cell=fract(roof);
    float mottle=drift(roof*1.8,vec2(.07,.11));
    float grain=noise2(roof*vec2(6.,3.)-mottle*.48);
    float v=sin(roof.x*7.3+roof.y*11.6+2.*OMEGA*seconds+grain*5.);
    float zone=exp(-pow(abs(st.y-.79)*4.7,2.));
    vec2 d=abs(cell-.5);
    float bars=smoothstep(.44,.51,max(d.x,d.y));
    col=mix(vec3(.042,.141,.179),vec3(.049,.42,.47),zone);
    float sparkle=noise2(roof*vec2(5.,8.)+drift(roof*3.,vec2(.28))*1.37);
    col*=.23+.42*grain+.29*mottle+.32*hash(floor(roof))+.26*pow(.5+.5*v,6.);
    float arch=1.-smoothstep(.035,.078,abs(cell.x-.5));
    col*=1.-.135*arch;
    col+=pow(sparkle,5.)*vec3(.18,.69,.81);
    col+=.19*vec3(.43,.84,1.)*pow(abs(sin((st.y+.85)*16.)),38.);
    col=col*(1.-bars*.57)+.17*localSky(cityProbe,refl,1.);
    col+=.17*vec3(.54,.87,1.)*fre;
  #endif
  #ifdef Cable
    col=(.32+.15*fre)*tint;
  #endif
  #ifdef Plunge
    float ribbon=drift(vec2(st.x*4.7,st.y*3.3),vec2(0.,-1.39));
    float curtain=drift(vec2(st.x*14.3+ribbon*.65,st.y*6.6),vec2(0.,-3.5));
    float w=.62*curtain+.38*ribbon;
    float base=pow(clamp(st.y,.0,1.),4.);
    float wetLine=drift(vec2(st.x*35.,st.y*9.),vec2(0.,-4.1));
    col=tint*vec3(.52,.64,.79)*(.21+.56*w+.48*base+.57*wetLine*wetLine);
    gl_FragColor=vec4(mist(col,world),.19+.54*w+.13*base+.09*wetLine);
    return;
  #endif
  #ifdef Salon
    col=texture2D(image,st).rgb*tint*vec3(1.24,1.12,.98);
    col+=.12*localSky(cityProbe,refl,1.5)+.008*vec3(.33,.52,1.)+.048*fre;
  #endif
  #ifdef Leaves
    float bands=noise2(world.xy*52.+world.z);
    col*=vec3(.93,.85,.58)*mix(.21,1.12,.5+.5*n.y)*(.82+.31*bands);
    col+=vec3(.067,.086,.058)*pow(clamp(dot(refl,normalize(vec3(-.1,.64,-.94))),.0,1.),13.);
    col+=vec3(.19,.105,.034)*pow(max(.0,dot(n,normalize(vec3(.81,.59,-.54)))),8.)*.52;
    col+=.014*fre*vec3(.4,.68,1.);
  #endif
  #ifdef Windows
    float rooms=hash(floor(p*vec2(2.,2.35)));
    float div=hash(floor(p*vec2(5.,4.)));
    col*=vec3(1.32,1.03,.82)*(.85+1.54*rooms)*(.93+.07*sin(2.*OMEGA*seconds+rooms*18.));
    col*=.34+.84*div;
    float lightShelf=smoothstep(.06,.19,abs(fract(p.x*2.)-.59));
    float rail=1.-smoothstep(.015,.088,abs(fract(p.y*2.05)-.74));
    col*=(.87+.13*lightShelf)*(.99-.23*rail);
    col+=vec3(.009,.018,.044);
  #endif
  #ifdef Beacon
    float cool=smoothstep(.01,.31,tint.b-tint.r);
    col=mix(tint,vec3(.093,.17,.21),cool*.69);
    col*=mix(1.92,.74,cool)+.11*sin(3.*OMEGA*seconds+world.x*.13)+.31*pulse;
    col+=tint*tint*.31*(1.-cool);
  #endif
  #ifdef Rail
    float train=fract(st.x*.73-.125*seconds);
    col*=.56+2.9*exp(-pow(abs(train-.47)*24.,2.));
  #endif
  ${mediaFragment}
  #ifdef Orrery
    col*=1.04+.25*cos(10.*OMEGA*seconds-4.*world.x)+.4*pulse;
  #endif
  #ifdef Prism
    vec3 q=normalize(world-vec3(1.93,5.91+.045*sin(seconds*OMEGA*6.),-29.));
    float currents=drift(q.xy*5.+q.z*1.67,vec2(.26,.19));
    float layer=drift(q.zy*7.+q.x*3.+currents*1.48,vec2(-.46,-.19));
    float foam=drift(q.xy*11.+q.z*7.+layer*2.,vec2(.0,.85));
    float trace=pow(1.-abs(foam-.47),29.);
    vec3 reflected=localSky(cityProbe,refl,.5);
    vec3 bent=refract(-eye,n,.739);
    vec3 inner=localSky(cityProbe,bent,.98);
    col=vec3(.014,.19,.29)*(.23+.77*currents);
    col+=inner*vec3(.19,.66,.9)+vec3(.14,.55,.61)*trace*(.44+currents+layer);
    col+=vec3(.41,1.66,1.92)*(.22+.19*pulse)*pow(abs(dot(q,eye)),9.)*layer;
    col+=reflected*(.36+.83*fre)+vec3(.34,1.04,1.24)*fre;
    col+=vec3(.93,1.06,1.2)*pow(max(0.,dot(refl,normalize(vec3(-.37,.49,.62)))),55.)*2.24;
    col+=vec3(.93,1.06,1.2)*pow(max(0.,dot(refl,normalize(vec3(.33,.16,-.9)))),162.)*2.92;
  #endif
  #ifdef Veil
    float fil=drift(vec2(st.x*3.6,st.y*3.),vec2(0.,-2.6));
    float streak=drift(vec2(st.x*8.9+fil*.37,st.y*8.),vec2(0.,-6.4));
    float thread=drift(vec2(st.x*2.3,st.y*2.),vec2(0.,-1.9));
    vec3 m=normalize(refl+.23*vec3(fil-.5,streak-.5,thread-.5));
    float fall=clamp(st.y,.0,1.);
    float edge=pow(1.-fall,5.)+.84*pow(fall,5.);
    float w=.56*fil+.44*streak;
    col=mix(vec3(.046,.089,.126),vec3(.81,.98,1.07),w*w)*(.81+fre*.4);
    col+=.65*localSky(cityProbe,m,.79)+vec3(.35,.48,.52)*edge;
    col+=vec3(.7,.83,.95)*pow(streak,5.);
    gl_FragColor=vec4(col,.05+.39*w+.11*thread+.13*edge);
    return;
  #endif
  #ifndef Midnight
    col=mist(col,world);
  #endif
  gl_FragColor=vec4(clamp(col,vec3(.0),vec3(6.)),1.);
}`;
