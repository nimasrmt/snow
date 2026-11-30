import { updateCampaign } from './campaign';
import { allStorage, deposit, depositAcross, freeSpace, isStorage, spend, stockSize, storageStatus, storesFor, totalCapacity, totalStock } from './storage';
import type { Piece, Point, Resource, Stock, Store, Survivor, Unit, Wreck } from "./state";
import { bedsPerCabin, blend, buildSpecs, campGoal, clamp, distance, ease, fire, fuelPerLog, healthRecovery, furnaceLevels, packLimit, playerSpeed, storageSpecs, storeReach, sunset, survivorNames, workerSpeed } from "../data/balance";
import { game } from "./state";
import { canPlace, cabinEntry, safeArrival, nearbyWalkable, findRoute, footprintsOverlap, inConstructionZone, thawRadius, wallAngle, updateFrontier, walkable, wallBounds } from "./world";

export function chipBurst(x,y,kind,count){
  for(let i=0;i<count;i++){
    const angle=effectRandom()*Math.PI*2, force=16+effectRandom()*78;
    game.effects.push({kind,x,y,vx:Math.cos(angle)*force,vy:Math.sin(angle)*force*.46,
      rise:15+effectRandom()*35,born:game.elapsed,life:.28+effectRandom()*.42});
  }
}

export function flyLog(x,y,tx,ty,life=.36){
  game.effects.push({kind:'fly',x,y,tx,ty,born:game.elapsed,life});
}

export function message(text){game.hint=text;game.hintTime=2.4;}

export function effectRandom(){
  game.effectSeed=(Math.imul(game.effectSeed,1664525)+1013904223)>>>0;
  return game.effectSeed/4294967296;
}

export function sound(freq: number,type: OscillatorType='triangle'){game.events.push({type:'sound',freq,tone:type});}

export function clickableObjects(){
  return [
    {thing:fire,kind:'fire',range:54,head:35,half:30},
    ...allStorage().map(thing=>({thing,kind:thing.kind,range:storeReach,head:52,half:44})),
    ...game.items.filter(i=>game.elapsed>=(i.ready||0)).map(thing=>({thing,kind:'wood',range:37,head:10,half:18})),
    ...game.berries.filter(b=>game.elapsed>=b.ready).map(thing=>({thing,kind:'berry',range:49,head:18,half:22})),
    ...game.trees.filter(t=>!t.felled && t.type!=='pine' && !(t.type==='birch'&&t.hits)).map(thing=>({thing,kind:thing.type,range:39,head:105*thing.size,half:21*thing.size})),
    ...game.wrecks.filter(w=>w.iron||w.cells).map(thing=>({thing,kind:'wreck',range:55,head:26,half:29})),
    ...game.structures.filter(s=>s.kind==='tower'||s.kind==='house'||s.kind==='solar').map(thing=>({thing,kind:thing.kind,range:66,head:thing.kind==='tower'?115:thing.kind==='house'?72:36,half:wallBounds(thing).rx}))
  ];
}

export function target(){
  let nearest, best=Infinity;
  for(const o of clickableObjects()){
    const d=distance(game.player,o.thing);
    if(d<=o.range && d<best){nearest=o;best=d;}
  }
  return nearest;
}

