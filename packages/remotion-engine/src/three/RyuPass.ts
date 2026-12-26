/**
 * KODO / standalone • Ryu's shrine.
 * One fresh ryu.glb per instance. This opaque first pass writes to the
 * composer's read buffer. Its clock is absolute, including the wind and snow
 * of petals, so it can be scrubbed in either direction.
 */
import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js'

const vertex = /* glsl */ `
  uniform float seconds;
  varying vec2 vMap;
  varying vec3 vPaint;
  varying vec3 vPoint;
  varying vec3 vNorm;
  varying float vDist;

  void main() {
    vec3 p = (modelMatrix * vec4(position,1.)).xyz;
    float t=seconds;
    float gust=.57*sin(p.x*1.32+t*1.11+p.z*.44)+.27*sin(p.x*3.1-t*1.87+p.z*.68)
              +.31*sin(.7*t+.7*p.x);
    #if defined(Sakura)
      float reach=uv.y*uv.y;
      p.x+=reach*(.046*gust+.022*sin(1.7*t+p.z));
      p.z+=reach*.022*sin(1.05*t+p.x);
    #elif defined(Bloom) || defined(Stem)
      float reach=clamp(4.47-p.y,.0,2.)*.51;
      p.x+=reach*.051*gust;
      p.z+=reach*.018*cos(t+p.x);
    #elif defined(Paper)
      float reach = max(-position.y,0.);
      p.z+=reach*(.108+.109*gust);
      p.x+=reach*.069*sin(t*1.66+p.x+gust);
    #elif defined(Iris) || defined(Reed)
      p.x+=.037*gust*p.y*p.y;
      p.z+=.014*p.y*sin(2.2*t+p.x);
    #endif
    vec4 eye = viewMatrix*vec4(p,1.);
    vMap=uv;
    vPoint=p;
    vDist=-eye.z;
    vPaint=color.rgb;
    vNorm=normalize(mat3(modelMatrix)*normal);
    gl_Position=projectionMatrix*eye;
  }
`

