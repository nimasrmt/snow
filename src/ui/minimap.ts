import { fire, regionSize } from '../data/balance';
import { cameraBounds, groundOffset, syncCamera, view } from '../render/camera';
import { game, type Point } from '../sim/state';
import { thawRadius } from '../sim/world';
import { $ } from './hud';

function projection() {
  const map=$<HTMLCanvasElement>('minimap');
  const {left,right,top,bottom}=game.explored;
  const scale=Math.min((map.width-12)/(right-left),(map.height-12)/(bottom-top));
  const ox=(map.width-(right-left)*scale)/2-left*scale;
  const oy=(map.height-(bottom-top)*scale)/2-top*scale;
  return {map,scale,ox,oy};
}
export function drawMinimap(){
  const {map,scale,ox,oy}=projection();
  const ctx=map.getContext('2d')!;
  const px=(point: Point)=>point.x*scale+ox,py=(point: Point)=>point.y*scale+oy;
  ctx.fillStyle='#13262f';ctx.fillRect(0,0,map.width,map.height);
  ctx.strokeStyle='#415761';ctx.strokeRect(.5,.5,map.width-1,map.height-1);
  for(const region of game.regions.values()){
    ctx.fillStyle=region.biome==='forest'?'#678984':'#a9bfc2';
    ctx.fillRect(px(region),py(region),regionSize*scale+.1,regionSize*scale+.1);
    if(region.pond){
      ctx.fillStyle='#608fa6';ctx.beginPath();
      ctx.ellipse(px(region)+region.pond.x*scale,py(region)+region.pond.y*scale,
        region.pond.rx*scale,region.pond.ry*scale,0,0,Math.PI*2);ctx.fill();
    }
  }
  const r=thawRadius()*scale;
  if(r>0){
    ctx.fillStyle='#be955956';ctx.strokeStyle='#ffe0a2';ctx.lineWidth=1;
    ctx.beginPath();ctx.arc(px(fire),py(fire),r,0,Math.PI*2);ctx.fill();ctx.stroke();
  }
  for(const s of game.structures){
    ctx.fillStyle=s.kind==='gate'?'#efba78':'#384547';
    ctx.fillRect(px(s)-1.5,py(s)-1.5,3,3);
  }
  for(const n of game.survivors){
    ctx.fillStyle='#529faf';ctx.fillRect(px(n)-1.5,py(n)-1.5,3,3);
  }
  ctx.fillStyle='#ffda8b';ctx.fillRect(px(game.player)-2,py(game.player)-2,4,4);
  const corners=[[-view.width/2,-view.height*.56],[view.width/2,-view.height*.56],
    [view.width/2,view.height*.44],[-view.width/2,view.height*.44]];
  ctx.strokeStyle='#eef7f7';ctx.lineWidth=1;
  ctx.beginPath();
  corners.forEach(([x,y],i)=>{
    const delta=groundOffset(x,y);
    const point={x:view.voxelCenter.x+delta.x,y:view.voxelCenter.y+delta.y};
    if(i===0)ctx.moveTo(px(point),py(point));else ctx.lineTo(px(point),py(point));
  });
  ctx.closePath();ctx.stroke();
}
export function bindMinimap(){
  $<HTMLCanvasElement>('minimap').addEventListener('pointerdown',event=>{
    if(!game.active)return;
    const {map,scale,ox,oy}=projection(),rect=map.getBoundingClientRect();
    const x=(event.clientX-rect.left)*map.width/rect.width,y=(event.clientY-rect.top)*map.height/rect.height;
    view.cameraFocus=cameraBounds({x:(x-ox)/scale,y:(y-oy)/scale});
    view.edgePointer=null;
    syncCamera();
  });
}
