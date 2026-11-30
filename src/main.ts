import './style.css';
import { playTone, resumeAudio } from './audio/engine';
import { startLoop, step } from './core/loop';
import { bindControls, clearInput, readMovement, repeatContextAction, resetPresentation } from './input/controls';
import { syncCamera, updateCamera, view, worldPoint, worldScreen } from './render/camera';
import { paintGlow, render, resize } from './render/scene';
import { readSave, restoreSave, writeSave } from './sim/save';
import { game } from './sim/state';
import { target, update } from './sim/update';
import { canPlace, findRoute, reset, thawRadius, walkable } from './sim/world';
import { $, buildCatalog, hud, modal } from './ui/hud';

import { bindMinimap, drawMinimap } from './ui/minimap';

const autosaveSeconds = 5;
let lastSaveAt = 0;
let sessionStarted = false;

function browserStorage() {
  try { return window.localStorage; } catch { return undefined; }
}
function begin() {
  sessionStarted = true;
  resumeAudio();
  $('cover').hidden = true;
  game.active = true;
}
function resetSession() {
  reset();
  resetPresentation();
  lastSaveAt = 0;
}
function processGameEvents() {
  for (const event of game.events.splice(0)) {
    if (event.type === 'sound') playTone(event.freq,event.tone);
    else if (event.type === 'camp-ready') {
      clearInput();
      modal('Camp Ready','The fire is burning and six logs are stacked. Keep building to raise cabins and call survivors with the radio.','Play again',true);
    } else {
      clearInput();
      const reason = event.type === 'frozen'
        ? 'The cold caught up with you. Return to the fire between wood runs.'
        : 'Night fell before camp was ready. Start with the birch and deadwood just south of camp.';
      modal('Lost the Light',reason,'Try again');
      $('continueSave').hidden = !readSave(browserStorage());
    }
  }
}

function tick(dt: number) {
  if (game.active) {
    repeatContextAction();
    update(dt, readMovement());
    updateCamera(dt);
    if (game.elapsed - lastSaveAt >= autosaveSeconds) {
      writeSave(browserStorage());
      lastSaveAt = game.elapsed;
    }
  }
  processGameEvents();
}

window.addEventListener('resize',resize);
document.addEventListener('visibilitychange',() => {
  if (!document.hidden) return;
  writeSave(browserStorage());
  clearInput();
  if (game.active) {
    game.active = false;
    modal('Paused','Your camp is waiting.','Resume');
  }
});
window.addEventListener('pagehide',() => {
  if (sessionStarted) writeSave(browserStorage());
});

$('start').addEventListener('click',() => {
  if (game.finished) resetSession();
  begin();
});
$('continue').addEventListener('click',() => {
  game.campWon=true;
  game.finished=false;
  clearInput();
  begin();
  writeSave(browserStorage());
});
$('continueSave').addEventListener('click',() => {
  const saved = readSave(browserStorage());
  if (!saved) { $('continueSave').hidden = true; return; }
  resetSession();
  try { restoreSave(saved); } catch {
    resetSession();
    $('story').textContent='This saved camp could not be restored. You can start a new camp.';
    return;
  }
  lastSaveAt = game.elapsed;
  begin();
});

view.glow = paintGlow();
resize();
resetSession();

hud();
buildCatalog();bindControls();bindMinimap();
$('continueSave').hidden = !readSave(browserStorage());

if (location.hash === '#snowbound-test') {
  Object.assign(window, {snowboundTest: {game, view, step, tick, walkable, findRoute, worldScreen, canPlace, thawRadius}});
}

startLoop(tick,now => {
  syncCamera();
  if (view.cursorEvent && view.buildMode) view.pointer = worldPoint(view.cursorEvent);
  view.aim = target();
  render(now / 1000);
  if (now >= view.nextHud) {
    hud();drawMinimap();
    view.nextHud = now + 90;
  }
});
