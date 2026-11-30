import { deposit } from './storage';
import { fire, furnaceLevels, rack } from '../data/balance';
import { game, type Destination, type Piece, type Point, type Stock, type Store, type Survivor, type Target } from './state';
import { buildScenery, canPlace, regionKey } from './world';

export const saveKey = 'snowbound.save.v1';
export type SaveStorage = Pick<Storage, 'getItem' | 'setItem'>;

const values = [
  'elapsed', 'furnaceLevel', 'wood', 'tinder', 'fireTime', 'lit', 'campWon',
  'ignition', 'stackUntil', 'flameBoost', 'flameSize', 'lastFeed', 'nextBroadcast', 'nextFrontier', 'effectSeed', 'direction',
] as const;
type Values = Pick<typeof game, typeof values[number]>;
type Collection = 'trees' | 'items' | 'berries' | 'wrecks' | 'structures';
type Reference = { collection: Collection; index: number } | { base: 'fire' | 'rack' };
type SavedUnit = Omit<Survivor, 'home' | 'skipped' | 'route' | 'routeGoal' | 'routeStop' | 'source'>
  & { homeId: number; source?: Reference };
type SavedOrder = Point & {
  interaction?: Destination['interaction'];
  object?: Omit<Target, 'thing'> & { reference: Reference };
};

const collections: Collection[] = ['trees', 'items', 'berries', 'wrecks', 'structures'];
function encodeReference(entity: Point | undefined): Reference | undefined {
  if (!entity) return undefined;
  if (entity === fire) return {base:'fire'};
  if (entity === game.starterRack) return {base:'rack'};
  for (const collection of collections) {
    const index = (game[collection] as Point[]).indexOf(entity);
    if (index >= 0) return {collection, index};
  }
  // Selection uses a separate visual object for the campfire and rack.
  if (entity.x === fire.x && entity.y === fire.y) return {base:'fire'};
  if (entity.x === rack.x && entity.y === rack.y) return {base:'rack'};
  return undefined;
}
function decodeReference(reference: Reference | undefined): Point | undefined {
  if (!reference) return undefined;
  if ('base' in reference) return reference.base==='fire'?fire:game.starterRack;
  if (!collections.includes(reference.collection)) return undefined;
  return game[reference.collection][reference.index];
}
function collectSnapshot() {
  const data = Object.fromEntries(values.map(key => [key, game[key]])) as Values;
  const survivors: SavedUnit[] = game.survivors.map(({home, skipped, route, routeGoal, routeStop, source, ...unit}) => ({
    ...unit, homeId:home.id, source:encodeReference(source),
  } as SavedUnit));
  let destination: SavedOrder | null = null;
  if (game.destination) {
    const {x, y, interaction, object} = game.destination;
    const reference = object && encodeReference(object.thing);
    destination = {x, y, interaction, object:reference && {reference, kind:object.kind, range:object.range}};
  }
  return {
    version: 2 as const, data, watch:{progress:game.watchProgress,started:game.watchStarted,complete:game.watchComplete}, furnaceOutAt:game.furnaceOutAt, player:{...game.player}, starterRack:game.starterRack,
    ...Object.fromEntries(collections.map(key => [key, game[key]])) as Pick<typeof game, Collection>,
    regions:[...game.regions.values()], explored:game.explored, arrivals:game.arrivals,
    survivors, destination,
  };
}
type Snapshot = ReturnType<typeof collectSnapshot>;

function validPoint(point: unknown): point is Point {
  return typeof point === 'object' && point !== null &&
    Number.isFinite((point as Point).x) && Number.isFinite((point as Point).y);
}
type LoadedSnapshot = Snapshot & { legacyGoods?: Stock };
type LegacySnapshot = Omit<Snapshot,'version'|'starterRack'|'data'> & {
  version:1; data:Values & { warmth:number; stock:number; food:number; iron:number; cells:number };
};

function migrateLegacy(snapshot: LegacySnapshot): LoadedSnapshot | null {
  const {warmth,stock,food,iron,cells,...data}=snapshot.data;
  if(![warmth,stock,food,iron,cells].every(Number.isFinite)||stock<0||stock>24||food<0||iron<0||cells<0)return null;
  return {...snapshot,version:2,data:{...data,furnaceLevel:0},furnaceOutAt:null,player:{...snapshot.player,health:warmth},
    starterRack:{...rack,kind:'rack',inventory:{wood:stock}},
    survivors:snapshot.survivors.map(unit=>({...unit,health:100})),
    legacyGoods:{food,iron,cells}};
}

