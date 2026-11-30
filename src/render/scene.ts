import { woodlandArt } from './assets';
import type { Store } from "../sim/state";
type Vector3 = [number, number, number];
type Pose = { angle: number; side: number };
import { isStorage, stockSize, storeCapacity } from '../sim/storage';
import { blend, buildSpecs, buildingLabels, clamp, distance, ease, rack, regionSize, shelter, sunset } from "../data/balance";
import { pendingWalls, planAt } from "../input/controls";
import { canvas, groundOffset, sceneProjection, syncCamera, view, voxelRise, voxelTilt } from "./camera";
import { game } from "../sim/state";
import { canAfford, poweredBy } from "../sim/update";
import { canPlace, thawRadius, wallAngle, chunkOf, regionKey, rng, wallBounds } from "../sim/world";

export function buffer(w,h,paint){
  const layer=document.createElement('canvas');
  layer.width=w;layer.height=h;
  const main=view.ctx;
  view.ctx=layer.getContext('2d');
  try { paint(); } finally { view.ctx=main; }
  return layer;
}

export function terrainImage(region){
  if(view.terrainCache.has(region)){
    const image=view.terrainCache.get(region);
    view.terrainCache.delete(region);view.terrainCache.set(region,image);
    return image;
  }
  const res=view.detailMode?336:240;
  const image=buffer(res,res,()=>{
    view.ctx.scale(res/regionSize,res/regionSize);
    const random=rng(region.seed^2385227);
    view.ctx.fillStyle='#c4d9de';
    view.ctx.fillRect(0,0,regionSize,regionSize);
    const mid=regionSize*.5;
    const tint=view.ctx.createRadialGradient(mid,mid,45,mid,mid,mid);
    tint.addColorStop(0,region.biome==='forest'?'#78a49978':'#e4edec9e');
    tint.addColorStop(1,'#c4d9de00');
    view.ctx.fillStyle=tint;view.ctx.fillRect(0,0,regionSize,regionSize);
    for(let n=0;n<34;n++){
      const x=random()*regionSize,y=random()*regionSize,r=10+random()*52,rh=r*(.19+random()*.28);
      const a=Math.sin(n*3.73)*.22;
      view.ctx.save();view.ctx.translate(x,y);view.ctx.rotate(a);
      ellipse(r*.08,2,r,rh,n%3?'#f0f7f582':'#87a7b333');
      if(view.detailMode){
        ellipse(-r*.08,-rh*.36,r*.84,rh*.47,n%3?'#f7fbf84a':'#b9d2dc85');
        if(n%4===0)line('#f6fbf74c',1.1,[-r*.63,0],[-r*.12,-rh*.43],[r*.41,-rh*.24]);
      }
      view.ctx.restore();
    }
    if(view.detailMode){
      const surface=rng(region.seed^33291);
      for(let n=0;n<510;n++){
        const x=surface()*regionSize,y=surface()*regionSize,m=surface();
        view.ctx.fillStyle=m>.63?'#eef5f18e':m>.25?'#6a8ea156':'#8c85655c';
        view.ctx.fillRect(x,y,1+surface()*4,.8+surface()*2);
      }
    }
    const p=region.pond;
    if(p){
      const outline=(factor,color)=>{
        const points=Array.from({length:13},(_,n)=>{
          const a=n/13*Math.PI*2;
          const bend=1+Math.sin(n*2.39)*.13;
          return [p.x+Math.cos(a)*p.rx*bend*factor,p.y+Math.sin(a)*p.ry*bend*factor];
        });
        path(color,points);
      };
      outline(1.17,'#eaf2ef');outline(1.05,'#598d9e');outline(1,'#78adbd');outline(.87,'#a3cfdd');
      if(view.detailMode){
        ellipse(p.x+p.rx*.12,p.y-p.ry*.16,p.rx*.57,p.ry*.23,'#cce9e66b');
        ellipse(p.x-p.rx*.19,p.y+p.ry*.21,p.rx*.50,p.ry*.19,'#76aebb69');
      }
      for(let n=0;n<7;n++){
        const x=p.x+(random()-.5)*p.rx,y=p.y+(random()-.5)*p.ry;
        line('#c8e8ed',1.5,[x-15,y+7],[x,y],[x+16,y-6]);
      }
    }
    for(let n=0;n<9;n++){
      const x=15+random()*(regionSize-30),y=15+random()*(regionSize-30);
      if(p&&Math.hypot((x-p.x)/p.rx,(y-p.y)/p.ry)<1.2)continue;
      const r=3+random()*9;
      path('#637f80ac',[[x-r,y+2],[x-r*.55,y-r*.66],[x+r*.28,y-r*.80],[x+r,y],[x+r*.5,y+r*.32]]);
      line('#eff7f4',1.7,[x-r*.55,y-r*.66],[x+r*.28,y-r*.8],[x+r*.58,y-r*.42]);
    }
  });
  view.terrainCache.set(region,image);
  if(view.terrainCache.size>36)view.terrainCache.delete(view.terrainCache.keys().next().value);
  return image;
}

export function drawTerritory(left,top,right,bottom){
  for(let j=chunkOf(top);j<=chunkOf(bottom);j++){
    for(let i=chunkOf(left);i<=chunkOf(right);i++){
      const region=game.regions.get(regionKey(i,j));
      if(!region)continue;
      view.ctx.drawImage(terrainImage(region),region.x,region.y,regionSize+.2,regionSize+.2);

    }
  }
}

export const snow = Array.from({length:54},(_,i)=>{
  const random=rng(7423+i*164053);
  return {x:random(),y:random(),s:.5+random()*1.8,v:14+random()*46};
});

export function resize(){
  view.width=innerWidth;view.height=innerHeight;
  // Limit canvas fill cost on high-DPI displays and large laptop screens.
  const pixelBudget=!view.detailMode?1000000:1650000;
  const dpr=Math.min(devicePixelRatio || 1,1.35,Math.sqrt(pixelBudget/(view.width*view.height)));
  canvas.width=Math.round(view.width*dpr);canvas.height=Math.round(view.height*dpr);
  view.ctx.setTransform(dpr,0,0,dpr,0,0);
  view.baseScale=clamp(Math.min(view.width/800,view.height/590),.59,1.22);view.scale=view.baseScale*view.zoom;
  view.vignette=shade(view.width,view.height,'#142c3c91');
  view.coldVignette=shade(view.width,view.height,'#265581b5');
  view.skyHaze=buffer(5,170,()=>{
    const fade=view.ctx.createLinearGradient(0,0,0,170);
    fade.addColorStop(0,'#b2ccd461');fade.addColorStop(.48,'#cadae018');fade.addColorStop(1,'#cadae000');
    view.ctx.fillStyle=fade;view.ctx.fillRect(0,0,5,170);
  });
}

