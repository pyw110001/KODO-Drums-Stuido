import * as T from 'three';

export const LION_FULL_HP = '10';

// The original 618 × 402 picture sets the proportion of the blue plaques.
// Only the two portrait windows sample the supplied status strip.
const gold='#ffc434',ink='#130e3e',blue='#031477',white='#fff8d7';
type Ctx=CanvasRenderingContext2D;
function panel(w:number,h:number,draw:(c:Ctx)=>void){
  const canvas=document.createElement('canvas');
  canvas.width=w*3;canvas.height=h*3;
  const c=canvas.getContext('2d')!;
  c.scale(3,3);
  draw(c);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  return tile(w,h,map);
}
function tile(w:number,h:number,map:T.Texture){
  return new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({
    color:0xffffff,map,transparent:true,toneMapped:false,depthWrite:false,depthTest:false,
  }));
}
function diamond(c:Ctx,x:number,y:number,r:number,col:string){
  c.fillStyle=col;c.beginPath();c.moveTo(x,y-r);c.lineTo(x+r,y);c.lineTo(x,y+r);
  c.lineTo(x-r,y);c.fill();
}
function jewel(c:Ctx,x:number,y:number,r:number){
  diamond(c,x,y,r+1,ink);diamond(c,x,y,r,gold);diamond(c,x,y,r*.68,'#37418b');
  diamond(c,x,y,r*.49,'#21c6c9');diamond(c,x-.44,y-1,r*.24,'#ffface');
}
function line(c:Ctx,x:number,y:number,w:number){
  c.fillStyle='#9b571d';c.fillRect(x,y,w,3);c.fillStyle=gold;c.fillRect(x,y,w,1.9);
  c.fillStyle=white;c.fillRect(x,y,w,.72);
}
function label(title:string,terrain:string){
  return panel(146,81,c=>{
    const g=c.createLinearGradient(0,0,0,81);g.addColorStop(0,'#142690');g.addColorStop(1,'#00055b');
    c.fillStyle=ink;c.fillRect(0,0,146,81);
    c.fillStyle=g;c.fillRect(4.2,4.2,137.6,72.6);
    for(let n=0;n<4;n++){
      c.save();c.translate(73,40.5);c.rotate(n*Math.PI/2);
      const a=n%2?40.5:73, b=n%2?73:40.5;
      line(c,-a+8,-b+2,2*a-16);
      c.restore();
    }
    for(const x of [8,138])for(const y of [8,73]){
      jewel(c,x,y,7);
      diamond(c,x+(x<73?8:-8),y,2.7,gold);
      diamond(c,x,y+(y<40?8:-8),2.7,gold);
    }
    c.textAlign='left';c.textBaseline='middle';c.shadowColor='#000026';c.shadowOffsetX=4;c.shadowOffsetY=5;
    c.font='bold 24px "Microsoft YaHei",sans-serif';c.fillStyle='#fffef0';
    c.fillText(title,19,27);c.font='bold 22px "Microsoft YaHei",sans-serif';c.fillText('地形'+terrain,19,56);
  });
}
function footer(liveInfantry: boolean){
  return panel(618,115,c=>{
    const g=c.createLinearGradient(0,18,0,115);g.addColorStop(0,'#0a1880');g.addColorStop(1,'#000551');
    c.fillStyle=g;c.fillRect(0,0,618,115);
    c.fillStyle=ink;c.fillRect(0,0,618,20);
    line(c,0,1,618);line(c,0,15,618);
    for(let k=-11;k<=11;k++){
      const x=309+28*k;
      c.save();c.translate(x,9);
      c.strokeStyle='#e59828';c.lineWidth=2;
      c.beginPath();c.moveTo(-14,-6);c.lineTo(0,5);c.lineTo(14,-6);c.stroke();
      c.strokeStyle=white;c.lineWidth=1;
      c.beginPath();c.moveTo(-13,-6);c.lineTo(0,2);c.lineTo(13,-6);c.stroke();
      jewel(c,0,1,3.7);c.restore();
    }
    for(const s of [-1,1]){
      c.save();c.translate(309,8);c.scale(s,1);
      for(let i=0;i<4;i++){
        const x=i*12;
        c.beginPath();c.moveTo(x,9);c.lineTo(x+17,-6);c.lineTo(x+27,-6);
        c.lineTo(x+10,8);c.closePath();c.fillStyle='#fcad1a';c.strokeStyle=ink;c.lineWidth=2;c.fill();c.stroke();
        c.beginPath();c.moveTo(x+5,6);c.lineTo(x+18,-5);c.lineTo(x+24,-5);c.strokeStyle='#fff3a1';c.stroke();
      }
      line(c,34,47,70);line(c,34,57,70);
      for(const x of [34,102])jewel(c,x,53,6.5);
      c.restore();
    }
    jewel(c,309,10,11);
    for(const x of [103,513]){c.fillStyle=gold;c.fillRect(x,20,2,95)}
    c.textBaseline='middle';c.textAlign='center';c.lineJoin='round';
    c.font='900 74px Georgia,"Times New Roman",serif';
    for(const x of liveInfantry ? [155] : [155,463]){
      c.lineWidth=5;c.strokeStyle='#10092d';c.strokeText(LION_FULL_HP,x,58);
      c.fillStyle='#af4716';c.fillText(LION_FULL_HP,x+1.4,60);
      c.fillStyle='#ffcf18';c.fillText(LION_FULL_HP,x,57);
    }
    c.fillStyle=white;c.shadowColor=ink;c.shadowOffsetY=4;
    c.font='bold 22px Georgia,serif';c.fillText('VS',309,55);
    c.font='bold 19px Consolas,monospace';
    for(const [i,entries] of [['44+0','AT','20+4'],['35+0','DF','14+6']].entries())
      entries.forEach((str,j)=>c.fillText(str,309+(j-1)*73,85+i*20));
  });
}

