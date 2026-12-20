// ================= ITEMS =================
// Item boxes, boost pads and the items: missile (follows the track, then homes in on the kart ahead),
// nitro tank, mine, cannonball (straight ahead, bounces off walls), time clock (everyone else runs
// slow), shield (blocks the next hit) and seeker (flies to the race leader). Odds depend on position.
// Online (game.net set) the host decides pickups, item use, projectiles and hits; it is told through
// game.net.* calls here. Clients only draw the projectiles the host reports (see src/net/race.js).
import * as THREE from 'three';
import { N } from './config.js';
import { scene } from './engine.js';
import { angDiff, dirOf, clamp, rnd, canvasTex } from './utils.js';
import { S, track, placeOnTrack, nearestIdx, at, latOf, wrap, samplesFor } from './track.js';
import { spawn } from './particles.js';
import { blip, boom, whoosh, cannonSound, clockSound, shieldSound, shieldPop, seekerSound } from './audio.js';
import { game, events } from './game.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

export const SLOW_FACTOR = 0.5, SLOW_SECS = 4.5, SHIELD_SECS = 10;

const boxTex = canvasTex(128, 128, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#ff4fd8'); gr.addColorStop(1, '#4fc3ff');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
  g.fillStyle = '#fff'; g.font = 'bold 88px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', w / 2, h / 2 + 6);
});
const boxMat = new THREE.MeshStandardMaterial({ map: boxTex, transparent: true, opacity: 0.88, emissive: 0x331133 });
const boxGeo = new THREE.BoxGeometry(1.8, 1.8, 1.8);
export const itemBoxes = [];
const pads = [];

const padTex = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#ff6a00'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffe14d';
  for (let k = 0; k < 2; k++) {           // chevrons pointing toward canvas bottom = forward on the road
    const y = k * 64;
    g.beginPath(); g.moveTo(12, y + 10); g.lineTo(64, y + 46); g.lineTo(116, y + 10); g.lineTo(116, y + 28); g.lineTo(64, y + 62); g.lineTo(12, y + 28); g.closePath(); g.fill();
  }
});
padTex.repeat.set(1, 2);

// item box rows, boost pads and full-width boost strips for the current track (into track.group)
export function buildItems(def) {
  itemBoxes.length = 0; pads.length = 0;
  for (const spec of def.boxes || []) for (const f of [-0.66, -0.22, 0.22, 0.66]) {
    const i = at(spec), lat = latOf(f);
    if (track.gap[i] || track.hidden[i]) continue;
    const m = new THREE.Mesh(boxGeo, boxMat); placeOnTrack(m, i, lat, 1.6); m.castShadow = true; track.group.add(m);
    itemBoxes.push({ m, idx: i, lat, respawn: 0, baseY: m.position.y, spin: (itemBoxes.length * 1.7) % 6 });
  }
  const pad = (i, lat, width, len) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(width, len).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: padTex }));
    placeOnTrack(m, i, lat, 0.07);
    m.rotation.x = -Math.atan(S[i].slope); m.rotation.order = 'YXZ';
    track.group.add(m); pads.push({ m, idx: i, w: width / 2 + 0.3, l: len / 2 });
  };
  for (const [spec, f] of def.pads || []) pad(at(spec), latOf(f), 5, 8);
  for (const i of track.strips) pad(i, 0, track.W, 6);
}

