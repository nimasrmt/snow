import type { Destination, Piece, Point, Survivor } from "../sim/state";
import { bedsPerCabin, buildSpecs, clamp, distance, fireSprite, tentSprite } from "../data/balance";
import { canvas, centerCamera, eventPoint, groundOffset, panCamera, rotateVoxel, switchQuality, syncCamera, view, voxelPick, voxelRise, voxelTilt, worldPoint, worldScreen, zoomCamera } from "../render/camera";
import { voxelBuildingHalf, voxelBuildingHeight } from "../render/scene";
import { isStorage } from "../sim/storage";
import { game } from "../sim/state";
import { assignJob, construct, constructWalls, toggleGate, upgradeFurnace, clickableObjects, eat, feed, interact, target, message, mouseUse, occupants, takeLog, useDestination } from "../sim/update";
import { revealedPoint, wallAngle, wallLine } from "../sim/world";
import { $, hud, modal } from "../ui/hud";

export const keys: Set<string> = new Set();
let nextHeldAction=0;

export function repeatContextAction(){
  if(!keys.has('KeyE')||game.elapsed<nextHeldAction)return;
  const nearby=target();
  if(nearby?.kind==='snag'){interact(nearby);nextHeldAction=game.elapsed+.31;}
}

export function buildingAt(screen: Point){
  const buildings: Piece[]=[...game.structures,tentSprite,game.starterRack,fireSprite];
  return voxelPick(screen,buildings,x=>x,b=>voxelBuildingHalf[b.kind],b=>voxelBuildingHeight[b.kind]);
}

export function setConstruction(open){
  $('buildOptions').hidden=!open;
  $('buildMenu').setAttribute('aria-expanded',String(open));
  if(!open){view.wallDrag=null;if(view.buildMode)chooseBuild(null);}
  game.crewDirty=true;
}

export function selectBuilding(building){
  view.selected.clear();view.inspectedUnit=null;game.crewDirty=true;view.selectedBuilding=building;setConstruction(false);
  hud();
}

export function useSelectedBuilding(name){
  const b=view.selectedBuilding;
  if(!game.active||!b)return;
  if(b.kind==='fire'&&name==='upgrade'){upgradeFurnace();hud();return;}
  if(b.kind==='gate'){toggleGate(b);hud();return;}
  const range=isStorage(b)?58:b.kind==='fire'?50:63;
  const object={thing:b,kind:b.kind,range};
  const interaction: Destination['interaction']=name==='take'?'take':b.kind==='rack'?'store':'use';
  if(distance(game.player,b)<=range){game.destination=null;useDestination(object,interaction);}
  else {view.cameraFocus=null;game.destination={x:b.x,y:b.y,object,interaction};}
  view.orderMarker={x:b.x,y:b.y,until:game.elapsed+.65};
}

export function pickUnit(screen: Point){
  return voxelPick(screen,[game.player,...game.survivors],x=>x,14,41);
}

export function selectUnits(units,extend,inspect=false){
  view.selectedBuilding=null;setConstruction(false);
  if(!extend)view.selected.clear();
  for(const unit of units){
    if(extend&&view.selected.has(unit))view.selected.delete(unit);
    else view.selected.add(unit);
  }
  view.inspectedUnit=inspect&&view.selected.size===1?[...view.selected][0]:null;
  game.crewDirty=true;
  hud();
}

export function groupMove(point,units){
  const columns=Math.ceil(Math.sqrt(units.length));
  units.forEach((n,i)=>{
    const goal=revealedPoint({
      x:point.x+(i%columns-(columns-1)/2)*23,
      y:point.y+(Math.floor(i/columns)-(Math.ceil(units.length/columns)-1)/2)*23
    });
    assignJob(n,'move');n.order=goal;
  });
}