export function interact(o=target()){
  if(!o)return;
  switch(o.kind){
    case 'fire':
      if(game.fireTime>0){message('Press R to add a log.');break;}
      if(!game.wood || !game.tinder){message('Find birch bark and a log first.');break;}
      flyLog(game.player.x,game.player.y-12,fire.x,fire.y,.23);
      game.wood--;game.tinder--;game.lit=true;game.fireTime=92;game.ignition=game.elapsed;game.flameBoost=0;game.flameSize=.66;
      chipBurst(fire.x,fire.y-8,'spark',17);
      message('Fire lit. Stay close to warm up.');sound(280);break;
    case 'rack': storeLogs(o.thing);break;
    case 'foodStore': case 'salvageStore': message(storageStatus(o.thing));break;
    case 'berry':
      if(collectFood(o.thing)){sound(290);message('Berries added to food storage.');}
      break;
    case 'tower': broadcast(o.thing);break;
    case 'solar': message('Solar battery · '+Math.floor(o.thing.charge)+'%');break;
    case 'wreck': salvage(o.thing);break;
    case 'house': message(occupants(o.thing).map(n=>n.name).join(', ') || 'This cabin has two free beds.');break;
    case 'wood':
      if(!game.items.includes(o.thing) || game.elapsed<(o.thing.ready||0))break;
      if(game.wood===packLimit){message('Your pack is full.');break;}
      flyLog(o.thing.x,o.thing.y,game.player.x,game.player.y-22);
      chipBurst(o.thing.x,o.thing.y,'snow',6);
      game.items.splice(game.items.indexOf(o.thing),1);game.wood++;sound(230);message('+1 firewood');break;
    case 'birch':
      if(!o.thing.hits){o.thing.hits=1;game.tinder++;message('Birch bark collected.');sound(220);}
      break;
    case 'snag':
      const trunk=o.thing;
      if(trunk.felled)break;
      game.direction=trunk.x<game.player.x?-1:1;
      game.swing={born:game.elapsed};
      chipBurst(trunk.x,trunk.y-16,'chip',10);
      trunk.hits++;sound(112,'square');
      if(o.thing.hits===3){
        trunk.felled=true;trunk.fellAt=game.elapsed;trunk.lean=game.direction;
        for(const [x,y] of [[-22,16],[15,21],[28,-12]])game.items.push({x:trunk.x+x,y:trunk.y+y,type:'wood',ready:game.elapsed+.68});
        game.effects.push({kind:'impact',x:trunk.x+trunk.lean*62*trunk.size,y:trunk.y-13,born:game.elapsed,life:.96});
        message('Deadwood split into three logs.');
      }
  }
}

function storeLogs(store: Store){
  const before=store.inventory.wood||0;
  const load=deposit(store,'wood',game.wood);
  if(!load){message(freeSpace(store)?'Collect firewood first.':'This wood storage is full.');return;}
  for(let i=0;i<load;i++)flyLog(game.player.x,game.player.y-12-i*4,store.x+((before+i)%3-1)*18,
    store.y-5-Math.floor(Math.min(before+i,8)/3)*9,.33+i*.055);
  game.wood-=load;game.stackUntil=game.elapsed+.33+(load-1)*.055;
  sound(150);message('Firewood stacked.');
}

export function takeLog(store?: Store){
  if(!store){
    const nearby=storesFor('wood',game.player).filter(s=>distance(game.player,s)<=storeReach);
    store=nearby.find(s=>s.inventory.wood>0)||nearby[0];
  }
  if(!store||distance(game.player,store)>storeReach){message('Move to a wood storage to take a log.');return;}
  if(!store.inventory.wood){message('This wood storage is empty.');return;}
  if(game.wood>=packLimit){message('Your pack is full.');return;}
  store.inventory.wood--;game.wood++;flyLog(store.x,store.y-10,game.player.x,game.player.y-20);sound(230);
  message('One log taken from storage.');
}

export function collectFood(berry){
  if(game.elapsed<berry.ready)return false;
  const capacity=totalCapacity('food');
  if(!capacity){message('Build a food storage first.');return false;}
  if(capacity-totalStock('food')<2){message('Food storage is full.');return false;}
  depositAcross('food',2,game.player);
  berry.ready=game.elapsed+38;
  return true;
}

export function eat(){
  if(!spend('food',1,game.player)){message('Store berries in a food storage first.');return;}
  game.player.health=Math.min(100,game.player.health+18);
  sound(245);message('A berry ration restores health.');
}

export function feed(){
  if(distance(game.player,fire)>58){message('Move closer to the fire ring.');return;}
  if(!game.fireTime){message('Use birch bark to relight the fire.');return;}
  if(!game.wood){message('You need a log in your pack.');return;}
  flyLog(game.player.x,game.player.y-12,fire.x,fire.y,.24);
  game.wood--;addFuel();
  sound(325);message('+24s of fuel');
}

export function addFuel(){
  chipBurst(fire.x,fire.y-10,'spark',19);
  game.fireTime+=fuelPerLog;
  game.flameBoost=Math.min(1.54,game.flameBoost+.37);game.lastFeed=game.elapsed;
}

export function buildCost(spec){
  return [spec.cost&&spec.cost+' wood',spec.iron&&spec.iron+' scrap iron',spec.cells&&spec.cells+' solar cell']
    .filter(Boolean).join(' + ');
}

export function canAfford(spec){
  return totalStock('wood')+game.wood>=spec.cost && totalStock('iron')>=(spec.iron||0) && totalStock('cells')>=(spec.cells||0);
}

