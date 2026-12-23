// ================= RACERS =================
// Racer class shared by player and AI: arcade physics with elevation (jumps, landings, falling
// into gaps), drift, ice, wall collision, portals and lap counting.
import * as THREE from 'three';
import { N, ACC, BRAKE, DRAG, TURN, GRAVITY, AI_LEVELS, KARTS, PLAYER_KART, PLAYER_MAX } from './config.js';
import { settings } from './settings.js';
import { scene } from './engine.js';
import { angDiff, dirOf, rnd, clamp } from './utils.js';
import { S, track, nearestIdx, groundAt, samplesFor, latOf, wrap } from './track.js';
import { makeKart } from './kart.js';
import { animateDriver, makeAnim } from './driver.js';
import { spawn } from './particles.js';
import { addSkid } from './effects.js';
import { tryWarp } from './obstacles.js';
import { blip } from './audio.js';
import { showMsg } from './hud.js';
import { game, events } from './game.js';

const _v = new THREE.Vector3(), _v3 = new THREE.Vector3();
const CAST = import.meta.env.DEV && new URLSearchParams(location.search).get('cast');      // dev: ?cast=comet puts one character in every kart
const IDLE = { throttle: 0, steer: 0, drift: false, use: false, aim: 0 };

export class Racer {
  constructor(name, color, suit, isPlayer, baseMax, number, char) {
    Object.assign(this, {
      name, color, isPlayer, baseMax, number,
      remote: false,   // online: driven by another computer, drawn from network state (never simulated here)
      human: false,    // online: a person (local or remote) rather than an AI kart
      mesh: makeKart(color, suit, number, char), pos: new THREE.Vector3(),
      // written by input.js (player) or ai.js; game logic never knows which device is used
      input: { throttle: 0, steer: 0, drift: false, use: false, aim: 0 }   // aim: steers a rolling bomb
    });
    this.mesh.rotation.order = 'YXZ';
    this.reset();
    scene.add(this.mesh);
  }
  // race state back to the values of a fresh racer (position is set by placeOnGrid)
  reset() {
    Object.assign(this, {
      maxSpeed: this.baseMax, heading: 0, moveH: 0, speed: 0,
      idx: 0, lap: 0, half: true, item: null, pending: null, rolling: 0, itemTimer: 0,
      boost: 0, spin: 0, drift: 0, driftCharge: 0, y: 0, wy: 0, vy: 0, air: false, pitch: 0,
      scrape: 0, lat: 0, turn: 0, bumpCd: 0, skidT: 0,
      finished: false, finishTime: 0, rank: 0, aiTimer: 0, aiLat: 0, hitCd: 0, aiShortcut: false,
      lapStart: 0, lapTimes: [], shield: 0, nitro: 0, guard: 0, orbs: 0, lastItem: null, charges: 0, shove: 0,
    });
    Object.assign(this.input, IDLE);
    const ud = this.mesh.userData; ud.body.rotation.set(0, 0, 0); if (ud.anim) Object.assign(ud.anim, makeAnim());
  }
  get progress() { return this.lap * N + this.idx; }
}

// creates the eight racers and stores them in game.racers / game.player.
// The order is the starting grid: the player starts 6th.
export function createRacers() {
  game.racers = KARTS.map((k, i) => {
    const me = i === PLAYER_KART, r = new Racer(me ? 'You' : k.name, k.color, k.suit, me, me ? PLAYER_MAX : k.max, k.number, CAST || k.char);
    r.kart = i;
    return r;
  });
  game.player = game.racers[PLAYER_KART];
  allRacers.push(...game.racers);
}
export const allRacers = [];          // every kart, in KARTS order (game.racers may be a subset online)

// single-player: all eight karts, the default grid, you in the orange kart
export function defaultSetup() {
  game.racers = [...allRacers];
  game.player = allRacers[PLAYER_KART];
  allRacers.forEach((r, i) => Object.assign(r, { isPlayer: i === PLAYER_KART, remote: false, human: i === PLAYER_KART, name: i === PLAYER_KART ? 'You' : KARTS[i].name, baseMax: i === PLAYER_KART ? PLAYER_MAX : KARTS[i].max }));
  for (const r of allRacers) r.mesh.visible = true;
}
// online: grid = kart indices in grid order, humans = [{ kart, name }], localKart = this computer's kart.
// hostSide: AI karts are simulated here (on clients every other kart is remote).
export function onlineSetup({ grid, humans, localKart, hostSide }) {
  const hum = new Map(humans.map(h => [h.kart, h.name]));
  game.racers = grid.map(k => allRacers[k]);
  game.player = allRacers[localKart];
  for (const r of allRacers) r.mesh.visible = grid.includes(r.kart);
  for (const r of game.racers) {
    const human = hum.has(r.kart), mine = r === game.player;
    Object.assign(r, { isPlayer: mine, human, remote: hostSide ? human && !mine : !mine, name: human ? hum.get(r.kart) : KARTS[r.kart].name, baseMax: human ? PLAYER_MAX : KARTS[r.kart].max });
  }
}