const fragment = /* glsl */ `
  uniform sampler2D art;
  uniform sampler2D forest;
  uniform float seconds;
  uniform float brightness;
  varying vec2 vMap;
  varying vec3 vPaint;
  varying vec3 vPoint;
  varying vec3 vNorm;
  varying float vDist;

  float hash(vec2 p) {
    vec3 q=fract(p.xyx*vec3(.1031,.1087,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float noise(vec2 uv) {
    vec2 i=floor(uv), f=fract(uv);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
        mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  // Continue the mist right through the foot of the torii. Trace the view
  // ray into the curved grove so high angles have no hard horizon line.
  vec3 forestHaze(vec3 p) {
    vec3 ray=(p-cameraPosition)/max(.1,cameraPosition.z-p.z);
    float d=48.;
    float u=0.;
    vec3 hit;
    for(int k=0;k<3;k++){
      hit=cameraPosition+(d+cameraPosition.z)*ray;
      u=836.+1620.*hit.x/d;
      float a=(u-582.)/337.;
      d=(7950.-1020.*exp(-a*a)-.00051*(u-836.)*(u-836.))/150.;
    }
    float edge=smoothstep(0.,370.,max(-u,u-1672.));
    float v=470.5-1620.*(hit.y-1.48)/d+edge*(78.*cos(.0052*u)+65.);
    vec2 coords=1.-abs(1.-mod(vec2(u/1672.,v/941.),2.));
    vec3 c=texture2D(forest,coords).rgb*(1.-.20*smoothstep(490.,650.,v));
    return mix(c,vec3(dot(c,vec3(.3,.54,.16))),.19)*.91+vec3(.003,.005,.007);
  }
  float sunspots(vec2 p) {
    vec2 q=p*2.84+vec2(.065*seconds,.034*seconds);
    float shade=.58*noise(q)+.29*noise(q*2.07)+.13*noise(q*4.1);
    return smoothstep(.41,.69,shade);
  }
  void main() {
    vec3 p=vPoint;
    vec3 n=normalize(vNorm);
    vec3 toEye=normalize(cameraPosition-p);
    vec3 up=dot(n,toEye)<0.?-n:n;
    vec3 c=vPaint;

    #ifdef MAP_SAMPLED
      vec4 sampleColor=texture2D(art,vMap);
      #if defined(Iris) || defined(Sakura)
        if(sampleColor.a<.42)discard;
      #endif
      c*=sampleColor.rgb;
    #endif
    float grit=hash(floor((p.xy+p.z*.47)*317.))-.5;
    float film=hash(gl_FragCoord.xy)-.5;
    vec2 plane=p.xz+vec2(-.34,-.26)*p.y;
    #if defined(Grove)
      c=mix(c,vec3(dot(c,vec3(.3,.54,.16))),.19);
      c=c*.91+vec3(.003,.005,.007);
    #elif defined(Sakura) || defined(Bloom)
      float transmitted=smoothstep(1.5,4.,p.x);
      c*=vec3(.986,.981,.961)*(.88+.21*transmitted);
      c+=vec3(.013,.009,.008)*transmitted;
    #elif defined(Walk) || defined(Thicket)
      float f=smoothstep(15.5,35.,-p.z);
      c=mix(c,vec3(.235,.236,.24),.061+.39*f);
      c=mix(c,forestHaze(p),smoothstep(16.7,27.5,-p.z));
    #elif defined(Torii)
      float paint=noise(p.xy*vec2(14.,6.1))+noise(p.yz*32.)*.27;
      float grain=noise(p.xy*vec2(150.,9.));
      float scars=smoothstep(.77,.92,paint+grain*.086);
      c*=vec3(.76,.86,.90)*(.83+.20*grain+.08*grit);
      c=mix(c,vec3(.051,.043,.042),.59*scars);
      float fog=.135+.17*smoothstep(18.,28.,vDist)+.225*(1.-smoothstep(.3,3.6,p.y));
      c=mix(c,vec3(.31,.333,.336),fog*.81);
      float baseHaze=smoothstep(18.,30.,-p.z)*(1.-smoothstep(.015,2.48,p.y));
      c=mix(c,forestHaze(p),baseHaze);
    #elif defined(Crag)
      float rim=1.-abs(dot(up,toEye));
      // Fine stone grain follows the rock in world space, including exposed
      // top facets on oblique views, independently of the broad mineral seams.
      vec2 facet=p.xy*.61+vec2(.28,-.69)*p.z;
      vec2 rockUV=vec2(.404,.27)+.15*abs(fract(facet*.5)*2.-1.);
      vec3 vein=texture2D(art,rockUV).rgb;
      float mask=.18+.5*smoothstep(.23,.88,abs(up.y));
      c=mix(c,c*.72+min(vein,.17)*.36,mask);
      c*=.79+min(.42,vein.g*5.34);
      c*=vec3(.795,.866,.879)*(.87+.12*sunspots(plane)+.13*grit);
      c+=vec3(.015,.022,.024)*pow(rim,3.)*smoothstep(.5,2.,p.y);
      // Soft shadow immediately below the sacred cord.
      float x=p.x;
      float ropeHeight=1.35+.026*(x-2.7)*(x-2.7);
      float fall=abs(p.y-ropeHeight+.092);
      c*=1.-.39*(1.-smoothstep(.024,.14,fall))*smoothstep(-2.4,-1.6,x)*(1.-smoothstep(3.6,4.,x));
    #elif defined(Lichen)
      float lamp=step(-11.97,p.z)*step(p.x,-1.45);
      float t=dot(up,normalize(vec3(-.75,.58,.17)));
      vec2 granule=p.xy*vec2(.45,.71)+p.z*vec2(.54,-.42);
      vec3 gritMap=texture2D(art,granule).rgb;
      c*=.72+min(.73,gritMap.g*1.11);
      if(p.z< -14.)c*=.63+.38*noise(p.xz*37.+p.y*2.)+.31*noise(p.xz*64.+p.y*3.);
      float zen=smoothstep(.58,.98,up.y);
      float light=.75+.13*t+.39*sunspots(plane)+.21*grit;
      c*=vec3(.939,.99,.947)*light;
      c+=vec3(.024,.024,.018)*zen*noise(plane*23.);
      if(lamp>.5){
        float dampness=smoothstep(.46,.82,.63*noise(p.xz*7.4+p.y*5.)+.37*noise(p.xy*22.));
        float dark=step(p.y,1.61)*smoothstep(1.27,1.56,p.y);
        c*=1.07+.29*t+.13*grit-.19*dark;
        c=mix(c,c*vec3(.78,1.08,.58),dampness*.79);
        c+=vec3(.014,.018,.018)*pow(1.-abs(dot(toEye,up)),3.)*smoothstep(.05,.3,p.y);
      }else if(p.z< -14.){
        c=mix(c,vec3(.21,.238,.243),.048+.137*(1.-smoothstep(1.,3.3,p.y)));
      }
    #elif defined(Straw) || defined(Wood) || defined(Paper)
      float f=.65+.24*sunspots(plane)+grit*.21;
      #ifdef Straw
        f*=.82+.38*noise(p.xy*vec2(72.,142.));
        f*=.87+.20*max(0.,up.y);
      #endif
      #ifdef Wood
        f*=.78+.47*noise(p.xz*84.);
      #endif
      #ifdef Paper
        f*=.74;
      #endif
      c*=f;
    #elif defined(Iris) || defined(Reed)
      float shade=sunspots(plane);
      c*=.61+.6*shade;
      c=mix(c,vec3(dot(c,vec3(.26,.54,.2))),.22);
      c+=vec3(.008,.008,.011)*smoothstep(.24,1.29,p.y);
    #elif defined(Paving)
      float pools=sunspots(plane);
      float rough=noise(p.xz*43.);
      float glint=smoothstep(.18,.68,rough*.6+grit*.44+.22);
      c*=1.03+pools*.66+grit*.23;
      c+=vec3(.031,.034,.044)*(.57+pools)*glint*smoothstep(.06,.31,abs(dot(up,toEye)));
      c*=.31+.69*smoothstep(-.12,.38,max(abs(p.x+2.65)-.632,abs(p.z+10.8)-.637));
      c*=1.-.43*exp(-2.34*length((p.xz+vec2(-3.06,10.64))*vec2(.54,2.5)));
    #elif defined(Petal)
      c*=.91+.23*sunspots(plane);
    #endif
    c=mix(c,vec3(dot(c,vec3(.25,.65,.10))),.079);
    c=max(vec3(.0028,.00275,.003),c*brightness*(1.+film*.041));
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }
`


