

export const fire = {x:0,y:0};

export const rack = {x:155,y:-26};

export const shelter = {x:-129,y:-64};

export const campGoal = 6;

export const packLimit = 3;

export const sunset = 220;

export const regionSize = 480;

export const tentSprite = {...shelter,kind:'tent'};

export const fireSprite = {...fire,kind:'fire'};

export const fuelPerLog = 24;

export const storageSpecs = {
  rack:{label:'Wood storage',capacity:24,group:'wood'},
  foodStore:{label:'Food storage',capacity:20,group:'food'},
  salvageStore:{label:'Materials storage',capacity:30,group:'salvage'},
} as const;

export const storeReach = 61;
export const healthRecovery = 6;
export const furnaceLevels = [
  { radius:200, logsPerMinute:3, wood:0, iron:0 },
  { radius:300, logsPerMinute:6.75, wood:60, iron:15 },
  { radius:420, logsPerMinute:13.23, wood:140, iron:40 },
] as const;
export const furnaceCooldown = 60;
export const wallSpacing = 70;

export const bedsPerCabin = 2;

interface BuildSpec { label: string; cost: number; rx: number; ry: number; iron?: number; cells?: number }
export const buildSpecs: Record<'wall' | 'house' | 'tower' | 'solar' | 'rack' | 'foodStore' | 'salvageStore' | 'gate', BuildSpec> = {
  rack:{label:'Wood storage',cost:4,rx:41,ry:19},
  foodStore:{label:'Food storage',cost:4,rx:29,ry:22},
  salvageStore:{label:'Materials storage',cost:5,rx:34,ry:24},
  gate:{label:'Timber gate',cost:8,rx:35,ry:9},
  wall:{label:'Log wall',cost:3,rx:35,ry:11},
  house:{label:'Cabin',cost:8,rx:39,ry:31},
  tower:{label:'Radio tower',cost:4,iron:5,rx:24,ry:20},
  solar:{label:'Solar panel',cost:0,iron:2,cells:1,rx:32,ry:23}
};

export const survivorNames = ['Shayan','Amin','Salar','Masoud','Shahab','Mohammad'];

export const jobs = {idle:'Rest at camp',stock:'Gather wood → storage',fire:'Gather wood → fire',
  food:'Forage → food storage',salvage:'Salvage → materials',move:'Move / hold position'};

export const wreckLocations = [
  {x:-179,y:185,iron:3,cells:0},{x:250,y:15,iron:3,cells:1},{x:202,y:-207,iron:3,cells:1},
  {x:-222,y:-155,iron:4,cells:1},{x:340,y:171,iron:3,cells:1},{x:-375,y:36,iron:4,cells:2}
];

export const berryLocations = [[-101,185],[173,118],[-154,-191],[214,-186],[314,20],[-277,-64],[87,254],[-32,-285],[288,199],[-330,205],[56,-365],[391,-250],[-441,-165]];

export const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);

export const clamp = (n,a,b) => Math.max(a,Math.min(n,b));

export const blend = (a,b,t)=>a+(b-a)*t;

export const ease = t=>1-(1-t)**3;

export const buildingLabels = {tent:'Starter shelter',rack:'Wood storage',fire:'Furnace',wall:'Log wall',gate:'Timber gate',
  house:'Cabin',tower:'Radio tower',solar:'Solar panel',foodStore:'Food storage',salvageStore:'Materials storage'};

export const playerSpeed = 148;

export const workerSpeed = 105;

export const campObstacles = [{...shelter,rx:58,ry:20},{...rack,rx:38,ry:11},{...fire,rx:22,ry:13}];
