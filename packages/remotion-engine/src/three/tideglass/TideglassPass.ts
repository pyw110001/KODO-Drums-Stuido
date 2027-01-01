import * as THREE from 'three';
import {Pass} from 'three/examples/jsm/postprocessing/Pass.js';
import type {GLTF} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {district,meshVertex} from './district.js';
import {mirrors} from './mirrors.js';
import {makeSpray,columnVertex,columnFragment} from './jets.js';
import {Lens,buffer} from './lens.js';
import {vapor} from './vapor.js';
import {cue,media,type Programme} from './programme.js';

export const views=[
  ['game_orbit','沿池漫游',0,0,0],
  ['cam01_balcony','西侧廊桥',-1,.17,.12],
  ['cam02_courtside','东侧水庭',1,.25,.17],
  ['cam03_baseline','高位俯瞰',-.27,1,.08],
  ['cam04_game_still','广场正面',0,0,0],
] as const;
export type CameraId=typeof views[number][0];
const {clamp}=THREE.MathUtils;
type Mesh=THREE.Mesh<THREE.BufferGeometry,THREE.Material>;
type Mirror={
  plane:Mesh;height:number;projection:THREE.Matrix4;
  target:THREE.WebGLRenderTarget;scale:number;
};

/** Environment pass for the offline player or a linear EffectComposer.
 * It owns the supplied GLTF, with no external asset or audio dependencies.
 * Call update with absolute seconds, including on seeks and offline renders.
 */