// Shallow, notched, curved petals. A deterministic seed per instance drives
// tumble and drift. A vertex follows the same path at any given clip time.
function makePetals(clock: THREE.IUniform<number>, exposure: THREE.IUniform<number>) {
  const geom = new THREE.InstancedBufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute([
     0,0,-.12, 0,-1,0, .39,-.68,.14, .655,.10,.24, .53,.76,.18,
     .24,1,.14, .00,.71,.12, -.24,.98,.17, -.59,.64,.22, -.61,-.06,.18, -.36,-.72,.12
  ],3))
  const indices:number[]=[]
  for(let i=1;i<11;i++) indices.push(0,i,i%10+1)
  geom.setIndex(indices)
  const count = 246
  const seeds = new Float32Array(4*count)
  let state=5557
  for(let i=0;i<seeds.length;i++){
    state = state*16807%2147483647
    seeds[i]=state/2147483647
  }
  geom.instanceCount=count
  geom.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds,4))
  const mat = new THREE.ShaderMaterial({
    name:'Falling petals',
    uniforms:{seconds:clock,brightness:exposure},
    vertexShader: /* glsl */ `
      uniform float seconds;
      uniform float brightness;
      attribute vec4 seed;
      varying vec3 shade;
      varying float fade;
      mat2 spin(float a){
        float s=sin(a),c=cos(a);
        return mat2(c,s,-s,c);
      }
      void main(){
        float t=seconds;
        float k=fract(seed.z+t*(.054+.046*seed.w));
        float wave=seed.x*127.+t*(1.24+seed.z);
        float flutter=sin(1.82*wave+seed.y*22.);
        vec3 p=vec3(seed.x*16.-8.,0.,-3.6-10.4*seed.y);
        p.y=(1.-k)*6.37+.064*flutter+.025;
        p.y=max(.019,p.y);
        p.x+=2.84*(k-.5)+.32*sin(wave)+.38*sin(t*.44+p.z*.55);
        p.z+=.25*cos(wave)+.20*sin(t*.78+p.x);
        vec3 local=position*(.012+.022*fract(seed.w*23.));
        local.yz=spin(1.41*flutter)*local.yz;
        local.xy=spin(wave*.72+seed.y*42.)*local.xy;
        local.xz=spin(1.33*wave+flutter)*local.xz;
        local.yz=spin(1.47*(1.-smoothstep(.02,.18,p.y)))*local.yz;
        shade=mix(vec3(.91,.49,.51),vec3(1.,.938,.908),seed.z);
        shade*=brightness*(.67+.36*abs(flutter));
        fade=smoothstep(.0,.09,k)*(1.-smoothstep(.96,1.,k));
        gl_Position=projectionMatrix*viewMatrix*vec4(p+local,1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 shade;
      varying float fade;
      void main(){
        gl_FragColor=vec4(shade,fade*.95);
        #include <colorspace_fragment>
      }`,
    side:THREE.DoubleSide, transparent:true, depthWrite:false,
    toneMapped:false, forceSinglePass:true
  })
  const petals=new THREE.Mesh(geom,mat)
  petals.frustumCulled=false
  petals.renderOrder=2
  return petals
}

