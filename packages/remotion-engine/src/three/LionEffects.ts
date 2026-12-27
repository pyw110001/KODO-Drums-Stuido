import * as T from 'three';

const {smoothstep,euclideanModulo:mod}=T.MathUtils;
const tau=2*Math.PI;
const random=(i:number)=>mod(Math.sin(47.281*i+28.7)*5719.352,1);

function shade(){
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`varying vec2 point;
      void main(){
        point=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec2 point;
      void main(){
        float r=length(point);
        float core=1.-smoothstep(.07,.66,r);
        float outer=1.-smoothstep(.48,1.,r);
        gl_FragColor=vec4(.001,.019,.027,core*.34+outer*.38);
        #include <colorspace_fragment>
      }`,
  });
  const plane=new T.Mesh(new T.PlaneGeometry(2,2),material);
  plane.rotation.x=-Math.PI*.5;plane.renderOrder=2;
  return plane;
}

function bits(kind:'leaf'|'dust'|'spark'|'pollen',count:number){
  const mesh=new T.InstancedMesh(kind==='dust'?new T.DodecahedronGeometry(1):new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({toneMapped:false,transparent:kind!=='leaf',depthWrite:kind==='leaf',
      opacity:({dust:.34,leaf:1,pollen:.77,spark:1})[kind]}),count);
  const colors={
    leaf:['#a2ba37','#dfcb38','#a4ce35','#6eb336','#71ad42'],
    spark:['#fffdf3','#fff07c','#ff9d28','#ffeeaa'],
    pollen:['#ffe297','#f8fab7'],dust:['#fbdc90','#f5dc80','#ffe0aa'],
  }[kind];
  for(let i=0;i<count;i++)mesh.setColorAt(i,new T.Color(colors[i%colors.length]));
  mesh.renderOrder=kind==='spark'?34:6;
  mesh.frustumCulled=false;mesh.name=kind;
  return mesh;
}