export class TideglassPass extends Pass{
  readonly trim=new THREE.Vector3();
  shade=0;
  pulse=0;
  programme:Programme=0;
  private readonly scene=new THREE.Scene();
  private readonly camera=new THREE.PerspectiveCamera();
  private readonly reflected=new THREE.PerspectiveCamera();
  private readonly offset=new THREE.Vector3();
  private readonly focal=new THREE.Vector3();
  private readonly origin=new THREE.Vector3();
  private readonly look=new THREE.Vector3();
  private readonly pivot=new THREE.Vector3(1.93,0,-29);
  private readonly lens:Lens;
  private readonly surfaces:Mirror[]=[];
  private readonly probe:THREE.WebGLCubeRenderTarget;
  private readonly secondProbe:THREE.WebGLCubeRenderTarget;
  private readonly aeonMap={value:null as THREE.CubeTexture|null};
  private readonly probeMap={value:null as THREE.CubeTexture|null};
  private readonly omitFromProbe:THREE.Object3D[]=[];
  private readonly optics={seconds:{value:0},pulse:{value:0},mediaCue:{value:new THREE.Vector3()}};
  private readonly mats=new Map<THREE.Material,THREE.ShaderMaterial>();
  private readonly geometries=new Set<THREE.BufferGeometry>();
  private readonly textures=new Set<THREE.Texture>();
  private readonly rotors:{object:THREE.Object3D;index:number}[]=[];
  private readonly spray:ReturnType<typeof makeSpray>;
  private readonly vapor:ReturnType<typeof vapor>;
  private readonly fov:number;
  private exposure=1;
  private disposed=false;
  constructor(gltf:GLTF,renderer:THREE.WebGLRenderer){
    super();
    this.needsSwap=false;
    const ref=gltf.cameras[0];
    if(!(ref instanceof THREE.PerspectiveCamera))throw Error('CAM_REFERENCE missing');
    gltf.scene.updateMatrixWorld(true);
    ref.getWorldPosition(this.origin);
    ref.getWorldDirection(this.focal).multiplyScalar(29).add(this.origin);
    this.fov=ref.fov;
    this.camera.near=ref.near;this.camera.far=ref.far;
    const hdr=renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
    const samples=Math.min(4,renderer.capabilities.maxSamples);
    this.lens=new Lens(hdr,samples);
    this.probe=new THREE.WebGLCubeRenderTarget(512,{
      type:hdr?THREE.HalfFloatType:THREE.UnsignedByteType,
      minFilter:THREE.LinearMipmapLinearFilter,generateMipmaps:true
    });
    this.secondProbe=new THREE.WebGLCubeRenderTarget(512,{
      type:hdr?THREE.HalfFloatType:THREE.UnsignedByteType,
      minFilter:THREE.LinearMipmapLinearFilter,generateMipmaps:true
    });
    let layout='';
    // There is one recessed poster backing per LED facade in the portable GLB.
    // Resolve them before compiling materials, regardless of glTF node order.
    const backing=new Map<string,THREE.Texture>();
    const faces=new Set<string>();
    gltf.scene.traverse(node=>{
      if(!(node instanceof THREE.Mesh))return;
      const {name,map}=node.material as THREE.MeshBasicMaterial;
      if(!media.some(pair=>pair[1]===name))return;
      if(!map||backing.has(name))throw Error('Missing or duplicate billboard insert: '+name);
      backing.set(name,map);
    });
    const coast={value:null as THREE.Texture|null};
    gltf.scene.traverse(node=>{
      if(!(node instanceof THREE.Mesh))return;
      const src=node.material as THREE.MeshBasicMaterial;
      const name=src.name;
      if(!/^[A-Za-z]\w*$/.test(name)||!node.geometry.attributes.color)throw Error('Bad material on '+node.name);
      const mobile=name==='Jet'||name==='Veil'||name==='Plunge';
      const billboard=media.find(pair=>pair[0]===name);
      if(backing.has(name)){
        node.visible=false;
        this.textures.add(src.map!);
        this.geometries.add(node.geometry);
        src.map!.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
        src.dispose();
        return;
      }
      if(billboard){
        if(!src.map||!backing.has(billboard[1])||faces.has(name))throw Error('Incomplete screen '+name);
        faces.add(name);
      }
      const wet=name==='Promenade'||name==='Pool';
      if(name==='Midnight')coast.value=src.map;
      this.geometries.add(node.geometry);
      let mat=this.mats.get(src);
      if(!mat){
        if(src.map){
          this.textures.add(src.map);
          src.map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
        }
        const uniforms:Record<string,THREE.IUniform>={...this.optics,coast,cityProbe:this.probeMap,
          crystalProbe:this.aeonMap,image:{value:src.map},secondPoster:{value:billboard?backing.get(billboard[1]):null}};
        if(wet){
          const ground=name==='Promenade';
          const plane:Mirror={
            plane:node,height:ground?0:.448,projection:new THREE.Matrix4(),
            target:buffer('Mirror '+name,hdr,true,true),scale:ground?.78:.46
          };
          this.surfaces.push(plane);
          uniforms.reflectionMap={value:plane.target.texture};
          uniforms.reflectionMatrix={value:plane.projection};
        }
        mat=new THREE.ShaderMaterial({
          name,defines:{[name]:1},uniforms,vertexColors:true,side:THREE.DoubleSide,
          transparent:mobile,depthWrite:!mobile,toneMapped:false,forceSinglePass:true,
          vertexShader:name==='Jet'?columnVertex:meshVertex,
          fragmentShader:wet?mirrors:name==='Jet'?columnFragment:district
        });
        this.mats.set(src,mat);
      }
      node.material=mat;
      if(mobile||wet||/^(Orrery|Gimbal|Clock|Outer_basin|Nozzle)/.test(node.name))this.omitFromProbe.push(node);
      if(name==='Jet'){
        layout=node.userData.nozzles;
        node.renderOrder=3;
        node.frustumCulled=false;
      }
      if(name==='Veil')node.renderOrder=2;
      if(name==='Plunge')node.renderOrder=1;
      const indexed=/^(?:Orrery|Gimbal)_(\d+)$/.exec(node.name);
      if(indexed)this.rotors.push({object:node,index:Number(indexed[1])});
    });
    if(!coast.value||this.surfaces.length!==2||!layout||this.rotors.length!==9||
       faces.size!==media.length||backing.size!==media.length){
      throw Error('Incomplete Tideglass model');
    }
    this.spray=makeSpray(layout,this.optics);
    this.vapor=vapor(layout,this.optics);
    this.omitFromProbe.push(this.vapor);
    this.scene.add(gltf.scene,this.spray,this.vapor);
    this.scene.background=new THREE.Color(0x0c112a);
    this.update(0);
  }
  update(seconds:number,cameraId:CameraId='cam04_game_still',orbitSpeed=1,exposure=1){
    const [, ,x,y,z]=views.find(v=>v[0]===cameraId)??views[4];
    // Analytic time keeps the same motion for live playback and offline export.
    const t=cameraId==='game_orbit'?seconds*orbitSpeed*Math.PI/12:0;
    this.offset.set(x+.79*Math.sin(t),y+.15*(1-Math.cos(t)),z+.055*(1-Math.cos(2*t))).add(this.trim);
    seconds=(seconds%24+24)%24;
    this.exposure=clamp(exposure,.1,4.);
    cue(seconds,this.programme,this.optics.mediaCue.value);
    this.optics.seconds.value=seconds;
    this.optics.pulse.value=clamp(this.pulse,0,1);
    const phi=seconds*Math.PI/12;
    const spin=[.61*Math.sin(phi),-phi+.15*Math.sin(2*phi),phi+.27*Math.sin(phi),-.57*Math.sin(2*phi),phi];
    for(const {object,index} of this.rotors){
      object.rotation.set(.064*Math.sin(3*phi+index)-.064*Math.sin(index),spin[index],
        .046*Math.sin(3*phi), 'YXZ');
      object.position.y=5.91+.045*Math.sin(6*phi);
    }
  }
  // Two fixed-time, six-sided captures provide view-dependent reflections
  // of the actual pavilions. Never feed a render target back into itself.
  private captureCity(renderer:THREE.WebGLRenderer){
    const {seconds,pulse,mediaCue}=this.optics;
    const active=mediaCue.value.clone();
    const t=seconds.value,amplitude=pulse.value;
    try{
      seconds.value=pulse.value=0;
      this.spray.visible=false;
      for(const mesh of this.omitFromProbe)mesh.visible=false;
      for(const [i,target] of [this.probe,this.secondProbe].entries()){
        const camera=new THREE.CubeCamera(.15,600,target);
        camera.position.set(1.93,3.61,-29);
        mediaCue.value.setScalar(i);
        camera.update(renderer,this.scene);
      }
      this.probeMap.value=this.probe.texture;
      this.aeonMap.value=this.secondProbe.texture;
    }finally{
      seconds.value=t;pulse.value=amplitude;mediaCue.value.copy(active);
      this.spray.visible=true;
      for(const mesh of this.omitFromProbe)mesh.visible=true;
    }
  }
  private compose(aspect:number){
    const {camera:cam,offset:v,origin:o,focal,pivot}=this;
    const x=clamp(v.x,-1.26,1.26),y=clamp(v.y,-.105,1.16),zoom=clamp(v.z,-.09,.63);
    const narrow=clamp((1.47-aspect)/.9,0,1);
    cam.aspect=aspect;
    // Keep the whole spire at the reference pose on ultrawide screens.
    // Wider viewports reveal the side streets without cropping the skyline.
    cam.fov=this.fov*(1+.18*narrow);
    cam.zoom=1+zoom;
    // Small arc and gentle truck. At zero trim the calibrated eye is exact.
    const a=.193*x;
    cam.position.set(o.x+29*Math.sin(a),o.y+6.4*y,o.z-29*(1.-Math.cos(a))+1.3*y);
    this.look.set(focal.x+1.53*narrow+.64*zoom+1.65*x,
      focal.y+.76*y+.8*zoom+.57*narrow,pivot.z);
    cam.lookAt(this.look);
    cam.updateProjectionMatrix();cam.updateMatrixWorld();
  }
  override render(renderer:THREE.WebGLRenderer,_write?:THREE.WebGLRenderTarget,read?:THREE.WebGLRenderTarget){
    if(this.disposed)throw Error('TideglassPass was disposed');
    const target=this.renderToScreen?null:read;
    if(target===undefined)throw Error('Missing composer read buffer');
    const w=target?.width??renderer.domElement.width,h=target?.height??renderer.domElement.height;
    this.compose(w/h);this.lens.setSize(w,h,this.camera);
    const restoreAuto=renderer.autoClear;
    const restoreXR=renderer.xr.enabled;
    const before=renderer.getRenderTarget();
    const {camera,scene,reflected,look,surfaces}=this;
    let success=false;
    try{
      renderer.xr.enabled=false;
      renderer.autoClear=true;
      if(!this.probeMap.value)this.captureCity(renderer);
      for(const s of surfaces)s.plane.visible=false;
      for(const {height,projection,target:mirror,scale} of surfaces){
        mirror.setSize(Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale)));
        reflected.copy(camera,false);
        reflected.position.y=2*height-camera.position.y;
        reflected.lookAt(look.x,2*height-look.y,look.z);
        reflected.updateMatrixWorld();
        projection.multiplyMatrices(reflected.projectionMatrix,reflected.matrixWorldInverse);
        renderer.setRenderTarget(mirror);
        renderer.render(scene,reflected);
      }
      for(const s of surfaces)s.plane.visible=true;
      renderer.setRenderTarget(this.lens.main);
      renderer.render(scene,camera);
      this.lens.finish(renderer,target,this.exposure,clamp(this.shade,0,1));
      success=true;
    }finally{
      if(!success)renderer.setRenderTarget(before);
      for(const s of surfaces)s.plane.visible=true;
      renderer.autoClear=restoreAuto;
      renderer.xr.enabled=restoreXR;
    }
  }
  override dispose(){
    if(this.disposed)return;
    this.disposed=true;
    this.scene.clear();
    this.lens.dispose();
    this.surfaces.forEach(s=>s.target.dispose());
    this.surfaces.length=0;
    this.probe.dispose();this.secondProbe.dispose();this.aeonMap.value=null;this.probeMap.value=null;this.omitFromProbe.length=0;
    this.rotors.length=0;
    this.mats.forEach((m,src)=>{m.dispose();src.dispose()});this.mats.clear();
    this.geometries.forEach(g=>g.dispose());this.geometries.clear();
    this.textures.forEach(t=>t.dispose());this.textures.clear();
    this.spray.geometry.dispose();this.spray.material.dispose();
    this.vapor.geometry.dispose();this.vapor.material.dispose();
  }
}
