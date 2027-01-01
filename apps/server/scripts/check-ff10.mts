/** Check the recorded attacks, all portrait assignments and the local asset pair.
 *  This test never opens a user library. Recorded audio stays optional in Git. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AEONS, AEON_SHEET, FF10_CAST_SHEET, FF10_CAST, aeonForPiece, computeTimedHits, createFF10Project, createFF10Score, createScoreClock,
  FF10_AUDIO_FILE, FF10_AUDIO_SHA256, FF10_BPM, FF10_DURATION, FF10_PROJECT_ID, getPlaybackRhythmTheme,
  getResolvedScene3D, getScoreDurationSec, getThemeById, getVerificationCameraOptions, isAeonCymbal,
  projectSceneId, resolveScene3DId, ZANARKAND, LION,
} from '@kodo/shared';
import { allocateChibiStackRows, chibiAtlasForStyle, getChibiMinGapBeats, isChibiHihatPiece } from '../../../packages/remotion-engine/src/rhythm/ChibiHihatLayer.js';
import { arrangeAeons } from '../../../packages/remotion-engine/src/rhythm/AeonNotes.js';
import { evaluateLanePoint, getBeatSpacing } from '../../../packages/remotion-engine/src/rhythm/RhythmPathMapping.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = (name: string) => fs.readFileSync(path.join(root, name));
const sha = (v: Buffer) => createHash('sha256').update(v).digest('hex');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kodo-ff10-'));
process.env.KODO_DATA_DIR = tmp;
try {
  const theme = getThemeById(ZANARKAND), scene = getResolvedScene3D(theme);
  const { synthesizeProceduralTheme } = await import('../src/services/aiDirector.js');
  for (const text of ['扎纳尔坎德','FF10','Zanarkand','FINAL FANTASY X','最终幻想10']) {
    assert.equal(synthesizeProceduralTheme(text).scene3d?.sceneId,'zanarkand',text);
  }
  assert.equal(scene.sceneId,'zanarkand');
  assert.equal(scene.tideglassProgramme,0);
  assert.equal(scene.verificationCamera,'cam04_game_still');
  assert.equal(scene.environmentPreviewMode,false);
  assert.equal(scene.noteStyle,'aeon_heads');
  assert.equal(scene.hihatStyle,'chibi_ff10');
  assert.equal(chibiAtlasForStyle(scene.hihatStyle!), 'ff10');
  assert.equal(getResolvedScene3D({...theme,scene3d:{...scene,hihatStyle:'chibi_aeons' as never}}).hihatStyle,'chibi_ff10');
  assert.deepEqual(FF10_CAST.map(x=>x.en),['Tidus','Yuna','Auron','Rikku','Lulu','Wakka']);
  assert.equal(scene.rhythmTheme!.ballStyle,'aeon_heads');
  assert.equal(getVerificationCameraOptions('zanarkand').length,5);
  assert.equal(resolveScene3DId({...scene,sceneId:undefined}),'zanarkand');
  assert.equal(resolveScene3DId({...theme,scene3d:undefined}),'zanarkand');
  assert.equal(getResolvedScene3D({...theme,scene3d:{...scene,noteStyle:'cyber_core'}}).noteStyle,'cyber_core');
  assert.equal(getResolvedScene3D(getThemeById(LION)).noteStyle,'heraldry');
  assert.equal(scene.arenaModelUrl,'/models/tideglass.glb');
  const asset=(url:string)=>{
    const bytes=read('apps/web/public'+url);
    assert.ok(bytes.equals(read('packages/remotion-engine/public'+url)),url);
    return bytes;
  };
  const cast=asset(FF10_CAST_SHEET);
  assert.deepEqual([cast.readUInt32BE(16),cast.readUInt32BE(20)],[864,1152]);
  assert.equal(sha(cast),'b8389e429c133a279491d7a908b107cd92da4eec0bfaabb34e52fb9f040c07f7');
  const sheet=asset(AEON_SHEET);
  assert.deepEqual([sheet.readUInt32BE(16),sheet.readUInt32BE(20),sheet[25]],[1536,1024,6]);
  assert.equal(sha(sheet),'2fd4ed354b8b732b4f1a6292f9a7bae49fdbfd27d10343c696dbb76a8963fd05');
  const glb=asset(scene.arenaModelUrl);
  assert.equal(glb.toString('ascii',0,4),'glTF');
  assert.equal(glb.readUInt32LE(8),glb.length);
  const doc=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
  assert.ok(doc.nodes.some((n:{name:string})=>n.name==='CAM_REFERENCE'));
  assert.equal(doc.buffers.length,1);
  assert.ok(!doc.buffers[0].uri);
  for(const name of ['ifrit','shiva','bahamut','tidus','auron','yuna']){
    assert.ok(doc.images.some((img:{name:string,bufferView:number})=>
      img.name.toLowerCase().includes(name)&&doc.bufferViews[img.bufferView].byteLength>0),name);
  }
  assert.equal(read('apps/web/public/previews/ff10-zanarkand.webp').toString('ascii',8,12),'WEBP');
  const raw=JSON.parse(read('packages/shared/src/presets/ff10Attacks.json').toString('utf8'));
  const score=createFF10Score(), hits=computeTimedHits(score), clock=createScoreClock(score);
  assert.deepEqual(score.audio.mix,{originalGain:1,synthDrumGain:0,clickGain:0});
  assert.equal(score.meta.bpm,FF10_BPM);
  assert.equal(score.meta.totalMeasures,159);
  assert.equal(getScoreDurationSec(score),FF10_DURATION);
  assert.equal(Math.ceil(FF10_DURATION*60),12114);
  assert.equal(score.sections.length,28);
  assert.equal(score.sections.at(-1)!.endMeasure,score.meta.totalMeasures);
  assert.equal(score.sections[0].startMeasure,1);
  score.sections.slice(1).forEach((cue,i)=>assert.equal(cue.startMeasure,score.sections[i].endMeasure+1));
  assert.equal(hits.length,1394);
  assert.equal(hits.length,raw.length);
  assert.equal(new Set(hits.map(h=>h.id)).size,hits.length);
  const count=[0,0,0], castTotals=[0,0,0,0,0,0];
  let metal=0;
  let maxError=0, maxFrameLag=0;
  hits.forEach((h,i)=>{
    assert.ok(i===0||hits[i-1].timeSec<=h.timeSec);
    assert.ok(h.timeSec>=0&&h.timeSec<FF10_DURATION&&h.velocity>0&&h.velocity<=1);
    const [t,p,v]=raw[i];
    maxError=Math.max(maxError,Math.abs(t-h.timeSec),Math.abs(clock.toTime(h.globalBeat)-t));
    const firstAfter=Math.ceil(h.timeSec*60)/60;
    maxFrameLag=Math.max(maxFrameLag,firstAfter-h.timeSec);
    assert.equal(h.piece,p);
    assert.equal(h.velocity,v);
    assert.equal(isChibiHihatPiece(h.piece),isAeonCymbal(h.piece));
    if(isChibiHihatPiece(h.piece)) {
      assert.equal(aeonForPiece(h.piece),undefined);
      castTotals[metal++%6]++;
      return;
    }
    const col=p==='kick'||p==='tom_floor'?0:p==='snare'||p==='tom_mid'?1:2;
    assert.equal(aeonForPiece(h.piece),AEONS[col]);
    count[col]++;
    assert.equal(isAeonCymbal(h.piece),!['kick','snare','tom_mid','tom_floor','tom_high'].includes(p));
  });
  assert.deepEqual(count,[386,232,11]);
  assert.deepEqual(castTotals,[128,128,128,127,127,127]);
  assert.equal(metal,765);
  assert.ok(maxError<1e-9&&maxFrameLag<1/60+1e-9);
  for(const manual of [undefined,.6,.75,1]){
    const cfg={...theme,scene3d:{...scene,rhythmTheme:{...scene.rhythmTheme!,noteScrollRate:manual}}};
    const rhythm=getPlaybackRhythmTheme(cfg,'zanarkand',score);
    assert.equal(rhythm.noteScrollRate,manual??.6);
    const layout=arrangeAeons(hits,getBeatSpacing(rhythm));
    assert.equal(layout.length,hits.length);
    layout.forEach((a,i)=>{
      const hit=hits[i];
      if (isChibiHihatPiece(hit.piece)) {
        assert.equal(a,undefined);
        return;
      }
      assert.ok(a);
      assert.equal(a.column,aeonForPiece(hit.piece)!.column);
      assert.ok(a.gap>0);
      const pos=evaluateLanePoint(0,a.lane,rhythm,hit.timeSec).position;
      assert.ok(Math.abs(pos.x)<1e-5&&Number.isFinite(pos.y)&&pos.z<0,'off-centre '+i);
    });
    const spacing=getBeatSpacing(rhythm);
    const portraits=allocateChibiStackRows(hits,getChibiMinGapBeats(spacing,2.66),spacing<1);
    assert.equal(portraits.length,metal);
    assert.deepEqual(portraits.map(x=>x.hit.id),hits.filter(h=>isChibiHihatPiece(h.piece)).map(h=>h.id));
    const seen=new Set<string>();
    portraits.forEach(({hit,castIndex,slot},i)=>{
      assert.equal(castIndex,i);
      assert.ok(FF10_CAST[castIndex % FF10_CAST.length]);
      assert.ok(!seen.has(hit.id));
      assert.ok(Math.abs(evaluateLanePoint(0,slot,rhythm,hit.timeSec).position.x)<1e-5);
      seen.add(hit.id);
    });
    assert.deepEqual(computeTimedHits(score),hits);
  }
  const client = createFF10Project('2026-12-31T00:00:00.000Z');
  assert.equal(client.score.audio.originalAudioUrl,'');
  assert.equal(projectSceneId({...client,themeId:LION}),ZANARKAND);
  assert.equal(projectSceneId({...client,themeId:LION,originalThemeId:ZANARKAND}),LION);
  const src=path.join(root,'data/assets',FF10_AUDIO_FILE);
  const media=path.join(root,'packages/remotion-engine/public/local-audio',FF10_AUDIO_FILE);
  const {LocalStore,store}=await import('../src/db/store.js');
  assert.equal(store.getProject(FF10_PROJECT_ID),undefined);
  if(fs.existsSync(src)||fs.existsSync(media)){
    assert.equal(sha(fs.readFileSync(src)),FF10_AUDIO_SHA256);
    assert.equal(sha(fs.readFileSync(media)),FF10_AUDIO_SHA256);
    fs.mkdirSync(path.join(tmp,'assets'),{recursive:true});
    fs.copyFileSync(src,path.join(tmp,'assets',FF10_AUDIO_FILE));
    const live=new LocalStore();
    const song=live.getProject(FF10_PROJECT_ID)!;
    assert.equal(song.themeId,ZANARKAND);
    assert.equal(song.score.audio.originalAudioUrl,'/api/assets/'+FF10_AUDIO_FILE);
    assert.deepEqual(song.score.hits,score.hits);
    const edited=structuredClone(song.score);
    edited.hits.pop();
    live.updateProject(song.id,{score:edited});
    const reopened=new LocalStore();
    assert.deepEqual(reopened.getProject(song.id)!.score.hits,edited.hits);
    assert.equal(reopened.listProjects().filter(p=>p.id===song.id).length,1);
  }
  console.log('Zanarkand checks passed', {count,castTotals,metal,maxError,maxFrameLag, recording:fs.existsSync(src)});
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}
