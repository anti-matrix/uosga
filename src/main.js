// ================= BOOT + MAIN LOOP =================
import './style.css';
import { renderer, scene, camera } from './engine.js';
import { renderFrame, applyGfx, setTone, setGrade } from './post.js';
import { TRACKS } from './tracks.js';
import { THEMES } from './themes.js';
import { track, buildTrack } from './track.js';
import { buildScenery, rebuildScenery, updateScenery } from './scenery.js';
import { buildFeatures, updateFeatures, resetFeatures } from './obstacles.js';
import { game, events } from './game.js';
import { createRacers, resetRacers, updateRacer, tickItemRoll, kartCollisions, respawn, rankRacers, defaultSetup, onlineSetup } from './racer.js';
import { aiInput } from './ai.js';
import { useItem, resetItems, buildItems, updateBoxesAndPads, updateMissiles, updateMines, updateBalls, updateGuards, updateWaves, updateSlow, timeScale, balls } from './items.js';
import { updateParts, clearParts } from './particles.js';
import { clearSkids } from './effects.js';
import { pollInput, pressed, applySlot, setAiming } from './input.js';
import { touch, tilting, goFull } from './touch.js';
import { $ } from './utils.js';
import { updateRumble } from './rumble.js';
import { initMenu, menuOpen, menuScreen, openMenu, updateMenu, refreshMenu, refreshScreen, closeMenu } from './menu.js';
import { blip, updateAudio, toggleMute, fanfare, podiumJingle, loseJingle, warpSound, landSound, bumpSound, slipSound, fallSound, jumpSound } from './audio.js';
import { showMsg, updateMsg, updateHUD, buildMinimap, ordinal, fmtTime, toast } from './hud.js';
import { initCamera, updateCamera, setCameraMode } from './camera.js';
import { recordResult } from './progress.js';
import { startConfetti, stopConfetti } from './results.js';
import { settings } from './settings.js';
import { MODE_NAME } from './config.js';
import { initNet } from './net/lobby.js';

createRacers();

let result = null, resultsTimer = 0, refreshT = 0;

// title screen background: the camera orbits each track in turn; the last one (Star Circuit,
// the best looking) stays on longer. A short fade to black hides the moment the next one is built.
const titleSecs = i => (i === TRACKS.length - 1 ? 45 : 20);
let titleBg = false, titleT = 0;
const fade = document.createElement('div');
fade.id = 'fade'; document.body.appendChild(fade);
function updateTitleBg(dt) {
  if (!titleBg || game.state !== 'menu' || fade.classList.contains('on')) return;
  if ((titleT += dt) < titleSecs(track.index)) return;
  fade.classList.add('on');
  setTimeout(() => {
    if (titleBg && game.state === 'menu') startTrack((track.index + 1) % TRACKS.length, true);
    requestAnimationFrame(() => requestAnimationFrame(() => fade.classList.remove('on')));
  }, 650);
}