export class BattleEffects{
  private readonly ground;
  private readonly leaf=bits('leaf',26);
  private readonly pollen=bits('pollen',64);
  private readonly spark=bits('spark',42);
  private readonly dust=bits('dust',66);
  private readonly landing=bits('dust',45);
  private readonly direction=new T.Vector3();
  private readonly temp=new T.Object3D();
  private readonly flash=new T.PointLight(0xffb440,0,3.7);
  constructor(scene:T.Scene,stage:T.Object3D){
    this.ground=['Lion','Guard1','Guard2','Guard3','Guard4','Guard5'].map((name,i)=>{
      const unit=stage.getObjectByName(name)!;
      const plane=shade();plane.scale.set(i?.83:1.47,i?.54:.70,1);
      scene.add(plane);
      return {unit,plane,hips:unit.getObjectByName(name+'_Doublet'),
        neck:unit.getObjectByName(name+'_Salet'),landAt:[0,5.50,5.99,5.32,5.60,6.16][i]};
    });
    this.flash.position.set(2.97,1.31,.84);
    scene.add(this.leaf,this.pollen,this.spark,this.dust,this.landing,this.flash);
  }
  update(b:number){
    const phase=b*tau/16,obj=this.temp;
    for(const [i,{unit,plane,hips,neck,landAt}] of this.ground.entries()){
      if(!hips||!neck){
        plane.position.set(unit.position.x+.065,.018,unit.position.z-.075);
        const forward=this.direction.set(1,0,0).applyQuaternion(unit.quaternion);
        plane.rotation.z=Math.atan2(-forward.z,forward.x);
        continue;
      }
      // Follow the projected spine as the soldier rolls onto his back.
      hips.getWorldPosition(plane.position);
      const d=neck.getWorldPosition(this.direction).sub(plane.position);
      const spread=Math.min(1,Math.hypot(d.x,d.z)/.62);
      plane.position.addScaledVector(d,.94);
      plane.position.y=.018;
      plane.scale.set(.77+.62*spread,.57+.18*spread,1);
      plane.rotation.z=Math.atan2(-d.z,Math.abs(d.x)+.07)*smoothstep(spread,.08,.55);
      for(let j=0;j<9;j++){
        const k=(i-1)*9+j,a=k*2.4,r=random(k+101);
        const t=T.MathUtils.clamp((b-landAt+.04-r*.08)/(.68+.44*r),0,1);
        const radius=.38+.99*Math.sqrt(t);
        const size=.105*(.7+r)*Math.sin(Math.PI*t);
        obj.position.copy(plane.position);
        obj.position.x+=Math.cos(a)*radius+.27*t;
        obj.position.z+=Math.sin(a)*radius*.62;
        obj.position.y+=.07+.29*Math.sin(Math.PI*t)*r;
        obj.rotation.set(a,t*4,k);
        obj.scale.set(size*1.65,size,size);obj.updateMatrix();
        this.landing.setMatrixAt(k,obj.matrix);
      }
    }
    for(let i=0;i<this.leaf.count;i++){
      const u=mod(b/16+random(i+12),1),z=random(i+218),f=phase+i*4.323;
      const a=u*tau;
      const r=(.079+.092*random(i))*Math.min(1,u*15,(1-u)*15);
      obj.position.set(-12+24*u+.85*Math.sin(a*3+i),.19+5.9*(1-u)+.46*Math.sin(f*3),-8+z*11+.72*Math.sin(f*2));
      obj.rotation.set(f*3,.53*Math.cos(f*4),-.36+1.22*Math.cos(f*3));
      obj.scale.set(r,r*.37,r*.12);obj.updateMatrix();this.leaf.setMatrixAt(i,obj.matrix);
    }
    for(let i=0;i<this.pollen.count;i++){
      const f=phase+i*3.1;
      obj.position.set(random(410+i)*22-11+Math.sin(f)*.92,random(i+368)*5+.7+.29*Math.sin(f*2),random(i+463)*8-9+.82*Math.sin(f));
      obj.scale.setScalar(.009+.025*(.5+.5*Math.cos(f*3)));
      obj.updateMatrix();this.pollen.setMatrixAt(i,obj.matrix);
    }
    const charge=smoothstep(b,1,2.4)*(1-smoothstep(b,5.74,6.53));
    const returning=smoothstep(b,7.04,8)*(1-smoothstep(b,11.58,12.45));
    const hero=this.ground[0].unit;
    for(let i=0;i<this.dust.count;i++){
      const r=random(i+18),u=mod(b*1.5+random(i+12),1);
      const size=.12*(.45+r)*Math.sin(Math.PI*u)*(charge+returning*.72);
      const dir=charge>0?1:-1;
      const sweep=(.71+2.37*u+r*.53)*dir;
      obj.position.set(hero.position.x-sweep,.07+.56*u*r,hero.position.z+(random(i+138)-.45)*(.55+u*1.08));
      obj.rotation.set(i+u*6,i*4,u*3);
      obj.scale.set(size*1.48,size,size);obj.updateMatrix();this.dust.setMatrixAt(i,obj.matrix);
    }
    const hit=smoothstep(b,3.88,4)*(1-smoothstep(b,4,4.44));
    this.flash.intensity=hit*6;
    for(let i=0;i<this.spark.count;i++){
      const a=i*2.4+.05,r=random(i+127);
      const age=(b-3.93-r*.11)/(.37+.5*random(i));
      const q=Math.min(1,Math.max(0,age));
      const len=Math.sin(Math.PI*Math.sqrt(q))*(.12+.33*r);
      const radius=(.2+2.19*q)*(1.45-r*.87);
      obj.position.set(2.97+radius*Math.cos(a),1.31+radius*Math.sin(a)-q*q*.84,.68+.82*Math.sin(i*3)*q);
      obj.rotation.set(0,.36*Math.cos(i*4),a-.12*q);
      obj.scale.set(len,len*(.045+.14*r),len*.16);obj.updateMatrix();this.spark.setMatrixAt(i,obj.matrix);
    }
    for(const m of [this.spark,this.leaf,this.dust,this.landing,this.pollen])m.instanceMatrix.needsUpdate=true;
  }
  dispose(){for(const m of [this.spark,this.leaf,this.dust,this.landing,this.pollen])m.dispose()}
}
