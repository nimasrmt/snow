import { bedsPerCabin, buildSpecs, buildingLabels, campGoal, jobs, packLimit, sunset } from "../data/balance";
import { paintBuildIcon } from "../render/scene";
import { thawRadius } from "../sim/world";
import { view } from "../render/camera";
import { isStorage, storageStatus, totalCapacity, totalStock } from "../sim/storage";
import { game, type Survivor } from "../sim/state";
import { assignJob, buildCost, cabins, daylight, nextFurnaceLevel, occupants, poweredBy } from "../sim/update";

export function $<T extends HTMLElement = any>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error('Missing game element: ' + id);
  return element as T;
}

export const hudValues: Record<string, string | number> = {};

export function describe(o){
  if(view.buildMode)return 'Click to place '+buildSpecs[view.buildMode].label.toLowerCase()+' · Esc cancels';
  if(!o)return game.lit?'':'Find birch bark and a fallen branch';
  switch(o.kind){
    case 'fire':return game.fireTime>0?'R · Add a log (+24s and a bigger flame)':game.tinder&&game.wood?'E · Light the campfire':'Fire needs birch bark and one log';
    case 'rack':return 'E · Store logs / T · Take a log';
    case 'foodStore': case 'salvageStore':return storageStatus(o.thing);
    case 'wood':return game.wood<packLimit?'E · Pick up firewood':'Pack full · Stack or use your logs';
    case 'birch':return o.thing.hits?'Birch bark already collected':'E · Strip birch bark';
    case 'snag':return 'E · Chop deadwood ('+o.thing.hits+'/3)';
    case 'berry':return totalCapacity('food')?'E · Pick winter berries':'Build food storage to collect berries';
    case 'tower':return poweredBy(o.thing)?'Right-click tower to broadcast':'Radio needs a charged solar panel within 190 m';
    case 'solar':return 'Solar battery · '+Math.floor(o.thing.charge)+'%';
    case 'wreck':return totalCapacity('iron')?'Right-click wreck to salvage materials':'Build materials storage to gather scrap';
    case 'house':return 'Cabin · '+occupants(o.thing).length+'/'+bedsPerCabin+' beds occupied';
  }
}

export function buildingInfo(b){
  if(isStorage(b))return storageStatus(b);
  switch(b.kind){
    case 'fire':return game.fireTime>0?'Level '+(game.furnaceLevel+1)+' · Radius '+Math.round(thawRadius())+' · Fuel '+Math.ceil(game.fireTime):'Cold · Needs bark and a log';
    case 'gate':return b.open?'Open · Units can pass':'Closed · Blocks movement';
    case 'house':return occupants(b).length+'/'+bedsPerCabin+' beds occupied';
    case 'tower':return !poweredBy(b)?'No power · Needs a nearby charged solar panel':
      game.elapsed<game.nextBroadcast?'Next broadcast in '+Math.ceil(game.nextBroadcast-game.elapsed)+'s':'Ready to broadcast';
    case 'solar':return 'Battery · '+Math.floor(b.charge)+'% · '+(daylight()?'Charging':'Night');
    case 'wall':return 'Windbreak · Reduces cooling behind it';
    case 'tent':return 'First Camp shelter';
  }
}

export function renderCrew(){
  const panel=$('crew');
  const unit=view.inspectedUnit;
  panel.hidden=!unit||!$('buildOptions').hidden;
  if(panel.hidden){panel.replaceChildren();game.crewDirty=false;return;}
  const activeSelect=document.activeElement;
  if(activeSelect && panel.contains(activeSelect) && activeSelect.tagName==='SELECT' && panel.dataset.unit===unit.name)return;
  game.crewDirty=false;
  panel.dataset.unit=unit.name;
  panel.replaceChildren();
  const heading=document.createElement('b');heading.textContent=unit.name;panel.append(heading);
  const info=document.createElement('p');info.id='crewHealthValue';panel.append(info);
  const meter=document.createElement('div');meter.className='meter health-meter';meter.id='crewHealthMeter';
  const fill=document.createElement('i');meter.append(fill);panel.append(meter);
  if(unit===game.player){
    const detail=document.createElement('p');detail.id='crewPack';panel.append(detail);
    return;
  }
  const n=unit as Survivor;
  const row=document.createElement('div');row.className='crew-row';
  const phase=document.createElement('small');phase.textContent=n.phase;row.append(phase);
    const fields=[
      {label:'Housing',value:String(n.home.id),choices:cabins().map(c=>[String(c.id),c.name+' · '+occupants(c).length+'/'+bedsPerCabin,c!==n.home&&occupants(c).length>=bedsPerCabin]),
        apply:value=>{const house=cabins().find(c=>String(c.id)===value);if(house&&occupants(house).length<bedsPerCabin)n.home=house;}},
      {label:'Assignment',value:n.job,choices:Object.entries(jobs),apply:value=>assignJob(n,value)}
    ];
    for(const field of fields){
      const label=document.createElement('label');label.textContent=field.label;
      const select=document.createElement('select');select.setAttribute('aria-label',n.name+' '+field.label);
      for(const [value,caption,disabled] of field.choices){
        const option=document.createElement('option');option.value=String(value);option.textContent=String(caption);option.disabled=Boolean(disabled);select.append(option);
      }
      select.value=field.value;
      select.addEventListener('change',()=>{field.apply(select.value);game.crewDirty=true;});
      select.addEventListener('blur',()=>{game.crewDirty=true;});
      label.append(select);row.append(label);
    }
  panel.append(row);
}

