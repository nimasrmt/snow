import { distance, storageSpecs } from '../data/balance';
import { game, type Piece, type Point, type Resource, type Stock, type Store } from './state';

export const resourceNames: Record<Resource, string> = {
  wood:'Wood', food:'Food', iron:'Scrap iron', cells:'Solar cells',
};
const groups: Record<Resource, typeof storageSpecs[keyof typeof storageSpecs]['group']> = {
  wood:'wood', food:'food', iron:'salvage', cells:'salvage',
};

export function isStorage(piece?: Piece): piece is Store {
  return Boolean(piece && Object.hasOwn(storageSpecs,piece.kind) && piece.inventory);
}

export function allStorage(): Store[] {
  return [game.starterRack,...game.structures.filter(isStorage)].filter(Boolean);
}

export function storeCapacity(store: Store) { return storageSpecs[store.kind].capacity; }

export function stockSize(stock: Stock) {
  return Object.values(stock).reduce((sum,value)=>sum+value,0);
}

export function freeSpace(store: Store) {
  return Math.max(0,storeCapacity(store)-stockSize(store.inventory));
}

export function storesFor(resource: Resource, origin?: Point): Store[] {
  const stores = allStorage().filter(store=>storageSpecs[store.kind].group===groups[resource]);
  return origin ? stores.sort((a,b)=>distance(a,origin)-distance(b,origin)) : stores;
}

export function totalStock(resource: Resource) {
  return storesFor(resource).reduce((sum,store)=>sum+(store.inventory[resource]||0),0);
}

export function totalCapacity(resource: Resource) {
  return storesFor(resource).reduce((sum,store)=>sum+storeCapacity(store),0);
}

export function deposit(store: Store, resource: Resource, count: number) {
  if(storageSpecs[store.kind].group!==groups[resource])return 0;
  const accepted=Math.min(count,freeSpace(store));
  store.inventory[resource]=(store.inventory[resource]||0)+accepted;
  return accepted;
}

export function depositAcross(resource: Resource, count: number, origin: Point) {
  let left=count;
  for(const store of storesFor(resource,origin)){
    left-=deposit(store,resource,left);
    if(!left)break;
  }
  return count-left;
}

export function spend(resource: Resource, count: number, origin: Point) {
  let left=count;
  for(const store of storesFor(resource,origin)){
    const take=Math.min(store.inventory[resource]||0,left);
    if(take)store.inventory[resource]-=take;
    left-=take;
    if(!left)break;
  }
  return count-left;
}

export function storageStatus(store: Store) {
  return storageSpecs[store.kind].label+' · '+stockSize(store.inventory)+' / '+storeCapacity(store);
}