// race order: finished karts by time, then by progress. Sets r.rank (0 = leading), used by item odds.
export function rankRacers() {
  const sorted = [...game.racers].sort((a, b) =>
    (a.finished && b.finished) ? a.finishTime - b.finishTime : a.finished ? -1 : b.finished ? 1 : b.progress - a.progress);
  sorted.forEach((r, i) => r.rank = i);
}

// two karts per row, rows 12 m apart, staggered sideways
function placeOnGrid() {
  const rows = game.racers.map((r, k) => [samplesFor(14 + Math.floor(k / 2) * 12 + (k % 2) * 3), k % 2 ? -0.45 : 0.45]);
  rows.forEach(([back, latF], k) => {
    const r = game.racers[k], i = wrap(-back), s = S[i], lat = latOf(latF);
    r.pos.copy(s.p).addScaledVector(s.side, lat); r.pos.y = 0;
    r.heading = r.moveH = s.h; r.idx = i; r.aiLat = lat; r.wy = s.p.y;
    r.mesh.position.set(r.pos.x, r.wy, r.pos.z); r.mesh.rotation.set(0, r.heading, 0);
  });
}

// back to the starting grid (restart or new track); AI gets the track's difficulty bonus
export function resetRacers() {
  for (const r of game.racers) { r.reset(); if (!r.isPlayer) r.maxSpeed = aiBase(r); }
  placeOnGrid();
}
// AI tuning for the current race: arcade mode follows the track's own difficulty, free races use AI_LEVELS
export function aiProfile() {
  const L = AI_LEVELS[game.aiMode || settings.mode];
  if (L) return L;
  const d = track.def;
  return { speed: d.aiSpeed || 0, bend: 0.35, wander: 1, band: [-4, 5], shortcut: d.aiShortcut || 0, items: [1, 3] };
}
export const aiBase = r => r.baseMax + aiProfile().speed;

function onLap(r) {
  const { player, racers } = game;
  if (r.lap >= 2) r.lapTimes.push(game.raceTime - r.lapStart);
  r.lapStart = game.raceTime;
  if (r.lap > track.laps && !r.finished) {
    r.finished = true; r.finishTime = game.raceTime;
    events.emit('finish', r, racers.filter(o => o.finished).length);
  } else if (r === player && r.lap > 1) {
    showMsg(r.lap === track.laps ? 'FINAL LAP!' : 'LAP ' + r.lap, 1.4); blip(r.lap === track.laps ? 880 : 660, 0.2);
    events.emit('lap', r);
  }
}

export function updateIdx(r) {
  const prev = r.idx, i = nearestIdx(r.pos, prev);
  if (prev > N * 0.85 && i < N * 0.15) { if (r.half) { r.lap++; r.half = false; onLap(r); } }
  else if (prev < N * 0.15 && i > N * 0.85) { r.lap--; r.half = true; }
  if (i > N * 0.4 && i < N * 0.6) r.half = true;
  r.idx = i;
}

// item roulette: after picking up a box the item is revealed after a short roll
export function tickItemRoll(r, dt) {
  if (r.rolling > 0) { r.rolling -= dt; if (r.rolling <= 0) { r.item = r.pending; const [a, b] = r.isPlayer ? [1, 3] : aiProfile().items; r.itemTimer = a + Math.random() * (b - a); if (r === game.player) blip(780, 0.1); } }
}

// first solid sample at or after i (skips gaps)
function solidFrom(i) { let k = i; while (track.gap[k] || track.hidden[k]) k = wrap(k + 1); return k; }

// fell into a gap / off the world: back on the road just after the hole, slowly
function fellOff(r) {
  const i = solidFrom(wrap(r.idx + samplesFor(6)));
  const k = wrap(i + samplesFor(6)), s = S[k];
  r.pos.copy(s.p).addScaledVector(s.side, clamp(r.lat, -track.W / 4, track.W / 4)); r.pos.y = 0;
  r.idx = k; r.heading = r.moveH = s.h; r.wy = s.p.y + 3; r.vy = 0; r.air = true;
  r.speed = 10; r.drift = 0; r.boost = 0; r.spin = 0;
  events.emit('fall', r);
}