export class BattleFrame{
  private readonly scene=new T.Scene();
  private readonly cam=new T.OrthographicCamera(-309,309,201,-201,0,10);
  private readonly left=label('骑士统帅','5%');
  private readonly right=label('步兵','20%');
  private readonly bar: ReturnType<typeof footer>;
  private readonly faces:T.Mesh[]=[];
  constructor(portraits:T.Texture,infantry?:T.Mesh){
    this.bar=footer(!!infantry);
    if(infantry){
      infantry.scale.set(.788,.788,1);
      infantry.position.set(154,.5,0);
      this.bar.add(infantry);
    }
    this.cam.position.z=5;
    this.scene.add(this.left,this.right,this.bar);
    // GLTFLoader keeps image-space V (top = 0). Preserve the original expressions
    // and helmets; no in-world rig or hihat portrait can change these windows.
    const {width,height}=portraits.image;
    for(const [start,end] of [[92,245],[866,1011]]){
      const mesh=tile(103,95,portraits);
      const uv=mesh.geometry.attributes.uv;
      for(let k=0;k<uv.count;k++){
        uv.setXY(k,(uv.getX(k)?end:start)/width,(uv.getY(k)?32:172)/height);
      }
      mesh.renderOrder=1;this.faces.push(mesh);this.scene.add(mesh);
    }
  }
  draw(renderer:T.WebGLRenderer,aspect:number){
    const height=Math.max(618/aspect,350),width=height*aspect;
    this.cam.left=-width/2;this.cam.right=width/2;this.cam.top=height/2;this.cam.bottom=-height/2;
    this.cam.updateProjectionMatrix();
    const corner=Math.min(1,height/448);
    this.left.scale.setScalar(corner);this.right.scale.setScalar(corner);
    this.left.position.set(77*corner-width/2,height/2-45*corner,0);
    this.right.position.set(width/2-77*corner,height/2-45*corner,0);
    this.bar.position.y=57.5-height/2;
    this.bar.scale.x=width/618;
    this.faces.forEach((m,i)=>{m.position.set((i?1:-1)*257.5*width/618,47.5-height/2,0);m.scale.x=width/618});
    const auto=renderer.autoClear;
    try{renderer.autoClear=false;renderer.render(this.scene,this.cam)}
    finally{renderer.autoClear=auto}
  }
  dispose(){
    this.scene.traverse(o=>{
      if(o instanceof T.Mesh){o.geometry.dispose();if(o.material.map instanceof T.CanvasTexture)o.material.map.dispose();o.material.dispose()}
    });
  }
}