function salvageLoad(wreck: Wreck, space: number): Stock {
  const cells=Math.min(wreck.cells,space);
  return {cells,iron:Math.min(wreck.iron,space-cells)};
}

export function salvage(wreck: Wreck){
  if(!wreck.iron&&!wreck.cells)return;
  const stores=storesFor('iron',game.player);
  if(!stores.length){message('Build a materials storage first.');return;}
  const space=stores.reduce((sum,store)=>sum+freeSpace(store),0);
  if(!space){message('Materials storage is full.');return;}
  const picked=salvageLoad(wreck,space);
  for(const key of ['iron','cells'] as const)wreck[key]-=depositAcross(key,picked[key],game.player);
  chipBurst(wreck.x,wreck.y-6,'spark',6);sound(248);
  message([picked.iron&&'+'+picked.iron+' scrap iron',picked.cells&&'+'+picked.cells+' solar cells'].filter(Boolean).join(' · '));
}

export function daylight(){return game.elapsed%420<sunset;}

export function poweredBy(tower){
  return game.structures.find(s=>s.kind==='solar'&&s.charge>=25&&distance(tower,s)<=190);
}

export function cabins(){return game.structures.filter(s=>s.kind==='house');}

export function occupants(cabin){return game.survivors.filter(n=>n.home===cabin);}

export function freeBeds(){return cabins().length*bedsPerCabin-game.survivors.length-game.arrivals.length;}

export function broadcast(tower){
  if(game.elapsed<game.nextBroadcast){message('Radio charging · '+Math.ceil(game.nextBroadcast-game.elapsed)+'s');return;}
  if(freeBeds()<=0){message('Build a cabin with a spare bed before broadcasting.');return;}
  if(game.survivors.length+game.arrivals.length>=survivorNames.length){message('Everyone in radio range has arrived.');return;}
  const panel=poweredBy(tower);
  if(!panel){message('Radio needs a nearby solar battery with at least 25% charge.');return;}
  panel.charge-=25;
  game.arrivals.push({time:game.elapsed+7,x:tower.x,y:tower.y});
  game.nextBroadcast=game.elapsed+16;
  sound(470);message('Broadcast sent. A survivor is on the way.');
}

export function setCrewPhase(n,phase){if(n.phase!==phase){n.phase=phase;game.crewDirty=true;}}

export function assignJob(n,job){
  n.job=job;n.source=null;n.wait=0;n.order=null;n.route=null;n.routeGoal=null;
  n.skipped.clear();
  setCrewPhase(n,'Ready');
}

export function moveSurvivor(n,point,dt,stop=10){
  if(distance(n,point)<=stop+.025){n.route=null;n.pathFailed=false;return true;}
  const routeChanged=!n.routeGoal || distance(n.routeGoal,point)>.1 || n.routeStop!==stop || n.routeRevision!==game.navigationRevision;
  if(routeChanged || (!n.route && game.elapsed>=n.retryRoute)){
    n.route=findRoute(n,point,stop);
    n.routeGoal={x:point.x,y:point.y};n.routeRevision=game.navigationRevision;n.routeStop=stop;n.retryRoute=game.elapsed+1;
    n.pathFailed=!n.route;
  }
  if(!n.route?.length)return false;
  const waypoint=n.route[0], allowance=n.route.length===1?stop:0;
  const d=distance(n,waypoint);
  if(d<=allowance+.025){
    if(!allowance){n.x=waypoint.x;n.y=waypoint.y;}
    n.route.shift();return false;
  }
  const step=Math.min(d-allowance,workerSpeed*dt);
  const x=n.x+(waypoint.x-n.x)*step/d,y=n.y+(waypoint.y-n.y)*step/d;
  if(walkable(x,y)){
    n.moving=step>.05;n.travel=(n.travel||0)+step;
    n.x=x;n.y=y;
  }
  else{n.route=null;n.retryRoute=game.elapsed+.25;}
  return false;
}

export function chooseSource(n){
  const reserved=new Set(game.survivors.filter(other=>other!==n).map(other=>other.source));
  const choices=n.job==='salvage'?game.wrecks.filter(w=>w.iron||w.cells):n.job==='food'?game.berries.filter(b=>game.elapsed>=b.ready):
    [...game.items.filter(i=>game.elapsed>=(i.ready||0)),...game.trees.filter(t=>t.type==='snag'&&!t.felled)];
  let best=Infinity,source=null;
  for(const point of choices){
    if(reserved.has(point) || (n.skipped.get(point)??0)>game.elapsed)continue;
    const d=distance(n,point)+('type' in point && point.type==='snag'?75:0);
    if(d<best){source=point;best=d;}
  }
  return source;
}