export function updateRacer(r, dt) {
  const player = game.player;
  const live = game.state === 'race' && r.spin <= 0;
  const inp = live ? r.input : IDLE;
  const max = r.maxSpeed * (r.boost > 0 ? 1.45 : r.orbs > 0 ? 1.05 : 1);   // the guard adds a little speed, to go and hit someone
  const onIce = !!track.ice[r.idx] && !r.air;
  r.hitCd -= dt;

  if (r.spin > 0) { r.spin -= dt; r.speed *= Math.pow(0.12, dt); }
  else if (!r.air) {
    // throttle is analog (-1..1). Full throttle behaves exactly as before; partial throttle
    // accelerates more gently and coasts once the kart is above that fraction of top speed.
    const thr = inp.throttle, grip = onIce ? 0.55 : 1;
    if (thr > 0 && (thr >= 1 || r.speed < max * thr)) r.speed += ACC * thr * dt * (r.boost > 0 ? 1.8 : 1) * grip;
    else if (thr < 0) r.speed -= (r.speed > 0 ? BRAKE : ACC * 0.6) * -thr * dt * grip;
    else r.speed -= Math.sign(r.speed) * Math.min(Math.abs(r.speed), DRAG * dt * (onIce ? 0.4 : 1));
    r.speed -= GRAVITY * S[r.idx].slope * 0.3 * dt;      // uphill slows you down, downhill speeds you up
  }
  if (r.boost > 0) { r.boost -= dt; if (r.speed < max) r.speed += 40 * dt; }
  if (r.speed > max) r.speed = Math.max(max, r.speed - 30 * dt);
  r.speed = Math.max(r.speed, -12);

  // drift: hop in, charge while sliding, release for a turbo
  if (inp.drift && !r.drift && Math.abs(inp.steer) > 0.2 && r.speed > 18 && !r.air) {
    r.drift = Math.sign(inp.steer); r.driftCharge = 0; r.vy = 4.5; r.air = true;
  }
  if (r.drift && (!inp.drift || r.speed < 12 || r.spin > 0)) {
    if (r.spin <= 0) {
      if (r.driftCharge > 1.6) { r.boost = Math.max(r.boost, 1.3); if (r === player) blip(990, 0.15); events.emit('turbo', r, 2); }
      else if (r.driftCharge > 0.8) { r.boost = Math.max(r.boost, 0.7); if (r === player) blip(740, 0.12); events.emit('turbo', r, 1); }
    }
    r.drift = 0; r.driftCharge = 0;
  }
  const speedFactor = Math.min(1, Math.abs(r.speed) / 12);
  const turnGrip = (onIce ? 0.75 : 1) * (r.air && !r.drift ? 0.6 : 1);
  if (r.drift) { r.driftCharge += dt * (onIce ? 1.25 : 1); r.turn = r.drift * (1.0 + 0.6 * inp.steer * r.drift) * TURN * 0.85 * turnGrip; }
  else r.turn = inp.steer * TURN * speedFactor * (r.speed < 0 ? -1 : 1) * turnGrip;
  if (r.spin <= 0) r.heading += r.turn * dt;

  // direction of travel: follows the nose instantly on tarmac, lags behind on ice
  if (onIce) r.moveH += angDiff(r.heading, r.moveH) * Math.min(1, 1.6 * dt);
  else r.moveH = r.heading;

  const fwd = dirOf(r.moveH);
  r.pos.addScaledVector(fwd, r.speed * dt);
  if (r.drift) { const nose = dirOf(r.heading); r.pos.addScaledVector(_v.set(nose.z, 0, -nose.x), -r.drift * r.speed * 0.12 * dt); }

  if (r.shove) {                                       // pushed aside by a shockwave: slides across the road, fading fast
    r.pos.addScaledVector(S[r.idx].side, r.shove * dt); r.shove *= Math.pow(0.02, dt);
    if (Math.abs(r.shove) < 0.5) r.shove = 0;
  }

  updateIdx(r);
  tryWarp(r);

  // keep inside the walls
  const s = S[r.idx];
  const lat = _v.copy(r.pos).sub(s.p).dot(s.side), lim = track.W / 2 - 1.1;
  r.scrape = 0;
  if (Math.abs(lat) > lim) {
    r.pos.addScaledVector(s.side, -(lat - Math.sign(lat) * lim));
    r.speed *= Math.pow(0.35, dt); r.scrape = Math.sign(lat);
    if (r.speed > 0) { r.heading += angDiff(s.h, r.heading) * Math.min(1, 3 * dt); r.moveH = r.heading; }
  }
  r.lat = lat;

  // vertical: follow the road, take off where it falls away faster than gravity, land, fall into gaps
  const solid = !track.gap[r.idx] && !track.hidden[r.idx];
  const gy = solid ? groundAt(r.idx, r.pos.x, r.pos.z) : -Infinity;
  if (r.air) {
    r.vy -= GRAVITY * dt; r.wy += r.vy * dt;
    if (r.wy <= gy) {
      const impact = -r.vy; r.wy = gy; r.air = false; r.vy = 0;
      if (impact > 10) {
        events.emit('land', r, impact);
        for (let k = 0; k < 10; k++) spawn(r.pos.x + rnd(1.5), gy + 0.3, r.pos.z + rnd(1.5), rnd(4), 1 + Math.random() * 2, rnd(4), 0xcab89a, 0.4, 0.6, 2.5);
      }
    }
  } else {
    const pred = r.wy + r.vy * dt - 0.5 * GRAVITY * dt * dt;
    if (gy < pred - 0.05) { r.air = true; r.wy = pred; r.vy -= GRAVITY * dt; }
    else { r.vy = clamp((gy - r.wy) / Math.max(dt, 1e-3), -40, 40); r.wy = gy; }
  }
  if (!solid && r.wy < s.p.y - 10) fellOff(r);
  r.y = Number.isFinite(gy) ? Math.max(0, r.wy - gy) : 99;
  racerVisuals(r, dt, gy, inp.steer, inp.throttle);
}