export type RyuCamera = 'game_orbit' | 'cam01_balcony' | 'cam02_courtside' |
  'cam03_baseline' | 'cam04_game_still'

export const ryuPoses:Record<RyuCamera, readonly [number,number,number]>={
  game_orbit:[0,0,0],
  cam01_balcony:[-.92,.64,.075],
  cam02_courtside:[.99,.08,.08],
  cam03_baseline:[.23,.91,-.08],
  cam04_game_still:[0,0,0]
}

export class RyuPass extends Pass {
  private readonly world=new THREE.Scene()
  private readonly camera=new THREE.PerspectiveCamera()
  private readonly center=new THREE.Vector3()
  private readonly base=new THREE.Vector3()
  private readonly offset=new THREE.Vector3()
  private readonly seconds={value:0}
  private readonly exposure={value:1}
  private readonly petals=makePetals(this.seconds,this.exposure)
  private readonly materials=new Map<string,THREE.ShaderMaterial>()
  private readonly maps=new Set<THREE.Texture>()
  private readonly geometries=new Set<THREE.BufferGeometry>()
  private readonly baseFov:number
  private ended=false

  constructor(gltf: GLTF,renderer:THREE.WebGLRenderer){
    super()
    this.needsSwap=false
    const root=gltf.scene
    const cam=gltf.cameras[0]
    if(!(cam instanceof THREE.PerspectiveCamera)) throw Error('ryu.glb needs its courtyard camera')
    cam.getWorldPosition(this.base)
    this.baseFov=cam.fov
    this.camera.near=cam.near
    this.camera.far=cam.far
    const original=new Set<THREE.Material>()
    const forest={value:null as THREE.Texture|null}
    root.traverse(node=>{
      if(!(node instanceof THREE.Mesh))return
      this.geometries.add(node.geometry)
      const src=node.material as THREE.MeshBasicMaterial
      original.add(src)
      const name=src.name
      let result=this.materials.get(name)
      if(!result){
        const tex=src.map
        const defines:Record<string,number>={[name]:1}
        if(tex){
          defines.MAP_SAMPLED=1
          tex.anisotropy=Math.min(name==='Paving'?8:4,renderer.capabilities.getMaxAnisotropy())
          this.maps.add(tex)
          if(name==='Grove')forest.value=tex
          if(name==='Sakura'||name==='Iris'){
            tex.wrapS=tex.wrapT=THREE.ClampToEdgeWrapping
          }
          tex.needsUpdate=true
        }
        result=new THREE.ShaderMaterial({
          name, vertexShader:vertex, fragmentShader:fragment, defines,
          vertexColors:true,side:THREE.DoubleSide,toneMapped:false,
          forceSinglePass:true,
          uniforms:{art:{value:tex},forest,seconds:this.seconds,brightness:this.exposure}
        })
        this.materials.set(name,result)
      }
      node.material=result
    })
    original.forEach(m=>m.dispose())
    this.world.add(root,this.petals)
  }