export function shade(w,h,color){
  const ratio=Math.min(1,480/Math.max(w,h));
  const sw=Math.max(1,Math.round(w*ratio)),sh=Math.max(1,Math.round(h*ratio));
  return buffer(sw,sh,()=>{
    const center=Math.min(sw,sh)*.23;
    const gradient=view.ctx.createRadialGradient(sw/2,sh/2,center,sw/2,sh/2,Math.hypot(sw,sh)*.5);
    gradient.addColorStop(0,'transparent');gradient.addColorStop(1,color);
    view.ctx.fillStyle=gradient;view.ctx.fillRect(0,0,sw,sh);
  });
}

export function drawSelection(){
  if(!view.selectionDrag||distance(view.selectionDrag.start,view.selectionDrag.current)<7)return;
  const {start,current}=view.selectionDrag;
  const x=Math.min(start.x,current.x),y=Math.min(start.y,current.y);
  const w=Math.abs(start.x-current.x),h=Math.abs(start.y-current.y);
  view.ctx.fillStyle='#f2d67a30';view.ctx.fillRect(x,y,w,h);
  view.ctx.strokeStyle='#ffdf82';view.ctx.lineWidth=1;view.ctx.strokeRect(x,y,w,h);
}

export function ellipse(x,y,rx,ry,color){
  view.ctx.fillStyle=color;view.ctx.beginPath();view.ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);view.ctx.fill();
}

export function path(color,points){
  view.ctx.fillStyle=color;view.ctx.beginPath();view.ctx.moveTo(points[0][0],points[0][1]);for(const p of points.slice(1))view.ctx.lineTo(p[0],p[1]);
  view.ctx.closePath();view.ctx.fill();
}

export function line(color,w,...points){
  view.ctx.strokeStyle=color;view.ctx.lineWidth=w;view.ctx.lineCap='round';view.ctx.beginPath();view.ctx.moveTo(points[0][0],points[0][1]);
  for(const p of points.slice(1))view.ctx.lineTo(p[0],p[1]);view.ctx.stroke();
}

export function paintGlow(){
  return buffer(344,344,()=>{
    const gradient=view.ctx.createRadialGradient(172,172,4,172,172,172);
    gradient.addColorStop(0,'#ffd098df');gradient.addColorStop(.31,'#f8a65e94');
    gradient.addColorStop(1,'#ffb56800');
    view.ctx.fillStyle=gradient;view.ctx.fillRect(0,0,344,344);
  });
}

export const voxelTreeAtlas: Map<string, HTMLCanvasElement> = new Map();

export const voxelPalette = {
  snow:['#f3faf8','#cbdde2','#acc5d1'], ice:['#a8d9e6','#79b8ce','#5a94ae'],
  bark:['#9a7653','#77533d','#553d31'], cut:['#e0ba86','#9b7049','#76523a'],
  darkWood:['#8e6750','#694933','#513728'], green:['#4c8264','#34654f','#234d3e'],
  deepGreen:['#356953','#2a513e','#203e31'],
  pine:['#669477','#46785f','#2e634d'], dry:['#ae967b','#846b50','#58463b'],
  birch:['#f2ede1','#c9c8bb','#9b9d95'], stone:['#a9b9c1','#7b929e','#536c7c'],
  tarp:['#648d89','#4d7374','#354e56'], roof:['#576877','#415260','#324654'], glass:['#ffe0a0','#dc9d55','#ad6b37'],
  metal:['#a0b5bd','#647f89','#425b68'], rust:['#b78265','#885d48','#694336'],
  solar:['#78aecd','#37658e','#263f65'], gold:['#ffe08e','#f8a132','#e85521'],
  ember:['#ffae45','#ed591e','#9e3d2c'], flame:['#fff3b4','#ffd767','#ffb22f'],
  coat:['#d39870','#a96646','#734636'], crew:['#83aabc','#557e96','#405d75'],
  cloth:['#64767c','#394e58','#293941'], skin:['#e9bd93','#ba8465','#96644e'],
  furnace:['#6d8791','#435d72','#304758'], brass:['#c98e51','#9b6b37','#604732'],
  masonry:['#a6a7a0','#747b79','#545d61'], redRoof:['#ab6e4f','#7c4c3b','#58362d'],
  foodCrate:['#94b987','#689565','#426a4d'],
  berries:['#ec7790','#bd425f','#8d2f45'], smoke:['#b7bbbc55','#80909d44','#6a768444'],
  ghost:['#d2ffee','#82d9bf','#5bad9b']
};

export const voxelBuildingHalf = {tent:68,rack:50,fire:26,wall:45,gate:50,house:59,tower:28,solar:45,foodStore:41,salvageStore:47};

export const voxelBuildingHeight = {tent:54,rack:51,fire:62,wall:42,gate:52,house:81,tower:111,solar:32,foodStore:41,salvageStore:46};

export function voxelPolygon(projected,color){
  view.ctx.fillStyle=color;view.ctx.beginPath();view.ctx.moveTo(projected[0].x,projected[0].y);
  for(let i=1;i<projected.length;i++)view.ctx.lineTo(projected[i].x,projected[i].y);
  view.ctx.closePath();view.ctx.fill();
}

export function box(x,y,z,w,d,h,material,options?: {pose?: Pose}){
  const left=x-w/2,right=x+w/2,back=y-d/2,front=y+d/2,top=z+h;
  const color=voxelPalette[material];
  const pose=options?.pose;
  const project=(x,y,z)=>{
    if(pose){
      const rise=z*Math.sin(pose.angle);
      const bent=z*Math.cos(pose.angle);
      return sceneProjection(x+rise*pose.side,y,bent);
    }
    return sceneProjection(x,y,z);
  };
  const a=project(left,back,z),b=project(right,back,z),c=project(right,front,z),e=project(left,front,z);
  const A=project(left,back,top),B=project(right,back,top),C=project(right,front,top),E=project(left,front,top);
  if(view.voxelSin>=0)voxelPolygon([b,c,C,B],color[1]);
  else voxelPolygon([a,e,E,A],color[1]);
  if(view.voxelCos>=0)voxelPolygon([e,c,C,E],color[2]);
  else voxelPolygon([a,b,B,A],color[2]);
  voxelPolygon([A,B,C,E],color[0]);
}

export const lightColors = new Map();

export function lightColor(material,normal){
  const base=voxelPalette[material][0];
  const dot=(normal.x*-.49+normal.y*-.39+normal.z*.78);
  const intensity=Math.round(clamp(.70+dot*.31,.49,1.04)*20);
  const key=material+':'+intensity;
  if(!lightColors.has(key)){
    const rgb=Number.parseInt(base.slice(1,7),16);
    const channel=(value,tint)=>Math.round(clamp(value*(intensity/20)+tint*(1-intensity/20),0,255));
    lightColors.set(key,'rgb('+channel(rgb>>16,17)+','+channel((rgb>>8)&255,32)+','+channel(rgb&255,49)+')');
  }
  return lightColors.get(key);
}

export function modelPoint(point: Vector3,pose?: Pose){
  if(!pose)return sceneProjection(...point);
  const [x,y,z]=point;
  return sceneProjection(x+Math.sin(pose.angle)*z*pose.side,y,Math.cos(pose.angle)*z);
}