// mesh, flames, shield, shadow, particles and skid marks from the racer's state. Also used for
// remote karts online (pitch then comes from the network instead of being smoothed here).
export function racerVisuals(r, dt, gy, steer, throttle) {
  const s = S[r.idx], onIce = !!track.ice[r.idx] && !r.air;
  const ud = r.mesh.userData, { body, wheels, fronts } = ud;
  if (!r.remote) {
    const pitchT = r.air ? Math.atan2(r.vy, Math.max(12, Math.abs(r.speed))) * 0.6 : Math.atan(S[r.idx].slope);
    r.pitch += (pitchT - r.pitch) * Math.min(1, (r.air ? 3 : 10) * dt);
  }
  r.mesh.position.set(r.pos.x, r.wy, r.pos.z);
  r.mesh.rotation.set(-r.pitch, r.heading, 0);
  if (r.spin > 0) body.rotation.y += 15 * dt;
  else { const cur = angDiff(body.rotation.y, 0); body.rotation.y = cur + ((r.drift ? r.drift * 0.45 : 0) - cur) * Math.min(1, 10 * dt); }
  body.rotation.z += ((r.drift ? -r.drift * 0.08 : -r.turn * 0.03) - body.rotation.z) * Math.min(1, 8 * dt);
  for (const { w, r: rad } of wheels) w.rotation.x += r.speed * dt / rad;
  for (const f of fronts) f.rotation.y = clamp(steer, -1, 1) * 0.45;
  ud.exhaust.emissiveIntensity += ((r.boost > 0 ? 1.6 : r.speed > 30 ? 0.25 : 0) - ud.exhaust.emissiveIntensity) * Math.min(1, 6 * dt);
  ud.hot.visible = ud.exhaust.emissiveIntensity > 0.02;
  ud.wheel.rotation.z += (-clamp(steer, -1, 1) * 0.9 - ud.wheel.rotation.z) * Math.min(1, 14 * dt);
  if (ud.anim) animateDriver(r, ud, dt, steer);
  if (r.nitro > 0) r.nitro -= dt;
  for (const fl of ud.flames) {
    fl.visible = r.boost > 0;
    if (fl.visible) { fl.scale.set(0.8 + Math.random() * 0.4, (0.8 + Math.random() * 0.6) * (r.nitro > 0 ? 1.5 : 1), 1); fl.material = r.nitro > 0 ? fl.userData.nitro : fl.userData.fire; }
  }
  if (r.shield > 0) r.shield -= dt;
  ud.shield.visible = r.shield > 0 && (r.shield > 2 || Math.sin(r.shield * 20) > 0);   // blinks before it runs out
  if (ud.shield.visible) { const k = 1 + Math.sin(performance.now() / 120) * 0.04; ud.shield.scale.set(k, k, k); ud.shield.rotation.y += dt; }
  if (r.guard > 0 && (r.guard -= dt) <= 0) r.orbs = 0;
  ud.guard.visible = r.orbs > 0;
  if (r.orbs > 0) {                                  // orbs whirl round the kart, evenly spread; blink before they run out
    const on = r.guard > 2 || Math.sin(r.guard * 20) > 0;
    ud.guard.rotation.y += 11 * dt;
    ud.guard.children.forEach((o, k) => {
      o.visible = on && k < r.orbs;
      const a = k / r.orbs * Math.PI * 2; o.position.set(Math.sin(a) * 2.9, Math.sin(ud.guard.rotation.y * 0.7 + k * 2) * 0.35, Math.cos(a) * 2.9);
      o.rotation.x += 9 * dt;
      if (o.visible && Math.random() < 0.6) { const w = a + ud.guard.rotation.y + r.heading; spawn(r.pos.x + Math.sin(w) * 2.9, r.wy + 1 + o.position.y, r.pos.z + Math.cos(w) * 2.9, 0, 0.3, 0, Math.random() < 0.5 ? 0x3dffb0 : 0xeaffd0, 0.3, 0.28, 0); }
    });
  }
  ud.blob.visible = Number.isFinite(gy);
  if (ud.blob.visible) { ud.blob.position.y = gy - r.wy + 0.05; const k = clamp(1 - r.y / 8, 0.2, 1); ud.blob.scale.set(k, 1, k); ud.blob.material.opacity = k; }

  // particles and skid marks
  const nose = dirOf(r.heading), sideV = _v3.set(nose.z, 0, -nose.x);
  if (r.boost > 0) for (const sx of [0.36, -0.36]) {
    const bx = r.pos.x - nose.x * 2.3 + sideV.x * sx, bz = r.pos.z - nose.z * 2.3 + sideV.z * sx;
    spawn(bx, r.wy + 0.7, bz, -nose.x * 6 + rnd(1), rnd(1), -nose.z * 6 + rnd(1), r.nitro > 0 ? (Math.random() < 0.5 ? 0x6fc8ff : 0xffffff) : (Math.random() < 0.5 ? 0xff7a00 : 0xffd23f), 0.3, 0.22, 1.5);
  }
  if (r.drift && Math.random() < 0.8) {
    const col = r.driftCharge > 1.6 ? 0xff4fd8 : r.driftCharge > 0.8 ? 0xffa500 : 0x9ad7ff;
    for (const sx of [1.2, -1.2]) spawn(r.pos.x - nose.x * 1.2 + sideV.x * sx, r.wy + 0.2, r.pos.z - nose.z * 1.2 + sideV.z * sx, rnd(3), 2 + Math.random() * 2, rnd(3), col, 0.12, 0.3, 0, 12);
  }
  r.skidT -= dt;
  if (!r.air && r.skidT <= 0 && Math.abs(r.speed) > 10 && (r.drift || (throttle < -0.5 && r.speed > 20) || (onIce && Math.abs(angDiff(r.heading, r.moveH)) > 0.15))) {
    r.skidT = 0.03;
    for (const sx of [1.2, -1.2]) addSkid(r.pos.x - nose.x * 1.1 + sideV.x * sx, r.wy + 0.04, r.pos.z - nose.z * 1.1 + sideV.z * sx, r.moveH);
  }
  if (r.scrape && Math.abs(r.speed) > 8) {
    const sx = r.scrape * 1.1;
    spawn(r.pos.x + s.side.x * sx, r.wy + 0.5, r.pos.z + s.side.z * sx, rnd(4), 3, rnd(4), 0xffe066, 0.1, 0.3, 0, 15);
  }
}