// item odds by race position: leaders get defensive items, the back of the pack gets catch-up items
//                missile nitro mine cannon clock shield seeker
const ODDS = {
  front: [0.22, 0.08, 0.28, 0.17, 0.00, 0.25, 0.00],
  mid:   [0.25, 0.20, 0.13, 0.20, 0.07, 0.15, 0.00],
  back:  [0.18, 0.28, 0.04, 0.12, 0.15, 0.05, 0.18],
};
const KINDS = ['missile', 'nitro', 'mine', 'cannon', 'clock', 'shield', 'seeker'];
function pickItem(r) {
  const n = game.racers.length, f = r.rank / Math.max(1, n - 1);
  const w = f < 0.25 ? ODDS.front : f < 0.6 ? ODDS.mid : ODDS.back;
  let x = Math.random() * w.reduce((a, b) => a + b);
  for (let k = 0; k < w.length; k++) { x -= w[k]; if (x <= 0) return KINDS[k]; }
  return 'missile';
}
function nitro(r) { r.boost = Math.max(r.boost, 2.2); r.nitro = 2.2; r.speed += 10; if (r === game.player) whoosh(); events.emit('nitro', r); }
function shield(r) { r.shield = SHIELD_SECS; if (r === game.player) shieldSound(); events.emit('shield', r); }
export function startSlow(owner, t = SLOW_SECS) { game.slow = { owner, t }; clockSound(); events.emit('clock', owner); }
export function useItem(r) {
  if (!r.item || r.rolling > 0 || game.state !== 'race') return;
  const it = r.item, net = game.net; r.item = null;
  if (net && net.client) {                  // online client: ask the host; effects on our own kart start at once
    net.useReq(it);
    if (it === 'nitro') nitro(r); else if (it === 'shield') shield(r);
    return;
  }
  if (it === 'missile') fireMissile(r);
  else if (it === 'nitro') nitro(r);
  else if (it === 'mine') dropMine(r);
  else if (it === 'cannon') fireCannon(r);
  else if (it === 'clock') startSlow(r);
  else if (it === 'shield') shield(r);
  else if (it === 'seeker') fireSeeker(r);
  if (net) net.itemUsed(r, it);
}
// the clock: everyone but its owner runs at SLOW_FACTOR
export const timeScale = r => (game.slow && game.slow.t > 0 && game.slow.owner !== r ? SLOW_FACTOR : 1);
export function updateSlow(dt) {
  if (!game.slow) return;
  game.slow.t -= dt;
  if (game.slow.t <= 0) { game.slow = null; return; }
  for (const r of game.racers) if (r !== game.slow.owner && Math.random() < 0.35)   // blue "frozen time" sparkles
    spawn(r.pos.x + rnd(1.6), r.wy + 0.6 + Math.random() * 1.8, r.pos.z + rnd(1.6), rnd(0.4), 0.6, rnd(0.4), Math.random() < 0.5 ? 0x7fd8ff : 0xffffff, 0.14, 0.6, 0);
}

export function updateBoxesAndPads(dt, t) {
  const { racers, player } = game, net = game.net;
  for (let bi = 0; bi < itemBoxes.length; bi++) {
    const b = itemBoxes[bi];
    if (b.respawn > 0) { b.respawn -= dt; if (b.respawn <= 0) b.m.visible = true; continue; }
    b.m.rotation.x = t * 0.9 + b.spin; b.m.rotation.z = t * 0.7 + b.spin;
    b.m.position.y = b.baseY + Math.sin(t * 2 + b.spin) * 0.25;
    for (const r of racers) {
      if (r.remote) continue;                    // remote karts ask the host themselves
      if ((r.pos.x - b.m.position.x) ** 2 + (r.pos.z - b.m.position.z) ** 2 < 2.4 * 2.4) {
        hideBox(b, 2);
        if (net && net.client) net.pickBox(bi);   // the host decides whether we got it, and what
        else {
          if (!r.item && r.rolling <= 0) { r.rolling = r.isPlayer ? 1.1 : 0.6; r.pending = pickItem(r); }
          if (net) net.boxTaken(bi);
        }
        if (r === player) blip(520, 0.08);
        break;
      }
    }
  }
  padTex.offset.y += dt * 1.6;
  for (const p of pads) for (const r of racers) {
    if (r.remote) continue;
    const d = _v.copy(r.pos).sub(p.m.position); d.y = 0;
    const s = S[p.idx];
    if (!r.air && Math.abs(d.dot(s.t)) < p.l && Math.abs(d.dot(s.side)) < p.w) {
      if (r.boost < 0.9 && r === player) whoosh();
      r.boost = Math.max(r.boost, 1.0);
    }
  }
}

