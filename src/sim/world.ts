import type { Piece, Point, Region, Tree } from "./state";
import { berryLocations, blend, buildSpecs, campObstacles, clamp, distance, fire, fireSprite, furnaceLevels, furnaceCooldown, rack, regionSize, wallSpacing, shelter, tentSprite, wreckLocations } from "../data/balance";
import { game } from "./state";

export function wallAngle(s: Piece){return s.angle??(s.rotated?Math.PI/2:0);}

export function wallBounds(s: Piece){
  const spec=buildSpecs[s.kind];
  const a=wallAngle(s), c=Math.abs(Math.cos(a)), q=Math.abs(Math.sin(a));
  return {rx:spec.rx*c+spec.ry*q,ry:spec.rx*q+spec.ry*c};
}

export function thawRadius(){
  if(game.fireTime>0)return furnaceLevels[game.furnaceLevel].radius;
  if(game.furnaceOutAt===null)return 0;
  return furnaceLevels[game.furnaceLevel].radius*clamp(1-(game.elapsed-game.furnaceOutAt)/furnaceCooldown,0,1);
}

function insideStructure(s: Piece, x: number, y: number){
  const dx=x-s.x,dy=y-s.y,angle=wallAngle(s), c=Math.cos(angle),q=Math.sin(angle);
  const {rx,ry}=buildSpecs[s.kind];
  const along=Math.abs(dx*c+dy*q), across=Math.abs(-dx*q+dy*c);
  return along<rx+5 && across<ry+5 && !(s.kind==='gate'&&s.open&&along<22);
}

export function footprintsOverlap(a: Piece,b: Piece){
  const dx=b.x-a.x,dy=b.y-a.y, aAngle=wallAngle(a), bAngle=wallAngle(b);
  const projection=(s: Piece,axis: number)=>{
    const shape=buildSpecs[s.kind], diff=wallAngle(s)-axis;
    return shape.rx*Math.abs(Math.cos(diff))+shape.ry*Math.abs(Math.sin(diff));
  };
  return [aAngle,aAngle+Math.PI/2,bAngle,bAngle+Math.PI/2].every(axis=>
    Math.abs(dx*Math.cos(axis)+dy*Math.sin(axis)) < projection(a,axis)+projection(b,axis)-.15);
}

function footprintInHeat(plan: Piece){
  const r=thawRadius(), {rx,ry}=buildSpecs[plan.kind], angle=wallAngle(plan);
  if(!r)return false;
  const c=Math.cos(angle),q=Math.sin(angle);
  return [-1,1].every(i=>[-1,1].every(j=>
    Math.hypot(plan.x-fire.x+rx*i*c-ry*j*q,plan.y-fire.y+rx*i*q+ry*j*c)<=r));
}

export function inConstructionZone(plan: Piece){return footprintInHeat(plan);}

export function wallLine(start: Point,end: Point,preferredAngle=0): Piece[]{
  const dx=end.x-start.x,dy=end.y-start.y,length=Math.hypot(dx,dy);
  const angle=length<24?preferredAngle:Math.round(Math.atan2(dy,dx)/(Math.PI/4))*Math.PI/4;
  const count=1+Math.min(15,Math.round(Math.abs(dx*Math.cos(angle)+dy*Math.sin(angle))/wallSpacing));
  return Array.from({length:count},(_,i)=>({kind:'wall',angle,
    x:start.x+i*wallSpacing*Math.cos(angle),y:start.y+i*wallSpacing*Math.sin(angle)}));
}

export function rng(seed) {
  return () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}

export const makeTree = (x: number,y: number,type: Tree['type'],size=1): Tree => ({x,y,type,size,hits:0,felled:false});

export function chunkOf(value){return Math.floor(value/regionSize+.5);}

export function regionKey(i,j){return i+','+j;}

export function regionAt(x,y){return game.regions.get(regionKey(chunkOf(x),chunkOf(y)));}

