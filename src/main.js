// ================= BOOT + MAIN LOOP =================
import './style.css';
import { renderer, scene, camera } from './engine.js';
import { TRACKS } from './tracks.js';
import { THEMES } from './themes.js';
import { track, buildTrack } from './track.js';
import { buildScenery, updateScenery } from './scenery.js';
import { buildFeatures, updateFeatures, resetFeatures } from './obstacles.js';
import { game, events } from './game.js';
import { createRacers, resetRacers, updateRacer, tickItemRoll, kartCollisions, respawn, rankRacers } from './racer.js';
import { aiInput } from './ai.js';
import { useItem, resetItems, buildItems, updateBoxesAndPads, updateMissiles, updateMines, updateBalls, updateSlow, timeScale } from './items.js';
import { updateParts, clearParts } from './particles.js';
import { clearSkids } from './effects.js';
import { pollInput, pressed, applySlot } from './input.js';
import { updateRumble } from './rumble.js';
import { initMenu, menuOpen, menuScreen, openMenu, updateMenu, refreshMenu, closeMenu } from './menu.js';
import { blip, updateAudio, toggleMute, fanfare, podiumJingle, loseJingle, warpSound, landSound, bumpSound, slipSound, fallSound, jumpSound } from './audio.js';
import { showMsg, updateMsg, updateHUD, buildMinimap, ordinal, fmtTime } from './hud.js';
import { initCamera, updateCamera, setCameraMode } from './camera.js';
import { recordResult } from './progress.js';
import { startConfetti, stopConfetti } from './results.js';
import { settings } from './settings.js';
import { MODE_NAME } from './config.js';
import { initNet } from './net/lobby.js';

createRacers();

let result = null, resultsTimer = 0, refreshT = 0;

// build a track and put everyone on the grid. title = show it behind the title screen
function startTrack(i, title = false) {
  const def = TRACKS[i], theme = THEMES[def.theme];
  resetItems(); clearParts(); clearSkids(); stopConfetti();
  buildTrack(def, theme, i);
  buildScenery(theme, def);
  buildFeatures(def); resetFeatures();
  buildItems(def);
  buildMinimap();
  resetRacers();
  Object.assign(game, { state: title ? 'menu' : 'countdown', raceTime: 0, countdown: 3.6, lastCount: 4, shake: 0, paused: false });
  result = null; resultsTimer = 0;
  for (const l of track.startLights) { l.material.color.set(0x330000); l.material.emissive.set(0x000000); }
  initCamera(); setCameraMode(title ? 'title' : 'chase');
  document.body.classList.toggle('in-menu', title);
  if (!title) showMsg(`<small class="trk">${def.name} · ${MODE_NAME[settings.mode]}</small>3`, 1); else showMsg('', 0);
}
const restartRace = () => startTrack(track.index);

initMenu({
  restart: restartRace,
  startTrack: i => startTrack(i),
  results: () => result,
});
// online menus (src/net); only used once the player picks Online
initNet({ toTitle: () => startTrack(0, true) });

// ---------- finishing ----------
function standings() {
  return [...game.racers].sort((a, b) => a.rank - b.rank)
    .map(r => ({ name: r.name, color: r.color, isPlayer: r.isPlayer, finished: r.finished, time: r.finishTime }));
}
events.on('finish', (r, place) => {
  if (r !== game.player) { if (result) result.standings = standings(); return; }
  const best = r.lapTimes.length ? Math.min(...r.lapTimes) : 0;
  const rec = recordResult(track.index, place, r.finishTime, best, settings.mode === 'arcade');
  result = { place, time: r.finishTime, bestLap: best, record: rec.newBest, lapRecord: rec.newBestLap, unlockedNext: rec.unlockedNext, standings: standings() };
  showMsg(`${place === 1 ? 'YOU WIN!' : 'FINISHED ' + ordinal(place) + '!'}<small>${fmtTime(r.finishTime)}</small>`, 2.2);
  if (place === 1) fanfare(); else if (place <= 3) podiumJingle(); else loseJingle();
  setCameraMode('orbit');
  resultsTimer = 2.2;
});