export function modelFaces(vertices,faces,material,pose?: Pose){
  let mx=0,my=0,mz=0;
  for(const p of vertices){mx+=p[0];my+=p[1];mz+=p[2];}
  mx/=vertices.length;my/=vertices.length;mz/=vertices.length;
  const projected=vertices.map(p=>modelPoint(p,pose));
  for(const face of faces){
    const [a,b,c]=face.map(i=>vertices[i]);
    const u=b.map((v,j)=>v-a[j]),v=c.map((p,j)=>p-a[j]);
    let x=u[1]*v[2]-u[2]*v[1],y=u[2]*v[0]-u[0]*v[2],z=u[0]*v[1]-u[1]*v[0];
    const mag=Math.hypot(x,y,z);
    if(!mag)continue;
    const sign=x*(a[0]-mx)+y*(a[1]-my)+z*(a[2]-mz)<0?-1:1;
    x*=sign/mag;y*=sign/mag;z*=sign/mag;
    if(pose){
      const sine=Math.sin(pose.angle)*pose.side, cosine=Math.cos(pose.angle);
      const tx=x*cosine+z*sine;z=z*cosine-x*sine;x=tx;
    }
    if(x*view.voxelSin*voxelRise+y*view.voxelCos*voxelRise+z*voxelTilt>-.004){
      voxelPolygon(face.map(i=>projected[i]),lightColor(material,{x,y,z}));
    }
  }
}

export function facetedTier(x,y,z,rx,ry,height,upper,seed,material,pose?: Pose){
  const sides=8, vertices=[];
  for(let layer=0;layer<2;layer++){
    const r=layer?upper:1;
    for(let i=0;i<sides;i++){
      const angle=i*Math.PI/4+.23, irregular=.98+.13*Math.sin(i*8.32+seed);
      vertices.push([x+Math.cos(angle)*rx*r*irregular,
        y+Math.sin(angle)*ry*r*irregular,z+layer*height+(layer?0:Math.sin(i*2.1+seed)*height*.12)]);
    }
  }
  const faces=Array.from({length:sides},(_,i)=>[i,(i+1)%sides,(i+1)%sides+sides,i+sides]);
  faces.push(Array.from({length:sides},(_,i)=>i+sides));
  modelFaces(vertices,faces,material,pose);
}

export function timberBeam(a,b,width,material,pose?: Pose){
  const d=b.map((value,i)=>value-a[i]),length=Math.hypot(...d);
  if(!length)return;
  const h=Math.hypot(d[0],d[1]), r=width*.5;
  const u=h?[d[1]/h,-d[0]/h,0]:[1,0,0];
  const v=[(d[1]*u[2]-d[2]*u[1])/length,(d[2]*u[0]-d[0]*u[2])/length,(d[0]*u[1]-d[1]*u[0])/length];
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
  const vertices=[...corners.map(([i,j])=>a.map((x,k)=>x+r*(u[k]*i+v[k]*j))),
    ...corners.map(([i,j])=>b.map((x,k)=>x+r*(u[k]*i+v[k]*j)))];
  modelFaces(vertices,[[0,1,2,3],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]],material,pose);
}

export function gabledRoof(x,y,z,rx,ry,ridge,material){
  const vertices=[[x-rx,y-ry,z],[x+rx,y-ry,z],[x,y-ry,z+ridge],
    [x-rx,y+ry,z],[x+rx,y+ry,z],[x,y+ry,z+ridge]];
  modelFaces(vertices,[[0,1,2],[3,4,5],[0,2,5,3],[1,2,5,4]],material);
}

export function roofSnow(x,y,z,rx,ry,ridge){
  for(const side of (view.voxelSin>=0?[-1,1]:[1,-1])){
    if(side*ridge*view.voxelSin*voxelRise+rx*voxelTilt<=0)continue;
    const edge=x+rx*side,inset=x+5*side;
    const face=[[inset,y-ry+1,z+ridge-1],[edge,y-ry,z+1],
      [edge,y+ry-4,z+1],[x+rx*.56*side,y+ry-1,z+ridge*.45],
      [inset,y+ry-3,z+ridge-1]];
    const p=face.map(corner=>sceneProjection(corner[0],corner[1],corner[2]));
    voxelPolygon(p,side<0?'#f4faf7':'#d1e3e9');
  }
}

export function highTree(t,variant,pose){
  const {x,y,size:s}=t;
  if(t.type==='pine'){
    box(x,y,0,9*s,8*s,76*s,'bark');
    for(let i=0;i<5;i++){
      const r=(34-i*5.2)*s,z=(17+i*13)*s;
      const sway=Math.sin(i*3+variant)*3*s;
      const foliage=i%2?'pine':'green';
      facetedTier(x+sway,y,z,r,r*.84,22*s,.32,variant+i*.87,foliage);
      facetedTier(x+sway-2*s,y-2*s,z+7*s,r*.82,r*.73,15*s,.26,variant+i*.87,'snow');
      if(i<4)facetedTier(x+sway+r*.34,y+r*.18,z+3*s,r*.33,r*.31,13*s,.31,variant+i,'deepGreen');
    }
    facetedTier(x,y,74*s,10*s,9*s,19*s,.13,variant,'pine');
    return;
  }
  const birch=t.type==='birch',material=birch?'birch':'dry';
  const root=[x,y,0], elbow=[x-2*s,y+2*s,33*s], top=[x+4*s,y-2*s,77*s];
  timberBeam(root,elbow,10*s,material,pose);
  timberBeam(elbow,top,7*s,material,pose);
  timberBeam([x,y,34*s],[x-15*s,y+2*s,52*s],5.4*s,material,pose);
  timberBeam([x-15*s,y+2*s,52*s],[x-21*s,y+s,66*s],3.1*s,material,pose);
  timberBeam([x+1*s,y,43*s],[x+18*s,y-3*s,63*s],5.2*s,material,pose);
  timberBeam([x+17*s,y-3*s,62*s],[x+26*s,y-4*s,71*s],2.4*s,material,pose);
  timberBeam([x+3*s,y,58*s],[x-8*s,y+8*s,72*s],3.2*s,material,pose);
  if(birch){
    for(let i=0;i<4;i++){
      const z=(12+i*12)*s, j=i%2?1:-1;
      timberBeam([x-3*s,y+4*s,z],[x+3*s*j,y+5*s,z+2*s],1.5*s,'darkWood',pose);
    }
  }
  if((birch&&!t.hits)||(!birch&&t.hits))box(x,y,7*s,13*s,10*s,5*s,'cut',{pose});
}

export function voxelOutline(thing,rx,ry,color){
  const p=[
    sceneProjection(thing.x-rx,thing.y-ry,1),sceneProjection(thing.x+rx,thing.y-ry,1),
    sceneProjection(thing.x+rx,thing.y+ry,1),sceneProjection(thing.x-rx,thing.y+ry,1)
  ];
  view.ctx.strokeStyle=color;view.ctx.lineWidth=2;view.ctx.beginPath();view.ctx.moveTo(p[0].x,p[0].y);
  for(const corner of p.slice(1))view.ctx.lineTo(corner.x,corner.y);
  view.ctx.closePath();view.ctx.stroke();
}