// ================= COLLISIONS BETWEEN KARTS =================
export function kartCollisions() {
  const racers = game.racers;
  for (let a = 0; a < racers.length; a++) for (let b = a + 1; b < racers.length; b++) {
    const A = racers[a], B = racers[b];
    if ((A.remote && B.remote) || Math.abs(A.wy - B.wy) > 2.5) continue;
    const dx = A.pos.x - B.pos.x, dz = A.pos.z - B.pos.z, d = Math.hypot(dx, dz);
    if (d < 2.6 && d > 0.001) {
      const push = (2.6 - d) / (A.remote || B.remote ? 1 : 2), nx = dx / d, nz = dz / d;
      if (!A.remote) { A.pos.x += nx * push; A.pos.z += nz * push; A.speed *= 0.98; }
      if (!B.remote) { B.pos.x -= nx * push; B.pos.z -= nz * push; B.speed *= 0.98; }
    }
  }
}

// put a racer back on the track centre line, facing forward (skips gaps)
export function respawn(r) {
  const i = solidFrom(r.idx), s = S[i];
  r.pos.copy(s.p); r.pos.y = 0; r.idx = i; r.heading = r.moveH = s.h;
  r.speed = 0; r.drift = 0; r.spin = 0; r.wy = s.p.y; r.vy = 0; r.air = false;
}