// build a track and put everyone on the grid. title = show it behind the title screen.
// online = { seed, laps, lvl, grid, humans, localKart, hostSide } from the host's start message
function startTrack(i, title = false, online = null) {
  const def = TRACKS[i], theme = THEMES[def.theme];
  resetItems(); clearParts(); clearSkids(); stopConfetti();
  titleBg = title; titleT = 0;
  if (!title) fade.classList.remove('on');
  $('help').classList.remove('show');
  if (online) onlineSetup(online); else defaultSetup();
  game.aiMode = online ? online.lvl : null; game.bandRef = null;
  buildTrack(def, theme, i);
  if (online) track.laps = online.laps;
  buildScenery(theme, def);
  buildFeatures(def, online ? online.seed : i * 7919 + 1); resetFeatures();
  buildItems(def);
  buildMinimap();
  resetRacers();
  Object.assign(game, { state: title ? 'menu' : 'countdown', raceTime: 0, countdown: 3.6, lastCount: 4, shake: 0, paused: false });
  result = null; resultsTimer = 0;
  for (const l of track.startLights) { l.material.color.set(0x330000); l.material.emissive.set(0x000000); }
  initCamera(); setCameraMode(title ? 'title' : 'chase');
  document.body.classList.toggle('in-menu', title);
  if (online) showMsg(`<small class="trk">${def.name} · Online</small>GET READY`, 3);
  else if (!title) showMsg(`<small class="trk">${def.name} · ${MODE_NAME[settings.mode]}</small>3`, 1); else showMsg('', 0);
  if (!title) touchStart();
}
// phones: full screen, and once per visit a word on how to drive
let taught = false;
function touchStart() {
  goFull(true);
  if (!touch.on || taught) return;
  taught = true;
  toast(`${innerHeight > innerWidth ? 'Best with the phone sideways. ' : ''}${tilting() ? 'Tilt to steer' : 'Steer with < >'} · GAS + BRAKE together in a bend: drift · tap the item slot to use it`, 6);
}
events.on('notilt', () => toast('No access to the tilt sensor: steer with < >', 4));
const modeLabel = () => (game.net ? 'Online' : MODE_NAME[settings.mode]);
const restartRace = () => startTrack(track.index);

initMenu({
  restart: restartRace,
  startTrack: i => startTrack(i),
  results: () => result,
  toTitle: () => startTrack(0, true),
  graphics: () => { applyGfx(); rebuildScenery(); },
});
// online menus (src/net); only used once the player picks Online
initNet({ toTitle: () => startTrack(0, true), startTrack, results: () => result });

