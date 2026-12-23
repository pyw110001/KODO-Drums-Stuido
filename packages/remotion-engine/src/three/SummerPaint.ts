// World-space brush work is attached to the surfaces, not the screen.
// Only the summer variants compile these material-specific fragments.
export function summerPaint(material: string, category: string): string {
  const label = material.toLowerCase();
  if (category === 'coastal_sky')
    return `
    vec3 ray = normalize(vAnimeWorldPos-cameraPosition);
    vec3 p=vec3(ray.x*8.,(ray.y-.20*ray.x)*23.,ray.z*7.);
    float brush = animeValueNoise3(p*4.5)*.24 + animeValueNoise3(p*15.)*.105;
    float cloud = .48*animeValueNoise3(p)+.18*animeValueNoise3(p*2.)+brush;
    float shape=smoothstep(.48,.56,cloud);
    vec3 blue=mix(vec3(.18,.62,1.45),vec3(.030,.27,.79),smoothstep(-.045,.20,ray.y));
    vec3 cream=mix(vec3(.82,1.04,1.32),vec3(2.5,2.03,1.58),smoothstep(.50,.655,cloud));
    outgoingLight=mix(blue,cream,shape*.9)+.15*diffuseColor.rgb;
    outgoingLight*=.90+.48*brush;
  `;
  if (category === 'sky')
    return `
    float h=smoothstep(4.4,9.4,vAnimeWorldPos.y);
    vec3 p=vAnimeWorldPos*vec3(.53,1.23,.46);
    float cloud=smoothstep(.39,.68,animeValueNoise3(p)*.72+animeValueNoise3(p*4.)*.28);
    outgoingLight=mix(vec3(2.42,1.95,1.27),vec3(.30,1.01,1.92),h);
    outgoingLight=mix(outgoingLight,vec3(2.6,2.38,2.05),cloud*.42);
  `;
  if (/asphalt|stonewall|retainingwall|roadwhite|seawallconcrete/.test(label))
    return `
    vec3 p=vAnimeWorldPos;
    vec3 q=vec3(p.x-.30*p.y, .17*p.y, p.z+.9*p.y);
    float dry=animeValueNoise3(p*23.)-.5;
    float s=animeValueNoise3(q*2.)*.49+animeValueNoise3(q*7.)*.32+animeValueNoise3(q*24.)*.19;
    float canopy=1.-smoothstep(.50,.59,s+.048*q.x);
    float shadowBand=1.-smoothstep(.62,1.68,abs(q.z-12.75+.72*q.x+.66*animeValueNoise3(q)));
    float nearShade=1.-smoothstep(.73,1.47,abs(q.z-9.6-.42*q.x));
    float mottling=smoothstep(.32,.52,s+.06*dry);
    float shade=clamp(canopy*(1.15*shadowBand+1.25*nearShade)+smoothstep(1.75,2.64,abs(p.x))*.52*canopy,0.,1.);
    shade*=smoothstep(4.5,6.,p.z);
    vec3 sun=outgoingLight*vec3(1.3,1.08,1.08)+vec3(.028,.014,.018);
    vec3 cool=outgoingLight*vec3(.105,.18,.395)+vec3(.014,.021,.042);
    outgoingLight=mix(sun,cool,shade)*(.92+.13*mottling+dry*.38*uPainterlyStrength);
  `;
  if (/enodenbody|enodencream|enodengreen/.test(label))
    return `
    float yellow=smoothstep(.04,.38,diffuseColor.r-diffuseColor.b);
    float streak=animeValueNoise3(vAnimeWorldPos*vec3(2.,8.,.7));
    vec3 warm=outgoingLight*vec3(2.42,1.48,.75)+vec3(.22,.071,.009);
    vec3 green=outgoingLight*vec3(.54,1.14,.81);
    outgoingLight=mix(green,warm,yellow)*(.925+.15*streak);
    outgoingLight+=vec3(.075,.15,.21)*smoothstep(2.4,2.56,vAnimeWorldPos.y)*(1.-yellow);
  `;
  if (label.includes('enodenglass'))
    return `
    vec3 p=vAnimeWorldPos;
    float y=p.y-.14*sin(p.x*.82+p.z*.34);
    float stripe=smoothstep(.70,.77,fract(p.x*.32+p.y*.24));
    outgoingLight=mix(vec3(.012,.046,.086),vec3(.084,.247,.48),smoothstep(1.88,2.76,y));
    outgoingLight+=vec3(.3,.44,.56)*stripe*.49;
    outgoingLight+=vec3(.15,.24,.31)*smoothstep(2.68,2.75,y);
  `;
  if (label.includes('convexmirrorglass'))
    return `
    vec3 d=reflect(normalize(vAnimeWorldPos-cameraPosition),normalize(vAnimeWorldNormal));
    float horizon=smoothstep(.025,.07,d.y+.15*animeValueNoise3(d*8.));
    outgoingLight=mix(vec3(.026,.12,.095),vec3(.51,.94,1.35),horizon);
    outgoingLight+=vec3(.38,.32,.28)*smoothstep(-.61,-.36,-abs(d.x-.26))*(1.-horizon);
  `;
  if (label.includes('summerharbour'))
    return 'outgoingLight = diffuseColor.rgb * .84 + vec3(.18,.22,.24);';
  if (category === 'coastal_enoshima')
    return `
    float pine=animeValueNoise3(vAnimeWorldPos*.66);
    outgoingLight=outgoingLight*vec3(.62,.98,1.42)*(.52+.88*pine)+vec3(.024,.084,.177);
  `;
  if (label.includes('hydrangea')) return 'outgoingLight = outgoingLight * vec3(1.85,1.27,2.34);';
  if (category === 'coastal_foliage' || label.includes('summertree'))
    return `
    float n=animeValueNoise3(vAnimeWorldPos*2.6);
    float tips=smoothstep(.55,.73,n+.17*animeValueNoise3(vAnimeWorldPos*14.));
    outgoingLight=outgoingLight*vec3(.89,.83,.78)+vec3(.005,.018,.049);
    outgoingLight+=diffuseColor.rgb*vec3(1.26,.86,.16)*tips;
  `;
  if (category === 'floor' && label.includes('court'))
    return `
    // Project the north clerestory through the 3x3 mullions using its actual bay pitch.
    vec3 p=vAnimeWorldPos;
    float glassH=(p.z+8.5)*.39/.86;
    float bay=mod(p.x-(p.z+8.5)*.32/.86,3.5)-1.75;
    float grain=animeValueNoise3(p*vec3(2.,1.,31.))-.5;
    float sill=abs(glassH-5.8+.016*grain);
    float beam=(1.-smoothstep(1.02,1.09,sill))*(1.-smoothstep(1.05,1.17,abs(bay)));
    float crossbar=smoothstep(.012,.057,abs(sill-.355))*smoothstep(.013,.061,abs(abs(bay)-.503));
    float penumbra=exp(-sill*sill*.78)*exp(-bay*bay*.75);
    vec3 warm=vec3(1.,.57,.205)*(.57+grain*.08);
    outgoingLight*=vec3(.88,.82,.98);
    outgoingLight+=warm*(beam*crossbar+.27*penumbra);
    // A blurred reflection crosses the polished boards as the viewing angle changes.
    vec3 r=normalize(p-cameraPosition);
    float stretch=max(.01,-r.z);
    float gx=p.x+r.x*(p.z+8.5)/stretch;
    float gy=-r.y*(p.z+8.5)/stretch;
    float window=1.-smoothstep(.6,1.65,abs(mod(gx,3.5)-1.75));
    float sheen=window*exp(-.28*pow(abs(gy-5.8),2.))*smoothstep(.05,.45,stretch);
    outgoingLight+=vec3(.37,.35,.28)*sheen*(.66+grain*.45);
  `;
  if (/truss|railsteel|roofwood/.test(label))
    return 'outgoingLight = outgoingLight*vec3(.56,.68,.91)+vec3(.009,.016,.033);';
  if (/backboardcrimson|rimorange/.test(label))
    return 'outgoingLight = outgoingLight*vec3(2.1,.76,.55)+vec3(.15,.009,.003);';
  if (label.includes('netcord')) return 'outgoingLight += vec3(.54,.48,.41);';
  if (/wallsage|gymdoor|wallupper|pilaster/.test(label))
    return `
    vec3 p=vAnimeWorldPos;
    float inner=animeValueNoise3(p*vec3(9.,2.,3.));
    float h=smoothstep(.35,5.35,p.y);
    outgoingLight*=mix(vec3(.67,.76,1.05),vec3(1.15,1.,.91),h)*(.91+.18*inner);
    outgoingLight+=vec3(.34,.18,.061)*exp(-abs(p.y-4.71)*2.6);
  `;
  return '';
}