export function voxelShadow(o,rx,ry){
  const p=sceneProjection(o.x+3,o.y+5);
  if(view.detailMode){
    const q=sceneProjection(o.x+rx*.74,o.y+rx*.63);
    view.ctx.save();view.ctx.translate(q.x,q.y);
    view.ctx.rotate(Math.atan2(q.y-p.y,q.x-p.x));
    ellipse(0,0,rx*view.scale*1.55,ry*view.scale*.61,'#385e7334');
    ellipse(0,0,rx*view.scale*1.20,ry*view.scale*.48,'#35556930');
    view.ctx.restore();
  }
  ellipse(p.x,p.y,rx*view.scale,ry*view.scale*voxelTilt,'#29484138');
}

export function voxelTree(t){
  const s=t.size, x=t.x,y=t.y;
  voxelShadow(t,22*s,15*s);
  const fallen=t.felled, age=game.elapsed-(t.fellAt??0);
  if(fallen){
    box(x,y,0,11*s,11*s,6*s,'cut');
    if(view.detailMode)facetedTier(x,y,5.8*s,4.1*s,3.6*s,.7*s,.96,.37,'cut');
  }
  if(fallen&&age>=.68)return;
  const pose=fallen?{pose:{angle:clamp(age/.68,0,1)**1.6*1.51,side:t.lean||1}}:null;
  if(view.detailMode){highTree(t,t.variant||0,pose?.pose);return;}
  if(t.type==='pine'){
    box(x,y,0,10*s,10*s,65*s,'bark',pose);
    for(let i=0;i<4;i++){
      const w=(54-i*10)*s,z=(19+i*15)*s;
      box(x,y,z,w,w,15*s,i%2?'pine':'green',pose);
      box(x,y,z+14*s,w*.92,w*.90,3*s,'snow',pose);
    }
    box(x,y,79*s,9*s,9*s,9*s,'pine',pose);
  }else{
    const kind=t.type==='birch'?'birch':'dry';
    box(x,y,0,11*s,10*s,78*s,kind,pose);
    box(x-10*s,y,40*s,20*s,5*s,5*s,kind,pose);
    box(x-18*s,y,43*s,5*s,5*s,19*s,kind,pose);
    box(x+10*s,y+3*s,51*s,21*s,5*s,5*s,kind,pose);
    box(x+19*s,y+3*s,54*s,5*s,5*s,15*s,kind,pose);
    if(t.type==='birch'&&!t.hits)box(x,y,13*s,12*s,10*s,5*s,'cut',pose);
    if(t.type==='snag'&&t.hits)box(x,y,8*s,13*s,11*s,4*s,'cut',pose);
  }
}

export function drawVoxelTree(t){
  if(view.detailMode&&paintWoodlandTree(t))return;
  if(t.felled){voxelTree(t);return;}
  const angleKey=Math.round(view.voxelAngle*10000);
  const variant=view.detailMode?Math.abs(Math.round(t.x*13+t.y*7))%4:0;
  const key=[angleKey,t.type,Boolean(t.hits),view.detailMode,variant].join(':');
  if(!voxelTreeAtlas.has(key)){
    const originalScale=view.scale;
    const image=buffer(148,146,()=>{
      view.voxelSpriteOrigin={x:74,y:117};view.scale=1;
      try{voxelTree({x:0,y:0,size:1,type:t.type,hits:t.hits,felled:false,variant});}
      finally{view.voxelSpriteOrigin=null;view.scale=originalScale;}
    });
    voxelTreeAtlas.set(key,image);
    if(voxelTreeAtlas.size>144)voxelTreeAtlas.delete(voxelTreeAtlas.keys().next().value);
  }
  const feet=sceneProjection(t.x,t.y),ratio=t.size*view.scale;
  view.ctx.drawImage(voxelTreeAtlas.get(key),feet.x-74*ratio,feet.y-117*ratio,148*ratio,146*ratio);
}

export function voxelLog(x,y,z=0,w=24,d=9){
  box(x,y,z,w,d,8,'bark');
  box(x-w/2+1,y,z+1,3,d-1,6,'cut');
}

export function voxelUnit(n){
  const main=n===game.player, x=n.x,y=n.y;
  voxelShadow(n,13,8);
  const stride=n.moving?Math.sin((n.travel||0)*.20)*4:0;
  box(x-4.5,y+stride,0,6,7,13,'cloth');
  box(x+4.5,y-stride,0,6,7,13,'cloth');
  box(x,y,12,18,13,16,main?'coat':n.job==='food'?'green':'crew');
  box(x,y,29,10,10,9,'skin');box(x,y,37,12,11,4,'cloth');
  box(x,y-7,14,13,8,14,'darkWood');
  if(view.detailMode){
    for(const sign of [-1,1]){
      box(x+sign*5.2,y+3+sign*stride,0,6.7,9,4,'cloth');
      box(x+sign*10,y+(main?0:sign*stride*.72),14,5,7,13,main?'coat':'crew');
      box(x+sign*10,y+(main?0:sign*stride*.72)+1,13,5,6,3,'skin');
    }
    box(x,y+2,35,13,12,3,main?'darkWood':'metal');
    box(x,y+6,31,9,2,2,'cloth');
    box(x,y-11,19,9,1.5,3,'cut');
  }
  if((main&&game.wood)||n.carry==='wood')voxelLog(x+12,y,11,13,6);
  if(n.carry==='food')box(x+12,y,12,6,6,7,'berries');
  if(main&&game.swing&&game.elapsed-game.swing.born<.34){
    const u=(game.elapsed-game.swing.born)/.34;
    const px=x+game.direction*(10+15*u),z=17+Math.sin(u*Math.PI)*15;
    box(px,y,z,4,4,15,'bark');box(px+3*game.direction,y,z+11,9,6,5,'metal');
  }
}