export function usableSource(node){
  if(node.kind==='wreck')return Boolean(node.iron||node.cells);
  if(node.kind==='berry')return game.elapsed>=node.ready;
  if(node.type==='snag')return !node.felled;
  return game.items.includes(node)&&game.elapsed>=(node.ready||0);
}

export function harvestFor(n){
  const node=n.source;
  n.source=null;
  if(node.kind==='wreck'){
    const space=storesFor('iron').reduce((sum,store)=>sum+freeSpace(store),0);
    if(!space)return;
    n.carriedGoods=salvageLoad(node,space);n.carry='salvage';
    node.iron-=n.carriedGoods.iron;node.cells-=n.carriedGoods.cells;
    n.wait=.35;return;
  }
  if(node.kind==='berry'){
    if(game.elapsed<node.ready)return;
    node.ready=game.elapsed+38;n.carry='food';
  }else if(node.type==='snag'){
    if(node.felled)return;
    node.felled=true;node.fellAt=game.elapsed;node.lean=n.x<node.x?1:-1;
    for(const [x,y] of [[-22,16],[15,21]])game.items.push({x:node.x+x,y:node.y+y,type:'wood',ready:game.elapsed+.68});
    chipBurst(node.x,node.y-18,'chip',8);n.carry='wood';
  }else{
    const index=game.items.indexOf(node);
    if(index<0)return;
    game.items.splice(index,1);n.carry='wood';
  }
}

export function deliverFor(n: Survivor, store?: Store){
  if(n.carry==='food'){
    if(!store||freeSpace(store)<2)return false;
    deposit(store,'food',2);
  }else if(n.carry==='salvage'){
    if(!store)return false;
    for(const key of ['iron','cells'] as const)n.carriedGoods[key]-=deposit(store,key,n.carriedGoods[key]||0);
    if(stockSize(n.carriedGoods)>0)return false;
    n.carriedGoods=undefined;
  }else if(n.job==='fire' && game.fireTime>0){
    if(game.fireTime>=138)return false;
    flyLog(n.x,n.y-12,fire.x,fire.y,.24);addFuel();
  }else if(n.job==='fire'){
    if(game.tinder){
      game.tinder--;game.lit=true;game.fireTime=92;game.ignition=game.elapsed;game.flameBoost=0;game.flameSize=.66;
      chipBurst(fire.x,fire.y-8,'spark',16);
    }else{
      const atFire=game.items.filter(item=>distance(item,fire)<48).length;
      if(atFire>=3)return false;
      game.items.push({x:35+atFire*4,y:20-atFire*9,type:'wood'});
    }
  }else{
    if(!store||!deposit(store,'wood',1))return false;
    n.deliveredWood=(n.deliveredWood||0)+1;
  }
  n.carry=null;n.wait=1.25;return true;
}

