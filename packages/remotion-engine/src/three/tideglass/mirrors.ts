import {optics} from './district.js';

/** The two reflecting surfaces use independent projections. Both are hidden
 * when the world is drawn into their targets, avoiding an infinite recursion. */
export const mirrors=/* glsl */ `
${optics}
uniform sampler2D image;
uniform mat4 reflectionMatrix;
uniform sampler2D reflectionMap;
varying vec2 st;
varying vec3 tint,world,N;
vec3 reflection(vec2 p,float blur){
  return textureLod(reflectionMap,clamp(p,vec2(.002),vec2(.998)),max(0.,blur)).rgb;
}
void main(){
  vec4 clip=reflectionMatrix*vec4(world,1.);
  vec2 q=clip.xy/clip.w*.5+.5;
  vec2 x=world.xz;
  vec3 eye=normalize(cameraPosition-world);
  float f=pow(1.-abs(eye.y),4.);
  float d=length(x-CENTER);
  vec3 c=tint;
  #ifdef Promenade
    vec2 cell=floor((x-vec2(.186,0.))/1.55+.00001);
    float tile=hash(cell);
    vec2 dt=max(vec2(.00001),fwidth(st));
    vec2 edge=.5-abs(st-.5);
    vec2 joint=1.-smoothstep(.0035-.52*dt,.0035+.52*dt,edge);
    vec2 bevel=1.-smoothstep(.0085-.5*dt,.0085+.5*dt,edge);
    float gap=max(joint.x,joint.y);
    float bevelEdge=max(bevel.x,bevel.y)-gap;
    vec2 p=x*1.74;
    vec2 k=vec2(noise2(p*2.5),noise2(p*3.6-32.1))-.5;
    vec2 grainUV=vec2(.75*x.x+.66*x.y,-.66*x.x+.75*x.y)*.223;
    vec2 stoneUV=grainUV+vec2(tile,hash(cell+27.));
    // A stochastic second sample breaks repetition on neighbouring slabs.
    vec3 detail=texture2D(image,stoneUV).rgb;
    detail=.63*detail+.37*texture2D(image,-grainUV.yx*.51+tile).rgb;
    float micro=noise2(x*125.)-.5;
    float grain=noise2(x*44.)-.5;
    float grit=clamp((detail.r-.123)*2.65,-.39,.52);
    float wetpatch=.5*noise2(x*1.26+k*.36)+.23*noise2(p*3.7)+.13*noise2(p*9.5)+.13*(tile-.32)+.08*grain;
    float wet=smoothstep(.382,.607,wetpatch+.061*micro+.124*grit);
    vec2 dc=vec2(hash(cell+17.),hash(cell+117.))-.5;
    vec2 ripple=(k+vec2(.56*grain+.34*grit,.36*micro+.72*grit))*(.0036+.025*(1.-wet))+dc*.0037;
    ripple.y*=1.95;
    vec2 uv=q+ripple;
    float rough=.62+(1.-wet)*2.17+tile*.36+.78*(1.-f);
    vec2 smear=vec2(.0008*grain,.0028+.020*(1.-wet));
    vec3 r=.52*reflection(uv,rough)+.15*(reflection(uv+smear*.56,rough+.17)+reflection(uv-smear*.56,rough+.17));
    r+=.09*(reflection(uv+smear*1.66,rough+.63)+reflection(uv-smear*1.66,rough+.63));
    float vein=pow(max(0.,1.-abs(noise2(stoneUV*vec2(4.,1.7)+k*.19)-.5)*9.),4.);
    float dry=1.-wet;
    c=mix(vec3(.01,.013,.019),detail*vec3(.223,.259,.331),.22+.81*dry);
    c*=mix(.71,1.31,tile)*(.86+.3*grain+.21*micro-.27*vein);
    c+=r*vec3(1.,.97,.97)*(.081+.32*f+.211*wet)*(.79+.31*grain+.16*grit+.15*micro);
    // Warm recessed brass housings reflected at their measured azimuths.
    vec2 rim=x-CENTER;
    float a=atan(rim.x,rim.y);
    float edgeDist=max(.0,d-13.28);
    float contact=(fract(a/(TAU/20.)+.5)-.5)*(TAU/20.)*d;
    float lamp=exp(-.54*edgeDist)*exp(-abs(contact)*2.51);
    vec3 amber=vec3(1.,.515,.156);
    c+=amber*lamp*(.36+.14*grain+.51*grit);
    c+=amber*lamp*pow(max(.0,.9*grain+1.19*grit),3.)*2.6;
    float plant=min(length(x-vec2(-11.15,-17.53)),length(x-vec2(13.14,-17.4)));
    c*=.31+.69*smoothstep(.0,.91,min(edgeDist,plant-2.03));
    c*=1.-gap*.87;
    c+=vec3(.092,.095,.104)*bevelEdge*(.52+.69*dc.y+.42*grit)*(.53+wet)*(.49+dot(r,vec3(.3)));
    // Two curving bronze expansion inlays and a concentric drainage channel.
    vec2 fillet=vec2(abs(x.x-.49)-14.,x.y+1.34);
    float line=length(fillet)-12.93;
    float fw=max(.0001,fwidth(line));
    float band=1.-smoothstep(.074-.44*fw,.074+.55*fw,abs(line));
    float arc=abs(atan(fillet.y,-fillet.x))*12.93;
    float spiral=abs(abs(line)-.036*abs(sin(arc*18.)));
    float wire=1.-smoothstep(.0065-.61*fw,.009+.49*fw,spiral);
    float lip=1.-smoothstep(.006-.49*fw,.008+.5*fw,abs(abs(line)-.064));
    float fold=1.-smoothstep(.004-.5*fw,.007+.55*fw,abs(abs(line)-.093));
    float shell=1.-smoothstep(.084-fw*.5,.084+fw*.5,abs(line));
    vec3 metal=(vec3(.27,.163,.065)*(.68+grain*.41+grit+.31*micro)+r*vec3(.91,.78,.41))*(.74+.45*tile);
    c=mix(c,vec3(.008,.008,.009)+r*.16,shell);
    c=mix(c,metal,clamp(max(fold,max(wire,lip)*band),0.,1.));
    float fwd=fwidth(d);
    float slot=1.-smoothstep(.116-.55*fwd,.116+.52*fwd,abs(d-13.84));
    float teeth=smoothstep(.11,.47,abs(fract(a*236.)-.5));
    c=mix(c,vec3(.005)+mix(metal*.63,r*.31,teeth)*(.35+.63*teeth),slot);
    c=mix(c,metal,1.-smoothstep(.023,.027+fwd*.43,abs(d-13.53)));
  #endif
  #ifdef Pool
    float t=seconds;
    float a=atan(x.x-CENTER.x,x.y-CENTER.y);
    float pitch=TAU/32.;
    float da=(fract(a/pitch-.38+.5)-.5)*pitch;
    float dl=length(vec2(da*11.46,d-11.46));
    float db=(fract(a/(TAU/24.)-.60+.5)-.5)*(TAU/24.);
    float inner=length(vec2(db*8.93,d-8.93));
    float end=length(vec2((fract((a-.122)/(2.*pitch)-.19+.5)-.5)*2.*pitch*7.03,d-7.03));
    float splash=min(min(dl,inner),min(end,abs(d-3.42)));
    vec2 w=vec2(drift(x*3.,vec2(.39,.54)),drift(x*6.,vec2(-.42,-.36)))-.5;
    w+=.42*(vec2(drift(x*13.,vec2(-.79)),drift(x*18.,vec2(.89)))-.5);
    w+=.20*sin(splash*22.+8.*w-t*TAU)*exp(-splash*.86);
    vec2 uv=q+w*vec2(.019,.067);
    vec3 r=reflection(uv,1.0);
    float froth=exp(-splash*3.9)*(.75+.52*drift(x*48.,vec2(.68)));
    float halo=exp(-abs(d-11.37)*.78);
    float caustic=pow(abs(sin(27.*d+w.x*9.+8.*OMEGA*t)*sin(a*141.+w.y*9.)),5.);
    c=tint*vec3(.14,.39,.29)+r*vec3(.44,.73,.79)*(.43+.46*f);
    c+=vec3(.041,.52,.53)*halo*(.32+.88*caustic);
    c+=vec3(.46,1.56,1.72)*froth*(1.+pulse*.4);
    c+=vec3(.053,.23,.28)*caustic;
  #endif
  gl_FragColor=vec4(c,1.);
}`;