export function voxelBuilding(b){
  const x=b.x,y=b.y;
  switch(b.kind){
    case 'tent':
      voxelShadow(b,59,26);
      if(view.detailMode){
        box(x,y,0,89,47,2,'darkWood');
        gabledRoof(x,y,4,54,26,45,'tarp');
        roofSnow(x,y,4,54,26,45);
        timberBeam([x-51,y+26,3],[x,y+26,49],2.6,'darkWood');
        timberBeam([x+51,y+26,3],[x,y+26,49],2.6,'darkWood');
        box(x,y+27,3,20,1,20,'cloth');
        break;
      }
      for(let i=0;i<6;i++)box(x,y,4+i*7,106-i*14,49,8,'tarp');
      box(x,y,46,22,50,4,'snow');box(x,y+26,0,25,3,23,'cloth');
      break;
    case 'rack':
      for(const dx of [-34,34])for(const dy of [-13,13])box(x+dx,y+dy,0,5,5,39,'darkWood');
      for(let i=0;i<Math.min(9,b.inventory?.wood||0);i++)voxelLog(x+(i%3-1)*19,y,3+Math.floor(i/3)*9,18,23);
      if(view.detailMode){
        for(const dx of [-33,33])timberBeam([x+dx,y+13,15],[x+dx*.58,y+13,38],3,'darkWood');
        gabledRoof(x,y,39,42,21,10,'roof');roofSnow(x,y,39,42,21,10);
      }else{box(x,y,40,81,34,5,'bark');box(x,y,45,83,36,4,'snow');}
      break;
    case 'foodStore': case 'salvageStore': {
      const food=b.kind==='foodStore', half=food?29:34;
      voxelShadow(b,half+8,23);
      box(x,y,0,half*2,36,5,'stone');
      box(x,y,5,half*2-3,36,29,food?'foodCrate':'metal');
      box(x,y+18,10,19,3,17,food?'darkWood':'rust');
      box(x-17,y+18,19,7,3,7,food?'berries':'solar');
      gabledRoof(x,y,33,half+3,21,11,'roof');
      roofSnow(x,y,33,half+3,21,11);
      break;
    }
    case 'house':
      voxelShadow(b,53,27);
      box(x,y,0,78,59,8,'stone');
      for(let i=0;i<5;i++)box(x,y,7+i*7,78,58,7,'bark');
      box(x-17,y+30,4,14,3,24,'darkWood');
      box(x+14,y+30,21,13,4,12,'glass');
      box(x+39,y-5,21,3,13,11,'glass');
      if(view.detailMode){
        for(const dx of [-38,38]){
          timberBeam([x+dx,y+30,4],[x+dx,y+30,43],4,'darkWood');
          timberBeam([x+dx,y-30,4],[x+dx,y-30,43],4,'darkWood');
        }
        for(const dx of [10,18])box(x+dx,y+32,21,1.1,1.5,12,'darkWood');
        box(x+14,y+32,27,13,1.5,1,'darkWood');
        for(let z=9;z<41;z+=7){
          timberBeam([x-36,y+29,z],[x+35,y+29,z],1.1,'darkWood');
        }
        gabledRoof(x,y,42,46,34,29,'roof');
        roofSnow(x,y,42,46,34,29);
        timberBeam([x,y-35,71],[x,y+35,71],3,'snow');
        box(x-17,y+34,0,20,9,3,'stone');
      }else for(let i=0;i<5;i++)box(x,y,43+i*6,91-i*14,68,7,i%2?'snow':'tarp');
      box(x+25,y-14,45,10,10,31,'stone');box(x+25,y-14,76,12,12,4,'snow');
      break;
    case 'wall': case 'gate': {
      const angle=wallAngle(b), c=Math.cos(angle),q=Math.sin(angle);
      const point=(along:number,across:number,z:number): Vector3=>[x+along*c-across*q,y+along*q+across*c,z];
      const gate=b.kind==='gate';
      if(!gate){
        timberBeam(point(-35,0,5),point(35,0,5),10,'masonry');
        for(let z=12;z<=30;z+=7)timberBeam(point(-35,0,z),point(35,0,z),7,'darkWood');
        for(let n=-30;n<=30;n+=10){
          timberBeam(point(n,0,6),point(n,0,38),4,n%20?'bark':'darkWood');
        }
        timberBeam(point(-35,0,35),point(35,0,35),4,'snow');
      }else{
        for(const n of [-30,30]){
          const [px,py]=point(n,0,0);
          box(px,py,0,15,17,29,'masonry');
          gabledRoof(px,py,29,11,11,12,'redRoof');
          roofSnow(px,py,29,11,11,12);
        }
        timberBeam(point(-29,0,27),point(29,0,27),5,'darkWood');
        if(!b.open){
          for(let n=-24;n<=24;n+=6){
            timberBeam(point(n,0,2),point(n,0,25),4,'bark');
          }
          timberBeam(point(-25,0,8),point(25,0,8),3,'metal');
          timberBeam(point(-25,0,19),point(25,0,19),3,'metal');
        }else for(const side of [-1,1]){
          timberBeam(point(23*side,0,12),point(23*side,16,12),6,'bark');
        }
      }
      break;
    }
    case 'tower':
      box(x,y,0,39,35,5,'stone');
      for(const dx of [-13,13])for(const dy of [-10,10])box(x+dx,y+dy,4,4,4,68,'metal');
      for(let z=9;z<68;z+=17){
        const horizontal=z%2===0;
        box(x,y,z,horizontal?29:5,horizontal?5:23,4,'metal');
      }
      if(view.detailMode){
        for(let z=7;z<58;z+=18){
          for(const dy of [-10,10])timberBeam([x-12,y+dy,z],[x+12,y+dy,z+18],2,'metal');
          for(const dx of [-13,13])timberBeam([x+dx,y-10,z+18],[x+dx,y+10,z],2,'metal');
        }
        timberBeam([x-11,y,96],[x+11,y,96],1.5,'metal');
      }
      box(x,y,70,28,26,8,'metal');box(x,y,78,4,4,30,'metal');
      box(x,y,107,6,6,6,poweredBy(b)&&Math.sin(game.elapsed*6)>0?'glass':'rust');
      break;
    case 'solar':
      box(x,y,0,34,22,8,'metal');
      if(view.detailMode){
        for(const dx of [-19,19])timberBeam([x+dx,y+9,3],[x+dx,y-11,25],3,'metal');
        const face=[[x-29,y-17,31],[x+29,y-17,31],[x+29,y+19,11],[x-29,y+19,11]];
        voxelPolygon(face.map(p=>sceneProjection(p[0],p[1],p[2])),'#aac3cb');
        const panel=[[x-27,y-15,31],[x+27,y-15,31],[x+27,y+17,13],[x-27,y+17,13]];
        voxelPolygon(panel.map(p=>sceneProjection(p[0],p[1],p[2])),'#285879');
        for(let j=-18;j<=18;j+=9){
          timberBeam([x+j,y-15,32],[x+j,y+17,14],.7,'solar');
        }
        for(let j=0;j<4;j++){
          const yy=y-14+j*10,zz=31-j*5.6;
          timberBeam([x-27,yy,zz],[x+27,yy,zz],.75,'metal');
        }
      }else for(let i=0;i<5;i++){
        box(x,y+(i-2)*7,23-i*3,57,8,4,'metal');
        box(x,y+(i-2)*7,27-i*3,55,7,2,'solar');
      }
      box(x+17,y+12,5,5,5,5,b.charge>=25?'glass':'rust');
      break;
    case 'fire':
      if(game.lit){
        const level=game.furnaceLevel, lift=level*8;
        voxelShadow(b,37,26);
        facetedTier(x,y,0,30+lift*.35,26+lift*.35,8,.95,.8,'masonry');
        facetedTier(x,y,8,24+lift*.25,21+lift*.25,10,.91,.8,'furnace');
        facetedTier(x,y,18,21+lift*.24,19+lift*.24,22+lift,.76,.8,'furnace');
        facetedTier(x,y,39+lift,17+lift*.17,15+lift*.17,6,.83,.8,'metal');
        facetedTier(x,y,44+lift,12+lift*.12,11+lift*.12,9,.78,.8,'furnace');
        facetedTier(x,y,52+lift,10,9,3,.86,.8,game.fireTime>0?'brass':'metal');
        if(view.detailMode){
          for(let index=0;index<7;index++){
            const angle=index*Math.PI*2/7;
            const ridge=(value:number,z:number):Vector3=>[x+Math.cos(angle)*value,y+Math.sin(angle)*value,z];
            timberBeam(ridge(21+lift*.22,19),ridge(17+lift*.18,36+lift),2.5,'metal');
          }
          box(x-6,y+19,13,11,4,10,game.fireTime>0?'ember':'cloth');
          timberBeam([x-21,y+15,4],[x-29,y+27,4],5,'darkWood');
        }
        break;
      }
      for(const [dx,dy] of [[-13,-13],[0,-17],[16,-11],[-17,3],[18,4],[-12,14],[1,17],[14,14]])box(x+dx,y+dy,0,10,10,6,'stone');
      voxelLog(x,y,1,25,8);box(x,y,2,8,24,6,'bark');
      break;
  }
}

