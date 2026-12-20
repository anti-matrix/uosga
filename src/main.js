// ================= BOOT + MAIN LOOP =================
import './style.css';
import { renderer, scene, camera } from './engine.js';
import './track.js';
import './scenery.js';
import { game } from './game.js';
import { createRacers, resetRacers, updateRacer, tickItemRoll, kartCollisions, respawn } from './racer.js';
import { aiInput } from './ai.js';
import { useItem, resetItems, updateBoxesAndPads, updateMissiles, updateMines } from './items.js';
import { updateParts, clearParts } from './particles.js';
import { pollInput, pressed, applySlot } from './input.js';
import { updateRumble } from './rumble.js';
import { initMenu, menuOpen, openMenu, updateMenu } from './menu.js';
import { blip, updateAudio, toggleMute } from './audio.js';
import { showMsg, updateMsg, updateHUD } from './hud.js';
import { initCamera, updateCamera } from './camera.js';

createRacers();
initCamera();

// restart in place (a page reload would make the browser hide the gamepad until a button is pressed again)
function restartRace() {
  resetRacers(); resetItems(); clearParts();
  Object.assign(game, { state: 'countdown', raceTime: 0, countdown: 3.6, lastCount: 4, shake: 0, paused: false });
  initCamera();
  showMsg('3', 1);
}
initMenu({ restart: restartRace });

// pause / restart / reset / mute: device-independent actions from input.js
function handleGlobalInput() {
  const player = game.player;
  if (pressed('mute')) toggleMute();
  if (menuOpen()) { updateMenu(); return; }
  if (player.finished && pressed('start')) restartRace();
  else if (pressed('pause')) openMenu();
  else if (pressed('reset')) respawn(player);
}

function simulate(dt, t) {
  const { racers, player } = game;
  if (game.state === 'countdown') {
    game.countdown -= dt;
    const c = Math.ceil(game.countdown - 0.6);
    if (c < game.lastCount && c > 0) { game.lastCount = c; showMsg(String(c), 1); blip(440, 0.15); }
    if (game.countdown <= 0.6) { game.state = 'race'; showMsg('GO!', 0.9); blip(880, 0.3); }
  } else if (racers.some(r => !r.finished)) game.raceTime += dt;

  if (player.finished) { aiInput(player, dt); player.input.use = false; } else applySlot(0, player.input);
  for (const r of racers) if (!r.isPlayer) aiInput(r, dt);

  for (const r of racers) {
    tickItemRoll(r, dt);
    updateRacer(r, dt);
  }
  // item use requested through the input object (the AI calls useItem directly)
  for (const r of racers) if (r.input.use) { r.input.use = false; useItem(r); }

  kartCollisions();
  updateBoxesAndPads(dt, t);
  updateMissiles(dt);
  updateMines(dt);
  updateParts(dt);
  updateCamera(dt);
  updateMsg(dt);
}

showMsg('3', 1);
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;

  pollInput();
  handleGlobalInput();
  if (!game.paused) simulate(dt, now / 1000);
  updateHUD();
  updateAudio();
  updateRumble(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);