export function updateSurvivors(dt){
  for(const panel of game.structures){
    if(panel.kind==='solar' && daylight())panel.charge=Math.min(100,panel.charge+dt*1.65);
  }
  while(game.arrivals.length && game.arrivals[0].time<=game.elapsed){
    const arrival=game.arrivals[0];
    const home=cabins().find(c=>occupants(c).length<bedsPerCabin);
    if(!home){
      arrival.time=game.elapsed+3;break;
    }
    const landing=safeArrival(arrival,home);
    if(!landing){
      arrival.time=game.elapsed+2;
      if(!arrival.warned){arrival.warned=true;message('The radio party is waiting for a clear path to the cabin.');}
      break;
    }
    game.arrivals.shift();
    const newcomer: Survivor={...landing.point,kind:'survivor',name:survivorNames[game.survivors.length],
      health:100,home,homeEntry:landing.entry,homeEntryId:home.id,job:'idle',source:null,carry:null,
      wait:0,phase:'Walking to shelter',skipped:new Map()};
    game.survivors.push(newcomer);game.crewDirty=true;
    message(newcomer.name+' has arrived and is walking to the cabin.');
  }
  for(const n of game.survivors){
    n.moving=false;
    if(!walkable(n.x,n.y)){
      const safe=nearbyWalkable(n);
      if(!safe){setCrewPhase(n,'No clear ground nearby');continue;}
      Object.assign(n,safe);n.route=null;n.routeGoal=null;n.homeEntry=null;
    }
    updateHealth(n,dt);
    if(n.job!=='move'){
      if(n.health<=18&&game.fireTime>0)n.returnToHeat=true;
      if(n.health>=75||!game.fireTime)n.returnToHeat=false;
      if(n.returnToHeat){
        const reached=moveSurvivor(n,fire,dt,48);
        setCrewPhase(n,reached?'Recovering health':'Returning to the fire');
        continue;
      }
      if(n.health<=0){setCrewPhase(n,'Exhausted · Move to the fire');continue;}
    }
    if(n.job==='move'){
      if(n.order && !moveSurvivor(n,n.order,dt,7)){
        if(n.pathFailed){n.order=null;setCrewPhase(n,'Path blocked');}
        else setCrewPhase(n,'Moving');
      }else if(n.order||n.phase!=='Path blocked'){n.order=null;setCrewPhase(n,'Holding position');}
      continue;
    }
    if(n.job==='idle'){
      if(n.homeEntryId!==n.home.id || !n.homeEntry || !walkable(n.homeEntry.x,n.homeEntry.y)){
        if((n.homeRetryAt||0)>game.elapsed)continue;
        n.homeEntry=cabinEntry(n,n.home);n.homeEntryId=n.home.id;n.homeRetryAt=game.elapsed+1.25;
      }
      if(!n.homeEntry){setCrewPhase(n,'Waiting for cabin access');continue;}
      const arrived=moveSurvivor(n,n.homeEntry,dt,5);
      if(n.pathFailed){n.homeEntry=null;setCrewPhase(n,'Finding another way home');}
      else setCrewPhase(n,arrived?'At shelter':'Walking to shelter');
      continue;
    }
    if(n.order){
      if(!moveSurvivor(n,n.order,dt,22) && !n.pathFailed){
        setCrewPhase(n,'Moving to assignment');continue;
      }
      n.order=null;
    }
    if(n.wait>0){n.wait-=dt;continue;}
    if(n.carry){
      const resource: Resource=n.carry==='salvage'?'iron':n.carry;
      const toFire=n.job==='fire'&&n.carry==='wood';
      const stores=toFire?[]:storesFor(resource,n);
      const eligible=stores.filter(s=>freeSpace(s)>=(resource==='food'?2:1));
      const store=eligible.find(s=>n.avoidStorage?.id!==(s.id??0)||n.avoidStorage.until<=game.elapsed);
      const drop=toFire?fire:store;
      if(!drop){
        setCrewPhase(n,eligible.length?'Waiting for a clear route':stores.length?'Storage full':'Build matching storage');n.wait=.8;continue;
      }
      if(!moveSurvivor(n,drop,dt,33)){
        if(store&&n.pathFailed){
          n.avoidStorage={id:store.id??0,until:game.elapsed+5};n.routeGoal=null;
        }
        setCrewPhase(n,n.pathFailed?'Seeking another route':'Returning with '+n.carry);
      }else if(deliverFor(n,store)){
        setCrewPhase(n,'Delivered supplies');
      }else{
        setCrewPhase(n,n.job==='fire'?(game.fireTime?'Waiting for the fire to burn down':'Waiting for tinder'):'Storage full');
        n.wait=.8;
      }
      continue;
    }
    if(n.source && !usableSource(n.source))n.source=null;
    const resource=n.job==='food'?'food':n.job==='salvage'?'iron':n.job==='stock'?'wood':null;
    if(resource){
      const stores=storesFor(resource);
      if(!stores.some(store=>freeSpace(store)>=(resource==='food'?2:1))){
        setCrewPhase(n,stores.length?'Storage full':'Build matching storage');n.wait=1.2;continue;
      }
    }
    if(!n.source){
      n.source=chooseSource(n);
      if(!n.source){setCrewPhase(n,'Waiting for resources');n.wait=1.2;continue;}
    }
    setCrewPhase(n,n.job==='salvage'?'Searching wrecks':n.job==='food'?'Foraging':'Gathering wood');
    // A large snag has a bigger collision radius than a loose log.
    const reach='type' in n.source && n.source.type==='snag'?Math.max(23,13*n.source.size+7):22;
    if(moveSurvivor(n,n.source,dt,reach))harvestFor(n);
    else if(n.pathFailed){
      n.skipped.set(n.source,game.elapsed+14);n.source=null;n.route=null;n.routeGoal=null;
      setCrewPhase(n,'Looking for another source');n.wait=.2;
    }
  }
}