// ---------- sounds for game events ----------
const mine = f => (r, ...a) => { if (r === game.player) f(...a); };
events.on('warp', mine(warpSound));
events.on('land', mine(v => landSound(v)));
events.on('bump', mine(bumpSound));
events.on('slip', mine(slipSound));
events.on('fall', mine(fallSound));
events.on('jump', mine(jumpSound));
events.on('clock', r => { if (r === game.player) showMsg('TIME SLOW!', 1.2); else showMsg(`<small class="trk">${r.name} used the clock</small>SLOWED!`, 1.2); });

// pause / restart / reset / mute: device-independent actions from input.js
function handleGlobalInput() {
  const player = game.player;
  if (pressed('mute')) toggleMute();
  if (menuOpen()) { updateMenu(); return; }
  if (game.state === 'menu') return;
  if (player.finished && pressed('start')) { restartRace(); return; }
  if (pressed('pause')) openMenu(player.finished && result ? 'results' : 'main', !player.finished);
  else if (pressed('reset') && !player.finished) respawn(player);
}

function simulate(dt, t) {
  const { racers, player } = game;
  if (game.state === 'countdown') {
    game.countdown -= dt;
    const c = Math.ceil(game.countdown - 0.6);
    if (c < game.lastCount && c > 0) {
      game.lastCount = c; showMsg(`<small class="trk">${track.def.name} · ${MODE_NAME[settings.mode]}</small>${c}`, 1); blip(440, 0.15);
      const l = track.startLights[3 - c]; if (l) { l.material.color.set(0xff2020); l.material.emissive.set(0xff0000); }
    }
    if (game.countdown <= 0.6) {
      game.state = 'race'; showMsg('GO!', 0.9); blip(880, 0.3);
      for (const l of track.startLights) { l.material.color.set(0x20ff40); l.material.emissive.set(0x00ff30); }
    }
  } else if (racers.some(r => !r.finished)) game.raceTime += dt;

  rankRacers();
  // the time clock: everyone but its owner runs slower (the race clock itself is unaffected)
  if (player.finished) { aiInput(player, dt * timeScale(player)); player.input.use = false; } else applySlot(0, player.input);
  for (const r of racers) if (!r.isPlayer) aiInput(r, dt * timeScale(r));

  for (const r of racers) {
    const rdt = dt * timeScale(r);
    tickItemRoll(r, rdt);
    updateRacer(r, rdt);
  }
  // item use requested through the input object (the AI calls useItem directly)
  for (const r of racers) if (r.input.use) { r.input.use = false; useItem(r); }

  kartCollisions();
  updateFeatures(dt);
  updateBoxesAndPads(dt, t);
  updateMissiles(dt);
  updateMines(dt);
  updateBalls(dt);
  updateSlow(dt);
  updateParts(dt);
  updateMsg(dt);
  if (resultsTimer > 0) { resultsTimer -= dt; if (resultsTimer <= 0) { openMenu('results', false); if (result.place === 1) startConfetti(); } }
  if (menuScreen() === 'results' && (refreshT -= dt) <= 0) { refreshT = 0.5; result.standings = standings(); refreshMenu(); }
}

startTrack(0, true);
openMenu('title', false);

let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;

  pollInput(dt);
  handleGlobalInput();
  if (!game.paused && game.state !== 'menu') simulate(dt, now / 1000);
  else if (game.state === 'menu') updateFeatures(dt);
  updateScenery(dt, now / 1000);
  if (!game.paused) updateCamera(dt);
  if (game.state !== 'menu') updateHUD();
  updateAudio();
  updateRumble(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);

// dev-only hook for automated checks in the browser console
if (import.meta.env.DEV) window.__uosga = { game, track, TRACKS, settings, startTrack, simulate, closeMenu };