function hideBox(b, secs) {
  if (b.m.visible && secs > 0) for (let k = 0; k < 14; k++) spawn(b.m.position.x, b.m.position.y, b.m.position.z, rnd(6), rnd(6), rnd(6), Math.random() < 0.5 ? 0xff4fd8 : 0x4fc3ff, 0.25, 0.5);
  b.m.visible = secs <= 0; b.respawn = secs;
}
// online host: a remote kart asks for box bi. Returns null if the box is already taken, else
// { it } = the item it gets (null when it already holds one).
export function takeBox(bi, r) {
  const b = itemBoxes[bi];
  if (!b || b.respawn > 0) return null;
  hideBox(b, 2);
  let it = null;
  if (!r.item) { it = pickItem(r); r.item = it; }
  return { it };
}
// online client: box state from the host
export function setBox(bi, secs) { const b = itemBoxes[bi]; if (b) hideBox(b, secs); }
export const boxStates = () => itemBoxes.map((b, i) => [i, Math.max(0, b.respawn)]).filter(x => x[1] > 0);

// projectile ids (online: the host names every projectile so clients can follow it)
let nextId = 1;
const spawned = P => { P.id = nextId++; if (game.net) game.net.spawned(P); };
const ended = (P, size) => { if (game.net) game.net.ended(P, size); };

// meshes, shared with the online clients that only draw what the host simulates
export function makeProjMesh(kind) {
  if (kind === 'ball') { const m = new THREE.Mesh(ballGeo, ballMat); m.castShadow = true; return m; }
  if (kind === 'seeker') {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(skBody, skMat));
    const wing = new THREE.Mesh(skWing, skWingMat); wing.position.z = -0.2; g.add(wing);
    return g;
  }
  if (kind === 'mine') {
    const g = new THREE.Group(); const core = new THREE.Mesh(mineGeo, mineMat); core.castShadow = true; g.add(core);
    for (let k = 0; k < 6; k++) {
      const sp = new THREE.Mesh(spikeGeo, mineMat);
      const a = k / 6 * Math.PI * 2; sp.position.set(Math.cos(a) * 0.75, 0, Math.sin(a) * 0.75); sp.rotation.z = -Math.PI / 2; sp.rotation.y = -a; g.add(sp);
    }
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020 }));
    light.position.y = 0.7; g.add(light); g.userData.light = light;
    return g;
  }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(msBody, msWhite));
  const nose = new THREE.Mesh(msNose, msRed); nose.position.z = 1.05; g.add(nose);
  const f1 = new THREE.Mesh(msFin, msRed); f1.position.z = -0.6; g.add(f1);
  const f2 = f1.clone(); f2.rotation.z = Math.PI / 2; g.add(f2);
  return g;
}
// trail particles of a flying missile or seeker (host and clients)
export function trailFx(kind, pos, ang, dt, m) {
  if (kind === 'seeker') { m.children[0].rotation.x += dt * 6; spawn(pos.x, pos.y, pos.z, rnd(1), rnd(1), rnd(1), Math.random() < 0.5 ? 0xb06aff : 0xf3d6ff, 0.35, 0.5, 0); }
  else if (kind === 'missile') spawn(pos.x - Math.sin(ang) * 1, pos.y, pos.z - Math.cos(ang) * 1, rnd(0.5), 0.8, rnd(0.5), 0xbbbbbb, 0.3, 0.6, 2);
}