export function useDestination(o,interaction){
  if(interaction==='take')takeLog(isStorage(o.thing)?o.thing:undefined);
  else if(interaction==='store')interact(o);
  else mouseUse(o);
}

export function mouseUse(o){
  if(o.kind==='fire' && game.fireTime>0)feed();
  else if(o.kind==='rack' && !game.wood)takeLog(o.thing);
  else interact(o);
}

export function updateHealth(unit: Unit,dt: number){
  const nearFire=game.fireTime>0 && distance(unit,fire)<thawRadius();
  const behindWall=game.structures.some(s=>{
    if(s.kind!=='wall'&&(s.kind!=='gate'||s.open))return false;
    const angle=wallAngle(s), dx=unit.x-s.x,dy=unit.y-s.y,c=Math.cos(angle),q=Math.sin(angle);
    const along=dx*c+dy*q, sheltered=(-dx*q+dy*c)*(Math.abs(c)<.001?-Math.sign(q):Math.sign(c));
    return Math.abs(along)<38&&sheltered>0&&sheltered<68;
  });
  const storm=game.watchStarted&&!game.watchComplete;
  const cooling=(game.elapsed>150?.78:.42)*(behindWall?.65:1)*(storm?1.5:1);
  unit.health=clamp(unit.health+dt*(nearFire?healthRecovery:-cooling),0,100);
}

export function update(dt: number,movementInput: Point){
  let x=movementInput.x,y=movementInput.y;
  if(x||y)game.destination=null;
  game.elapsed+=dt; game.hintTime=Math.max(0,game.hintTime-dt);
  if(game.fireTime>0){
    game.fireTime=Math.max(0,game.fireTime-dt*furnaceLevels[game.furnaceLevel].logsPerMinute*fuelPerLog/60);
    game.furnaceOutAt=game.fireTime===0?game.elapsed:null;
  }
  game.flameBoost=Math.max(0,game.flameBoost-dt*.007);
  const growth=ease(clamp((game.elapsed-game.ignition+.17)/.55,0,1));
  const strength=(1+game.flameBoost)*growth*clamp(game.fireTime/14,.30,1);
  game.flameSize=blend(game.flameSize,strength,1-Math.exp(-dt*8));
  updateHealth(game.player,dt);
  if(game.destination){
    const goal=game.destination.object?.thing||game.destination;
    const stop=game.destination.object?game.destination.object.range-3:7;
    if(distance(game.player,goal)<=stop){
      if(game.destination.object)useDestination(game.destination.object,game.destination.interaction);
      game.destination=null;
    }else{
      if(!game.destination.route)game.destination.route=findRoute(game.player,goal,stop);
      if(!game.destination.route){
        game.destination=null;message('No clear path to that point.');
      }else{
        if(game.destination.route.length>1 && distance(game.player,game.destination.route[0])<=4)game.destination.route.shift();
        const point=game.destination.route[0];
        const d=distance(game.player,point);
        x=(point.x-game.player.x)/d;y=(point.y-game.player.y)/d;
      }
    }
  }
  const movement=Math.hypot(x,y);
  const previous={...game.player};
  if(movement){
    if(x)game.direction=Math.sign(x);
    x*=playerSpeed*dt/movement;y*=playerSpeed*dt/movement;
    for(const axis of ['x','y']){
      const candidate={...game.player,[axis]:game.player[axis]+(axis==='x'?x:y)};
      if(walkable(candidate.x,candidate.y))game.player[axis]=candidate[axis];
    }
    if(distance(game.player,game.lastTrack)>16){
      game.lastTrack={...game.player};game.tracks.push(game.lastTrack);
      if(game.tracks.length>85)game.tracks.shift();
    }
  }
  const traversed=distance(previous,game.player);
  game.player.moving=traversed>.05;
  game.player.travel=(game.player.travel||0)+traversed;
  if(game.destination && movement && traversed<.07){
    game.destination.stuck=(game.destination.stuck||0)+dt;
    if(game.destination.stuck>.4){if(game.destination.retried){game.destination=null;message('Path blocked. Try a point nearby.');}
      else{game.destination.route=null;game.destination.retried=true;game.destination.stuck=0;}}
  }else if(game.destination)game.destination.stuck=0;
  updateSurvivors(dt);
  const chapterMessage=updateCampaign(dt);
  if(chapterMessage)message(chapterMessage);
  updateFrontier();
  game.effects=game.effects.filter(effect=>game.elapsed-effect.born<effect.life);
  if(game.player.health<=0){
    game.active=false;game.finished=true;game.events.push({type:'frozen'});
  }else if(!game.campWon && totalStock('wood')>=campGoal && game.elapsed>=game.stackUntil && game.fireTime>0 && game.elapsed<sunset){
    game.active=false;game.finished=true;game.events.push({type:'camp-ready'});
  }else if(!game.campWon && game.elapsed>=sunset){
    game.active=false;game.finished=true;game.events.push({type:'nightfall'});
  }
}

