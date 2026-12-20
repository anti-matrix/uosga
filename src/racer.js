// ================= RACERS =================
// Racer class shared by player and AI, arcade physics, drift, wall collision, lap counting.
import * as THREE from 'three';
import { W, N, LAPS, ACC, BRAKE, DRAG, TURN } from './config.js';
import { scene } from './engine.js';
import { angDiff, dirOf, rnd } from './utils.js';
import { S, nearestIdx } from './track.js';
import { makeKart } from './kart.js';
import { spawn } from './particles.js';
import { blip } from './audio.js';
import { showMsg, ordinal, fmtTime } from './hud.js';
import { game, events } from './game.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();

export class Racer {
  constructor(name, color, suit, isPlayer, baseMax) {
    Object.assign(this, {
      name, color, isPlayer, baseMax,
      mesh: makeKart(color, suit), pos: new THREE.Vector3(),
      // written by input.js (player) or ai.js; game logic never knows which device is used
      input: { throttle: 0, steer: 0, drift: false, use: false }
    });
    this.reset();
    scene.add(this.mesh);
  }
  // race state back to the values of a fresh racer (position is set by placeOnGrid)
  reset() {
    Object.assign(this, {
      maxSpeed: this.baseMax, heading: 0, speed: 0,
      idx: 0, lap: 0, half: true, item: null, pending: null, rolling: 0, itemTimer: 0,
      boost: 0, spin: 0, drift: 0, driftCharge: 0, y: 0, vy: 0, scrape: 0, lat: 0, turn: 0,
      finished: false, finishTime: 0, rank: 0, aiTimer: 0, aiLat: 0, hitCd: 0,
    });
    Object.assign(this.input, { throttle: 0, steer: 0, drift: false, use: false });
    const body = this.mesh.userData.body;
    body.rotation.set(0, 0, 0);
  }
  get progress() { return this.lap * N + this.idx; }
}

// creates the four racers on the grid and stores them in game.racers / game.player
export function createRacers() {
  const player = new Racer('You', 0xff7a00, 0x2255ff, true, 44);
  const racers = [
    new Racer('Red', 0xe8283a, 0x222222, false, 41),
    new Racer('Green', 0x2fbf4f, 0xffffff, false, 40),
    new Racer('Blue', 0x2f7bff, 0xffd400, false, 40.5),
    player
  ];
  game.player = player;
  game.racers = racers;
  placeOnGrid();
}

function placeOnGrid() {
  [[N - 12, 4.5], [N - 12, -4.5], [N - 24, 4.5], [N - 24, -4.5]].forEach(([i, lat], k) => {
    const r = game.racers[k], s = S[i];
    r.pos.copy(s.p).addScaledVector(s.side, lat); r.heading = s.h; r.idx = i; r.aiLat = lat;
    r.mesh.position.set(r.pos.x, 0, r.pos.z); r.mesh.rotation.y = r.heading;
  });
}

// back to the starting grid for a restart
export function resetRacers() {
  for (const r of game.racers) r.reset();
  placeOnGrid();
}