export function addRegion(i,j){
  const key=regionKey(i,j);
  if(game.regions.has(key))return;
  const x=(i-.5)*regionSize,y=(j-.5)*regionSize;
  const seed=Math.imul(i+1583,73856093)^Math.imul(j-1451,19349663);
  const random=rng(seed);
  const roll=random(), camp=i===0&&j===0;
  const biome=camp?'meadow':roll<.25?'pond':roll<.48?'meadow':'forest';
  const pond=biome==='pond'?{x:regionSize*(.37+random()*.26),y:regionSize*(.38+random()*.24),
    rx:76+random()*44,ry:43+random()*36}:null;
  const region: Region={i,j,x,y,seed,biome,pond,forms:[]};
  const details=rng(seed^654187);
  region.forms=Array.from({length:6},()=>{
    const px=48+details()*(regionSize-96),py=48+details()*(regionSize-96);
    return {x:x+px,y:y+py,z:4+Math.floor(details()*8),side:15+Math.floor(details()*15),
      kind:'feature' as const,rock:details()>.65};
  }).filter(f=>Math.hypot(f.x,f.y)>220 &&
    (!pond||Math.hypot((f.x-x-pond.x)/pond.rx,(f.y-y-pond.y)/pond.ry)>1.1));
  game.regions.set(key,region);
  game.explored.left=Math.min(game.explored.left,x);game.explored.right=Math.max(game.explored.right,x+regionSize);
  game.explored.top=Math.min(game.explored.top,y);game.explored.bottom=Math.max(game.explored.bottom,y+regionSize);
  if(!camp){
    const count=biome==='forest'?43:biome==='meadow'?16:24;
    const local=[];
    for(let n=0;n<count;n++){
      const px=25+random()*(regionSize-50),py=25+random()*(regionSize-50);
      if(pond&&((px-pond.x)/(pond.rx+17))**2+((py-pond.y)/(pond.ry+17))**2<1)continue;
      const at={x:x+px,y:y+py};
      if(Math.hypot(at.x,at.y)<280 || local.some(t=>distance(t,at)<32) ||
         game.berries.some(b=>distance(b,at)<28) || game.wrecks.some(w=>distance(w,at)<30))continue;
      const variant=random(), type=variant<.21?'snag':variant<.32?'birch':'pine';
      const tree=makeTree(at.x,at.y,type,.64+random()*.70);
      tree.ageOffset=random()*80;
      tree.nextChange=game.elapsed+52+random()*132;
      local.push(tree);game.trees.push(tree);
    }
    if(Math.abs(i)>1 || Math.abs(j)>1){
      const candidate=()=>({x:x+50+random()*(regionSize-100),y:y+55+random()*(regionSize-110)});
      for(let n=0;n<3;n++){
        const point=candidate();
        if(local.some(t=>distance(t,point)<27))continue;
        if(pond&&((point.x-x-pond.x)/(pond.rx+11))**2+((point.y-y-pond.y)/(pond.ry+11))**2<1)continue;
        if(n===2&&random()<.37)game.wrecks.push({...point,kind:'wreck',iron:2+Math.floor(random()*3),cells:random()<.50?1:0});
        else if(n<2)game.berries.push({...point,kind:'berry',ready:0});
      }
    }
  }
}

export function revealNear(unit){
  const i=chunkOf(unit.x),j=chunkOf(unit.y);
  if(unit.regionI===i&&unit.regionJ===j)return false;
  unit.regionI=i;unit.regionJ=j;
  const size=game.regions.size;
  for(let y=j-1;y<=j+1;y++)for(let x=i-1;x<=i+1;x++)addRegion(x,y);
  return game.regions.size!==size;
}

export function buildScenery(){
  game.scenery=[...game.trees,...game.berries,...game.wrecks,tentSprite,game.starterRack,fireSprite];
  game.sceneCells.clear();
  for(const item of game.scenery){
    const key=regionKey(chunkOf(item.x),chunkOf(item.y));
    if(!game.sceneCells.has(key))game.sceneCells.set(key,[]);
    game.sceneCells.get(key).push(item);
  }
  game.collisionTreeCount=-1;
}

