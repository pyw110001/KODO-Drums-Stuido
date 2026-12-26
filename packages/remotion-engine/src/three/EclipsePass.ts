/**
 * KODO · Eclipse environment. This must be the FIRST pass in a composer.
 * The caller owns the renderer, compositor and score camera. This pass takes
 * exclusive ownership of a freshly loaded eclipse.glb, including its textures.
 * Drive it with update(clipStartSec + frame / fps, cameraId, orbitSpeed, exposure).
 * Use the host's OutputPass with NoToneMapping + SRGBColorSpace during this draw.
 */
import * as THREE from 'three'
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'

// The pigment and distance ramps are authored in display space, like painted cels.
const vertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vPoint;
varying vec3 vNormalW;
varying float vSeed;
varying float vDepth;

void main() {
  mat4 world = modelMatrix;
  #ifdef USE_INSTANCING
    world *= instanceMatrix;
  #endif
  mat3 axes = mat3(world);
  vec3 len2 = vec3(dot(axes[0],axes[0]), dot(axes[1],axes[1]), dot(axes[2],axes[2]));
  vNormalW = normalize(axes * (normal / len2));
  vPoint = (world * vec4(position, 1.0)).xyz;
  vSeed = fract(dot(world[3].xyz, vec3(9.37, 3.1, 7.29)));
  vec4 p = viewMatrix * vec4(vPoint, 1.0);
  vDepth = -p.z;
  vUv = uv;
  gl_Position = projectionMatrix * p;
}`

const common = /* glsl */ `
uniform sampler2D paint;
uniform float seconds;
uniform float light;
uniform vec3 eclipse;
varying vec2 vUv;
varying vec3 vPoint;
varying vec3 vNormalW;
varying float vSeed;
varying float vDepth;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(.1031,.11369,.13787));
  q += dot(q, q.yzx + 19.19);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 uv) {
  vec2 cell = floor(uv);
  vec2 w = fract(uv);
  w = w*w*(3.-2.*w);
  return mix(mix(hash(cell),hash(cell+vec2(1,0)),w.x),
             mix(hash(cell+vec2(0,1)),hash(cell+1.),w.x),w.y);
}
float grain() {
  return hash(gl_FragCoord.xy+mod(floor(seconds*10.),13.))-.5;
}
`

const fragments: Record<string, string> = {
  Cinnabar: /* glsl */ `
  void main(){
    vec3 n = normalize(vNormalW);
    vec3 view = normalize(cameraPosition-vPoint);
    vec3 key = normalize(vec3(-.81,.57,-.52));
    float incidence = dot(n,key);
    float grazing = 1. - max(.0, dot(n,view));
    vec3 pigment = texture2D(paint,vUv).rgb;
    vec3 counter = texture2D(paint,vec2(1.-vUv.x, vUv.y)).rgb;
    // Turn the bright side of the painted study towards the key on profiles.
    float reflected = smoothstep(-.95,-.54, vSeed-1.);
    vec3 halfLight = mix(pigment,max(pigment,counter*.88),.26+.47*reflected);
    pigment = mix(pigment,halfLight,smoothstep(-.6,.78,incidence));
    float wash = pigment.g + pigment.b;
    // Broken edges in the two-tone lighting follow the brush marks on the clay.
    float stepLight = smoothstep(.015,.19,incidence + (pigment.r-.45)*.24);
    float plane = .78 + .14*stepLight + .26*incidence;
    float scatter = noise(vPoint.xz*vec2(.38,.64) + vec2(seconds*.054,seconds*.021));
    float pulse = light * (.91 + .17*scatter);
    float rim = smoothstep(.53,.99,grazing)*smoothstep(-.46,.43,incidence);
    float edge = smoothstep(.84,.99,grazing);
    float spec = max(dot(n,normalize(view+key)),0.);
    float sparkle = smoothstep(.84,.98,spec) * (.31+pigment.g);
    vec3 color = pigment*vec3(.91,.96,1.)*plane*pulse;
    color += vec3(.38,.24,.23)*sparkle*pulse;
    color += vec3(.54,.34,.32)*rim*pulse*(.61+wash*.29);
    color += vec3(.099,.048,.04)*edge*pulse;
    color *= .88 + .18*vSeed;
    // Thin ink and reflected rim on the almond-shaped orbits and the septum.
    float q = abs(vUv.x-.5)*2.;
    float k = clamp((q-.195)/.78,0.,1.);
    float arc = pow(max(0.,sin(k*3.14159)),.72);
    float crease = .367-.092*arc-.029*k;
    float lid = .377-.086*k+.018*sin((k-.45)*6.28318);
    float ink = 1.-smoothstep(.002,.011,abs(crease-vUv.y));
    float accent = 1.-smoothstep(.001,.022,abs(crease-vUv.y-.036));
    float eyelid = 1.-smoothstep(.005,.042,abs(vUv.y-(lid+crease)*.5));
    float near = 1.-smoothstep(5.,13.,vDepth);
    color *= 1.-.73*ink*arc*near;
    color += (.44*accent+.22*eyelid)*arc*near*vec3(1.,.68,.59)*(.76+.24*incidence);
    float nose = smoothstep(.565,.584,vUv.y)*(1.-smoothstep(.611,.63,vUv.y));
    float noseLight = 1.-smoothstep(.0,.047,abs(q-(vUv.y-.57)*4.85));
    color += vec3(.48,.30,.27)*near*nose*noseLight*(.66+.28*incidence);
    float freckles = noise(vUv*vec2(174.,407.));
    color *= 1.-near*.32*smoothstep(.79,.945,freckles);
    color *= smoothstep(.28,.86,vPoint.y)*.64+.36;
    color = max(vec3(.061,.006,.014),color);
    // Darkness accumulates in successive bands, down to a fine red horizon.
    float mist = smoothstep(5.,27.,vDepth+1.5*scatter);
    float dust = smoothstep(10.,50.,vDepth);
    color = mix(color,vec3(.149,.019,.022),.79*mist+.20*dust);
    color += grain() * (.012 + min(.024,wash*.03));
    gl_FragColor = vec4(color,1.);
  }`,
  Canopy: /* glsl */ `
  void main(){
    vec2 coord = vec2(mod(vUv.x+seconds*.00095,.89),vUv.y);
    // Take the mip derivatives before wrapping, avoiding a moving seam in the clouds.
    vec2 dx = dFdx(vUv), dy = dFdy(vUv);
    vec3 base = textureGrad(paint,coord,dx,dy).rgb;
    vec3 end = textureGrad(paint,coord+vec2(.89,0.),dx,dy).rgb;
    base = mix(end,base,smoothstep(.0,.11,coord.x));
    vec3 dir = normalize(vPoint-cameraPosition);
    vec3 sun = normalize(eclipse-cameraPosition);
    vec2 delta = dir.xy - sun.xy;
    float haze = noise(dir.xy*vec2(4.,34.)+vec2(seconds*.036,0.));
    float trails = noise(vec2(delta.x*5. - seconds*.08,delta.y*190.));
    float falloff = length(delta*vec2(.65,1.));
    float t = smoothstep(.007,.17,dir.y);
    float veil = smoothstep(.00,.37,falloff);
    vec3 sky = base*(.9+.45*haze)*(.06+.94*veil) + vec3(.038,.003,.006);
    sky += vec3(.38,.036,.012)*exp(-falloff*10.)*(.63+.42*haze)*light;
    sky += vec3(.32,.032,.015)*exp(-abs(delta.y)*36.-abs(delta.x)*5.)*trails*light;
    sky += vec3(.055,.006,.009)*(1.-t)*haze;
    gl_FragColor = vec4(sky+grain()*.012,1.);
  }`,
  Corona: /* glsl */ `
  void main(){
    vec2 p = (vUv-.5) * 2.;
    float r = length(p);
    float angle = atan(p.y,p.x);
    float rays = noise(vec2(30.*angle,seconds*1.16));
    float flare = .85 + .34*rays;
    vec3 corona = texture2D(paint,vUv).rgb;
    float inner = 1.-smoothstep(.169,.19,r);
    vec3 c = corona * (.68*light) * mix(flare,1.,inner);
    c += (.25 + .10*rays)*vec3(1.,.61,.54)*exp(-abs(r-.175)*56.);
    gl_FragColor = vec4(c,1.);
  }`,
  Umbra: /* glsl */ `
  void main(){
    gl_FragColor = vec4(.071+grain()*.008,.006,.012,1.);
  }`,
  Abyss: /* glsl */ `
  void main(){
    gl_FragColor = vec4(mix(vec3(.063,.006,.010),vec3(.133,.016,.019),smoothstep(3.,44.,vDepth)),1.);
  }`
}


// Specks live in world space so that they pass behind the raised faces.
function makeAsh() {
  const count = 620
  const positions = new Float32Array(count*3)
  let state = 1069
  function sample() {
    state = (state*16807)%2147483647
    return state/2147483647
  }
  for (let j=0; j<count; j++) {
    const d = 1.35+sample()**1.3*15
    positions.set([(sample()-.5)*d*1.9, sample(), -d],j*3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3))
  const material = new THREE.ShaderMaterial({
    uniforms: {seconds:{value:0}, height:{value:1}},
    transparent:true,depthWrite:false,
    vertexShader: /* glsl */ `
      uniform float height;
      uniform float seconds;
      varying float alpha;
      varying float ember;
      void main(){
        vec3 p = position;
        float seed = fract(-p.z*86.2);
        float age = fract(p.y+seconds*(.028+seed*.037));
        p.y = .45+age*3.55;
        p.x += sin(seconds*.38+seed*34.)*.16+age*.7;
        p.z += sin(seconds*.28+seed*7.)*.07;
        vec4 eye = modelViewMatrix * vec4(p,1.);
        gl_Position = projectionMatrix * eye;
        float size = .003+fract(seed*127.)*.008;
        gl_PointSize = clamp(size*height/(-eye.z),1.1,6.);
        alpha = sin(age*3.14159)*(.33+.12*sin(seed*23.+seconds*1.66));
        ember = step(.5,seed);
      }`,
    fragmentShader: /* glsl */ `
      varying float alpha;
      varying float ember;
      void main(){
        vec2 p = gl_PointCoord-.5;
        float a = 1.-smoothstep(.12,.5,length(p));
        gl_FragColor = vec4(mix(vec3(.033,.002,.009),vec3(1.,.46,.31),ember),a*alpha);
      }`
  })
  const ash = new THREE.Points(geometry, material)
  ash.frustumCulled = false
  ash.renderOrder = 2
  return ash
}

type EclipseCamera = 'game_orbit' | 'cam01_balcony' | 'cam02_courtside' |
  'cam03_baseline' | 'cam04_game_still'

// The eye and the two discs have independent physical positions; no image-plane
// pan or frame-to-frame interpolation. Fixed camera IDs reuse KODO's controls.
const poses: Record<EclipseCamera, readonly [number, number, number]> = {
  game_orbit: [0, 0, 0],
  cam01_balcony: [0, .33, -.09],
  cam02_courtside: [.37, .035, .10],
  cam03_baseline: [-.16, -.15, .08],
  cam04_game_still: [0, 0, 0]
}

export class EclipsePass extends Pass {
  private readonly world = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera()
  private readonly basePosition = new THREE.Vector3()
  private readonly baseRotation = new THREE.Quaternion()
  private readonly focal: number
  private readonly sun = new THREE.Vector3()
  private readonly disc: THREE.Object3D
  private readonly corona: THREE.Object3D
  private readonly ash = makeAsh()
  private readonly clock = {value: 0}
  private readonly light = {value: 1}
  private readonly palette = new Map<string, THREE.ShaderMaterial>()
  private readonly textures = new Set<THREE.Texture>()
  private readonly meshes = new Set<THREE.BufferGeometry>()
  private readonly instances = new Set<THREE.InstancedMesh>()
  private pose: EclipseCamera = 'game_orbit'
  private driftTime = 0
  private ended = false

  // Composite the corona and ash in the same display-space palette as the
  // original. Decode once into linear values for KODO's foreground and OutputPass.
  private readonly transfer = new THREE.ShaderMaterial({
    uniforms: { src: {value: null} },
    depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: `
      varying vec2 coord;
      void main() { coord = uv; gl_Position = vec4(position.xy,0.,1.); }`,
    fragmentShader: `
      uniform sampler2D src;
      varying vec2 coord;
      void main() {
        vec3 c = clamp(texture2D(src,coord).rgb,0.,1.);
        vec3 lin = mix(c/12.92, pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
        gl_FragColor = vec4(lin,1.);
      }`
  })
  private readonly screen = new FullScreenQuad(this.transfer)

  constructor(gltf: GLTF, renderer: THREE.WebGLRenderer) {
    super()
    this.needsSwap = true
    const root = gltf.scene
    const shot = root.getObjectByName('Camera') ?? gltf.cameras[0]
    const disc = root.getObjectByName('Umbra')
    const aura = root.getObjectByName('Corona')
    if (!(shot instanceof THREE.PerspectiveCamera) || !disc || !aura) {
      throw new Error('eclipse.glb is missing its perspective camera, Umbra or Corona')
    }
    this.disc = disc
    this.corona = aura
    shot.getWorldPosition(this.basePosition)
    shot.getWorldQuaternion(this.baseRotation)
    this.focal = .5 / Math.tan(THREE.MathUtils.degToRad(shot.fov*.5))
    this.camera.near = shot.near
    this.camera.far = Math.max(320,shot.far)
    this.world.add(root, this.ash)
    const original = new Set<THREE.Material>()
    root.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return
      if (obj instanceof THREE.InstancedMesh) this.instances.add(obj)
      this.meshes.add(obj.geometry)
      const m = obj.material as THREE.MeshStandardMaterial
      const name = m.name
      if (!Object.prototype.hasOwnProperty.call(fragments,name)) {
        throw new Error('Unexpected eclipse.glb material: ' + name)
      }
      original.add(m)
      for (const tex of Object.values(m)) {
        if (tex instanceof THREE.Texture) this.textures.add(tex)
      }
      let preset = this.palette.get(name)
      if (!preset) {
        const map = m.map
        if (map) {
          map.colorSpace = THREE.NoColorSpace
          map.anisotropy = Math.min(8,renderer.capabilities.getMaxAnisotropy())
          if (name === 'Canopy') map.wrapT = THREE.ClampToEdgeWrapping
          map.needsUpdate = true
        }
        const glow = name === 'Corona'
        preset = new THREE.ShaderMaterial({
          name, vertexShader: vertex, fragmentShader: common + fragments[name],
          uniforms: {
            paint: {value: map}, seconds: this.clock, light: this.light,
            eclipse: {value: this.corona.position}
          },
          transparent: glow, blending: glow ? THREE.AdditiveBlending : THREE.NoBlending,
          depthWrite: !glow, toneMapped: false
        })
        this.palette.set(name,preset)
      }
      obj.material = preset
    })
    original.forEach(mat => mat.dispose())
  }

  /** Called before each synchronous composer.render(). Time is absolute, in seconds. */
  update(seconds: number, cameraId: EclipseCamera = 'game_orbit', orbitSpeed = 1, exposure = 1) {
    this.pose = cameraId
    this.driftTime = cameraId === 'game_orbit' ? seconds * orbitSpeed : 0
    this.clock.value = seconds
    this.ash.material.uniforms.seconds.value = seconds
    this.light.value = exposure * (1 + .065*Math.sin(seconds*1.22) +
      .038*Math.sin(seconds*2.79) + .012*Math.sin(seconds*6.7))
  }

  private frame(width: number, height: number) {
    const {clamp, lerp, radToDeg} = THREE.MathUtils
    const aspect = width/height
    const portrait = clamp((4/3-aspect)/.87,0,1)
    const wide = Math.max(aspect-4/3,0)
    const shift = Math.min(.15, wide*.145)-.176*portrait
    const camera = this.camera
    const f = this.focal
    const scale = Math.min(1,2.62/aspect)
    camera.aspect = aspect
    camera.fov = radToDeg(2*Math.atan(.5/f*scale))
    const sx = .054*aspect + .048*Math.min(wide/.55,1) + .044*portrait
    const sy = .109+.011*portrait
    const radius = scale*lerp(1,.775,portrait)
    this.sun.set((shift+scale*(sx-.5*aspect))*90/f,scale*(.5-sy)*90/f,-90)
      .applyQuaternion(this.baseRotation).add(this.basePosition)
    this.corona.position.copy(this.sun)
    this.disc.position.set(0,0,.06).applyQuaternion(this.baseRotation).add(this.sun)
    this.disc.scale.setScalar(radius)
    this.corona.scale.setScalar(radius)

    const t = this.driftTime
    const [x,y,z] = poses[this.pose] ?? poses.game_orbit
    const drift = .046*Math.sin(t*.269)*Math.min(1,aspect)
    const origin = this.basePosition
    camera.position.set(origin.x+x+drift,origin.y+y+.012*Math.sin(t*.64),
      origin.z-z*.52+.034*Math.sin(t*.493))
    camera.quaternion.copy(this.baseRotation)
    camera.rotateY(.13*x+.09*drift)
    camera.rotateX(-(y > 0 ? .075 : .205)*y-.036*z)
    camera.zoom = 1 + z*.31
    camera.updateProjectionMatrix()
    camera.projectionMatrix.elements[8] = camera.projectionMatrix.elements[0]*shift/f
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    this.ash.material.uniforms.height.value = height
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget,
                  readBuffer: THREE.WebGLRenderTarget): void {
    if (this.ended) throw new Error('EclipsePass already disposed')
    this.frame(readBuffer.width,readBuffer.height)
    // First pass only. The incoming read buffer has no content to preserve.
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer)
    renderer.clear(true,true,false)
    renderer.render(this.world,this.camera)
    if (!this.renderToScreen) {
      this.transfer.uniforms.src.value = readBuffer.texture
      renderer.setRenderTarget(writeBuffer)
      renderer.clear(true,true,false)
      this.screen.render(renderer)
    }
  }

  override dispose(): void {
    if (this.ended) return
    this.ended = true
    this.world.clear()
    this.instances.forEach(item => item.dispose())
    this.meshes.forEach(item => item.dispose())
    this.textures.forEach(item => item.dispose())
    this.palette.forEach(item => item.dispose())
    this.instances.clear()
    this.meshes.clear()
    this.textures.clear()
    this.palette.clear()
    this.ash.geometry.dispose()
    this.ash.material.dispose()
    this.transfer.uniforms.src.value = null
    this.transfer.dispose()
    this.screen.dispose()
  }
}