export function voxelResource(o){
  if(o.type==='wood'){voxelLog(o.x,o.y,1);return;}
  if(o.kind==='berry'){
    for(let i=0;i<4;i++){
      box(o.x+(i-1.5)*7,o.y,0,9,11,7+i%2*5,'green');
      if(game.elapsed>=o.ready)box(o.x+(i-1.5)*7,o.y,8+i%2*4,4,4,4,'berries');
    }
  }else if(o.kind==='wreck'){
    box(o.x,o.y,0,39,25,8,'rust');box(o.x-8,o.y,8,19,22,10,'metal');
    if(o.cells)box(o.x+11,o.y,9,14,12,4,'solar');
  }
}

export function fireRibbon(p,x,w,h,wind,color){
  view.ctx.fillStyle=color;view.ctx.beginPath();view.ctx.moveTo(p.x+x-w,p.y+2);
  view.ctx.bezierCurveTo(p.x+x-w*1.4,p.y-h*.37,p.x+x+wind-w*.5,p.y-h*.49,p.x+x+wind,p.y-h);
  view.ctx.bezierCurveTo(p.x+x+wind+w*.88,p.y-h*.61,p.x+x+w*1.27,p.y-h*.29,p.x+x+w,p.y+2);
  view.ctx.closePath();view.ctx.fill();
}

export function highFlame(time,size){
  const p=sceneProjection(0,0,game.lit?55+game.furnaceLevel*8:8), s=Math.max(.3,size)*view.scale;
  const wind=(Math.sin(time*7.1)*5+Math.sin(time*12.6)*5)*s;
  const flicker=.91+Math.sin(time*10.6)*.14+Math.sin(time*18.1)*.06;
  const halo=view.ctx.createRadialGradient(p.x,p.y,1,p.x,p.y,57*s);
  halo.addColorStop(0,'#ffc4779b');halo.addColorStop(.35,'#ff9e3647');halo.addColorStop(1,'#ff832400');
  view.ctx.fillStyle=halo;view.ctx.fillRect(p.x-57*s,p.y-57*s,114*s,114*s);
  for(let i=0;i<8;i++){
    const age=(time*.39+i/8)%1;
    const smokeHeight=(32+age*98)*s;
    const x=p.x+(age*29+Math.sin(time*2+i+age*6)*8)*s,y=p.y-smokeHeight;
    const tone=.17*(1-age);
    ellipse(x,y,(4+age*12)*s,(3+age*8)*s,'rgba(74,86,98,'+tone+')');
    ellipse(x-3*s,y-s,(3+age*6)*s,(2+age*6)*s,'rgba(171,180,182,'+(tone*.59)+')');
  }
  const flame=view.ctx.createLinearGradient(p.x,p.y,p.x,p.y-65*s);
  flame.addColorStop(0,'#ffe48c');flame.addColorStop(.29,'#ffae3f');flame.addColorStop(.74,'#f57632');flame.addColorStop(1,'#e0482f93');
  fireRibbon(p,0,14*s,60*s*flicker,wind,flame);
  fireRibbon(p,8*s,8.5*s,(44+Math.sin(time*13)*8)*s,wind*.72+6*s,'#ff9a3ad9');
  fireRibbon(p,-8*s,8*s,(38+Math.cos(time*11)*10)*s,wind*.66-9*s,'#f97a31dc');
  fireRibbon(p,1*s,9*s,(37+Math.sin(time*17)*5)*s,wind*.42,'#ffe17b');
  fireRibbon(p,-2*s,5.5*s,(22+Math.cos(time*16)*5)*s,wind*.3,'#fff3c5');
  ellipse(p.x,p.y+3,13*view.scale,3*view.scale,'#ffb55ca6');
  for(let i=0;i<14;i++){
    const age=(time*(.58+i%4*.09)+i*.143)%1;
    const x=p.x+(Math.sin(i*5+age*4)*19*age+11*age)*s,y=p.y-(14+age*114)*s;
    const err=Math.sin(time*18+i)*.5+.5;
    ellipse(x,y,Math.max(.75,(1.6-age*.9)*s),Math.max(.7,(1.2-age*.65)*s),'rgba(255,181,88,'+((1-age)*(.5+err*.5))+')');
  }
}

export function voxelFire(time){
  if(!game.fireTime)return;
  const size=Math.max(.25,game.flameSize), base=game.lit?55+game.furnaceLevel*8:0;
  if(view.detailMode){highFlame(time,size);return;}
  for(let i=0;i<7;i++){
    const rise=(time*(37+i%3*9)+13*i)%61;
    const heat=1-rise/70;
    box(Math.sin(time*9+i*4)*10*size,Math.cos(i*5+time*6)*8,base+5+rise*size,5+heat*10,5+heat*9,6+heat*12,
      rise<20?'flame':rise<43?'gold':'ember');
  }
  for(let i=0;i<5;i++){
    const rise=(time*33+i*19)%95,w=4+i*.65;
    box(7+rise*.16+Math.sin(time*4+i)*5,4,base+25+rise*size,w,w,w,i<2?'ember':'smoke');
  }
}

export function voxelEffects(){
  for(const e of game.effects){
    const age=game.elapsed-e.born,t=clamp(age/e.life,0,1);
    if(e.kind==='fly'){
      voxelLog(blend(e.x,e.tx,ease(t)),blend(e.y,e.ty,t),7+Math.sin(Math.PI*t)*23,17,6);
    }else if(e.kind!=='impact'){
      const x=e.x+e.vx*age,y=e.y+e.vy*age;
      box(x,y,5+Math.sin(Math.PI*t)*20,3+2*(1-t),4,4,e.kind==='chip'?'cut':e.kind==='spark'?'gold':'snow');
    }
  }
}