export function orderAt(point,screen){
  const object=mouseTarget(point,screen);
  const goal=object?.thing||point;
  const workers=[...view.selected].filter((n): n is Survivor=>n!==game.player);
  view.orderMarker={x:goal.x,y:goal.y,until:game.elapsed+.65};
  if(workers.length){
    const assignments={berry:'food',wreck:'salvage',rack:'stock',foodStore:'food',salvageStore:'salvage',fire:'fire',wood:'stock',snag:'stock',house:'idle'};
    const job=assignments[object?.kind];
    if(job){
      let claimed=false;
      for(const n of workers){
        if(job==='idle'){
          const house=object.thing;
          if(n.home!==house&&occupants(house).length<bedsPerCabin)n.home=house;
          else if(n.home!==house){message('That cabin is full.');continue;}
        }
        assignJob(n,job);
        if(!claimed && ['berry','wreck','wood','snag'].includes(object.kind)){
          n.source=goal;claimed=true;
        }
        if(isStorage(object.thing)||object.kind==='fire')n.order=goal;
      }
    }else if(object && ['tower','solar'].includes(object.kind))groupMove({x:goal.x,y:goal.y+36},workers);
    else groupMove(goal,workers);
  }
  if(workers.length&&!view.selected.has(game.player))return;
  if(object&&distance(game.player,goal)<=object.range){game.destination=null;mouseUse(object);return;}
  view.cameraFocus=null;
  game.destination={...revealedPoint(goal),object};
}

export function chooseBuild(kind){
  view.buildMode=kind;view.rotated=false;
  if(kind){view.selectedBuilding=null;setConstruction(true);}
  for(const button of document.querySelectorAll<HTMLButtonElement>('[data-build]')){
    button.setAttribute('aria-pressed',String(button.dataset.build===kind));
  }
  $('rotate').hidden=kind!=='wall'&&kind!=='gate';
  if(kind)game.destination=null;
}

export function rotateWall(){if(view.buildMode==='wall'||view.buildMode==='gate')view.rotated=!view.rotated;}

export function planAt(point: Point): Piece {
  const plan: Piece={x:Math.round(point.x/10)*10,y:Math.round(point.y/10)*10,kind:view.buildMode,rotated:view.rotated};
  const replaced=plan.kind==='gate'&&game.structures.find(s=>s.kind==='wall'&&distance(plan,s)<21);
  return replaced?{...plan,x:replaced.x,y:replaced.y,angle:wallAngle(replaced)}:plan;
}
export function pendingWalls(){
  if(!view.wallDrag)return [];
  return wallLine(planAt(view.wallDrag.start),view.wallDrag.end,view.rotated?Math.PI/2:0);
}

export function placeStructure(point){
  if(!game.active||!view.buildMode)return;
  construct(planAt(point));
}

export function mouseTarget(point,screen){
  const objects=clickableObjects();
  return voxelPick(screen,objects,o=>o.thing,(o,p)=>{
    if(o.kind==='snag'||o.kind==='birch'){
      const base=worldScreen(o.thing);
      const height=(base.y-p.y)/(view.scale*voxelRise*o.thing.size);
      return (height>36&&height<66?23:8)*o.thing.size;
    }
    return Math.min(55,o.half*1.12);
  },o=>o.kind==='snag'||o.kind==='birch'?78*o.thing.size:o.head*.9);

}

export function action(code){
  if(code==='Escape' && $('controlHelp').open){$('controlHelp').open=false;return;}
  if(code==='Escape' && !$('buildOptions').hidden){setConstruction(false);return;}
  if(code==='Escape' && !game.finished && game.elapsed>0){
    if(game.active){game.active=false;keys.clear();modal('Paused','Your camp is waiting.','Resume');}
    else if(!$('cover').hidden){game.active=true;$('cover').hidden=true;}
    return;
  }
  if(!game.active)return;
  if(code==='KeyE'){interact();nextHeldAction=game.elapsed+.31;}
  if(code==='KeyR')feed();
  if(code==='KeyT')takeLog();
  if(code==='KeyF')eat();
  if(code==='KeyB')chooseBuild(view.buildMode==='wall'?null:'wall');
  if(code==='KeyQ')rotateWall();
  if(code==='Home')centerCamera();
  if(code==='KeyH')switchQuality();
  if(code==='BracketLeft')rotateVoxel(-Math.PI/4);
  if(code==='BracketRight')rotateVoxel(Math.PI/4);
  if(code==='Equal'||code==='NumpadAdd')zoomCamera(1.16);
  if(code==='Minus'||code==='NumpadSubtract')zoomCamera(1/1.16);
  if(code==='Enter' && view.buildMode && view.pointer)placeStructure(view.pointer);
}

