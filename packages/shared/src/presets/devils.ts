import type { DrumScoreJSON, DrumHit, DrumPiece, ProjectRecord, SectionMarker } from '../types.js';
import { DMC_PROJECT_ID } from './projectIds.js';
import { DMC, getThemeById } from './themes.js';
import attacks from './devilsAttacks.json';

export { DMC_PROJECT_ID };
export const DMC_AUDIO_FILE = DMC_PROJECT_ID + '.m4a';
export const DMC_DURATION = 216.479;
const bpm = 150;
const offset = .6;
const sections: [number, string, number, SectionMarker['moodTag']][] = [
  [1,'序奏 · 点唱机',.37,'calm_build'], [8,'开场加花',.75,'groove'],
  [9,'吉他独奏',.9,'groove'], [17,'主歌',.78,'groove'], [25,'吉他再现',.9,'groove'],
  [33,'重拍',.88,'groove'], [41,'风炎双刀',.95,'groove'], [47,'连续双踩',1,'explosive_chorus'],
  [57,'人声间奏',.1,'calm_build'], [81,'镲片渐入',.41,'calm_build'],
  [88,'鼓组回归',.98,'explosive_chorus'], [97,'幻影剑',.86,'groove'],
  [105,'合唱',.95,'explosive_chorus'], [117,'终段加花',1,'explosive_chorus'], [121,'尾声',.16,'outro'],
];

export function createDevilsScore(): DrumScoreJSON {
  return {
    version: '1.0',
    meta: {title:'Devils Never Cry (HR Ver.)',artist:'DMC · HR Ver.',animeOrGame:'鬼泣 3 / Devil May Cry 3',
      bpm,timeSignature:[4,4],totalMeasures:134},
    audio: {durationSec:DMC_DURATION, startOffsetSec:offset,warpMarkers:[],
      originalAudioUrl:'/api/assets/'+DMC_AUDIO_FILE,mix:{originalGain:1,synthDrumGain:0,clickGain:0}},
    sections: sections.map(([startMeasure,label,energy,moodTag],i)=>({
      id:'dmc-'+startMeasure,startMeasure,endMeasure:(sections[i+1]?.[0]??135)-1,label,energy,moodTag,
    })),
    hits: attacks.map(([time,piece,strength],index):DrumHit=>{
      const b=(Number(time)-offset)*bpm/60;
      const velocity=Number(strength);
      return {id:'dmc-hit-'+index,measure:1+Math.floor(b/4),beat:1+b%4,piece:piece as DrumPiece,
        velocity,durationBeats:.125,articulation:piece==='hihat_closed'?'closed':velocity>=.9?'accent':'normal'};
    }),
  };
}

export function createDevilsProject(now:string,originalAudioPath?:string):ProjectRecord {
  const score=createDevilsScore();
  if(originalAudioPath) score.audio.originalAudioPath=originalAudioPath;
  else score.audio.originalAudioUrl='';
  return {id:DMC_PROJECT_ID,name:'Devils Never Cry · 鬼泣 3',animeOrGame:score.meta.animeOrGame,
    themeId:DMC,score,createdAt:now,updatedAt:now,sourceType:'audio',thumbnailAccent:getThemeById(DMC).palette.accentPrimary};
}