// ---------- finishing ----------
function standings() {
  return [...game.racers].sort((a, b) => a.rank - b.rank)
    .map(r => ({ name: r.name, color: r.color, isPlayer: r.isPlayer, finished: r.finished, time: r.finishTime }));
}
events.on('finish', (r, place) => {
  if (r !== game.player) { if (result) result.standings = standings(); return; }
  const best = r.lapTimes.length ? Math.min(...r.lapTimes) : 0;
  // online races don't count for records or unlocks
  const rec = game.net ? {} : recordResult(track.index, place, r.finishTime, best, settings.mode === 'arcade');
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
  if (pressed('mute')) { toggleMute(); refreshScreen('settings'); }
  if (menuOpen()) { updateMenu(); return; }
  if (game.state === 'menu') return;
  if (pressed('help')) $('help').classList.toggle('show');
  if (game.net) {                 // online: no pausing and no restart; the overlay keeps the race running
    if (pressed('pause')) openMenu(player.finished && result ? 'netresults' : 'netpause', false);
    else if (pressed('reset') && !player.finished) respawn(player);
    return;
  }
  if (player.finished && pressed('start')) { restartRace(); return; }
  if (pressed('pause')) openMenu(player.finished && result ? 'results' : 'main', !player.finished);
  else if (pressed('reset') && !player.finished) respawn(player);
}

function simulate(dt, t) {
  const { racers, player } = game, net = game.net;
  if (net) net.preStep(dt);     // online: countdown and race clock from the shared clock, remote karts from the network
  if (game.state === 'countdown') {
    if (!net) game.countdown -= dt;
    const c = Math.ceil(game.countdown - 0.6);
    if (c < game.lastCount && c > 0) {
      game.lastCount = c; showMsg(`<small class="trk">${track.def.name} · ${modeLabel()}</small>${c}`, 1); blip(440, 0.15);
      const l = track.startLights[3 - c]; if (l) { l.material.color.set(0xff2020); l.material.emissive.set(0xff0000); }
    }
    if (game.countdown <= 0.6) {
      game.state = 'race'; showMsg('GO!', 0.9); blip(880, 0.3);
      for (const l of track.startLights) { l.material.color.set(0x20ff40); l.material.emissive.set(0x00ff30); }
    }
  } else if (!net && racers.some(r => !r.finished)) game.raceTime += dt;

  rankRacers();
  // the time clock: everyone but its owner runs slower (the race clock itself is unaffected)
  setAiming(balls.some(b => b.owner === player));
  if (player.finished) { aiInput(player, dt * timeScale(player)); player.input.use = false; } else applySlot(0, player.input);
  if (net && menuOpen()) Object.assign(player.input, { throttle: 0, steer: 0, drift: false, use: false, aim: 0 });   // overlay open online
  for (const r of racers) if (!r.isPlayer && !r.remote) aiInput(r, dt * timeScale(r));

  for (const r of racers) {
    if (r.remote) continue;          // online: simulated on its own computer
    const rdt = dt * timeScale(r);
    tickItemRoll(r, rdt);
    updateRacer(r, rdt);
  }
  // item use requested through the input object (the AI calls useItem directly)
  for (const r of racers) if (r.input.use && !r.remote) { r.input.use = false; useItem(r); }

  kartCollisions();
  updateFeatures(dt, net ? net.featureTime() : undefined);
  updateBoxesAndPads(dt, t);
  if (!net || net.host) {         // projectiles and mines: the host simulates them, clients draw them
    updateMissiles(dt);
    updateMines(dt);
    updateBalls(dt);
    updateGuards();
  }
  updateSlow(dt);
  updateWaves(dt);
  updateParts(dt);
  updateMsg(dt);
  if (resultsTimer > 0) { resultsTimer -= dt; if (resultsTimer <= 0) { openMenu(net ? 'netresults' : 'results', false); if (result.place === 1) startConfetti(); } }
  if ((refreshT -= dt) <= 0 && result) {
    refreshT = 0.5; result.standings = standings();
    if (menuScreen() === 'results') refreshMenu(); else if (menuScreen() === 'netresults') refreshScreen('netresults');
  }
  if (net) net.postStep(dt);
}

let last = performance.now();
// one tick. visible = false: the tab is hidden during an online race, so no rendering, and the
// longer gap since the last tick is simulated in steps of at most 50 ms
function step(now, visible) {
  const full = Math.min(visible ? 0.05 : 0.25, Math.max(0, (now - last) / 1000)); last = now;
  const n = Math.max(1, Math.ceil(full / 0.05 - 1e-6)), dt = full / n;
  pollInput(full);
  handleGlobalInput();
  for (let k = 0; k < n; k++) {
    if (!game.paused && game.state !== 'menu') simulate(dt, (now - (n - 1 - k) * dt * 1000) / 1000);
    else if (game.state === 'menu') updateFeatures(dt);
  }
  if (visible) draw(full, now);
}
function draw(dt, now) {
  updateScenery(dt, now / 1000);
  updateTitleBg(dt);
  if (!game.paused) updateCamera(dt);
  if (game.state !== 'menu') updateHUD();
  updateAudio();
  updateRumble(dt);
  renderFrame();
}
function loop(now) { requestAnimationFrame(loop); step(now, true); }
// ?showroom (dev only): a turntable for the karts instead of the game
if (import.meta.env.DEV && new URLSearchParams(location.search).has('showroom')) import('./showroom.js').then(m => m.startShowroom());
else { startTrack(0, true); openMenu('title', false); requestAnimationFrame(loop); }

// Browsers stop requestAnimationFrame in hidden tabs. During an online race the game must go on
// (the host runs the AI and the items for everyone), so a worker timer, which hidden tabs don't
// throttle, keeps ticking at 10 Hz whenever frames stop coming. Single-player simply pauses as before.
try {
  const worker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 100);'], { type: 'text/javascript' })));
  // also when frames stall without the tab being hidden (a covered window gets throttled too)
  worker.onmessage = () => { const now = performance.now(); if (game.net && (document.hidden || now - last > 150)) step(now, false); };
} catch (e) { /* no workers: hidden tabs pause */ }

// dev-only hook for automated checks in the browser console
if (import.meta.env.DEV) window.__uosga = { game, track, TRACKS, settings, startTrack, simulate, closeMenu, openMenu, scene, camera, renderer, render: renderFrame, setTone, setGrade, frameInfo: () => renderer.info.render };