export const controls = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight','KeyE','KeyR','KeyB','KeyT','KeyF','KeyQ','KeyH','BracketLeft','BracketRight','Home','Equal','Minus','NumpadAdd','NumpadSubtract','Enter','Escape']);

export function resetPresentation(){
  view.selected=new Set([game.player]);view.selectionDrag=null;view.orderMarker=null;view.cameraFocus=null;
  view.edgePointer=null;view.viewDrag=null;view.zoom=1;view.scale=view.baseScale;view.aim=null;view.nextHud=0;
  view.pointer=null;view.cursorEvent=null;view.selectedBuilding=null;view.inspectedUnit=null;view.terrainCache=new Map();
  chooseBuild(null);setConstruction(false);clearInput();
}

export function readMovement(): Point{
  let x=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
  let y=Number(keys.has('KeyS')||keys.has('ArrowDown'))-Number(keys.has('KeyW')||keys.has('ArrowUp'));
  if(x||y){
    view.cameraFocus=null;view.edgePointer=null;
    const relative=groundOffset(x*view.scale,y*view.scale*voxelTilt);
    x=relative.x;y=relative.y;
  }
  return {x,y};
}

export function clearInput(){
  keys.clear();view.selectionDrag=null;view.viewDrag=null;view.edgePointer=null;view.wallDrag=null;
}

