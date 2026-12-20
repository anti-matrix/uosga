// ================= BOOT + MAIN LOOP =================
import './style.css';
import { renderer, scene, camera } from './engine.js';
import './track.js';
import './scenery.js';
import { game } from './game.js';
import { createRacers, updateRacer, tickItemRoll, kartCollisions } from './racer.js';
import { aiInput } from './ai.js';
import { useItem, updateBoxesAndPads, updateMissiles, updateMines } from './items.js';
import { updateParts } from './particles.js';
import { readPlayerInput, consumeUse } from './input.js';
import { blip, updateAudio } from './audio.js';
import { showMsg, updateMsg, updateHUD } from './hud.js';
import { initCamera, updateCamera } from './camera.js';

createRacers();
initCamera();

showMsg('3', 1);
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = now / 1000;
  const { racers, player } = game;

  if (game.state === 'countdown') {
    game.countdown -= dt;
    const c = Math.ceil(game.countdown - 0.6);
    if (c < game.lastCount && c > 0) { game.lastCount = c; showMsg(String(c), 1); blip(440, 0.15); }
    if (game.countdown <= 0.6) { game.state = 'race'; showMsg('GO!', 0.9); blip(880, 0.3); }
  } else if (racers.some(r => !r.finished)) game.raceTime += dt;

  if (player.finished) aiInput(player, dt); else readPlayerInput();
  for (const r of racers) if (!r.isPlayer) aiInput(r, dt);

  for (const r of racers) {
    tickItemRoll(r, dt);
    updateRacer(r, dt);
  }
  if (consumeUse()) useItem(player);

  kartCollisions();
  updateBoxesAndPads(dt, t);
  updateMissiles(dt);
  updateMines(dt);
  updateParts(dt);
  updateCamera(dt);
  updateHUD();
  updateAudio();

  updateMsg(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);