// missiles
export const missiles = [];
const msBody = new THREE.CylinderGeometry(0.22, 0.22, 1.5, 10).rotateX(Math.PI / 2);
const msNose = new THREE.ConeGeometry(0.22, 0.6, 10).rotateX(Math.PI / 2);
const msFin = new THREE.BoxGeometry(0.9, 0.06, 0.35);
const msWhite = new THREE.MeshStandardMaterial({ color: 0xf0f0f0 }), msRed = new THREE.MeshStandardMaterial({ color: 0xe8283a, emissive: 0x330000 });
export const MISSILE_RANGE = 0.6;   // looks for a target up to this fraction of a lap ahead
function fireMissile(r) {
  let target = null, best = Infinity;
  for (const o of game.racers) {
    if (o === r || o.finished) continue;
    const dp = o.progress - r.progress;
    if (dp > 0 && dp < N * MISSILE_RANGE && dp < best) { best = dp; target = o; }
  }
  const g = makeProjMesh('missile');
  scene.add(g);
  const fwd = dirOf(r.heading);
  const pos = r.pos.clone().addScaledVector(fwd, 3); pos.y = r.wy + 1;
  const M = { m: g, pos, ang: r.heading, speed: Math.max(85, r.speed + 40), target, owner: r, life: 9, idx: r.idx, kind: 'missile', lock: 70, hover: 1 };
  missiles.push(M); spawned(M);
  if (r === game.player) whoosh();
}
// projectiles go through warp portals too: same lateral offset and relative heading on the far side
function throughWarps(P) {
  for (const w of track.warps) if (wrap(P.idx - w.from) < samplesFor(24)) {
    const s0 = S[w.from], lat0 = (P.pos.x - s0.p.x) * s0.side.x + (P.pos.z - s0.p.z) * s0.side.z, s1 = S[wrap(w.to + 1)];
    P.ang = s1.h + angDiff(P.ang, s0.h); P.pos.set(s1.p.x + s1.side.x * lat0, P.pos.y, s1.p.z + s1.side.z * lat0); P.idx = wrap(w.to + 1);
    P.pos.y = s1.p.y + P.hover;
  }
}
// the race leader, for the seeker (null if the owner leads or nobody is left racing)
function leaderFor(r) {
  let lead = null;
  for (const o of game.racers) if (!o.finished && (!lead || o.progress > lead.progress)) lead = o;
  return lead === r ? null : lead;
}
const skBody = new THREE.IcosahedronGeometry(0.75, 1), skWing = new THREE.BoxGeometry(2.4, 0.08, 0.6);
const skMat = new THREE.MeshStandardMaterial({ color: 0xb06aff, emissive: 0x6a1fc0, emissiveIntensity: 0.9, roughness: 0.3 });
const skWingMat = new THREE.MeshStandardMaterial({ color: 0x4a1290, roughness: 0.5 });
function fireSeeker(r) {
  const target = leaderFor(r);
  if (!target) { fireMissile(r); return; }
  const g = makeProjMesh('seeker');
  scene.add(g);
  const pos = r.pos.clone().addScaledVector(dirOf(r.heading), 3); pos.y = r.wy + 3;
  const M = { m: g, pos, ang: r.heading, speed: Math.max(95, r.speed + 45), target, owner: r, life: 30, idx: r.idx, kind: 'seeker', lock: 35, hover: 3.5 };
  missiles.push(M); spawned(M);
  seekerSound();
}
export function updateMissiles(dt) {
  for (let i = missiles.length - 1; i >= 0; i--) {
    const M = missiles[i]; M.life -= dt;
    M.idx = nearestIdx(M.pos, M.idx, 10, 60);
    throughWarps(M);
    if (M.kind === 'seeker' && (!M.target || M.target.finished)) M.target = leaderFor(M.owner);
    let aim, close = false;
    const tg = M.target;
    if (tg && !tg.finished && tg.pos.distanceTo(_v2.set(M.pos.x, 0, M.pos.z)) < M.lock) { aim = tg.pos; close = true; }
    else aim = S[(M.idx + 12) % N].p;        // follow the track until close to the target
    const want = Math.atan2(aim.x - M.pos.x, aim.z - M.pos.z);
    M.ang += clamp(angDiff(want, M.ang), -5 * dt, 5 * dt);
    M.pos.x += Math.sin(M.ang) * M.speed * dt; M.pos.z += Math.cos(M.ang) * M.speed * dt;
    const hy = M.kind === 'seeker' && close ? tg.wy + 1 : S[M.idx].p.y + M.hover;   // seekers dive on the target
    M.pos.y += (hy - M.pos.y) * Math.min(1, (M.kind === 'seeker' ? 4 : 10) * dt);
    M.m.position.copy(M.pos); M.m.rotation.y = M.ang;
    trailFx(M.kind, M.pos, M.ang, dt, M.m);
    let hit = null;
    for (const o of game.racers) {
      if (o === M.owner) continue;
      if (M.kind === 'seeker' && o !== M.target) continue;     // flies over everyone else
      if ((o.pos.x - M.pos.x) ** 2 + (o.pos.z - M.pos.z) ** 2 < 2.3 * 2.3 && Math.abs(o.wy + 1 - M.pos.y) < 3) { hit = o; break; }
    }
    const s = S[M.idx], lat = _v.set(M.pos.x - s.p.x, 0, M.pos.z - s.p.z).dot(s.side);
    const off = M.kind !== 'seeker' && Math.abs(lat) > track.W / 2 + 1.4;
    if (hit || M.life <= 0 || off) {
      if (hit) hitRacer(hit);
      if (hit && M.kind === 'seeker') {                          // blast hits everyone close to the leader
        for (const o of game.racers) if (o !== hit && o !== M.owner && o.pos.distanceTo(hit.pos) < 8) hitRacer(o);
        explode(M.pos, 1.8); ended(M, 1.8);
      } else { explode(M.pos); ended(M, 1); }
      scene.remove(M.m); missiles.splice(i, 1);
    }
  }
}

