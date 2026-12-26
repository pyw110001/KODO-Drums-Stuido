import * as T from 'three';
import type {GLTF} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {Pass} from 'three/examples/jsm/postprocessing/Pass.js';

const poses={
  game_orbit:[0,0,0],
  cam01_balcony:[-.78,.16,.59],
  cam02_courtside:[1.13,-.025,.7],
  cam03_baseline:[.62,.76,-.095],
  cam04_game_still:[0,0,0],
};
const roomVert=`
varying vec3 wp;
varying vec3 local;
varying vec3 normalW;
varying vec3 baked;
varying vec2 coord;
void main(){
 local=position;
 wp=(modelMatrix*vec4(position,1.)).xyz;
 normalW=normalize(mat3(modelMatrix)*normal);
 baked=color.rgb;
 coord=uv;
 gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`;
const roomFrag=`
uniform sampler2D atlas;
uniform float seconds,beat;
varying vec3 wp;
varying vec3 local;
varying vec3 normalW;
varying vec3 baked;
varying vec2 coord;
float sq(float v){return v*v;}
float hash(vec2 p){vec3 v=fract(p.xyx*vec3(.1031,.103,.0973));v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
float noise(vec2 p){
 vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);
 return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),mix(hash(a+vec2(0,1)),hash(a+vec2(1)),b.x),b.y);
}
float pool(vec3 point,vec3 stretch){vec3 d=(wp-point)*stretch;return exp(-dot(d,d));}
void main(){
 vec3 c=baked;
 #ifdef ATLAS
 c*=texture2D(atlas,coord).rgb;
 #endif
 vec3 view=normalize(cameraPosition-wp);
 vec3 n=normalize(normalW);
 // Retain the original unlit room's AO and light map. Rebuild the warm
 // practical bounce and glancing reflections in world space.
 c*=vec3(1.16,1.00,.96);
 float amber=pool(vec3(-.4,1.,-7.),vec3(.47,.56,.62))+.55*pool(vec3(6.,1.,-2.8),vec3(.41,.55,.52));
 c+=vec3(.036,.011,.003)*amber;
 c+=vec3(.014,.006,.004)*smoothstep(.15,2.6,wp.y);
 #ifdef GLASS
 c+=vec3(.115,.054,.032)*smoothstep(.014,.24,c.r)*(.6+.4*sin(wp.x*27.+wp.y));
 #endif
 #ifdef FLOOR
 vec2 p=wp.xz;
 float ripple=noise(p*vec2(148.,18.))*.48+noise(p*vec2(37.,4.))*.47;
 float swirls=noise(p*vec2(18.,2.))+noise(p*vec2(32.,5.))*.36;
 float grain=noise(vec2(p.x*230.+swirls*2.7,p.y*7.));
 float pits=noise(p*vec2(380.,130.));
 float wood=sin(305.*p.x+10.*swirls+7.*grain)*.5+.5;
 float gloss=.18+.78*ripple+.43*grain+.33*pits;
 vec3 r=reflect(-view,n);
 float brass=exp(-5.*sq(p.x+.38+.1*p.y))*exp(-.078*sq(p.y+5.25));
 float shine=pow(max(dot(r,normalize(vec3(1.4,3.3,-7.)-wp)),0.),38.);
 float fill=pow(max(dot(r,normalize(vec3(6.4,3.3,-2.29)-wp)),0.),26.);
 c=c*vec3(.82,.70,.65)*(.26+.69*grain+.50*ripple+.26*wood+.22*pits);
 c*=.66+.34*smoothstep(0.,.45,abs(p.x-1.9));
 c+=gloss*gloss*(vec3(.47,.12,.01)*brass+vec3(.24,.074,.026)*(shine+.32*fill));
 c+=vec3(.012,.003,.002)*gloss;
 float lacquer=pow(max(dot(r,normalize(vec3(3.1,2.43,-7.9)-wp)),0.),10.);
 c+=vec3(.102,.036,.009)*lacquer*pow(gloss,3.)*smoothstep(.34,.75,(wood+pits)*.52);
 c*=1.-.38*pool(vec3(1.9,0.,-2.4),vec3(.6,.5,.82));
 #endif
 #ifdef FURNITURE
 float pores=noise(vec2(wp.x*46.+wp.z*23.,wp.y*230.+wp.z*164.));
 c=c*vec3(1.18,1.06,1.02)*(.75+.48*pores);
 if(wp.y>.755&&wp.y<.77&&wp.x>1.5&&wp.x<3.4){
    c*=.57+.14*pores;
    c*=1.-.78*pool(vec3(2.885,.765,-2.269),vec3(8.,1.,8.));
    c*=1.-.7*pool(vec3(2.38,.76,-2.11),vec3(3.8,1.,4.));
 }
 c+=vec3(.013,.004,.001)*(.32+abs(n.y));
 c+=vec3(.042,.016,.008)*pow(1.-abs(dot(n,view)),3.);
 #endif
 #ifdef BOX
 float paper=noise(local.xz*165.)*.12+.94;
 c=vec3(.52,.252,.125)*paper*(.53+.40*abs(n.y)+.14*abs(n.z));
 if(local.y>.043)c*=.61+.50*smoothstep(.045,.25,local.y)+.12*noise(local.xy*57.);
 if(local.y<.043&&abs(n.y)<.2)c=mix(vec3(.36,.033,.018),vec3(.75,.43,.23),step(.8,fract((local.x+local.z)*14.)));
 if(local.y<.011 && n.y>.6){
   float stain=length(local.xz)*8.+.13*noise(local.xz*63.);
   c*=.68+.32*smoothstep(.89,1.22,stain);
   c+=vec3(.116,.052,.024)*smoothstep(.16,.87,stain)*(1.-smoothstep(.82,.99,stain));
   if(hash(floor(local.xz*193.))>.994)c*=.20;
 }
 #endif
 #ifdef KIT
 if(c.r>c.g*1.38)c*=vec3(1.83,.82,.86);
 c+=vec3(.21,.11,.045)*pow(abs(dot(reflect(-view,n),normalize(vec3(-.56,.72,.34)))),16.);
 c+=vec3(.068,.035,.012)*pow(1.-abs(dot(view,n)),4.);
 #endif
 #ifdef JUKE
 c*=.94+.105*sin(2.6*seconds)+.28*beat;
 c+=vec3(.175,.058,.002)*smoothstep(.3,1.,c.r);
 #endif
 #ifdef BULB
 if(wp.y<3.31 && n.y<-.48)c+=vec3(2.14,.95,.32);
 #endif
 gl_FragColor=vec4(c,1.);
}`;

