/** Scene and 132 BPM score tests. Only the temporary store below may be written. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  KIRAMEKU_TOKI_PROJECT_ID, LODOSS, getResolvedScene3D, getThemeById, getVerificationCameraOptions,
  projectSceneId, resolveScene3DId, LION, LODOSS_AUDIO_FILE, LODOSS_PROJECT_ID,
  LODOSS_DRAGONS, LODOSS_DRAGON_SHEET, lodossDragon, createLodossScore, getScoreDurationSec,
  computeTimedHits, getPlaybackRhythmTheme, DRUM_PIECE_MAP, createScoreClock,
} from '@kodo/shared';
import { ChibiHihatLayer, allocateChibiStackRows, isChibiHihatPiece, lodossHeadLayout } from '../../../packages/remotion-engine/src/rhythm/ChibiHihatLayer.js';
import { dragonRadii, DRAGON_LIFT } from '../../../packages/remotion-engine/src/rhythm/DragonNotes.js';
import { LODOSS_GAIT, STRIDES_PER_BEAT, atmosphereTime, dragonTime, horseTime } from '../../../packages/remotion-engine/src/three/LodossMotion.js';
import { evaluateLanePoint, offsetOnBeat } from '../../../packages/remotion-engine/src/rhythm/RhythmPathMapping.js';
import { readingDeltaAt } from '../../../packages/remotion-engine/src/rhythm/readingLayout.js';
import type { DatabaseSchema } from '../src/db/store.js';
import { synthesizeProceduralTheme } from '../src/services/aiDirector.js';

const theme = getThemeById(LODOSS);
const scene = getResolvedScene3D(theme);
assert.equal(theme.id, 'lodoss-clouds');
assert.equal(theme.name, '罗德岛战记 · 云海终幕');
assert.equal(scene.arenaLabel, theme.name);
assert.equal(scene.sceneId, 'lodoss_clouds');
assert.equal(scene.arenaModelUrl, '/models/lodoss.glb');
assert.equal(scene.verificationCamera, 'cam04_game_still');
assert.equal(scene.environmentPreviewMode, false);
assert.equal(scene.hihatStyle, 'chibi_lodoss');
assert.equal(scene.noteStyle, 'lodoss_dragons');
assert.equal(scene.rhythmTheme?.ballStyle, 'lodoss_dragons');
assert.equal(getResolvedScene3D(getThemeById(LION)).noteStyle, 'heraldry');
assert.equal(getResolvedScene3D({...theme, scene3d:{...scene, noteStyle:'heraldry'}}).noteStyle, 'lodoss_dragons');
assert.equal(getResolvedScene3D({...theme, scene3d:{...scene, noteStyle:'cyber_core'}}).noteStyle, 'cyber_core');
assert.ok(!/剑|盾/.test(theme.description + JSON.stringify(theme.pieceMotifs)));
assert.deepEqual(LODOSS_DRAGONS.map(d=>d.name), ['迈先','晨曦之星','布拉姆德','艾勃拉','那斯']);
assert.equal(new Set(LODOSS_DRAGONS.map(d=>d.piece)).size,5);
const score = createLodossScore();
const timed = computeTimedHits(score);
const clock = createScoreClock(score);
assert.equal(score.meta.bpm, 132);
assert.equal(LODOSS_AUDIO_FILE, 'adesso-e-fortuna-132.mp3');
assert.equal(score.audio.originalAudioUrl, '/api/assets/' + LODOSS_AUDIO_FILE);
assert.deepEqual(score.audio.mix, {originalGain:1,synthDrumGain:0,clickGain:0});
assert.equal(Math.ceil(60 * getScoreDurationSec(score)), 13400);
assert.equal(timed.length, 1320);
const solo = score.sections.find(s=>s.label==='架子鼓独奏')!;
assert.deepEqual([solo.startMeasure,solo.endMeasure],[60,63]);
assert.ok(Math.abs(clock.toTime(236)-109.217727)<.000002);
assert.ok(Math.abs(clock.toTime(252)-116.490455)<.000002);
const fills = timed.filter(h=>h.measure>=60 && h.measure<64);
assert.equal(fills.length,58);
for (const face of LODOSS_DRAGONS) assert.ok(fills.some(h=>h.piece===face.piece));
for (const h of timed) {
  const drum = ['toms','kick','snare'].includes(DRUM_PIECE_MAP[h.piece].group);
  assert.equal(Boolean(lodossDragon(h.piece)),drum);
  assert.ok(Math.abs(h.globalBeat-clock.toBeat(h.timeSec))<1e-5);
}
const strideAt = (beat: number) => horseTime(beat) * LODOSS_GAIT.stridesPerSecond + LODOSS_GAIT.initialStride;
assert.equal(STRIDES_PER_BEAT * score.meta.bpm, 88);
for (const beat of [-3, 0, 1.5, 168, 252, 360, 483]) {
  const phase = strideAt(beat) - Math.floor(strideAt(beat));
  assert.ok(Math.abs(phase - LODOSS_GAIT.leadContact) < 1e-6, 'Forehoof phase');
}
for (const beat of [-4.279, 0, 112.5, 236, 252, 360, 484]) {
  assert.ok(Math.abs(strideAt(beat+3) - strideAt(beat) - 2) < 1e-6);
  assert.ok(Math.abs(atmosphereTime(beat) - .5*(beat+.155)) < 1e-6);
}
assert.equal(dragonTime(236)%28,4);
assert.equal(dragonTime(252)%28,12);
assert.equal(dragonTime(360)%28,12);
for(let frame=1;frame<13400;frame++) {
  const step=dragonTime(clock.toBeat(frame/60))-dragonTime(clock.toBeat((frame-1)/60));
  assert.ok(step>0 && step<.05);
  const travel=strideAt(clock.toBeat(frame/60))-strideAt(clock.toBeat((frame-1)/60));
  assert.ok(Math.abs(travel-88/3600)<1e-6, 'Uneven gallop on frame '+frame);
}

// Test the posed meshes. Stub only the textures so the real layer can run
// without a browser, and measure the projected bottom of the 166 px face.
const layer = new ChibiHihatLayer();
const textures: Map<string, {dispose(): void}> = Reflect.get(layer, 'atlasTextures');
for (const id of ['lodoss', 'lion']) textures.set(id, {dispose() {}});
const hats = timed.filter(h => isChibiHihatPiece(h.piece));
const lens = 1 / Math.tan(Math.PI / 9);
const cymbalTheme = getPlaybackRhythmTheme(theme,scene.sceneId!,score);
const speed = cymbalTheme.beatSpacing ?? 1;
const { minGapBeats } = lodossHeadLayout(speed, lens);
const seats = allocateChibiStackRows(timed, minGapBeats, true);
assert.equal(seats.length, 726);
assert.ok(seats.every(s => s.stack === 0), 'Eighth notes should share the edge');
const firstHat = [hats[0]];
const visibleHeads = () => layer.group.children.filter(m => m.visible && m.renderOrder === 6);
let measured = 0;
let maxAngle = 0;
for (const curvature of [0, .45, 1.8]) {
  for (const spacing of [.6, speed, 1]) {
    for (const delta of [-1.6, 0, 2.4, 5.1]) {
      const beat = firstHat[0].globalBeat - delta;
      const time = clock.toTime(beat);
      const layout = { ...cymbalTheme, laneCurvature: curvature, beatSpacing: spacing,
        noteScrollRate: spacing, readingDelta: readingDeltaAt(timed,beat,spacing) };
      layer.update(firstHat, beat, time, layout, 'lodoss', lens);
      const [mesh] = visibleHeads();
      assert.ok(mesh?.visible);
      const point = (u: number, v: number) => mesh.localToWorld(mesh.position.clone().set(u, v, 0));
      const x = 117 / 256 - .5;
      const center = point(x,0);
      const left = point(x - .25,-83 / 256);
      const right = point(x + .25,-83 / 256);
      const line = (d: number) => evaluateLanePoint(d, 8, layout, time).position;
      const a = line(delta - .025), b = line(delta + .025), anchor = line(delta);
      const slope = (b.y/b.z - a.y/a.z) / (b.x/b.z - a.x/a.z);
      const tangent = (right.y-left.y)/(right.x-left.x);
      assert.ok(Math.abs(tangent - slope) < .0002, 'Avatar base should follow the visible staff');
      assert.ok(Math.abs(center.x/center.z - anchor.x/anchor.z) < 1e-7, 'Atlas padding changed the hit time');
      const clearance = (anchor.y/anchor.z - left.y/left.z - tangent * (anchor.x/anchor.z - left.x/left.z))
        * lens * 540 / Math.hypot(1,tangent);
      assert.ok(clearance > 6 && clearance < 12, 'Resting edge gap in HD: '+clearance);
      if (delta < 0 && curvature === 1.8) assert.ok(tangent < 0);
      if (delta > 2 && curvature === 1.8) assert.ok(tangent > 0);
      maxAngle = Math.max(maxAngle, Math.abs(Math.atan(tangent) * 180 / Math.PI));
      measured++;
    }
  }
}
assert.ok(maxAngle > 5);
layer.update(firstHat,firstHat[0].globalBeat,firstHat[0].timeSec,cymbalTheme,'lion',lens);
assert.equal(visibleHeads()[0].rotation.z,0,'Pooled sprite kept the previous atlas angle');
layer.dispose();
console.log('OK:',hats.length,'cymbals on the staff,',measured,'projected poses, max angle',maxAngle.toFixed(2),'degrees');
// Check every simultaneous pair and every consecutive pair near the timing line.
const drums=timed.filter(h=>lodossDragon(h.piece));
let pairs=0;
for (const curvature of [.45,1.8]) {
  const rhythm=getPlaybackRhythmTheme(theme,scene.sceneId!,score);
  const read={...rhythm,laneCurvature:curvature};
  for (const hit of drums) {
    const beat=hit.globalBeat;
    const group=drums.filter(h=>h.globalBeat>=beat && h.globalBeat<beat+1.1)
      .map(h=>({deltaBeat:h.globalBeat-beat,staffSlot:DRUM_PIECE_MAP[h.piece].staffSlot}));
    if(group.length<2)continue;
    const config={...read,readingDelta:readingDeltaAt(timed,beat,read.beatSpacing)};
    const radii=dragonRadii(group,config,hit.timeSec);
    const anchors=group.map(d=>{
      const p=evaluateLanePoint(d.deltaBeat,d.staffSlot,config,hit.timeSec);
      return offsetOnBeat(p.position,p.normal,DRAGON_LIFT);
    });
    const a=anchors[0];
    assert.ok(Math.abs(a.x)<.000001 && radii[0]>0);
    for(let j=1;j<anchors.length;j++){
      const b=anchors[j];
      const distance=Math.max(Math.abs(a.x/a.z-b.x/b.z),Math.abs(a.y/a.z-b.y/b.z));
      assert.ok(radii[0]/-a.z+radii[j]/-b.z<distance);
      pairs++;
    }
  }
}
assert.ok(pairs>400);
console.log('OK: 132 BPM,',timed.length,'events, 4 solo bars, 5 dragons,',pairs,'note pairs');
assert.deepEqual(getVerificationCameraOptions(scene.sceneId).map(c => c.labelZh), [
  '自动运镜', '龙首', '跟骑', '高位', '原画',
]);
assert.equal(resolveScene3DId({ ...scene, sceneId: undefined }), scene.sceneId);
assert.equal(resolveScene3DId({ ...theme, scene3d: undefined }), scene.sceneId);
for (const text of ['罗德岛战记', '羅德斯島戰記', '云海终幕', 'ロードス島戦記', 'Record of Lodoss War']) {
  assert.equal(synthesizeProceduralTheme(text).scene3d?.sceneId, scene.sceneId, text);
}

const root = fileURLToPath(new URL('../../../', import.meta.url));
const web = (name: string) => fs.readFileSync(path.join(root, 'apps/web/public', name));
function asset(name: string): Buffer {
  const src = web(name);
  const target = fs.readFileSync(path.join(root, 'packages/remotion-engine/public', name));
  assert.ok(src.equals(target), 'Web/Remotion asset mismatch: ' + name);
  return src;
}
const dragonSheet = asset(LODOSS_DRAGON_SHEET.slice(1));
assert.equal(dragonSheet.toString('ascii', 1, 4), 'PNG');
assert.deepEqual([dragonSheet.readUInt32BE(16),dragonSheet.readUInt32BE(20)],[1536,1024]);
assert.equal(dragonSheet[25],6); // RGBA
for (const {crop:[x,y,w,h]} of LODOSS_DRAGONS) assert.ok(x>=0 && y>=0 && x+w<=1536 && y+h<=1024);
const sprites = asset('sprites/lodoss.png');
assert.equal(sprites.toString('ascii', 1, 4), 'PNG');
assert.deepEqual([sprites.readUInt32BE(16), sprites.readUInt32BE(20)], [864, 1152]);
assert.equal(web('previews/lodoss-clouds.webp').toString('ascii', 8, 12), 'WEBP');
const glb = asset('models/lodoss.glb');
assert.equal(glb.toString('ascii', 0, 4), 'glTF');
assert.equal(glb.readUInt32LE(4), 2);
assert.equal(glb.readUInt32LE(8), glb.length);
const jsonEnd = 20 + glb.readUInt32LE(12);
const doc = JSON.parse(glb.toString('utf8', 20, jsonEnd));
const bin = glb.subarray(jsonEnd + 8);
assert.equal(bin.length, glb.readUInt32LE(jsonEnd));
assert.equal(doc.buffers.length, 1);
assert.ok(!doc.buffers[0].uri);
assert.equal(doc.images.length, 4);
for (const image of doc.images) {
  assert.ok(!image.uri && doc.bufferViews[image.bufferView].byteLength > 0);
}
const nodes = new Map<string, number>(doc.nodes.map((node: {name:string}, i: number) => [node.name, i]));
for (const name of ['CAM_REFERENCE', 'LastKeep', 'PaintedSea', 'WhiteCourser', 'Gilded_Sea', 'Cornea', 'FarShoulder']) {
  assert.ok(nodes.has(name), name);
}
const gait = doc.nodes[nodes.get('WhiteCourser')!].extras;
assert.deepEqual(gait, LODOSS_GAIT);
const strideFrames = 60 / gait.stridesPerSecond;
assert.equal(strideFrames, 40);
assert.equal(28 * 60 / strideFrames, 42);
const ref = doc.cameras[doc.nodes[nodes.get('CAM_REFERENCE')!].camera].perspective;
assert.ok(Math.abs(ref.aspectRatio - 1902 / 1209) < 1e-6);
assert.ok(Math.abs(1209 / (2 * Math.tan(ref.yfov / 2)) - 2200) < .01);
for (const layer of ['Fathom', 'Haar', 'Spindrift']) {
  const prim = doc.meshes[doc.nodes[nodes.get(layer)!].mesh].primitives[0];
  const mat = doc.materials[prim.material];
  assert.equal(mat.alphaMode, 'BLEND');
  assert.ok(mat.pbrMetallicRoughness.baseColorTexture);
  assert.equal(doc.accessors[prim.attributes.COLOR_0].type, 'VEC4');
  assert.equal(doc.accessors[prim.attributes.TEXCOORD_0].type, 'VEC2');
}

// A missing action or an exporter dropping a morph can still produce a valid container.
assert.equal(doc.animations.length, 1);
const clip = doc.animations[0];
const motion = new Map<string, Float32Array>();
const frames = 28 * 60 + 1;
function floats(index: number) {
  const accessor = doc.accessors[index];
  const v = doc.bufferViews[accessor.bufferView];
  assert.equal(accessor.componentType, 5126);
  assert.ok(!v.byteStride && !accessor.sparse);
  const dim = ({ SCALAR: 1, VEC3: 3, VEC4: 4 } as Record<string, number>)[accessor.type];
  assert.ok(dim > 0);
  return new Float32Array(bin.buffer, bin.byteOffset + (v.byteOffset ?? 0) + (accessor.byteOffset ?? 0),
    dim * accessor.count);
}
for (const {target, sampler} of clip.channels) {
  const name = doc.nodes[target.node].name + '/' + target.path;
  const {input, output} = clip.samplers[sampler];
  const t = floats(input), values = floats(output);
  assert.equal(t.length, frames);
  assert.ok(t.every((x, i) => Math.abs(x - i / 60) < 2e-6), name);
  const width = values.length / frames;
  assert.ok(Number.isInteger(width) && values.every(Number.isFinite));
  for (let c = 0; c < width; c++) {
    assert.ok(Math.abs(values[c] - values[values.length - width + c]) < .0001, 'Loop seam: ' + name);
  }
  motion.set(name, values);
}
for (const mesh of ['Aurum', 'Whisker_0', 'ReinNear', 'ReinFar', 'BlueMantle', 'SunlitLocks', 'SilverTail']) {
  const values = motion.get(mesh + '/weights')!;
  assert.ok(values.some(x => Math.abs(x - values[0]) > .01), mesh);
}
const ascent = motion.get('Ascent/translation')!;
assert.ok(ascent[1050 * 3 + 1] - ascent[26 * 60 * 3 + 1] > 5);
for (const leg of ['Fore_L', 'Fore_R', 'Hind_L', 'Hind_R']) {
  const hoof = motion.get(leg + '_Hoof/translation')!;
  const x = Array.from({length:strideFrames}, (_, i) => hoof[i * 3]);
  assert.ok(Math.max(...x) - Math.min(...x) > 1.4);
  for (let i = strideFrames * 3; i < hoof.length; i++) {
    assert.ok(Math.abs(hoof[i]-hoof[i-strideFrames*3]) < .0001, leg+' stride mismatch');
  }
  // Guard against a fast toe flick even if the overall clip frequency is correct.
  for (const part of (leg.startsWith('Fore') ? ['Blade','Radius'] : ['Thigh','Gaskin']).concat(['Cannon','Hoof'])) {
    const rotations = motion.get(leg + '_' + part + '/rotation')!;
    for (let i = 4; i < rotations.length; i += 4) {
      let dot = 0;
      for (let j = 0; j < 4; j++) dot += rotations[i+j] * rotations[i+j-4];
      const deg = 2 * Math.acos(Math.min(1, Math.abs(dot))) * 180 / Math.PI;
      assert.ok(deg < 14, leg + ' ' + part + ' snaps by ' + deg.toFixed(2) + ' degrees');
    }
  }
}

console.log('OK: 42 strides in 28 s, 88 per minute at 132 BPM, all 16 leg joints checked');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kodo-lodoss-'));
process.env.KODO_DATA_DIR = tmp;
try {
  const { LocalStore, store } = await import('../src/db/store.js');
  const original = store.getProject(KIRAMEKU_TOKI_PROJECT_ID)!;
  const file = path.join(tmp, 'db.json');
  const old: DatabaseSchema = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(!old.projects.some(p => p.themeId === LODOSS));
  old.themes = old.themes.filter(t => t.id !== LODOSS);
  fs.writeFileSync(file, JSON.stringify(old));
  const migrated = new LocalStore();
  assert.equal(migrated.getTheme(LODOSS)?.name, theme.name);
  assert.deepEqual(migrated.listProjects().map(p => p.id).sort(), old.projects.map(p => p.id).sort());
  const switched = migrated.changeProjectScene(original.id, LODOSS)!;
  assert.equal(switched.originalThemeId, original.themeId);
  assert.equal(projectSceneId(switched), LODOSS);
  const opened = new LocalStore();
  const saved = opened.getProject(original.id)!;
  assert.equal(saved.themeId, LODOSS);
  assert.deepEqual(saved.score, JSON.parse(JSON.stringify(original.score)));
  assert.equal(opened.changeProjectScene(original.id, original.themeId)?.originalThemeId, undefined);
  assert.equal(new LocalStore().getProject(original.id)?.themeId, original.themeId);
  const oldDb: DatabaseSchema = JSON.parse(fs.readFileSync(file, 'utf8'));
  const stored=oldDb.themes.find(t=>t.id===LODOSS)!;
  stored.scene3d!.noteStyle='heraldry';
  stored.scene3d!.rhythmTheme!.ballStyle='heraldry';
  stored.scene3d!.camera3d.gymExposure=1.1;
  fs.writeFileSync(file, JSON.stringify(oldDb));
  // Empty sentinel only in this sandbox. Test that an optional local file
  // appearing after initialization seeds the project once and preserves edits.
  fs.writeFileSync(path.join(tmp,'assets',LODOSS_AUDIO_FILE),'');
  const withMusic=new LocalStore();
  assert.equal(withMusic.getTheme(LODOSS)?.scene3d?.noteStyle,'lodoss_dragons');
  assert.equal(withMusic.getTheme(LODOSS)?.scene3d?.camera3d.gymExposure,1.1);
  const song=withMusic.getProject(LODOSS_PROJECT_ID)!;
  assert.equal(song.score.meta.bpm,132);
  assert.equal(song.score.audio.originalAudioPath,path.join(tmp,'assets',LODOSS_AUDIO_FILE));
  const cut={...song.score,hits:song.score.hits.slice(1)};
  withMusic.updateProject(song.id,{score:cut});
  const again=new LocalStore();
  assert.equal(again.listProjects().filter(p=>p.id===song.id).length,1);
  assert.deepEqual(again.getProject(song.id)?.score,cut);
} finally {
  const dir = fs.realpathSync(tmp);
  if (path.dirname(dir) === fs.realpathSync(os.tmpdir()) && path.basename(dir).startsWith('kodo-lodoss-')) {
    fs.rmSync(dir, { recursive:true, force:true });
  }
}
console.log('OK: Lodoss', motion.size, 'closed animation channels, camera, four legs, fog, sprites, scene migration');
console.log('GLB sha256', createHash('sha256').update(glb).digest('hex'));