export function voxelTerrain(bounds){
  const zero=sceneProjection(0,0);
  view.ctx.save();
  view.ctx.transform(view.voxelCos*view.scale,view.voxelSin*view.scale*voxelTilt,-view.voxelSin*view.scale,view.voxelCos*view.scale*voxelTilt,zero.x,zero.y);
  drawTerritory(bounds.left,bounds.top,bounds.right,bounds.bottom);
  thawGround();
  if(game.fireTime){
    const r=143+game.flameBoost*25;
    view.ctx.globalAlpha=.66+Math.sin(game.elapsed*9)*.08;view.ctx.drawImage(view.glow,-r,-r,r*2,r*2);view.ctx.globalAlpha=1;
  }
  for(const p of game.tracks)ellipse(p.x,p.y,3,5,'#54788050');
  view.ctx.restore();
}

export function voxelBounds(){
  const points=[[0,0],[view.width,0],[0,view.height],[view.width,view.height]].map(([x,y])=>{
    const offset=groundOffset(x-view.width*.5,y-view.height*.56);
    return {x:view.voxelCenter.x+offset.x,y:view.voxelCenter.y+offset.y};
  });
  return {left:Math.min(...points.map(p=>p.x))-140,right:Math.max(...points.map(p=>p.x))+140,
    top:Math.min(...points.map(p=>p.y))-140,bottom:Math.max(...points.map(p=>p.y))+140};
}

export function render(time){
  syncCamera();
  view.ctx.fillStyle='#8aa2ac';view.ctx.fillRect(0,0,view.width,view.height);
  const bounds=voxelBounds();
  voxelTerrain(bounds);
  const visibleStores: Store[]=[];
  const localScenery=[];
  for(let i=chunkOf(bounds.left);i<=chunkOf(bounds.right);i++){
    for(let j=chunkOf(bounds.top);j<=chunkOf(bounds.bottom);j++){
      const key=regionKey(i,j), region=game.regions.get(key);
      if(region)localScenery.push(...region.forms);
      localScenery.push(...(game.sceneCells.get(key)||[]));
    }
  }
  const objects=[...localScenery,...game.structures,...game.items.filter(i=>!i.ready||game.elapsed>=i.ready),game.player,...game.survivors]
    .filter(o=>o.x>=bounds.left&&o.x<=bounds.right&&o.y>=bounds.top&&o.y<=bounds.bottom)
    .map(o=>({o,depth:o.x*view.voxelSin+o.y*view.voxelCos}))
    .sort((a,b)=>a.depth-b.depth);
  for(const {o} of objects){
    const p=sceneProjection(o.x,o.y);
    if(p.x<-105*view.scale||p.x>view.width+105*view.scale||p.y<-50*view.scale||p.y>view.height+142*view.scale)continue;
    if(isStorage(o))visibleStores.push(o);
    if(o===game.player||o.kind==='survivor')voxelUnit(o);
    else if(o.kind in buildingLabels)voxelBuilding(o);
    else if(o.type==='wood'||o.kind==='berry'||o.kind==='wreck')voxelResource(o);
    else if(o.kind==='feature'){
      if(view.detailMode&&o.rock&&paintGranite(o))continue;
      if(view.detailMode){
        facetedTier(o.x,o.y,0,o.side*.63,o.side*.49,o.z,.49,o.x*.19,o.rock?'stone':'snow');
        if(o.rock)facetedTier(o.x-2,o.y,o.z*.62,o.side*.45,o.side*.36,5,.52,o.y,'snow');
      }else{
        box(o.x,o.y,0,o.side,o.side*.72,o.z,o.rock?'stone':'snow');
        if(o.rock)box(o.x-2,o.y,o.z,o.side*.82,o.side*.62,3,'snow');
      }
    }else drawVoxelTree(o);
    if(view.selected.has(o))voxelOutline(o,13,11,'#ffe293');
    if(view.selectedBuilding===o){
      const foot=o.kind in buildSpecs?wallBounds(o):{rx:voxelBuildingHalf[o.kind]*.8,ry:20};
      voxelOutline(o,foot.rx+3,foot.ry+3,'#ffe293');
    }
  }
  if(view.aim && !view.aim.thing.felled){
    voxelOutline(view.aim.thing,view.aim.half*.80,view.aim.half*.54,'#fff0b9');
  }
  if(view.buildMode&&view.pointer){
    const dragging=view.wallDrag&&view.buildMode==='wall';
    const plans=dragging?pendingWalls():[planAt(view.pointer)];
    const affordable=dragging?canAfford({...buildSpecs.wall,cost:buildSpecs.wall.cost*plans.length}):canAfford(buildSpecs[view.buildMode]);
    for(const plan of plans){
      const replaces=plan.kind==='gate'?game.structures.find(s=>s.kind==='wall'&&distance(plan,s)<21):undefined;
      const valid=canPlace(plan,true,replaces)&&affordable;
      const {rx,ry}=buildSpecs[plan.kind];
      footprintOutline(plan,rx,ry,valid?'#47ad8e':'#d86159');
      view.ctx.globalAlpha=.52;voxelBuilding(plan);view.ctx.globalAlpha=1;
    }
  }
  if(view.orderMarker&&game.elapsed<view.orderMarker.until){
    const p=sceneProjection(view.orderMarker.x,view.orderMarker.y,1);
    ellipse(p.x,p.y,7*view.scale,3*view.scale,'#ffd177');
  }
  voxelEffects();
  const night=game.elapsed%420;
  const dusk=night<310?Math.min(.40,night/sunset*.43):.40*(420-night)/110;
  if(view.detailMode)view.ctx.drawImage(view.skyHaze,0,0,view.width,view.height*.73);
  if(game.watchStarted&&!game.watchComplete){
    view.ctx.fillStyle='#779bb332';view.ctx.fillRect(0,0,view.width,view.height);
  }
  view.ctx.fillStyle='rgba(32,48,78,'+dusk+')';view.ctx.fillRect(0,0,view.width,view.height);
  view.ctx.drawImage(game.player.health<35?view.coldVignette:view.vignette,0,0,view.width,view.height);
  const ring=sceneProjection(0,0);
  if(ring.x>-120&&ring.x<view.width+120&&ring.y>-25&&ring.y<view.height+170)voxelFire(time);
  view.ctx.fillStyle='#f2fcfcad';view.ctx.beginPath();
  const storm=game.watchStarted&&!game.watchComplete;
  for(const flake of snow){
    const x=(flake.x*view.width+time*flake.v*(storm?1.32:.31))%view.width,y=(flake.y*view.height+time*flake.v)%view.height;
    view.ctx.moveTo(x+flake.s,y);view.ctx.ellipse(x,y,flake.s,flake.s,0,0,Math.PI*2);
  }
  view.ctx.fill();
  for(const store of visibleStores)storageBadge(store);
  if(game.active&&!view.buildMode)drawObjectiveMarker();
  drawSelection();
}