export function updateFrontier(){
  if(game.elapsed<game.nextFrontier)return;
  game.nextFrontier=game.elapsed+.55;
  let newRegion=revealNear(game.player);
  for(const unit of game.survivors)if(revealNear(unit))newRegion=true;
  if(newRegion)buildScenery();
  for(const tree of game.trees){
    if(tree.felled && game.elapsed>=(tree.fellAt||0)+110+(tree.ageOffset||0) &&
       distance(tree,game.player)>23 && game.survivors.every(n=>distance(tree,n)>23) &&
       !game.structures.some(b=>{const {rx,ry}=wallBounds(b);return Math.abs(b.x-tree.x)<rx+10 && Math.abs(b.y-tree.y)<ry+10;})){
      tree.felled=false;tree.type='pine';tree.hits=0;tree.size=.37;
      tree.growAt=game.elapsed;tree.nextChange=game.elapsed+145+(tree.ageOffset||0);
    }else if(tree.type==='pine'&&!tree.felled){
      if(tree.growAt!==undefined)tree.size=Math.min(1.10,.37+(game.elapsed-tree.growAt)*.009);
      if(game.elapsed>=(tree.nextChange??Infinity)){
        tree.type='snag';tree.hits=0;tree.growAt=undefined;
      }
    }
  }
}

export function treesAt(x,y){
  if(game.collisionTrees!==game.trees || game.collisionTreeCount!==game.trees.length){
    game.collisionTrees=game.trees;game.collisionTreeCount=game.trees.length;game.treeCells.clear();
    for(const tree of game.trees){
      const key=regionKey(chunkOf(tree.x),chunkOf(tree.y));
      if(!game.treeCells.has(key))game.treeCells.set(key,[]);
      game.treeCells.get(key).push(tree);
    }
  }
  const i=chunkOf(x),j=chunkOf(y);
  const checks=[game.treeCells.get(regionKey(i,j))];
  const dx=x-i*regionSize,dy=y-j*regionSize, rim=regionSize*.5-21;
  const nearX=Math.abs(dx)>rim,nearY=Math.abs(dy)>rim;
  if(nearX)checks.push(game.treeCells.get(regionKey(i+Math.sign(dx),j)));
  if(nearY)checks.push(game.treeCells.get(regionKey(i,j+Math.sign(dy))));
  if(nearX&&nearY)checks.push(game.treeCells.get(regionKey(i+Math.sign(dx),j+Math.sign(dy))));
  return checks;
}

export function revealedPoint(point){
  if(regionAt(point.x,point.y))return {x:point.x,y:point.y};
  let best=null,dist=Infinity;
  for(const r of game.regions.values()){
    const fit={x:clamp(point.x,r.x+12,r.x+regionSize-12),y:clamp(point.y,r.y+12,r.y+regionSize-12)};
    const d=distance(point,fit);
    if(d<dist){best=fit;dist=d;}
  }
  return best;
}

export function reset() {
  Object.assign(game.player,{x:0,y:75,regionI:null,regionJ:null,health:100,moving:false,travel:0});
  game.elapsed=0;game.watchProgress=0;game.watchStarted=false;game.watchComplete=false;game.navigationRevision=0;game.furnaceLevel=0;game.furnaceOutAt=null; game.starterRack={...rack,kind:'rack',inventory:{}}; game.wood=0; game.tinder=0; game.fireTime=0; game.lit=false;
  game.tracks=[];game.effects=[];game.events=[];game.effectSeed=1701;game.swing=null;game.ignition=0;game.stackUntil=0;
  game.flameBoost=0;game.flameSize=.65;game.lastFeed=-10;game.campWon=false;
  game.structures=[];game.survivors=[];game.arrivals=[];game.nextBroadcast=0;
  game.wrecks=wreckLocations.map(w=>({...w,kind:'wreck'}));
  game.berries=berryLocations.map(([x,y])=>({x,y,kind:'berry',ready:0}));
  game.destination=null;game.crewDirty=true;
  game.active=false; game.finished=false; game.hint=''; game.hintTime=0; game.direction=1; game.lastTrack={...game.player};
  game.trees=[makeTree(-74,151,'birch',.95),makeTree(80,150,'snag'),makeTree(214,85,'snag',1.08),
    makeTree(-215,76,'snag',.87),makeTree(69,-147,'birch'),makeTree(252,-144,'snag')];
  game.items=[{x:56,y:91,type:'wood'},{x:-23,y:127,type:'wood'}];
  game.regions=new Map();game.nextFrontier=0;
  game.explored={left:0,right:0,top:0,bottom:0};
  revealNear(game.player);buildScenery();
}