// cannonballs: fired straight ahead, roll along the road, bounce off the walls twice
export const balls = [];
const ballGeo = new THREE.SphereGeometry(0.75, 16, 12), ballMat = new THREE.MeshStandardMaterial({ color: 0x1d1d22, metalness: 0.7, roughness: 0.35 });
function fireCannon(r) {
  const m = makeProjMesh('ball'); scene.add(m);
  const fwd = dirOf(r.heading), pos = r.pos.clone().addScaledVector(fwd, 3.2); pos.y = r.wy + 0.75;
  const B = { m, pos, ang: r.heading, speed: Math.max(95, r.speed + 50), owner: r, life: 3.5, age: 0, idx: r.idx, bounces: 2, hover: 0.75, kind: 'ball' };
  balls.push(B); spawned(B);
  for (let k = 0; k < 12; k++) spawn(pos.x, pos.y + 0.3, pos.z, fwd.x * 8 + rnd(3), 1 + Math.random() * 2, fwd.z * 8 + rnd(3), 0x888888, 0.6, 0.6, 2);
  cannonSound(r === game.player ? 1 : Math.max(0, 1 - r.pos.distanceTo(game.player.pos) / 80));
}
export function updateBalls(dt) {
  for (let i = balls.length - 1; i >= 0; i--) {
    const B = balls[i]; B.life -= dt; B.age += dt;
    B.pos.x += Math.sin(B.ang) * B.speed * dt; B.pos.z += Math.cos(B.ang) * B.speed * dt;
    B.idx = nearestIdx(B.pos, B.idx, 10, 60);
    throughWarps(B);
    const s = S[B.idx], lat = _v.set(B.pos.x - s.p.x, 0, B.pos.z - s.p.z).dot(s.side), lim = track.W / 2 - 0.6;
    let gone = B.life <= 0 || track.gap[B.idx];
    if (Math.abs(lat) > lim) {                         // wall: bounce back into the road
      if (B.bounces-- > 0) {
        B.ang = 2 * s.h - B.ang; B.speed *= 0.85;      // mirror the heading about the road direction
        const back = (Math.abs(lat) - lim) * Math.sign(lat);
        B.pos.x -= s.side.x * back * 2; B.pos.z -= s.side.z * back * 2;
        bumpFx(B.pos);
      } else gone = true;
    }
    B.pos.y = s.p.y + B.hover + Math.abs(Math.sin(B.age * 9)) * 0.25;
    B.m.position.copy(B.pos); B.m.rotation.x += B.speed * dt / 0.75;
    let hit = null;
    for (const o of game.racers) {
      if (o === B.owner && B.age < 0.6) continue;       // its own shooter is safe until it bounces back
      if ((o.pos.x - B.pos.x) ** 2 + (o.pos.z - B.pos.z) ** 2 < 2.2 * 2.2 && Math.abs(o.wy + 0.75 - B.pos.y) < 2.5) { hit = o; break; }
    }
    if (hit || gone) {
      if (hit) hitRacer(hit);
      explode(B.pos, hit ? 1 : 0.6); ended(B, hit ? 1 : 0.6); scene.remove(B.m); balls.splice(i, 1);
    }
  }
}
function bumpFx(p) { for (let k = 0; k < 10; k++) spawn(p.x, p.y, p.z, rnd(6), 2 + Math.random() * 3, rnd(6), 0xffe066, 0.12, 0.35, 0, 12); }

