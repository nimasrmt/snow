export interface Point { x: number; y: number }
export interface Tree extends Point {
  type: 'pine' | 'birch' | 'snag';
  size: number;
  hits: number;
  felled: boolean;
  fellAt?: number;
  lean?: number;
  ageOffset?: number;
  nextChange?: number;
  growAt?: number;
}
export type Resource = 'wood' | 'food' | 'iron' | 'cells';
export type Stock = Partial<Record<Resource, number>>;
export interface Piece extends Point {
  id?: number; kind: string; name?: string; rotated?: boolean; angle?: number; open?: boolean; charge?: number; inventory?: Stock;
}
export interface Store extends Piece {
  kind: 'rack' | 'foodStore' | 'salvageStore';
  inventory: Stock;
}
export interface Feature extends Point { kind: 'feature'; z: number; side: number; rock: boolean }
export interface Region extends Point {
  i: number;
  j: number;
  seed: number;
  biome: string;
  pond?: Point & { rx: number; ry: number };
  forms: Feature[];
}
export interface Item extends Point { type: 'wood'; ready?: number }
export interface Berry extends Point { kind: 'berry'; ready: number }
export interface Wreck extends Point { kind: 'wreck'; iron: number; cells: number }
export interface Unit extends Point { regionI?: number; regionJ?: number; name: string; health: number; moving?: boolean; travel?: number }
export interface Target {
  thing: Point;
  kind: string;
  range: number;
  head?: number;
  half?: number;
}
export interface Destination extends Point {
  object?: Target;
  interaction?: 'take' | 'store' | 'use';
  route?: Point[];
  stuck?: number;
  retried?: boolean;
}
export interface Survivor extends Unit {
  kind: 'survivor';
  home: Piece;
  job: string;
  phase: string;
  carry: 'wood' | 'food' | 'salvage' | null;
  carriedGoods?: Stock;
  returnToHeat?: boolean;
  wait: number;
  order?: Point;
  source?: Tree | Item | Berry | Wreck;
  skipped: Map<Survivor['source'], number>;
  route?: Point[];
  routeGoal?: Point;
  routeStop?: number;
  retryRoute?: number;
  routeRevision?: number;
  deliveredWood?: number;
  homeEntry?: Point;
  homeEntryId?: number;
  homeRetryAt?: number;
  avoidStorage?: {id:number;until:number};
  pathFailed?: boolean;
}
export type GameEvent = { type: 'sound'; freq: number; tone: OscillatorType }
  | { type: 'frozen' | 'camp-ready' | 'nightfall' };

export const game = {
  player: { x: 0, y: 75, name: 'Nima', health: 100 } as Unit,
  elapsed: 0, starterRack: null as Store, wood: 0, tinder: 0, fireTime: 0, lit: false,
  watchProgress: 0, watchStarted: false, watchComplete: false,
  furnaceLevel: 0, furnaceOutAt: null as number | null,
  active: false, finished: false, campWon: false, hint: '', hintTime: 0, direction: 1,
  lastTrack: { x: 0, y: 75 }, tracks: [] as Point[],
  trees: [] as Tree[], items: [] as Item[], berries: [] as Berry[], wrecks: [] as Wreck[],
  structures: [] as Piece[], survivors: [] as Survivor[],
  arrivals: [] as (Point & { time: number; warned?: boolean })[], nextBroadcast: 0,
  effects: [] as (Point & {
    kind: string; born: number; life: number;
    vx?: number; vy?: number; rise?: number; tx?: number; ty?: number;
  })[],
  events: [] as GameEvent[], effectSeed: 1701, swing: null as { born: number } | null,
  ignition: 0, stackUntil: 0, flameBoost: 0, flameSize: .65, lastFeed: -10,
  destination: null as Destination | null, crewDirty: true,
  scenery: [] as (Tree | Berry | Wreck | Piece)[],
  sceneCells:new Map<string,(Tree | Berry | Wreck | Piece)[]>(),
  regions: new Map<string, Region>(), explored: { left: 0, right: 0, top: 0, bottom: 0 },
  nextFrontier: 0, collisionTrees: [] as Tree[], collisionTreeCount: -1,
  treeCells: new Map<string, Tree[]>(), navigationRevision: 0,
};
