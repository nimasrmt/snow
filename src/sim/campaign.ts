import { campGoal, fire } from '../data/balance';
import { game, type Point } from './state';
import { storesFor, totalStock } from './storage';

const guardSeconds=40;
const woodForWatch=6;
const foodForWatch=4;

interface Objective {
  chapter: string;
  title: string;
  detail: string;
  marker?: Point;
}
const chapterOne='01 · The Last Ember';
const chapterTwo='02 · A Voice in the Snow';
const chapterThree='03 · The First Watch';

export function objective(): Objective {
  if(game.watchComplete)return {chapter:'The outpost survived',title:'Keep the valley alive',
    detail:'Use the next daylight to expand, fortify, or reach more people.'};
  if(game.watchStarted)return {chapter:chapterThree,title:'Keep the furnace burning',
    detail:game.fireTime>0?'Hold on for '+Math.ceil(guardSeconds-game.watchProgress)+' more seconds.':
      'The flame went out. Relight it to continue the watch.',marker:fire};
  if(!game.campWon){
    if(!game.fireTime&&!game.tinder)return {chapter:chapterOne,title:'Find birch bark',
      detail:'Look for pale trunks. Walk close and press E.',marker:game.trees.find(t=>t.type==='birch'&&!t.hits)};
    if(!game.fireTime&&!game.wood)return {chapter:chapterOne,title:'Pick up a fallen log',
      detail:'Press E beside a log. The bark will start the flame.',marker:game.items[0]};
    if(!game.fireTime)return {chapter:chapterOne,title:'Light the furnace',
      detail:'Bring bark and a log to the fire ring. Press E.',marker:fire};
    const stocked=totalStock('wood');
    return {chapter:chapterOne,title:'Stock the camp · '+stocked+'/'+campGoal,
      detail:game.wood?'Carry logs to the rack and press E.':'Press E three times by deadwood to split it into logs.',
      marker:game.wood?game.starterRack:game.items[0]??game.trees.find(t=>t.type==='snag'&&!t.felled)};
  }
  const shayan=game.survivors[0];
  if(!shayan){
    if(!storesFor('iron').length)return {chapter:chapterTwo,title:'Build materials storage',
      detail:'Open Build and place a materials shed inside the thawed ground.'};
    const house=game.structures.find(s=>s.kind==='house');
    if(!house)return {chapter:chapterTwo,title:'Prepare a place to sleep',
      detail:'Build a cabin. A voice on the emergency band is asking for shelter.'};
    const tower=game.structures.find(s=>s.kind==='tower');
    const panel=game.structures.find(s=>s.kind==='solar');
    const ironNeeded=(tower?0:5)+(panel?0:2), solarNeeded=panel?0:1;
    if(totalStock('iron')<ironNeeded||totalStock('cells')<solarNeeded){
      return {chapter:chapterTwo,title:'Salvage the old convoy',
        detail:'The radio and solar panel need scrap iron and a solar cell. Press E at a wreck.',
        marker:game.wrecks.find(w=>w.cells>0)||game.wrecks.find(w=>w.iron>0)};
    }
    if(!tower)return {chapter:chapterTwo,title:'Raise the radio tower',
      detail:'Place it inside the heated circle, with room for a solar panel.'};
    if(!panel)return {chapter:chapterTwo,title:'Build a solar panel',
      detail:'Build within 190 units of the radio to power its signal.',marker:tower};
    if(game.arrivals.length)return {chapter:chapterTwo,title:'A survivor is on the way',
      detail:'Keep the way to the cabin clear and the furnace burning.',marker:house};
    return {chapter:chapterTwo,title:'Call the survivor',
      detail:'Select the tower and click Broadcast. The battery needs 25% charge.',marker:tower};
  }
  if((shayan.deliveredWood||0)<2)return {chapter:chapterThree,title:'Let Shayan take a shift',
    detail:'Select Shayan and assign Gather wood → storage. Deliveries '+(shayan.deliveredWood||0)+'/2.',marker:shayan};
  if(!storesFor('food').length)return {chapter:chapterThree,title:'Build food storage',
    detail:'Keep the rations close to camp before the snow closes in.'};
  if(totalStock('food')<foodForWatch)return {chapter:chapterThree,title:'Put away rations · '+totalStock('food')+'/'+foodForWatch,
    detail:'Pick from berry bushes or assign a survivor to forage.',marker:game.berries.find(b=>b.ready<=game.elapsed)};
  return {chapter:chapterThree,title:'Fill the reserve · '+totalStock('wood')+'/'+woodForWatch,
    detail:'Keep six logs in storage and the furnace burning before the cold front.',marker:game.starterRack};
}

export function updateCampaign(dt: number): string | undefined {
  if(!game.campWon||game.watchComplete)return;
  if(!game.watchStarted){
    if((game.survivors[0]?.deliveredWood||0)<2||totalStock('food')<foodForWatch||
      totalStock('wood')<woodForWatch||game.fireTime<=0)return;
    game.watchStarted=true;
    return 'Shayan: The wind is turning. I’ll help you keep this place lit.';
  }
  if(game.fireTime<=0)return;
  game.watchProgress=Math.min(guardSeconds,game.watchProgress+dt);
  if(game.watchProgress<guardSeconds)return;
  game.watchComplete=true;
  return 'First Watch complete. The outpost has survived the cold front.';
}