function onLap(r) {
  const { player, racers } = game;
  if (r.lap > LAPS && !r.finished) {
    r.finished = true; r.finishTime = game.raceTime;
    if (r === player) {
      const place = racers.filter(o => o.finished).length;
      showMsg(`FINISHED ${ordinal(place)}!<small>${fmtTime(game.raceTime)} · press Enter / Start to race again</small>`, 9999);
      blip(880, 0.4);
    }
  } else if (r === player && r.lap > 1) {
    showMsg(r.lap === LAPS ? 'FINAL LAP!' : 'LAP ' + r.lap, 1.4); blip(660, 0.2);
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
  if (r.rolling > 0) { r.rolling -= dt; if (r.rolling <= 0) { r.item = r.pending; r.itemTimer = 1 + Math.random() * 3; if (r === game.player) blip(780, 0.1); } }
}

export function updateRacer(r, dt) {
  const player = game.player;
  const live = game.state === 'race' && r.spin <= 0;
  const inp = live ? r.input : { throttle: 0, steer: 0, drift: false, use: false };
  const max = r.maxSpeed * (r.boost > 0 ? 1.45 : 1);
  r.hitCd -= dt;

  if (r.spin > 0) { r.spin -= dt; r.speed *= Math.pow(0.12, dt); }
  else {
    // throttle is analog (-1..1). Full throttle behaves exactly as before; partial throttle
    // accelerates more gently and coasts once the kart is above that fraction of top speed.
    const thr = inp.throttle;
    if (thr > 0 && (thr >= 1 || r.speed < max * thr)) r.speed += ACC * thr * dt * (r.boost > 0 ? 1.8 : 1);
    else if (thr < 0) r.speed -= (r.speed > 0 ? BRAKE : ACC * 0.6) * -thr * dt;
    else r.speed -= Math.sign(r.speed) * Math.min(Math.abs(r.speed), DRAG * dt);
  }
  if (r.boost > 0) { r.boost -= dt; if (r.speed < max) r.speed += 40 * dt; }
  if (r.speed > max) r.speed = Math.max(max, r.speed - 30 * dt);
  r.speed = Math.max(r.speed, -12);

  // drift: hop in, charge while sliding, release for a turbo
  if (inp.drift && !r.drift && Math.abs(inp.steer) > 0.2 && r.speed > 18 && r.y <= 0.01) {
    r.drift = Math.sign(inp.steer); r.driftCharge = 0; r.vy = 4.5;
  }
  if (r.drift && (!inp.drift || r.speed < 12 || r.spin > 0)) {
    if (r.spin <= 0) {
      if (r.driftCharge > 1.6) { r.boost = Math.max(r.boost, 1.3); if (r === player) blip(990, 0.15); events.emit('turbo', r, 2); }
      else if (r.driftCharge > 0.8) { r.boost = Math.max(r.boost, 0.7); if (r === player) blip(740, 0.12); events.emit('turbo', r, 1); }
    }
    r.drift = 0; r.driftCharge = 0;
  }
  const speedFactor = Math.min(1, Math.abs(r.speed) / 12);
  if (r.drift) { r.driftCharge += dt; r.turn = r.drift * (1.0 + 0.6 * inp.steer * r.drift) * TURN * 0.85; }
  else r.turn = inp.steer * TURN * speedFactor * (r.speed < 0 ? -1 : 1);
  if (r.spin <= 0) r.heading += r.turn * dt;

  // vertical hop / spin-out bounce
  r.vy -= 25 * dt; r.y += r.vy * dt; if (r.y < 0) { r.y = 0; r.vy = 0; }

  const fwd = dirOf(r.heading);
  r.pos.addScaledVector(fwd, r.speed * dt);
  if (r.drift) r.pos.addScaledVector(_v2.set(fwd.z, 0, -fwd.x), -r.drift * r.speed * 0.12 * dt);

  // keep inside the walls
  updateIdx(r);
  const s = S[r.idx];
  const lat = _v.copy(r.pos).sub(s.p).dot(s.side), lim = W / 2 - 1.1;
  r.scrape = 0;
  if (Math.abs(lat) > lim) {
    r.pos.addScaledVector(s.side, -(lat - Math.sign(lat) * lim));
    r.speed *= Math.pow(0.35, dt); r.scrape = Math.sign(lat);
    if (r.speed > 0) r.heading += angDiff(s.h, r.heading) * Math.min(1, 3 * dt);
  }
  r.lat = lat;

  // visuals
  const { body, wheels, fronts } = r.mesh.userData;
  r.mesh.position.set(r.pos.x, r.y, r.pos.z);
  r.mesh.rotation.y = r.heading;
  if (r.spin > 0) body.rotation.y += 15 * dt;
  else { const cur = angDiff(body.rotation.y, 0); body.rotation.y = cur + ((r.drift ? r.drift * 0.45 : 0) - cur) * Math.min(1, 10 * dt); }
  body.rotation.z += ((r.drift ? -r.drift * 0.08 : -r.turn * 0.03) - body.rotation.z) * Math.min(1, 8 * dt);
  for (const { w, r: rad } of wheels) w.rotation.x += r.speed * dt / rad;
  for (const f of fronts) f.rotation.y = inp.steer * 0.45;

  // particles
  const sideV = _v3.set(fwd.z, 0, -fwd.x);
  if (r.boost > 0) for (const sx of [0.45, -0.45]) {
    const bx = r.pos.x - fwd.x * 2 + sideV.x * sx, bz = r.pos.z - fwd.z * 2 + sideV.z * sx;
    spawn(bx, r.y + 0.65, bz, -fwd.x * 6 + rnd(1), rnd(1), -fwd.z * 6 + rnd(1), Math.random() < 0.5 ? 0xff7a00 : 0xffd23f, 0.3, 0.22, 1.5);
  }
  if (r.drift && Math.random() < 0.8) {
    const col = r.driftCharge > 1.6 ? 0xff4fd8 : r.driftCharge > 0.8 ? 0xffa500 : 0x9ad7ff;
    for (const sx of [1.2, -1.2]) spawn(r.pos.x - fwd.x * 1.2 + sideV.x * sx, 0.2, r.pos.z - fwd.z * 1.2 + sideV.z * sx, rnd(3), 2 + Math.random() * 2, rnd(3), col, 0.12, 0.3, 0, 12);
  }
  if (r.scrape && Math.abs(r.speed) > 8) {
    const sx = r.scrape * 1.1;
    spawn(r.pos.x + s.side.x * sx, 0.5, r.pos.z + s.side.z * sx, rnd(4), 3, rnd(4), 0xffe066, 0.1, 0.3, 0, 15);
  }
}

// ================= COLLISIONS BETWEEN KARTS =================
export function kartCollisions() {
  const racers = game.racers;
  for (let a = 0; a < racers.length; a++) for (let b = a + 1; b < racers.length; b++) {
    const A = racers[a], B = racers[b];
    const dx = A.pos.x - B.pos.x, dz = A.pos.z - B.pos.z, d = Math.hypot(dx, dz);
    if (d < 2.6 && d > 0.001) {
      const push = (2.6 - d) / 2, nx = dx / d, nz = dz / d;
      A.pos.x += nx * push; A.pos.z += nz * push; B.pos.x -= nx * push; B.pos.z -= nz * push;
      A.speed *= 0.98; B.speed *= 0.98;
    }
  }
}

// put a racer back on the track centre line, facing forward
export function respawn(r) {
  const s = S[r.idx];
  r.pos.copy(s.p); r.heading = s.h; r.speed = 0; r.drift = 0; r.spin = 0;
}