function storageBadge(store: Store){
  const pos=sceneProjection(store.x,store.y,voxelBuildingHeight[store.kind]+13);
  if(pos.x<-60||pos.x>view.width+60||pos.y<12||pos.y>view.height+15)return;
  const amount=stockSize(store.inventory), capacity=storeCapacity(store);
  const label={rack:'Wood',foodStore:'Food',salvageStore:'Materials'}[store.kind]+' '+amount+'/'+capacity;
  const ctx=view.ctx;
  ctx.save();
  ctx.font='600 11px system-ui, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  const w=Math.ceil(ctx.measureText(label).width)+14;
  ctx.fillStyle='#182a33eb';ctx.fillRect(pos.x-w/2,pos.y-9,w,21);
  ctx.fillStyle='#f2f7f6';ctx.fillText(label,pos.x,pos.y-1);
  ctx.fillStyle='#34505b';ctx.fillRect(pos.x-w/2+5,pos.y+6,w-10,3);
  ctx.fillStyle=amount===capacity?'#e59b56':store.kind==='foodStore'?'#86bc92':'#8fc7d6';
  ctx.fillRect(pos.x-w/2+5,pos.y+6,(w-10)*Math.min(1,amount/capacity),3);
  ctx.restore();
}

function footprintOutline(plan,rx:number,ry:number,color:string){
  const c=Math.cos(wallAngle(plan)),q=Math.sin(wallAngle(plan));
  const corners=[[-rx,-ry],[rx,-ry],[rx,ry],[-rx,ry]].map(([x,y])=>
    sceneProjection(plan.x+x*c-y*q,plan.y+x*q+y*c,1));
  view.ctx.strokeStyle=color;view.ctx.lineWidth=2;view.ctx.beginPath();
  view.ctx.moveTo(corners[0].x,corners[0].y);
  for(const p of corners.slice(1))view.ctx.lineTo(p.x,p.y);
  view.ctx.closePath();view.ctx.stroke();
}

const thawTextures=new Map<boolean,HTMLCanvasElement>();

function thawTexture(){
  const detail=view.detailMode;
  if(thawTextures.has(detail))return thawTextures.get(detail);
  const texture=buffer(340,340,()=>{
    const ctx=view.ctx;
    ctx.translate(170,170);
    const gradient=ctx.createRadialGradient(0,0,0,0,0,170);
    gradient.addColorStop(0,'#574d40e8');gradient.addColorStop(.24,'#776751e3');
    gradient.addColorStop(.74,'#9b8a69cb');gradient.addColorStop(.88,'#998d7197');
    gradient.addColorStop(1,'#a69b8400');
    ctx.fillStyle=gradient;ctx.beginPath();ctx.arc(0,0,170,0,2*Math.PI);ctx.fill();
    const dirt=rng(40488);
    for(let n=0;n<(detail?240:65);n++){
      const angle=dirt()*Math.PI*2,d=Math.sqrt(dirt())*154;
      const x=Math.cos(angle)*d,y=Math.sin(angle)*d,l=1+dirt()*3;
      ellipse(x,y,l,l*.31,n%3?'#5c544b75':'#b3a17d8a');
    }
  });
  thawTextures.set(detail,texture);
  return texture;
}

function thawGround(){
  const radius=thawRadius();
  if(radius<1)return;
  const ctx=view.ctx;
  ctx.drawImage(thawTexture(),-radius,-radius,2*radius,2*radius);
  // A thawing pond changes from frosted blue to visibly open water.
  ctx.save();
  ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.clip();
  const edge=chunkOf(radius);
  for(let i=-edge;i<=edge;i++){
    for(let j=-edge;j<=edge;j++){
      const region=game.regions.get(regionKey(i,j)), pond=region?.pond;
      if(!pond)continue;
      const x=region.x+pond.x,y=region.y+pond.y;
      if(Math.hypot(x,y)>radius+Math.max(pond.rx,pond.ry))continue;
      ellipse(x,y,pond.rx*.92,pond.ry*.92,'#366f85e0');
      ellipse(x-pond.rx*.14,y-pond.ry*.14,pond.rx*.53,pond.ry*.31,'#6db0bf55');
    }
  }
  ctx.restore();
  ctx.save();ctx.setLineDash([6,6]);ctx.strokeStyle='#f9d29eb2';ctx.lineWidth=1.5;
  ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.stroke();ctx.restore();
}

export function paintBuildIcon(kind: string){
  const scale=view.scale,origin=view.voxelSpriteOrigin;
  return buffer(152,115,()=>{
    view.scale=1;view.voxelSpriteOrigin={x:76,y:95};
    try{voxelBuilding({kind,x:0,y:0,inventory:{},charge:0});}
    finally{view.scale=scale;view.voxelSpriteOrigin=origin;}
  });
}

function spriteReady(sprite: HTMLImageElement){
  return sprite.complete&&sprite.naturalWidth>0;
}

function paintWoodlandTree(tree){
  if(tree.type==='birch')return false;
  const variant=Math.abs(Math.round(tree.x*89+tree.y*47))%2;
  const sprite=tree.type==='snag'?woodlandArt.deadwood:variant?woodlandArt.pine:woodlandArt.spruce;
  if(!spriteReady(sprite))return false;
  const falling=tree.felled, age=game.elapsed-(tree.fellAt||0);
  if(falling&&age>=.68){
    voxelTree(tree);return true;
  }
  const h=(tree.type==='snag'?101:126)*tree.size*view.scale;
  const w=h*sprite.naturalWidth/sprite.naturalHeight;
  const foot=sceneProjection(tree.x,tree.y);
  voxelShadow(tree,tree.size*24,tree.size*15);
  const ctx=view.ctx;
  ctx.save();ctx.translate(foot.x,foot.y);
  if(falling)ctx.rotate((tree.lean||1)*Math.pow(clamp(age/.68,0,1),1.6)*Math.PI*.48);
  else if(variant)ctx.scale(-1,1);
  ctx.drawImage(sprite,-w*.50,-h+2,w,h);
  ctx.restore();
  return true;
}

function paintGranite(rock){
  const sprite=woodlandArt.granite;
  if(!spriteReady(sprite))return false;
  const foot=sceneProjection(rock.x,rock.y);
  const w=rock.side*1.72*view.scale,h=w*sprite.naturalHeight/sprite.naturalWidth;
  voxelShadow(rock,rock.side*.58,rock.side*.34);
  view.ctx.drawImage(sprite,foot.x-w*.51,foot.y-h*.85,w,h);
  return true;
}

function drawObjectiveMarker(){
  const target=view.objectiveMarker;
  if(!target)return;
  const point=sceneProjection(target.x,target.y);
  if(point.x<18||point.x>view.width-18||point.y<18||point.y>view.height-18)return;
  const ctx=view.ctx,size=7+Math.sin(game.elapsed*5)*1.4;
  ctx.save();ctx.strokeStyle='#ffdc96';ctx.lineWidth=1.5;
  ctx.beginPath();ctx.ellipse(point.x,point.y,size*1.6,size*.75,0,0,2*Math.PI);ctx.stroke();
  ctx.restore();
}