export function modal(title,story,caption,canContinue=false){
  $('controlHelp').open=false;
  $('continue').hidden=!canContinue;
  $('continueSave').hidden=true;
  $('title').textContent=title;$('story').textContent=story;$('start').textContent=caption;
  $('cover').hidden=false;$('start').focus();
}

export function setHud(id,value){
  if(hudValues[id]===value)return;
  hudValues[id]=value;$(id).textContent=value;
}

export function hud(){
  const cycle=game.elapsed%420;
  const minute=cycle<sunset?930+Math.floor(cycle*150/sunset):Math.floor(1080+(cycle-sunset)*1290/(420-sunset))%1440;
  setHud('clock',String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0'));
  setHud('find',(game.tinder||game.lit?'✓':'○')+' Gather birch bark');
  setHud('light',(game.fireTime?'✓':'○')+' Keep the furnace lit');
  setHud('stock','Wood · '+totalStock('wood')+'/'+totalCapacity('wood')+' (camp goal: '+campGoal+')');
  setHud('temp','Health · '+Math.ceil(game.player.health)+' / 100');
  $('healthBar').style.width=Math.round(game.player.health)+'%';
  setHud('load','Pack · '+game.wood+'/'+packLimit+' logs');
  setHud('fuel',game.fireTime?'Furnace L'+(game.furnaceLevel+1)+' · '+Math.ceil(game.fireTime)+' fuel':'Furnace · Cold');
  const count=game.structures.filter(s=>s.kind==='wall').length;
  setHud('wallStatus','Log walls · '+count);
  setHud('settlement','Survivors · '+game.survivors.length+'/'+(cabins().length*bedsPerCabin)+' beds');
  setHud('foodStatus',totalCapacity('food')?'Food · '+totalStock('food')+'/'+totalCapacity('food'):'');
  setHud('salvageStatus',totalCapacity('iron')?'Iron · '+totalStock('iron')+'  |  Solar cells · '+totalStock('cells'):'');
  const panels=game.structures.filter(s=>s.kind==='solar');
  setHud('powerStatus',panels.length?'Solar battery · '+Math.floor(Math.max(...panels.map(p=>p.charge)))+'%':'');
  const buildingAction=view.selectedBuilding&&{tower:'Broadcast',rack:'Store logs',fire:game.fireTime?'Feed furnace':'Light furnace',
    gate:view.selectedBuilding.open?'Close gate':'Open gate'}[view.selectedBuilding.kind];
  const next=nextFurnaceLevel();
  $('upgradeFurnace').hidden=view.selectedBuilding?.kind!=='fire'||!next;
  if(next)setHud('upgradeFurnace','Upgrade · '+next.wood+' wood / '+next.iron+' iron');
  setHud('buildHint',thawRadius()?'Build within the thawed area · Radius '+Math.round(thawRadius()):
    'Light the furnace to open the construction area.');
  $('buildingAction').hidden=!buildingAction;
  $('buildingTake').hidden=view.selectedBuilding?.kind!=='rack';
  $('genericUse').hidden=Boolean(view.selectedBuilding);
  $('genericFeed').hidden=view.selectedBuilding?.kind==='fire';
  $('genericTake').hidden=view.selectedBuilding?.kind==='rack';
  if(buildingAction)setHud('buildingAction',buildingAction);
  setHud('selected',view.selectedBuilding?(view.selectedBuilding.name||buildingLabels[view.selectedBuilding.kind]):
    (view.selected.size>1?view.selected.size+' units selected':view.selected.size?'':'Select a unit or building'));
  if(game.crewDirty)renderCrew();
  if(view.inspectedUnit){
    const unit=view.inspectedUnit;
    const label=document.getElementById('crewHealthValue');
    if(label)label.textContent='Health · '+Math.ceil(unit.health)+' / 100';
    const fill=document.querySelector<HTMLElement>('#crewHealthMeter i');
    if(fill)fill.style.width=Math.round(unit.health)+'%';
    const pack=document.getElementById('crewPack');
    if(pack)pack.textContent='Pack · '+game.wood+' / '+packLimit+' logs';
  }
  setHud('prompt',view.selectedBuilding?buildingInfo(view.selectedBuilding):
    view.selected.has(game.player)||view.buildMode?describe(view.aim):'Right-click to move or assign work');
  setHud('toast',game.hintTime>0?game.hint:'');
}

export function buildCatalog(){
  const catalog=$('buildCatalog');
  for(const [kind,spec] of Object.entries(buildSpecs)){
    const button=document.createElement('button');
    button.type='button';button.dataset.build=kind;button.setAttribute('aria-pressed','false');
    const icon=paintBuildIcon(kind);
    icon.setAttribute('aria-hidden','true');
    const name=document.createElement('span');name.textContent=spec.label;
    const cost=document.createElement('small');cost.textContent=buildCost(spec);
    button.append(icon,name,cost);catalog.append(button);
  }
}
