import { expect, test, type Page } from '@playwright/test';
import type { game } from '../src/sim/state';
import type { view, worldScreen } from '../src/render/camera';
import type { canPlace, thawRadius, walkable, findRoute } from '../src/sim/world';

declare global {
  interface Window {
    snowboundTest: {
      game:typeof game;
      view:typeof view;
      step:number;
      tick:(dt:number)=>void;
      walkable:typeof walkable;
      findRoute:typeof findRoute;
      worldScreen:typeof worldScreen;
      canPlace:typeof canPlace;
      thawRadius:typeof thawRadius;
    };
    aimStrokes?:number;
  }
}
const file = new URL('../dist/Snowbound.html', import.meta.url).href;

async function start(page: Page) {
  await page.goto(file+'#snowbound-test');
  await page.getByRole('button',{name:'Enter the forest'}).click();
  await expect(page.locator('#cover')).toBeHidden();
}

test('standalone build opens offline and starts without browser errors',async ({page,context}) => {
  const pageErrors:string[] = [];
  const network:string[] = [];
  page.on('pageerror',error=>pageErrors.push(error.message));
  page.on('request',req=>{ if (/^https?:/.test(req.url())) network.push(req.url()); });
  await context.setOffline(true);
  await page.goto(file);
  await page.getByRole('button',{name:'Enter the forest'}).click();
  await expect(page.locator('#cover')).toBeHidden();
  await expect(page.locator('#clock')).toHaveText(/\d\d:\d\d/);
  await expect(page.locator('#field')).toBeVisible();
  expect(await page.evaluate(()=>typeof window.snowboundTest)).toBe('undefined');
  expect(network).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('B1 zoom follows Nima and explicit panning still works',async ({page}) => {
  await start(page);
  await page.mouse.move(720,370);
  await page.mouse.wheel(0,-100);
  await page.mouse.wheel(0,-100);
  await page.mouse.wheel(0,-100);
  await expect.poll(()=>page.evaluate(()=>window.snowboundTest.view.zoom)).toBeGreaterThan(1.3);
  const old = await page.evaluate(()=>({...window.snowboundTest.game.player}));
  await page.keyboard.down('d');
  await page.evaluate(()=> {
    const {tick,step}=window.snowboundTest;
    for(let n=0;n<300;n++) tick(step);
  });
  await page.keyboard.up('d');
  const moved = await page.evaluate(()=>new Promise<{x:number;y:number;centerError:number;follows:boolean}>(resolve=>{
    requestAnimationFrame(()=> {
      const {game,view,worldScreen}=window.snowboundTest;
      const screen=worldScreen(game.player);
      resolve({x:game.player.x,y:game.player.y,centerError:Math.hypot(screen.x-view.width*.5,screen.y-view.height*.56),
        follows:view.cameraFocus===null});
    });
  }));
  expect(Math.hypot(moved.x-old.x,moved.y-old.y)).toBeGreaterThan(250);
  expect(moved.centerError).toBeLessThanOrEqual(80);
  expect(moved.follows).toBe(true);
  await page.mouse.move(1279,361);
  await expect.poll(()=>page.evaluate(()=>window.snowboundTest.view.cameraFocus!==null)).toBe(true);
  await page.mouse.move(745,362);
  const before=await page.evaluate(()=>window.snowboundTest.view.cameraFocus);
  await page.mouse.wheel(0,100);
  await expect.poll(()=>page.evaluate(()=>window.snowboundTest.view.cameraFocus)).not.toEqual(before);
  await page.keyboard.press('Home');
  expect(await page.evaluate(()=>window.snowboundTest.view.cameraFocus)).toBeNull();
});

test('B2 freezing can end a game after Keep building',async ({page}) => {
  await start(page);
  await page.evaluate(()=> {
    const {game,tick,step}=window.snowboundTest;
    Object.assign(game,{elapsed:6,fireTime:90});game.starterRack.inventory.wood=6;
    tick(step);
  });
  await expect(page.getByRole('heading',{name:'Camp Ready'})).toBeVisible();
  await page.getByRole('button',{name:'Keep building'}).click();
  await page.evaluate(()=> {
    const {game,tick,step}=window.snowboundTest;
    game.fireTime=0;game.player.health=.001;
    tick(step);
  });
  await expect(page.getByRole('heading',{name:'Lost the Light'})).toBeVisible();
  await expect(page.locator('#story')).toContainText('The cold caught up');
});

test('B3 both pathfinding and movement respect camp objects, rocks and ice',async ({page}) => {
  await start(page);
  const result=await page.evaluate(()=> {
    const {game,walkable,findRoute,tick,step}=window.snowboundTest;
    const pond=[...game.regions.values()].find(region=>region.pond)!;
    const rock=[...game.regions.values()].flatMap(r=>r.forms).find(f=>f.rock)!;
    const blocked=[{x:-129,y:-64},{x:155,y:-26},{x:0,y:0},
      {x:pond.x+pond.pond.x,y:pond.y+pond.pond.y},rock].map(({x,y})=>!walkable(x,y));
    const route=findRoute({x:0,y:35},{x:0,y:-35},3);
    const home={x:-40,y:40,id:99,kind:'house'};
    const worker={x:0,y:35,name:'Test worker',health:100,kind:'survivor' as const,home,job:'move',phase:'Moving',
      order:{x:0,y:-42},carry:null,wait:0,skipped:new Map()};
    game.survivors.push(worker);
    const playerRoute={x:0,y:-57};
    Object.assign(game.player,{x:0,y:40});
    game.destination=playerRoute;
    let enteredBlock=false;
    for(let i=0;i<100;i++){
      tick(step);
      enteredBlock ||= !walkable(game.player.x,game.player.y) || !walkable(worker.x,worker.y);
    }
    return {blocked,sideStep:route?.some(p=>Math.abs(p.x)>=22),enteredBlock,
      ni:game.player.y,worker:worker.y};
  });
  expect(result.blocked).toEqual([true,true,true,true,true]);
  expect(result.sideStep).toBe(true);
  expect(result.enteredBlock).toBe(false);
  expect(result.ni).toBeLessThan(-45);
  expect(result.worker).toBeLessThan(-30);
});

test('B4 the current interaction target is drawn in 3D',async ({page}) => {
  await page.addInitScript(()=> {
    const stroke=CanvasRenderingContext2D.prototype.stroke;
    window.aimStrokes=0;
    CanvasRenderingContext2D.prototype.stroke=function(){
      if(this.strokeStyle==='#fff0b9') window.aimStrokes++;
      return stroke.call(this);
    };
  });
  await start(page);
  await page.evaluate(()=> {
    const {game}=window.snowboundTest;
    Object.assign(game.player,{x:-69,y:168});
    window.aimStrokes=0;
  });
  await expect(page.locator('#prompt')).toContainText('Strip birch bark');
  await expect.poll(()=>page.evaluate(()=>window.aimStrokes)).toBeGreaterThan(0);
  await expect(page.locator('#viewMode')).toHaveCount(0);
});

test('B12 visibilitychange pauses but blur alone only clears input',async ({page}) => {
  await start(page);
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await expect(page.locator('#cover')).toBeHidden();
  await page.evaluate(()=> {
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('heading',{name:'Paused'})).toBeVisible();
  const during=await page.evaluate(()=>window.snowboundTest.game.elapsed);
  await page.evaluate(()=> {
    Object.defineProperty(document,'hidden',{configurable:true,value:false});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await page.evaluate(()=>window.snowboundTest.game.elapsed)).toBe(during);
  await page.getByRole('button',{name:'Resume'}).click();
  await expect(page.locator('#cover')).toBeHidden();
});

test('B7 on-disk HTML autosaves and restores changed world and survivors',async ({page}) => {
  await start(page);
  await page.evaluate(()=> {
    const {game,tick,step}=window.snowboundTest;
    game.campWon=true;
    const home={x:110,y:-150,kind:'house',id:19,name:'Cabin A'};
    game.structures.push(home);
    game.survivors.push({x:23,y:78,name:'Shayan',health:100,home,job:'idle',kind:'survivor',phase:'At camp',
      carry:null,wait:0,skipped:new Map()});
    Object.assign(game.player,{x:269,y:46});
    game.player.health=83;game.starterRack.inventory.wood=17;
    game.structures.push({x:-90,y:40,kind:'foodStore',id:20,inventory:{food:4}},
      {x:130,y:60,kind:'salvageStore',id:21,inventory:{iron:7}});
    Object.assign(game,{wood:2,fireTime:50});
    Object.assign(game.trees[1],{felled:true,fellAt:0});
    for(let i=0;i<170;i++)tick(step);
  });
  await expect.poll(()=>page.evaluate(()=>Boolean(localStorage.getItem('snowbound.save.v1')))).toBe(true);
  await page.reload();
  await page.getByRole('button',{name:'Continue',exact:true}).click();
  const restored=await page.evaluate(()=> {
    const {game}=window.snowboundTest;
    return {stock:game.starterRack.inventory.wood,wood:game.wood,food:game.structures[1].inventory.food,iron:game.structures[2].inventory.iron,x:game.player.x,tree:game.trees[1].felled,
      cabin:game.survivors[0]?.home.name,regions:game.regions.size,linked:game.survivors[0]?.home===game.structures[0]};
  });
  expect(restored).toMatchObject({stock:17,wood:2,food:4,iron:7,x:269,tree:true,cabin:'Cabin A',linked:true});
  expect(restored.regions).toBeGreaterThan(9);
});

test('invalid autosave leaves a playable new game',async ({page}) => {
  await page.goto(file+'#snowbound-test');
  await page.evaluate(()=>localStorage.setItem('snowbound.save.v1','{invalid'));
  await page.reload();
  await expect(page.getByRole('button',{name:'Continue',exact:true})).toBeHidden();
  await page.getByRole('button',{name:'Enter the forest'}).click();
  await expect(page.locator('#cover')).toBeHidden();
});

test('B3 collecting bark, lighting the fire and accessing the rack still work',async ({page}) => {
  await start(page);
  await page.evaluate(()=>Object.assign(window.snowboundTest.game.player,{x:-70,y:164}));
  await page.keyboard.press('e');
  expect(await page.evaluate(()=>window.snowboundTest.game.tinder)).toBe(1);
  await page.evaluate(()=>Object.assign(window.snowboundTest.game.player,{x:56,y:94}));
  await page.keyboard.press('e');
  expect(await page.evaluate(()=>window.snowboundTest.game.wood)).toBe(1);
  await page.evaluate(()=>Object.assign(window.snowboundTest.game.player,{x:0,y:30}));
  await page.keyboard.press('e');
  expect(await page.evaluate(()=>window.snowboundTest.game.fireTime)).toBeGreaterThan(80);
  await page.evaluate(()=>Object.assign(window.snowboundTest.game.player,{x:-23,y:131}));
  await page.keyboard.press('e');
  await page.evaluate(()=>Object.assign(window.snowboundTest.game.player,{x:155,y:-9}));
  await page.keyboard.press('e');
  expect(await page.evaluate(()=>window.snowboundTest.game.starterRack.inventory.wood)).toBe(1);
  await page.keyboard.press('t');
  expect(await page.evaluate(()=>window.snowboundTest.game.wood)).toBe(1);
});

async function projectedClick(page: Page,x:number,y:number,raise=0,button:'left'|'right'='left'){
  const p=await page.evaluate(({x,y,raise})=>window.snowboundTest.worldScreen({x,y},raise),{x,y,raise});
  await page.mouse.click(p.x,p.y,{button});
}

test('health recovers in heat and a unit card appears only when clicked',async ({page})=>{
  await start(page);
  await expect(page.locator('#crew')).toBeHidden();
  await expect(page.locator('#temp')).toContainText('Health');
  await page.evaluate(()=>{
    const {game,tick,step}=window.snowboundTest;
    game.player.health=60;game.fireTime=100;game.lit=true;game.campWon=true;
    Object.assign(game.player,{x:320,y:240});
    for(let n=0;n<45;n++)tick(step);
  });
  const outside=await page.evaluate(()=>window.snowboundTest.game.player.health);
  expect(outside).toBeLessThan(60);
  await page.evaluate(()=>{
    const {game,tick,step}=window.snowboundTest;
    Object.assign(game.player,{x:0,y:75});
    for(let n=0;n<45;n++)tick(step);
  });
  expect(await page.evaluate(()=>window.snowboundTest.game.player.health)).toBeGreaterThan(outside+5);
  await projectedClick(page,0,75,25);
  await expect(page.locator('#crew')).toContainText('Nima');
  await expect(page.locator('#crew')).toContainText('Health');
  await projectedClick(page,155,-26,31);
  await expect(page.locator('#crew')).toBeHidden();
});

test('construction catalog renders images and physical stock is shown and isolated',async ({page})=>{
  await page.addInitScript(()=>{
    const fill=CanvasRenderingContext2D.prototype.fillText;
    (window as any).storeBadges=[];
    CanvasRenderingContext2D.prototype.fillText=function(text,x,y,width){
      if(/^(Wood|Food|Materials) \d/.test(text)) (window as any).storeBadges.push(text);
      if(width===undefined)return fill.call(this,text,x,y);
      return fill.call(this,text,x,y,width);
    };
  });
  await start(page);
  await expect.poll(()=>page.evaluate(()=>((window as any).storeBadges as string[]).includes('Wood 0/24'))).toBe(true);
  await page.evaluate(()=>{
    const {game}=window.snowboundTest;
    game.campWon=true;game.lit=true;game.fireTime=110;game.starterRack.inventory.wood=19;
    Object.assign(game.player,{x:-101,y:181});
  });
  await page.keyboard.press('e');
  await expect(page.locator('#toast')).toContainText('Build a food storage first');
  await page.getByRole('button',{name:'Build',exact:true}).click();
  const catalog=page.locator('#buildCatalog');
  await expect(catalog.locator('canvas')).toHaveCount(8);
  expect((await catalog.boundingBox()).x).toBeGreaterThan(900);
  await catalog.getByRole('button',{name:/Food storage/}).click();
  await projectedClick(page,-65,36);
  expect(await page.evaluate(()=>window.snowboundTest.game.structures.some(s=>s.kind==='foodStore'))).toBe(true);
  await catalog.getByRole('button',{name:/Materials storage/}).click();
  await projectedClick(page,90,40);
  expect(await page.evaluate(()=>window.snowboundTest.game.structures.some(s=>s.kind==='salvageStore'))).toBe(true);
  await page.keyboard.press('Escape');
  await projectedClick(page,-101,181,20);
  await page.keyboard.press('e');
  const stores=await page.evaluate(()=>{
    const {game}=window.snowboundTest;
    return {wood:game.starterRack.inventory,food:game.structures[0].inventory,salvage:game.structures[1].inventory};
  });
  expect(stores).toEqual({wood:{wood:10},food:{food:2},salvage:{}});
  await expect.poll(()=>page.evaluate(()=>((window as any).storeBadges as string[]).includes('Food 2/20'))).toBe(true);
});

test('furnace radius gates construction and its upgrade enlarges the thawed footprint',async ({page})=>{
  await start(page);
  expect(await page.evaluate(()=>window.snowboundTest.thawRadius())).toBe(0);
  await page.evaluate(()=>{
    const {game}=window.snowboundTest;
    game.campWon=true;game.fireTime=120;game.lit=true;
    game.starterRack.inventory.wood=24;
    game.structures.push({id:1,kind:'rack',x:343,y:94,inventory:{wood:24}},
      {id:2,kind:'rack',x:343,y:-22,inventory:{wood:24}},
      {id:3,kind:'salvageStore',x:347,y:-94,inventory:{iron:18}});
  });
  const atOuter=()=>page.evaluate(()=>window.snowboundTest.canPlace({kind:'wall',x:225,y:-70}));
  expect(await atOuter()).toBe(false);
  await projectedClick(page,0,0,9);
  await page.locator('#upgradeFurnace').click();
  expect(await page.evaluate(()=>window.snowboundTest.thawRadius())).toBe(300);
  expect(await atOuter()).toBe(true);
});

test('continuous wall drag builds a line and a gate opens the gap',async ({page})=>{
  await start(page);
  await page.evaluate(()=>{
    const {game}=window.snowboundTest;
    game.campWon=true;game.fireTime=120;game.lit=true;game.starterRack.inventory.wood=24;
  });
  await page.getByRole('button',{name:'Build',exact:true}).click();
  await page.locator('#buildCatalog').getByRole('button',{name:/Log wall/}).click();
  const [a,b]=await page.evaluate(()=>{
    const {worldScreen}=window.snowboundTest;
    return [worldScreen({x:-50,y:-120}),worldScreen({x:20,y:-120})];
  });
  await page.mouse.move(a.x,a.y);
  await page.mouse.down();
  await page.mouse.move(b.x,b.y,{steps:8});
  await page.mouse.up();
  const walls=await page.evaluate(()=>window.snowboundTest.game.structures.filter(s=>s.kind==='wall').map(s=>[s.x,s.y]));
  expect(walls).toEqual([[-50,-120],[20,-120]]);
  await page.locator('#buildCatalog').getByRole('button',{name:/Timber gate/}).click();
  await projectedClick(page,20,-120);
  await page.keyboard.press('Escape');
  await projectedClick(page,20,-120,19);
  await expect(page.getByRole('button',{name:'Open gate',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>window.snowboundTest.walkable(20,-120))).toBe(false);
  await page.getByRole('button',{name:'Open gate',exact:true}).click();
  expect(await page.evaluate(()=>window.snowboundTest.walkable(20,-120))).toBe(true);
});

test('minimap sits in the lower left and can pan the view',async ({page})=>{
  await start(page);
  const map=page.getByRole('img',{name:/Minimap/});
  await expect(map).toBeVisible();
  const bounds=await map.boundingBox();
  expect(bounds.x).toBeLessThan(30);expect(bounds.y).toBeGreaterThan(510);
  await map.click({position:{x:bounds.width*.7,y:bounds.height*.41}});
  expect(await page.evaluate(()=>window.snowboundTest.view.cameraFocus)).not.toBeNull();
});

test('older M0 saves retain supplies and copy them into matching structures',async ({page})=>{
  await start(page);
  await page.evaluate(()=>{
    const {game,tick,step}=window.snowboundTest;
    game.campWon=true;
    for(let i=0;i<165;i++)tick(step);
    const save=JSON.parse(localStorage.getItem('snowbound.save.v1'));
    save.version=1;
    delete save.starterRack;
    delete save.player.health;
    Object.assign(save.data,{warmth:73,stock:14,food:9,iron:7,cells:4});
    localStorage.setItem('snowbound.save.v1',JSON.stringify(save));
  });
  // Load the prior format from the same real file without a normal pagehide
  // overwriting the deliberately installed legacy fixture.
  await page.evaluate(()=>{window.snowboundTest.game.finished=true;});
  await page.reload();
  await page.getByRole('button',{name:'Continue',exact:true}).click();
  const state=await page.evaluate(()=>{
    const {game}=window.snowboundTest;
    return {health:game.player.health, wood:game.starterRack.inventory.wood,
      food:game.structures.find(s=>s.kind==='foodStore')?.inventory.food,
      materials:game.structures.find(s=>s.kind==='salvageStore')?.inventory};
  });
  expect(state).toMatchObject({wood:14,food:9,materials:{iron:7,cells:4}});
  expect(state.health).toBeGreaterThan(72);
});

test('Nima picks up items with E while a building is still selected',async ({page})=>{
  await start(page);
  await projectedClick(page,155,-26,29);
  await expect(page.locator('#selected')).toContainText('Wood storage');
  await page.evaluate(()=>Object.assign(window.snowboundTest.game.player,{x:56,y:94}));
  await page.keyboard.press('e');
  expect(await page.evaluate(()=>window.snowboundTest.game.wood)).toBe(1);
  expect(await page.evaluate(()=>window.snowboundTest.view.selectedBuilding?.kind)).toBe('rack');
  await projectedClick(page,-23,127,3,'right');
  await page.evaluate(()=>{
    const {tick,step}=window.snowboundTest;
    for(let i=0;i<60;i++)tick(step);
  });
  expect(await page.evaluate(()=>window.snowboundTest.game.wood)).toBe(2);
});

test('blocked old spawn is bypassed, Shayan reaches shelter and really delivers supplies',async ({page})=>{
  await start(page);
  await page.evaluate(()=>{
    const {game}=window.snowboundTest;
    game.campWon=true;game.lit=true;game.fireTime=144;
    game.starterRack.inventory.wood=8;
    game.structures.push({id:91,kind:'house',name:'Cabin A',x:35,y:-76},
      {id:92,kind:'tower',x:-35,y:-120},
      {id:93,kind:'solar',x:-83,y:25,charge:100},
      {id:94,kind:'foodStore',x:75,y:41,inventory:{food:5}});
  });
  // This was exactly where the old fixed radio offset landed.
  expect(await page.evaluate(()=>window.snowboundTest.walkable(35,-76))).toBe(false);
  await projectedClick(page,-35,-120,70);
  await page.getByRole('button',{name:'Broadcast',exact:true}).click();
  const arrival=await page.evaluate(()=>{
    const {game,tick,step,walkable}=window.snowboundTest;
    let valid=true;
    for(let i=0;i<450;i++){
      tick(step);
      if(game.survivors[0]){
        const n=game.survivors[0];
        valid&&=walkable(n.x,n.y);
      }
    }
    const n=game.survivors[0];
    return {name:n?.name,valid,phase:n?.phase,spot:n&&{x:n.x,y:n.y}};
  });
  expect(arrival).toMatchObject({name:'Shayan',valid:true,phase:'At shelter'});
  await projectedClick(page,arrival.spot.x,arrival.spot.y,24);
  await page.getByLabel('Shayan Assignment').selectOption('stock');
  const firstDelivery=await page.evaluate(()=>{
    const {game,tick,step}=window.snowboundTest;
    for(let i=0;i<1100&&!game.watchStarted;i++)tick(step);
    return {delivered:game.survivors[0].deliveredWood,stored:game.starterRack.inventory.wood,started:game.watchStarted};
  });
  expect(firstDelivery.delivered).toBeGreaterThanOrEqual(2);
  expect(firstDelivery.stored).toBeGreaterThanOrEqual(10);
  expect(firstDelivery.started).toBe(true);
  await expect(page.locator('#chapterNumber')).toContainText('First Watch');
  await page.evaluate(()=>{
    const {game,tick,step}=window.snowboundTest;
    for(let i=0;i<1250&&!game.watchComplete;i++)tick(step);
  });
  await expect(page.locator('#missionTitle')).toContainText('Keep the valley alive');
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  await page.reload();
  await page.getByRole('button',{name:'Continue',exact:true}).click();
  expect(await page.evaluate(()=>window.snowboundTest.game.watchComplete)).toBe(true);
});

test('High has baked forest artwork and Lite switches without requests',async ({page,context})=>{
  await context.setOffline(true);
  await page.addInitScript(()=>{
    const original=CanvasRenderingContext2D.prototype.drawImage;
    (window as any).woodlandDraws=0;
    CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
      if(image instanceof HTMLImageElement && image.src.startsWith('data:image/webp')){
        (window as any).woodlandDraws++;
      }
      return original.apply(this,[image,...args] as Parameters<typeof original>);
    };
  });
  await start(page);
  await expect.poll(()=>page.evaluate(()=>(window as any).woodlandDraws)).toBeGreaterThan(0);
  await page.keyboard.press('h');
  await expect(page.locator('#quality')).toHaveText('Lite');
  const count=await page.evaluate(()=>(window as any).woodlandDraws);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  expect(await page.evaluate(()=>(window as any).woodlandDraws)).toBe(count);
});