export function bindControls() {
  'use strict';
  window.addEventListener('keydown',e=>{
    if(!controls.has(e.code) || e.target instanceof HTMLSelectElement || (e.code==='Enter' && e.target instanceof HTMLButtonElement))return;
    if(game.active || e.code==='Escape')e.preventDefault();
    if(game.active)keys.add(e.code);if(!e.repeat)action(e.code);
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',clearInput);
  document.querySelectorAll<HTMLButtonElement>('[data-key]').forEach(button=>{
    const code=button.dataset.key;
    button.addEventListener('pointerdown',e=>{
      e.preventDefault();button.setPointerCapture(e.pointerId);keys.add(code);action(code);
    });
    for(const event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,()=>keys.delete(code));
  });
  canvas.addEventListener('pointermove',event=>{
    view.cursorEvent=event;view.pointer=worldPoint(event);
    if(view.wallDrag)view.wallDrag.end=view.pointer;
    view.edgePointer=event.pointerType==='touch'?null:eventPoint(event);
    if(view.selectionDrag)view.selectionDrag.current=eventPoint(event);
    if(view.viewDrag){
      const point=eventPoint(event);
      const offset=groundOffset(view.viewDrag.x-point.x,view.viewDrag.y-point.y);
      panCamera(offset.x,offset.y);
      syncCamera();
      view.viewDrag=point;
    }
  });
  canvas.addEventListener('pointerleave',()=>{
    view.edgePointer=null;
    if(!view.selectionDrag){view.pointer=null;view.cursorEvent=null;}
  });
  canvas.addEventListener('pointerdown',event=>{
    if(!game.active)return;
    if(event.button===1){
      event.preventDefault();
      view.viewDrag=eventPoint(event);
      if(event.pointerId!==undefined)canvas.setPointerCapture(event.pointerId);
      return;
    }
    if(event.button!==0)return;
    view.cursorEvent=event;view.pointer=worldPoint(event);
    if(view.buildMode==='wall'){
      view.wallDrag={start:view.pointer,end:view.pointer};
      if(event.pointerId!==undefined)canvas.setPointerCapture(event.pointerId);
      return;
    }
    if(view.buildMode){placeStructure(view.pointer);return;}
    if(event.pointerType==='touch'){
      const screen=eventPoint(event);
      const unit=pickUnit(screen);
      const building=buildingAt(screen);
      if(unit)selectUnits([unit],false,true);
      else if(building)selectBuilding(building);
      else orderAt(view.pointer,screen);
      return;
    }
    const point=eventPoint(event);
    view.selectionDrag={start:point,current:point,extend:event.shiftKey};
    if(event.pointerId!==undefined)canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointerup',event=>{
    if(event.button===1)view.viewDrag=null;
    if(event.button===0&&view.wallDrag){
      view.wallDrag.end=worldPoint(event);
      constructWalls(pendingWalls());view.wallDrag=null;return;
    }
    if(!view.selectionDrag||event.button!==0)return;
    const {start,extend}=view.selectionDrag,end=eventPoint(event);
    view.selectionDrag=null;
    if(distance(start,end)<7){
      const picked=pickUnit(end);
      const building=!picked&&buildingAt(end);
      if(building)selectBuilding(building);
      else selectUnits(picked?[picked]:[],extend,true);
      return;
    }
    const units=[game.player,...game.survivors].filter(n=>{
      const {x,y}=worldScreen(n,16);
      return x>=Math.min(start.x,end.x)&&x<=Math.max(start.x,end.x)&&y>=Math.min(start.y,end.y)&&y<=Math.max(start.y,end.y);
    });
    selectUnits(units,extend);
  });
  canvas.addEventListener('pointercancel',()=>{view.selectionDrag=null;view.viewDrag=null;view.edgePointer=null;view.wallDrag=null;});
  canvas.addEventListener('wheel',event=>{
    if(!game.active || event.ctrlKey)return;
    event.preventDefault();
    if(view.selectionDrag||view.viewDrag)return;
    const unit=event.deltaMode===1?16:event.deltaMode===2?view.height:1;
    zoomCamera(Math.exp(clamp(-event.deltaY*unit*.0016,-.30,.30)),eventPoint(event));
  },{passive:false});
  canvas.addEventListener('contextmenu',event=>{
    event.preventDefault();
    if(view.buildMode)setConstruction(false);
    else if(game.active)orderAt(worldPoint(event),eventPoint(event));
  });
  for(const button of document.querySelectorAll<HTMLButtonElement>('[data-command]')){
    button.addEventListener('click',()=>action(button.dataset.command));
  }
  for(const button of document.querySelectorAll<HTMLButtonElement>('[data-build]')){
    button.addEventListener('click',()=>{
      if(game.active)chooseBuild(view.buildMode===button.dataset.build?null:button.dataset.build);
    });
  }
  $('buildMenu').addEventListener('click',()=>{if(game.active)setConstruction($('buildOptions').hidden);});
  $('upgradeFurnace').addEventListener('click',()=>useSelectedBuilding('upgrade'));
  $('buildingAction').addEventListener('click',()=>useSelectedBuilding('primary'));
  $('buildingTake').addEventListener('click',()=>useSelectedBuilding('take'));
  $('rotate').addEventListener('click',rotateWall);
  $('quality').addEventListener('click',()=>{if(game.active)switchQuality();});
  $('orbitLeft').addEventListener('click',()=>{if(game.active)rotateVoxel(-Math.PI/4);});
  $('orbitRight').addEventListener('click',()=>{if(game.active)rotateVoxel(Math.PI/4);});
  $('zoomOut').addEventListener('click',()=>{if(game.active)zoomCamera(1/1.16);});
  $('zoomIn').addEventListener('click',()=>{if(game.active)zoomCamera(1.16);});
  $('centerView').addEventListener('click',()=>{if(game.active)centerCamera();});
}