// Local coordinates are measured on the normalized HD 3.5 meshes. Use a single
// surface with continuous spatial weights so there are no seams at the joints.
const motion=`
uniform float seconds,beat;
float band(float a,float b,float x){return smoothstep(a,b,x);}
vec3 pose(vec3 p){
 float t=seconds;
 float upper=band(-.22,.18,p.y);
 float breath=sin(2.48*t+.21);
 #ifdef DANTE
  float shout=sin(4.2*t+.7);
  float jaw=(1.-band(.046,.098,length(p.xz-vec2(-.115,0.))))*band(.213,.263,p.y)*(1.-band(.29,.323,p.y));
  p.y+=jaw*(.007-.006*shout-.003*beat);
  // The extended sleeve and glove follow a single vertical gesture. Fade out
  // the torso motion at the shoulder, above the raised knee and below the hair.
  float reach=dot(p.xz-vec2(-.14,.15),vec2(.76,.65));
  float arm=band(.006,.084,reach)*band(.065,.075,p.y)*band(.105,.15,p.z)*(1.-band(.277,.305,p.y));
  float torso=upper*(1.-arm);
  float lift=arm*band(.028,.336,reach);
  float swing=sin(3.14159265*t+.30*sin(.78539816*t)+.12);
  float hand=(1.-band(-.273,-.165,p.z))*band(-.075,.018,p.y);
  float boot=band(.14,.31,p.x)*band(.06,.152,p.z)*(1.-band(-.28,-.1,p.y));
  float hem=(1.-band(-.33,-.16,p.z))*(1.-band(-.18,.02,p.y));
  p.y+=torso*(.005*breath+.006*beat)+lift*.0115*(1.+swing)+hand*.011*shout;
  p.z+=torso*(.006*breath-.009*shout);
  p.x+=hem*.008*breath;
  p.y+=boot*(.013*sin(t*4.4)+.025*beat);
  p.x+=(1.-arm)*band(.215,.42,p.y)*.009*sin(2.14*t);
 #else
  float coat=(1.-band(-.24,-.047,p.x))*(1.-band(-.21,.04,p.y));
  float bite=band(.105,.227,p.x)*band(.02,.144,p.y)*(1.-band(.214,.307,p.y));
  float chew=sin(5.65*t+.8);
  p.y+=upper*(.004*breath+.0018*chew)+bite*(.004*chew+.002*breath);
  p.x+=upper*.004*sin(1.8*t)+coat*.015*sin(2.16*t+p.y*5.)-bite*.004*chew;
  p.z+=coat*.021*sin(2.04*t+p.x*11.)+upper*.005*breath;
 #endif
 return p;
}`;

