import type { Piece, Point, Region, Unit } from "../sim/state";
import type { target } from "../sim/update";
import type { buildSpecs } from "../data/balance";
import { clamp, distance } from "../data/balance";
import { resize } from "./scene";
import { game } from "../sim/state";
import { $ } from "../ui/hud";

export const canvas: HTMLCanvasElement = $('field');

export function eventPoint(event){
  const rect=canvas.getBoundingClientRect();
  return {x:event.clientX-rect.left,y:event.clientY-rect.top};
}

export function cameraBounds(point){
  const halfWidth=view.width*.5/view.scale;
  const minX=game.explored.left+halfWidth,maxX=game.explored.right-halfWidth;
  const minY=game.explored.top+view.height*.56/view.scale,maxY=game.explored.bottom-view.height*.44/view.scale;
  return {
    x:minX<=maxX?clamp(point.x,minX,maxX):(minX+maxX)/2,
    y:minY<=maxY?clamp(point.y,minY,maxY):(minY+maxY)/2
  };
}

export function cameraCenter(){return cameraBounds(view.cameraFocus||game.player);}

export function panCamera(x,y){
  const center=cameraCenter();
  view.cameraFocus=cameraBounds({x:center.x+x,y:center.y+y});
}

export function updateCamera(dt){
  if(!view.edgePointer||view.viewDrag||view.selectionDrag||view.wallDrag)return;
  const {x,y}=view.edgePointer;
  if(x<0||x>view.width||y<0||y>view.height)return;
  const band=Math.min(34,view.width*.045,view.height*.06);
  const strength=(p,size)=>p<band?-(1-p/band):p>size-band?1-(size-p)/band:0;
  const dx=strength(x,view.width),dy=strength(y,view.height);
  if(!dx&&!dy)return;
  const speed=720*dt/Math.max(1,Math.hypot(dx,dy));
  const offset=groundOffset(dx*speed,dy*speed);
  panCamera(offset.x,offset.y);
}

export function syncCamera(){
  const center=cameraCenter();view.voxelCenter=center;
}

export function zoomCamera(multiplier,point={x:view.width*.5,y:view.height*.56}){
  const next=clamp(view.zoom*multiplier,.62,1.85);
  if(next===view.zoom)return;
  syncCamera();
  const old=groundOffset(point.x-view.width*.5,point.y-view.height*.56);
  const anchor={x:view.voxelCenter.x+old.x,y:view.voxelCenter.y+old.y};
  view.zoom=next;view.scale=view.baseScale*view.zoom;
  if(view.cameraFocus){
    const nextOffset=groundOffset(point.x-view.width*.5,point.y-view.height*.56);
    view.cameraFocus=cameraBounds({x:anchor.x-nextOffset.x,y:anchor.y-nextOffset.y});
  }
  syncCamera();
}

export function centerCamera(){
  view.cameraFocus=null;
  view.edgePointer=null;
  syncCamera();
}

export function worldPoint(event){
  const screen=eventPoint(event);
  const offset=groundOffset(screen.x-view.width*.5,screen.y-view.height*.56);
  return {x:view.voxelCenter.x+offset.x,y:view.voxelCenter.y+offset.y};
}

export const voxelTilt = .66;

export const voxelRise = Math.sqrt(1-voxelTilt**2);

export function sceneProjection(x,y,z=0){
  if(view.voxelSpriteOrigin){
    return {
      x:view.voxelSpriteOrigin.x+x*view.voxelCos-y*view.voxelSin,
      y:view.voxelSpriteOrigin.y+(x*view.voxelSin+y*view.voxelCos)*voxelTilt-z*voxelRise
    };
  }
  const dx=x-view.voxelCenter.x,dy=y-view.voxelCenter.y;
  return {
    x:view.width*.5+(dx*view.voxelCos-dy*view.voxelSin)*view.scale,
    y:view.height*.56+((dx*view.voxelSin+dy*view.voxelCos)*voxelTilt-z*voxelRise)*view.scale
  };
}

export function groundOffset(dx,dy){
  const x=dx/view.scale,y=dy/(view.scale*voxelTilt);
  return {x:x*view.voxelCos+y*view.voxelSin,y:-x*view.voxelSin+y*view.voxelCos};
}

export function worldScreen(point,raise=0){
  return sceneProjection(point.x,point.y,raise);
}

export function rotateVoxel(delta){
  
  view.voxelAngle=(view.voxelAngle+delta+Math.PI*2)%(Math.PI*2);
  view.voxelCos=Math.cos(view.voxelAngle);view.voxelSin=Math.sin(view.voxelAngle);
  syncCamera();
}

export function switchQuality(){
  
  view.detailMode=!view.detailMode;view.terrainCache.clear();resize();syncCamera();
  $('quality').textContent=view.detailMode?'High':'Lite';
  $('quality').setAttribute('aria-pressed',String(view.detailMode));
}

export function voxelHit(screen,thing,half,height){
  const foot=worldScreen(thing),top=worldScreen(thing,height);
  return Math.abs(screen.x-foot.x)<=half*view.scale && screen.y>=top.y-5 && screen.y<=foot.y+12*view.scale;
}

export function voxelPick(screen,candidates,pointFor,widthFor,heightFor){
  let best,bestDistance=Infinity;
  for(const item of candidates){
    const point=pointFor(item);
    const h=typeof heightFor==='function'?heightFor(item):heightFor;
    const half=typeof widthFor==='function'?widthFor(item,screen):widthFor;
    if(!voxelHit(screen,point,half,h))continue;
    const mid=worldScreen(point,h*.46);
    const score=distance(screen,mid);
    if(score<bestDistance){best=item;bestDistance=score;}
  }
  return best;
}

export const view = {
  ctx: canvas.getContext('2d', {alpha:false})!,
  width: 0, height: 0, baseScale: 1, scale: 1, zoom: 1,
  aim: undefined as ReturnType<typeof target>,
  buildMode: null as keyof typeof buildSpecs | null, rotated: false,
  pointer: null as Point | null, cursorEvent: null as PointerEvent | null,
  selectedBuilding: null as Piece | null, selected: new Set<Unit>(),
  inspectedUnit: null as Unit | null,
  objectiveMarker: null as Point | null,
  selectionDrag: null as {start: Point; current: Point; extend: boolean} | null,
  orderMarker: null as (Point & {until: number}) | null,
  cameraFocus: null as Point | null, edgePointer: null as Point | null, viewDrag: null as Point | null,
  wallDrag: null as {start: Point; end: Point} | null,
  vignette: null as HTMLCanvasElement, coldVignette: null as HTMLCanvasElement,
  glow: null as HTMLCanvasElement, skyHaze: null as HTMLCanvasElement, nextHud: 0,
  terrainCache: new Map<Region, HTMLCanvasElement>(),
  voxelAngle: Math.PI/6, voxelCos: Math.cos(Math.PI/6), voxelSin: Math.sin(Math.PI/6),
  voxelCenter: {x: 0, y: 0}, voxelSpriteOrigin: null as Point | null, detailMode: true,
};