export function nextFurnaceLevel(){return furnaceLevels[game.furnaceLevel+1];}
export function upgradeFurnace(){
  const next=nextFurnaceLevel();
  if(!next){message('The furnace is at its maximum level.');return;}
  if(game.fireTime<=0){message('Light the furnace before upgrading.');return;}
  if(totalStock('wood')+game.wood<next.wood||totalStock('iron')<next.iron){
    message('Upgrade needs '+next.wood+' wood and '+next.iron+' iron.');return;
  }
  const carried=Math.min(game.wood,next.wood);
  game.wood-=carried;spend('wood',next.wood-carried,fire);spend('iron',next.iron,fire);
  game.furnaceLevel++;chipBurst(fire.x,fire.y-10,'spark',24);sound(270);
  message('Furnace level '+(game.furnaceLevel+1)+' · Heated radius '+next.radius);
}

export function toggleGate(gate: Piece){
  if(gate.kind!=='gate')return;
  if(gate.open&&[game.player,...game.survivors].some(n=>distance(gate,n)<39)){
    message('Wait until the doorway is clear.');return;
  }
  gate.open=!gate.open;game.navigationRevision++;sound(gate.open?170:105);
  message(gate.open?'Gate opened.':'Gate closed.');
}

export function constructWalls(plans: Piece[]){
  if(plans.some(p=>!inConstructionZone(p))){message('The entire wall must be in the heated area.');return;}
  if(plans.some((p,i)=>!canPlace(p)||plans.slice(0,i).some(other=>footprintsOverlap(p,other)))){
    message('The wall path is blocked.');return;
  }
  const needed=buildSpecs.wall.cost*plans.length;
  if(totalStock('wood')+game.wood<needed){message('The wall needs '+needed+' wood.');return;}
  for(const plan of plans)construct(plan);
  message(plans.length+' wall segment'+(plans.length===1?'':'s')+' built.');
}

export function construct(plan: Piece) {
  const spec=buildSpecs[plan.kind];
  if(!spec)return;
  const wall=plan.kind==='gate'?game.structures.find(s=>s.kind==='wall'&&distance(plan,s)<21):undefined;
  if(wall)Object.assign(plan,{x:wall.x,y:wall.y,angle:wallAngle(wall)});
  if(!inConstructionZone(plan)){message('Build inside the heated area.');return;}
  if(!canPlace(plan,true,wall)){message('Choose clear ground inside the heated area.');return;}
  if(!canAfford(spec)){message('Need '+buildCost(spec)+' to build '+spec.label.toLowerCase()+'.');return;}
  const carried=Math.min(game.wood,spec.cost);
  game.wood-=carried;
  spend('wood',spec.cost-carried,game.player);
  spend('iron',spec.iron||0,game.player);
  spend('cells',spec.cells||0,game.player);
  if(Object.hasOwn(storageSpecs,plan.kind))plan.inventory={};
  if(plan.kind==='solar')plan.charge=40;
  plan.id=Math.max(0,...game.structures.map(s=>s.id||0))+1;
  if(plan.kind==='house'){plan.name='Cabin '+(cabins().length+1);game.crewDirty=true;}
  if(wall)game.structures.splice(game.structures.indexOf(wall),1,plan);
  else game.structures.push(plan);
  game.navigationRevision++;
  chipBurst(plan.x,plan.y,'snow',10);sound(190);
  message(plan.kind==='tower'?'Radio built. Place a solar panel nearby to power it.':spec.label+' built.');
}