export class OfficePass extends Pass {
  private room=new T.Scene();
  private camera=new T.PerspectiveCamera(55,16/9,.025,50);
  private fans:T.Object3D[]=[];
  private common={seconds:{value:0},beat:{value:0}};
  private output=new T.Scene();
  private screen=new T.OrthographicCamera(-1,1,1,-1,.01,3);
  private buffer=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:true,samples:2});
  private depth=new T.DepthTexture(1,1,T.UnsignedIntType);
  private grade=new T.ShaderMaterial({
    depthTest:false,depthWrite:false,
    uniforms:{image:{value:this.buffer.texture},depthMap:{value:this.depth},exposure:{value:1},shade:{value:0}},
    vertexShader:`varying vec2 v;
     void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`uniform sampler2D image,depthMap;uniform float exposure,shade;varying vec2 v;
     void main(){
      vec3 c=texture2D(image,v).rgb;
      vec2 px=1./vec2(textureSize(image,0));
      float depth=1.125/(45.-44.975*texture2D(depthMap,v).x);
      float focus=smoothstep(3.87,7.9,depth)*2.72;
      vec3 halo=vec3(0.);
      vec3 sum=vec3(0.);
      for(int i=0;i<10;i++){
       float a=float(i)*2.4;
       sum+=texture2D(image,v+px*vec2(cos(a),sin(a))*focus*sqrt((float(i)+.5)/10.)).rgb;
       vec3 t=texture2D(image,v+px*vec2(cos(a),sin(a))*(2.+float(i)*1.32)).rgb;
       halo+=clamp(t-vec3(.72),0.,1.4);
      }
      c=mix(c,sum*.1,.94);
      c=(c+halo*.035)*exposure;
      c*=mix(vec3(1.),vec3(.93,.812,.816),smoothstep(4.,8.,depth));
      float l=dot(c,vec3(.23,.69,.08));
      c=mix(vec3(l),c,1.085);
      c*=1.-.30*smoothstep(.32,.76,length(v-.5));
      c*=1.-min(.81,1.45*shade)*smoothstep(.02,.43,.60-v.y);
      c=max(c,vec3(0.));
      c=min(c,.82)+.55*(1.-exp(-max(c-.82,vec3(0.))*1.82));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
     }`,
  });
  readonly trim=new T.Vector3();
  pulse=0;
  shade=0;
  private offset=new T.Vector3();

  constructor(gltf:GLTF,renderer:T.WebGLRenderer){
    super();this.needsSwap=false;
    this.buffer.samples=Math.min(renderer.capabilities.maxSamples,2);
    this.buffer.depthTexture=this.depth;
    this.screen.position.z=1;
    this.output.add(new T.Mesh(new T.PlaneGeometry(2,2),this.grade));
    this.room.background=new T.Color('#2d1712');
    this.room.add(gltf.scene);
    const old=new Set<T.Material>();
    const shared=new Map<string,T.ShaderMaterial>();
    gltf.scene.traverse(obj=>{
      if(!(obj instanceof T.Mesh))return;
      const name=String(obj.userData.name??obj.parent?.userData.name??obj.name).replaceAll('_',' ');
      if(name.startsWith('Extra ')){
        const metal=obj.material as T.MeshStandardMaterial;
        if(metal.name==='Brushed brass'){
          metal.onBeforeCompile=shader=>{
            shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
              float band=dot(normalize(normal.xz+vec2(.0001)),vec2(.48,.877));
              outgoingLight*=.66+.27*band;
              outgoingLight+=vec3(.97,.51,.13)*(.32*pow(max(0.,band),6.)+1.08*pow(max(0.,band),98.)+
                 .51*pow(max(0.,-band),33.));
              #include <opaque_fragment>
            `);
          };
        }
        return;
      }
      if(name==='Vergil'||name==='Dante'){
        const mat=obj.material as T.MeshStandardMaterial;
        mat.metalness=.23;
        mat.roughness=.91;
        mat.normalScale.setScalar(.58);
        mat.onBeforeCompile=shader=>{
          Object.assign(shader.uniforms,this.common);
          shader.vertexShader=(name==='Dante'?'#define DANTE\n':'')+motion+'\n'+shader.vertexShader.replace(
            '#include <begin_vertex>','vec3 transformed = pose(position);');
        };
        mat.customProgramCacheKey=()=>name;
        return;
      }
      if(name.startsWith('Rotor'))this.fans.push(obj);
      const src=obj.material as T.MeshBasicMaterial;
      old.add(src);
      const kind=/^Pizza/.test(name)?'BOX':/^Kit/.test(name)?'KIT':/^Oak|^Floor/.test(name)?'FLOOR':/^Jukebox/.test(name)?'JUKE':/^Pendant/.test(name)?'BULB':
        /^W0|^Door/.test(name)?'GLASS':/^(Writing|Desk|Pizza|Slat|Kit|Electric|Three seat|Club|Billiard)/.test(name)?'FURNITURE':'ROOM';
      const key=kind+src.uuid;
      if(!shared.has(key)){
        if(src.map)src.map.anisotropy=8;
        shared.set(key,new T.ShaderMaterial({name:kind,vertexColors:true,side:T.DoubleSide,
          defines:{[kind]:1,...(src.map?{ATLAS:1}:{})},
          uniforms:{...this.common,atlas:{value:src.map}},vertexShader:roomVert,fragmentShader:roomFrag}));
      }
      obj.material=shared.get(key);
    });
    old.forEach(m=>m.dispose());
    const key=new T.DirectionalLight(0xffeee1,1.87);key.position.set(-2.2,4,1.6);
    const fill=new T.DirectionalLight(0xbaccff,1.14);fill.position.set(1,2,3);
    const rim=new T.DirectionalLight(0xffc493,3.42);rim.position.set(2,3,-4);
    this.room.add(key,rim,fill,new T.HemisphereLight(0xffffff,0xef9862,1.04));
    for(const [x,z,w,d,opacity] of [
      [.99,-2.68,2.37,1.14,.74],[1.14,-2.53,1.1,.72,.88],[1.085,-2.392,.65,.41,.94],[1.058,-2.38,.38,.255,.95],[1.325,-2.61,.58,.43,.92],
      [2.43,-2.26,2.94,1.8,.92],[3.04,-1.48,1.94,1.34,.89],[2.71,-1.23,1.13,.7,.91],[2.59,-1.26,.59,.43,.98],[2.59,-1.286,.38,.26,.98],[-.04,-2.966,.7,.5,.93],[.23,-3.8,.72,.56,.72],[.356,-4.56,2.15,1.37,.84]
    ]) {
      const shadow=new T.Mesh(new T.PlaneGeometry(w,d),new T.ShaderMaterial({
        transparent:true,depthWrite:false,uniforms:{amount:{value:opacity}},
        vertexShader:`varying vec2 v;void main(){v=2.*uv-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`uniform float amount;varying vec2 v;void main(){gl_FragColor=vec4(.008,.0015,.0006,amount*(1.-smoothstep(.09,1.,dot(v,v))));}`,
      }));
      shadow.rotation.x=-Math.PI/2;shadow.position.set(x,.008,z);this.room.add(shadow);
    }
  }

  update(t:number,view:keyof typeof poses='game_orbit',speed=1,exposure=1){
    this.common.seconds.value=t;
    this.common.beat.value=this.pulse;
    this.grade.uniforms.shade.value=this.shade;
    this.grade.uniforms.exposure.value=exposure;
    this.fans.forEach((fan,i)=>fan.rotation.y=t*(i?1.24:1.48));
    const [x,y,z]=poses[view]??poses.game_orbit;
    const k=view==='game_orbit'?speed*t:0;
    this.offset.set(x+.125*Math.sin(.27*k),y+.042*Math.sin(.34*k),z+.023*Math.sin(.165*k)).add(this.trim);
  }
  override render(r:T.WebGLRenderer,_write:T.WebGLRenderTarget|undefined,read:T.WebGLRenderTarget|undefined){
    const dst=this.renderToScreen?null:read;
    if(dst===undefined)throw Error('Missing office render target');
    const w=dst?.width??r.domElement.width,h=dst?.height??r.domElement.height;
    const {clamp}=T.MathUtils;
    const x=clamp(this.offset.x,-1.35,1.35),y=clamp(this.offset.y,-.48,.84),zoom=clamp(this.offset.z,-.12,.74);
    const c=this.camera;
    c.aspect=w/h;c.zoom=1+zoom;c.fov=55;
    c.position.set(.783*x,1.48+y,.622*x);
    const aim=.83*x+.39*T.MathUtils.smoothstep(x,.45,1.13)*T.MathUtils.smoothstep(zoom,.3,.6);
    c.lookAt(1.866+.783*aim,1.037+.20*y+(.28-.20*T.MathUtils.smoothstep(x,.5,1.1))*zoom,-2.35+.622*aim);
    c.updateProjectionMatrix();
    this.buffer.setSize(w,h);
    r.setRenderTarget(this.buffer);r.clear();r.render(this.room,c);
    r.setRenderTarget(dst);r.clear();r.render(this.output,this.screen);
  }

  override dispose(){
    const textures=new Set<T.Texture>(),materials=new Set<T.Material>();
    for(const scene of [this.room,this.output]){
      scene.traverse(o=>{
        if(!(o instanceof T.Mesh))return;
        o.geometry.dispose();
        const m=o.material;materials.add(m);
        if(m.uniforms?.atlas?.value)textures.add(m.uniforms.atlas.value);
        for(const t of Object.values(m))if(t instanceof T.Texture)textures.add(t);
      });
      scene.clear();
    }
    textures.forEach(t=>t.dispose());materials.forEach(m=>m.dispose());this.buffer.dispose();
  }
}