function plausible(snapshot: LoadedSnapshot) {
  if (snapshot?.version !== 2 || !validPoint(snapshot.player) || !snapshot.data) return false;
  if (!values.every(key => typeof game[key] === 'boolean'
    ? typeof snapshot.data[key] === 'boolean' : Number.isFinite(snapshot.data[key]))) return false;
  if (!Number.isInteger(snapshot.data.furnaceLevel)||!furnaceLevels[snapshot.data.furnaceLevel])return false;
  if (!Number.isFinite(snapshot.player.health)||snapshot.player.health<=0||snapshot.player.health>100||snapshot.data.elapsed<0)return false;
  if (!validPoint(snapshot.starterRack)||snapshot.starterRack.kind!=='rack'||!snapshot.starterRack.inventory)return false;
  if (![...collections, 'regions', 'survivors', 'arrivals'].every(key => {
    const array = snapshot[key] as unknown[];
    return Array.isArray(array) && array.every(validPoint);
  })) return false;
  if (!snapshot.regions.length || !['left', 'right', 'top', 'bottom'].every(key => Number.isFinite(snapshot.explored?.[key]))) return false;
  if (!snapshot.regions.every(r => Number.isInteger(r.i) && Number.isInteger(r.j) && Array.isArray(r.forms))) return false;
  return snapshot.survivors.every(unit => snapshot.structures.some(home => home.kind === 'house' && home.id === unit.homeId));
}

export function readSave(storage?: SaveStorage): LoadedSnapshot | null {
  try {
    const raw = storage?.getItem(saveKey);
    if (!raw) return null;
    const parsed: Snapshot | LegacySnapshot=JSON.parse(raw);
    const snapshot=parsed?.version===1?migrateLegacy(parsed):parsed;
    return plausible(snapshot) ? snapshot : null;
  } catch {
    return null;
  }
}

export function writeSave(storage?: SaveStorage): boolean {
  if (!storage || game.finished || game.elapsed <= 0 || game.player.health <= 0) return false;
  try {
    storage.setItem(saveKey, JSON.stringify(collectSnapshot()));
    return true;
  } catch {
    return false;
  }
}

export function restoreSave(snapshot: LoadedSnapshot) {
  // Save just the game world. Scene caches, selections, and routes are rebuilt.
  Object.assign(game, snapshot.data, {
    trees:snapshot.trees, items:snapshot.items, berries:snapshot.berries, wrecks:snapshot.wrecks,
    watchProgress:snapshot.watch?.progress??0,watchStarted:snapshot.watch?.started??false,watchComplete:snapshot.watch?.complete??false,
    furnaceOutAt:snapshot.furnaceOutAt??null,starterRack:snapshot.starterRack, structures:snapshot.structures, arrivals:snapshot.arrivals, explored:snapshot.explored,
    regions:new Map(snapshot.regions.map(r => [regionKey(r.i,r.j),r])),
  });
  Object.assign(game.player, snapshot.player);
  const homes = new Map<number, Piece>(game.structures.map(s => [s.id,s]));
  game.survivors = snapshot.survivors.map(({homeId, source, ...unit}) => ({
    ...unit, home:homes.get(homeId), source:decodeReference(source) as Survivor['source'],
    skipped:new Map(), route:undefined,
  }));
  const saved = snapshot.destination;
  if (saved) {
    const {object, ...point} = saved;
    const thing = object && decodeReference(object.reference);
    game.destination = {...point, object:thing && {thing, kind:object.kind, range:object.range}};
  }
  if(snapshot.legacyGoods)restoreLegacyGoods(snapshot.legacyGoods);
  game.lastTrack = {...game.player};
  game.crewDirty = true;
  buildScenery();
}

function restoreLegacyGoods(goods: Stock){
  // Old saves had a single global inventory and no buildings for these supplies.
  const positions: Point[]=[];
  for(const region of game.regions.values()){
    for(let x=region.x+30;x<region.x+450;x+=40){
      for(let y=region.y+30;y<region.y+450;y+=40)positions.push({x,y});
    }
  }
  positions.sort((a,b)=>Math.hypot(a.x,a.y)-Math.hypot(b.x,b.y));
  let id=Math.max(0,...game.structures.map(s=>s.id||0))+1;
  for(const kind of ['foodStore','salvageStore'] as const){
    const keys=kind==='foodStore'?['food'] as const:['iron','cells'] as const;
    while(keys.some(key=>goods[key]>0)){
      const position=positions.find(p=>canPlace({...p,kind},false));
      if(!position)throw new Error('No room for old supplies');
      const store: Store={...position,id:id++,kind,inventory:{}};
      game.structures.push(store);
      for(const key of keys)goods[key]-=deposit(store,key,goods[key]||0);
    }
  }
}
