import {getBeatsPerMeasure, getSectionAtMeasure, type DrumScoreJSON,
  type TimedDrumHit, type Zoe2Motion} from '@kodo/shared';

const {exp, sin, cos, PI, max, min} = Math;
function ease(x:number) {
  const n=max(0,min(1,x));
  return n*n*(3-2*n);
}

// No state from the previous frame. The studio can seek to a song marker,
// or render workers can evaluate interleaved frames of a chorus in parallel.
function percussion(hits:readonly TimedDrumHit[], t:number) {
  let lo=0, hi=hits.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(hits[mid].timeSec<=t)lo=mid+1;
    else hi=mid;
  }
  let bass=0, edge=0, flare=0, accent=0, crashAge=4, crashTime=0;
  for(let i=lo-1;i>=0;i--){
    const {timeSec,velocity,piece}=hits[i];
    const dt=t-timeSec;
    if(dt>3.3)break;
    const impact=velocity*ease(dt/.052);
    if(piece==='snare')edge=max(edge,impact*exp(-dt*5.4));
    if(piece==='kick')bass=max(bass,impact*exp(-dt*3.45));
    if(piece==='crash_1'||piece==='crash_2'){
      flare=max(flare,velocity*ease(dt/.15)*exp(-dt*1.44));
      if(dt<crashAge){
        crashAge=dt;
        crashTime=timeSec;
      }
    }
    if(piece==='kick'||piece==='crash_1'||piece==='crash_2'){
      accent=max(accent,velocity*exp(-dt*3.8));
    }
  }
  return {bass,edge,flare,accent,crashAge,crashTime};
}

// Crossfade over the two half-bars around each section boundary. The
// one-bar pauses still reach their low point, including at other tempos.
function arrangement(score:DrumScoreJSON,beat:number){
  const bar=1+max(0,beat)/getBeatsPerMeasure(score);
  const boundary=Math.round(bar);
  const at=(i:number)=>getSectionAtMeasure(max(1,min(i,score.meta.totalMeasures)),score.sections);
  const before=at(boundary-1), after=at(boundary);
  const k=ease(bar-boundary+.5);
  const blend=(a:number,b:number)=>a+(b-a)*k;
  // A warm red penumbra marks breaks after the intro. Hide the brightest
  // rays for the drum solos and restore them in time for the downbeat.
  const shadow=(section:typeof before)=>{
    if(section?.moodTag==='drum_solo')return .68;
    if(section?.moodTag==='outro')return .36;
    if(section?.moodTag==='calm_build')return section.startMeasure>score.meta.totalMeasures*.23 ? 1 : .12;
    return 0;
  };
  return {
    power:blend(before?.energy??.55,after?.energy??.55),
    chorus:blend(Number(before?.moodTag==='explosive_chorus'),Number(after?.moodTag==='explosive_chorus')),
    finale:ease((bar/score.meta.totalMeasures-.67)*8),
    hush:blend(shadow(before),shadow(after)),
  };
}

export function lightingAt(score:DrumScoreJSON,hits:readonly TimedDrumHit[],
    mode:Zoe2Motion,t:number,beat:number) {
  const sync=mode==='music';
  const {power,chorus,finale,hush}=sync ? arrangement(score,beat) : {
    power:.47+.19*sin(t*.248),chorus:0,finale:0,hush:0,
  };
  const {bass,edge,flare,accent,crashAge,crashTime}=mode==='ambient'
    ? {bass:0,edge:0,flare:0,accent:0,crashAge:4,crashTime:0} : percussion(hits,t);
  const barPhase=sync ? beat*PI/8 : t*.737;
  const swell=.5+.5*cos(barPhase);
  const end=score.audio.durationSec;
  const gain=mode==='subtle' ? 0 : sync&&end ? .23+.77*ease((end-t)/5.4) : 1;

  // The eastern frame raises its snout, then the western one answers. Their
  // slow mechanical weight transfer is independent of quick percussion.
  const focus=.5+.5*sin(.58*t+.42*sin(.24*t));
  const jackal=.17+.67*focus+.16*swell;
  const west=.16+.52*(1-focus)+.32*(.5+.5*sin(.92*t));
  const drive=.48+.38*power+.14*chorus;
  const heat=.52+.28*sin(t*.31-1.05)+.20*sin(.19*t+.71);
  return {
    gain,power,chorus,finale,hush,swell,heat,accent,
    crashAge:sync?crashAge:4,crashTime:sync?crashTime:0,
    bass:sync?bass:0,edge:sync?edge:0,flare:sync?flare:0,
    eastLift:jackal*drive,westLift:west*drive,
    eastLens:.20+.53*focus**3+.18*swell+.24*chorus+(sync ? .57*flare:0),
    westLens:.22+.43*(1-focus)**3+.14*(1-swell)+.27*chorus+(sync ? .47*edge:0),
  };
}