export function canPlace(plan: Piece, checkHeat=true, replace?: Piece){
  if(checkHeat&&!footprintInHeat(plan))return false;
  const {rx,ry}=wallBounds(plan);
  if( !regionAt(plan.x-rx,plan.y-ry) ||
     !regionAt(plan.x+rx,plan.y-ry)||!regionAt(plan.x-rx,plan.y+ry)||!regionAt(plan.x+rx,plan.y+ry))return false;
  const region=regionAt(plan.x,plan.y), pond=region?.pond;
  if(pond&&Math.hypot((plan.x-region.x-pond.x)/(pond.rx+rx),(plan.y-region.y-pond.y)/(pond.ry+ry))<1)return false;
  const overlaps=(other,ox,oy)=>Math.abs(plan.x-other.x)<rx+ox && Math.abs(plan.y-other.y)<ry+oy;
  if(overlaps(game.player,10,10)||game.survivors.some(n=>overlaps(n,10,10))||overlaps(fire,36,29)||overlaps(rack,43,20)||overlaps(shelter,59,25))return false;
  for(const x of [plan.x-rx,plan.x,plan.x+rx]){
    for(const y of [plan.y-ry,plan.y,plan.y+ry]){
      if(regionAt(x,y)?.forms.some(f=>f.rock&&overlaps(f,f.side*.5,f.side*.5)))return false;
    }
  }
  if(game.trees.some(t=>!t.felled&&overlaps(t,10*t.size,10*t.size)))return false;
  if(game.berries.some(b=>overlaps(b,19,13))||game.wrecks.some(w=>overlaps(w,25,14)))return false;
  return !game.structures.some(s=>s!==replace && footprintsOverlap(plan,s));
}

export function walkable(x,y){
  const region=regionAt(x,y);
  if(!region)return false;
  for(const b of campObstacles){
    if(Math.abs(x-b.x)<b.rx && Math.abs(y-b.y)<b.ry)return false;
  }
  const pond=region.pond;
  if(pond && ((x-region.x-pond.x)/pond.rx)**2+((y-region.y-pond.y)/pond.ry)**2<1)return false;
  if(region.forms.some(f=>f.rock && (x-f.x)**2+(y-f.y)**2<(f.side*.5)**2))return false;
  for(const bucket of treesAt(x,y)){
    if(!bucket)continue;
    for(const tree of bucket){
      if(tree.felled)continue;
      const dx=tree.x-x,dy=tree.y-y,r=13*tree.size;
      if(dx*dx+dy*dy<r*r)return false;
    }
  }
  if(game.structures.some(s=>insideStructure(s,x,y)))return false;
  return true;
}

export function clearWalk(origin,goal,stop){
  const d=distance(origin,goal);
  const length=Math.max(0,d-stop);
  const steps=Math.ceil(length/4);
  for(let i=1;i<=steps;i++){
    const part=length*i/(d*steps);
    if(!walkable(blend(origin.x,goal.x,part),blend(origin.y,goal.y,part)))return false;
  }
  return true;
}