  update(seconds:number, cameraId:RyuCamera='game_orbit', orbitSpeed=1, exposure=1){
    const [x,y,z]=ryuPoses[cameraId]??ryuPoses.game_orbit
    this.setView(seconds,x,y,z,cameraId==='game_orbit'?orbitSpeed:0,exposure)
  }

  setView(seconds:number,x:number,y:number,z:number,driftSpeed=0,exposure=1){
    this.seconds.value=seconds
    this.exposure.value=exposure
    const t=seconds*driftSpeed
    this.offset.set(x+.076*Math.sin(t*.246),y+.017*Math.sin(.482*t),z+.008*Math.sin(.316*t))
  }

  private frame(aspect:number){
    const {x,y,z}=this.offset
    const {clamp,radToDeg,degToRad}=THREE.MathUtils
    const portrait=clamp((1.51-aspect)/1.04,0,1)
    const camera=this.camera
    camera.aspect=aspect
    const scale=(1+.18*portrait)*Math.min(1,2.32/aspect)
    camera.fov=radToDeg(2*Math.atan(Math.tan(degToRad(this.baseFov*.5))*scale))
    const radius=11.52
    const azimuth=x*.355
    const rise=y>0?y*2.57:y*1.18
    const length=radius-1.01*z
    camera.position.set(
      this.base.x+length*Math.sin(azimuth),
      this.base.y+rise,
      this.base.z+length*Math.cos(azimuth)-radius
    )
    this.center.set(-2.13*portrait+.28*x,1.48+.198*y+.014*z,-radius)
    camera.lookAt(this.center)
    camera.zoom=1+.35*z
    camera.updateProjectionMatrix()
  }

  override render(renderer:THREE.WebGLRenderer,_write:THREE.WebGLRenderTarget|undefined,
                  read:THREE.WebGLRenderTarget|undefined):void {
    if(this.ended)throw Error('RyuPass has been disposed')
    const target=this.renderToScreen?null:read
    if(target===undefined)throw Error('Provide readBuffer or set renderToScreen')
    this.frame(target ? target.width/target.height : renderer.domElement.width/renderer.domElement.height)
    renderer.setRenderTarget(target)
    if(!renderer.autoClear)renderer.clear(true,true,false)
    renderer.render(this.world,this.camera)
  }

  override dispose(){
    if(this.ended)return
    this.ended=true
    this.world.clear()
    this.geometries.forEach(g=>g.dispose())
    this.materials.forEach(m=>m.dispose())
    this.maps.forEach(t=>{t.dispose(); t.source.data?.close?.()})
    this.geometries.clear()
    this.materials.clear()
    this.maps.clear()
    this.petals.geometry.dispose()
    this.petals.material.dispose()
  }
}