// mines
export const mines = [];
const mineGeo = new THREE.SphereGeometry(0.7, 12, 8), mineMat = new THREE.MeshStandardMaterial({ color: 0x222226, metalness: 0.5, roughness: 0.4 });
const spikeGeo = new THREE.ConeGeometry(0.12, 0.4, 6);
function dropMine(r) {
  const g = makeProjMesh('mine'), light = g.userData.light;
  const pos = r.pos.clone().addScaledVector(dirOf(r.heading), -3.2);
  const mi = nearestIdx(pos, r.idx, 15, 5);
  if (track.gap[mi]) return;                         // dropped over a hole: it just falls away
  g.position.set(pos.x, S[mi].p.y + 0.6, pos.z); scene.add(g);
  const mn = { g, light, arm: 0.5, t: 0, kind: 'mine', pos: g.position, ang: 0, owner: r };
  mines.push(mn); spawned(mn);
  if (mines.length > 20) { const old = mines.shift(); scene.remove(old.g); ended(old, 0); }
}
export function updateMines(dt) {
  for (let i = mines.length - 1; i >= 0; i--) {
    const m = mines[i]; m.arm -= dt; m.t += dt;
    m.light.visible = Math.sin(m.t * 10) > 0;
    if (m.arm > 0) continue;
    for (const r of game.racers) {
      if ((r.pos.x - m.g.position.x) ** 2 + (r.pos.z - m.g.position.z) ** 2 < 1.9 * 1.9 && Math.abs(r.wy + 0.6 - m.g.position.y) < 2) {
        hitRacer(r); explode(m.g.position); ended(m, 1); scene.remove(m.g); mines.splice(i, 1); break;
      }
    }
  }
}

export function hitRacer(r) {
  if (r.spin > 0 || r.hitCd > 0) return;
  const pop = r.shield > 0;
  if (r.remote) {                       // online host: the victim's own computer spins its kart out
    if (pop) r.shield = 0;
    r.hitCd = pop ? 0.5 : 2;
    hitFx(r, pop);
    if (game.net) game.net.hit(r, pop);
    return;
  }
  applyHit(r, pop);
  if (game.net && game.net.host) game.net.hit(r, pop);
}
// shield burst (pop) for a kart we only draw
export function hitFx(r, pop) {
  if (!pop) return;
  for (let k = 0; k < 30; k++) spawn(r.pos.x, r.wy + 1, r.pos.z, rnd(9), rnd(9), rnd(9), Math.random() < 0.5 ? 0x8fe8ff : 0xffffff, 0.2, 0.5, 0);
  if (r === game.player || r.pos.distanceTo(game.player.pos) < 40) shieldPop();
}
// the hit itself on a kart simulated here: the shield takes it, or the kart spins out
export function applyHit(r, pop) {
  if (pop) {
    r.shield = 0; r.hitCd = 0.5;
    hitFx(r, true);
    events.emit('shieldpop', r);
    return;
  }
  r.spin = 1.3; r.hitCd = 2; r.speed *= 0.25; r.vy = 7; r.air = true; r.drift = 0; r.boost = 0;
  if (r === game.player) game.shake = 0.6;
  events.emit('hit', r);
}
export function explode(p, size = 1) {
  const y = (p.y || 0) + 0.5;
  spawn(p.x, y, p.z, 0, 0, 0, 0xfff2a8, 1.6 * size, 0.3, 3);
  for (let k = 0; k < 26 * size; k++) spawn(p.x, y, p.z, rnd(10), 3 + Math.random() * 8, rnd(10), [0xff4d00, 0xffa500, 0xffe066][k % 3], 0.35, 0.6, 1, 14);
  for (let k = 0; k < 10; k++) spawn(p.x + rnd(1), y, p.z + rnd(1), rnd(2), 2 + Math.random() * 2, rnd(2), 0x555555, 0.8, 1.1, 2.5);
  const player = game.player;
  const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
  if (d < 60) { game.shake = Math.max(game.shake, 0.5 * (1 - d / 60)); boom(1 - d / 60); }
}

// remove missiles, cannonballs and mines, end the clock, show every item box again (race restart)
export function resetItems() {
  for (const M of missiles) scene.remove(M.m);
  missiles.length = 0;
  for (const m of mines) scene.remove(m.g);
  mines.length = 0;
  for (const B of balls) scene.remove(B.m);
  balls.length = 0;
  game.slow = null;
  for (const b of itemBoxes) { b.respawn = 0; b.m.visible = true; }
}
