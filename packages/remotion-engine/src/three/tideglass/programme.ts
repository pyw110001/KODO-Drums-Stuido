import * as THREE from 'three';

export const media=[
  ['Tidus','Bahamut'],
  ['Auron','Shiva'],
  ['Yuna','Ifrit']
] as const;
export const programmes=['自动轮播','人物','召唤兽'] as const;
export type Programme=0|1|2;
export const period=12;
export const transition=1.36;
export const delay=[3.7,4.1,4.5] as const;

/** Values represent reveal progress, not LED output. Both endpoints are held
 * long enough for a clean loop across the cut, including when seeking backwards. */
export function cue(t:number,mode:Programme,out:THREE.Vector3){
  if(mode!==0)return out.setScalar(mode===2?1:0);
  const phase=((t%period)+period)%period;
  for(let i=0;i<3;i++){
    const u=(phase-delay[i])/transition;
    const v=(phase-delay[i]-period/2)/transition;
    out.setComponent(i,THREE.MathUtils.clamp(u,0,1)-THREE.MathUtils.clamp(v,0,1));
  }
  return out;
}

export const mediaUniforms=/* glsl */ `
uniform vec3 mediaCue;
uniform sampler2D secondPoster;
uniform samplerCube crystalProbe;
// Reflected colour near the three display housings also follows the show.
vec3 spill(vec3 w){
  vec3 d=vec3(length(w-vec3(-17.6,8.4,-30.3)),length(w-vec3(14.7,7.5,-43.9)),length(w-vec3(21.7,10.7,-40.4)));
  vec3 s=exp(-.18*d);
  vec3 f=smoothstep(vec3(.12),vec3(.88),mediaCue);
  return mix(vec3(.25,.57,.78),vec3(.96,.24,.11),f.x)*s.x
       + mix(vec3(.89,.18,.04),vec3(.22,.56,1.),f.y)*s.y
       + mix(vec3(.62,.39,.84),vec3(1.,.22,.032),f.z)*s.z;
}
vec3 localSky(samplerCube hero,vec3 dir,float level){
  vec3 a=textureLod(hero,dir,level).rgb;
  vec3 b=textureLod(crystalProbe,dir,level).rgb;
  float weight=mix(mediaCue.x,mix(mediaCue.y,mediaCue.z,smoothstep(-.52,-.25,dir.z)),smoothstep(-.22,.18,dir.x));
  return mix(a,b,smoothstep(.08,.92,weight));
}
`;

export const mediaFragment=/* glsl */ `
  #if defined(Tidus) || defined(Auron) || defined(Yuna)
    #ifdef Tidus
      float progress=mediaCue.x;
      vec3 rimColor=vec3(.97,.65,.28);
      vec2 gridRate=vec2(350.,240.);
    #elif defined(Auron)
      float progress=mediaCue.y;
      vec3 rimColor=vec3(.27,.75,1.);
      vec2 gridRate=vec2(170.,250.);
    #else
      float progress=mediaCue.z;
      vec3 rimColor=vec3(1.,.47,.12);
      vec2 gridRate=vec2(245.,360.);
    #endif
    // Two complete, stationary designs mapped to the curved screen. Only the
    // light boundary travels, so the two sets of eyes never blend for long.
    vec2 artworkUV=st;
    float turn=progress*1.68-.34;
    float wave=noise2(vec2(st.x*9.+2.*progress,st.y*7.));
    float dist=turn-(.76*st.x+.24*st.y+.074*(wave-.5));
    float edge=exp(-abs(dist)*41.)*smoothstep(.0,.22,progress)*smoothstep(.0,.22,1.-progress);
    float reveal=smoothstep(-.13,.13,dist);
    vec3 subject=texture2D(image,artworkUV).rgb;
    vec3 aeon=texture2D(secondPoster,artworkUV).rgb;
    #ifdef Auron
      subject*=1.17;
    #endif
    #ifdef Yuna
      aeon*=vec3(1.44,1.02,.86);
    #endif
    vec2 pixels=st*gridRate;
    vec2 m=1.-smoothstep(vec2(.13),vec2(.76),fwidth(pixels));
    float panel=1.-.039*dot(m,1.+cos(TAU*pixels));
    col=mix(subject,aeon,reveal)*panel;
    float sweep=pow(.5+.5*cos((.15*st.x+.64*st.y-seconds/6.)*TAU),16.);
    col*=.97+.088*sweep+.055*pulse;
    col=col*vec3(1.,1.02,1.08)+vec3(.008,.013,.028)+fre*.022;
    col+=rimColor*edge*(.19+1.3*pow(hash(floor(vec2(dist*72.,st.y*137.))),7.));
    // Narrow bevel shadow around the recessed LED panels.
    float border=min(min(st.x,1.-st.x),min(st.y,1.-st.y));
    col*=.76+.24*smoothstep(.0,.024,border);
  #endif
`;