export function findRoute(origin,goal,stop){
  if(clearWalk(origin,goal,stop))return [goal];
  const tile=24;
  const start={x:origin.x,y:origin.y,g:0,score:distance(origin,goal),parent:null};
  const queue=[start], cost=new Map([[start.x+','+start.y,0]]);
  const edges=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]];
  for(let visits=0;queue.length&&visits<1400;visits++){
    let index=0;
    for(let i=1;i<queue.length;i++)if(queue[i].score<queue[index].score)index=i;
    const [current]=queue.splice(index,1);
    const remaining=distance(current,goal);
    if(remaining<=stop+tile*2 && clearWalk(current,goal,stop)){
      const route=[goal];
      for(let node=current;node.parent;node=node.parent)route.push({x:node.x,y:node.y});
      return route.reverse();
    }
    for(const [dx,dy] of edges){
      const x=current.x+dx*tile,y=current.y+dy*tile,key=x+','+y;
      const price=current.g+tile*(dx&&dy?Math.SQRT2:1);
      if((cost.get(key)??Infinity)<=price || !clearWalk(current,{x,y},0))continue;
      cost.set(key,price);
      queue.push({x,y,g:price,score:price+Math.hypot(x-goal.x,y-goal.y),parent:current});
    }
  }
  return null;
}

function approachPoints(home: Piece): Point[] {
  const shape=buildSpecs.house;
  const dx=shape.rx+17,dy=shape.ry+17;
  return [{x:home.x,y:home.y+dy},{x:home.x+dx,y:home.y},{x:home.x-dx,y:home.y},
    {x:home.x,y:home.y-dy},{x:home.x+dx,y:home.y+dy},{x:home.x-dx,y:home.y+dy},
    {x:home.x+dx,y:home.y-dy},{x:home.x-dx,y:home.y-dy}];
}

export function cabinEntry(unit: Point,home: Piece): Point | undefined {
  return approachPoints(home).filter(p=>walkable(p.x,p.y))
    .sort((a,b)=>distance(unit,a)-distance(unit,b))
    .find(point=>Boolean(findRoute(unit,point,5)));
}

function nearbyPoints(origin: Point, radii: number[]): Point[] {
  return radii.flatMap(radius=>Array.from({length:16},(_,i)=>{
    const angle=i*Math.PI/8;
    return {x:origin.x+Math.cos(angle)*radius,y:origin.y+Math.sin(angle)*radius};
  }));
}

export function nearbyWalkable(origin: Point): Point | undefined {
  return nearbyPoints(origin,[6,13,22,32,48,70,100])
    .find(p=>walkable(p.x,p.y));
}

export function safeArrival(origin: Point,home: Piece){
  const entries=approachPoints(home).filter(p=>walkable(p.x,p.y));
  if(!entries.length)return undefined;
  const nominal={x:origin.x+70,y:origin.y+44};
  const points=[nominal,...nearbyPoints(origin,[66,88,113,139])].filter(point=>
    walkable(point.x,point.y) && distance(point,game.player)>18 &&
    game.survivors.every(unit=>distance(point,unit)>18));
  points.sort((a,b)=>{
    const score=(p: Point)=>distance(p,nominal)+Math.max(0,distance(p,fire)-thawRadius())*.8;
    return score(a)-score(b);
  });
  for(const point of points){
    const entry=entries.slice().sort((a,b)=>distance(point,a)-distance(point,b))
      .find(goal=>clearWalk(point,goal,5));
    if(entry)return {point,entry};
  }
  for(const point of points.slice(0,3)){
    const entry=cabinEntry(point,home);
    if(entry)return {point,entry};
  }
  // An enclosed campsite can still receive a unit at a clear inside approach.
  for(const entry of entries){
    const point=nearbyPoints(entry,[20,31,43]).find(p=>walkable(p.x,p.y)&&clearWalk(p,entry,5)&&
      distance(p,game.player)>18&&game.survivors.every(unit=>distance(p,unit)>18));
    if(point)return {point,entry};
  }
  return undefined;
}
