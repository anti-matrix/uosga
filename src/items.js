// ================= ITEMS =================
// Item boxes, boost pads and the items: missile (follows the track, then homes in on the kart ahead;
// less accurate late in its flight), nitro tank, mine, bomb (rolls along the road, steered by its
// owner, blows up on contact or on demand), time clock (everyone else runs slow), shield (blocks the
// next hit), triple nitro (three short boosts), shockwave (shoves karts aside and destroys projectiles
// around its user), orbit guard (three orbs: each blocks a hit or crashes a kart it touches) and seeker
// (flies to the race leader). What a box gives is decided in odds.js.
// Online (game.net set) the host decides pickups, item use, projectiles and hits; it is told through
// game.net.* calls here. Clients only draw the projectiles the host reports (see src/net/race.js).
import * as THREE from 'three';
import { N } from './config.js';
import { scene } from './engine.js';
import { angDiff, dirOf, clamp, rnd, canvasTex } from './utils.js';
import { S, track, placeOnTrack, nearestIdx, at, latOf, wrap, samplesFor } from './track.js';
import { spawn } from './particles.js';
import { blip, boom, whoosh, cannonSound, clockSound, shieldSound, shieldPop, seekerSound, shockSound } from './audio.js';
import { game, events } from './game.js';
import { pickKind, missileAccuracy } from './odds.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

export const SLOW_FACTOR = 0.5, SLOW_SECS = 4.5, SHIELD_SECS = 10, GUARD_SECS = 8, GUARD_ORBS = 3;
export const TRIPLE = { charges: 3, secs: 1.1, max: 2.6 };                 // each boost; stacking them is capped at max
export const SHOCK = { radius: 15, shove: 24, slow: 0.7 };                // metres, sideways m/s at the start, speed kept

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

// the race situation around r, for the odds (distances in metres along the track)
function pickItem(r) {
  const c = { rank: 0, n: 1, toLeader: 0, ahead: Infinity, behind: Infinity, incoming: missiles.some(M => M.target === r), clockBusy: !!game.slow, seekerBusy: missiles.some(M => M.kind === 'seeker'), last: r.lastItem };
  for (const o of game.racers) {
    if (o === r) continue;
    const has = o.item || (o.rolling > 0 ? o.pending : null);
    if (has === 'clock') c.clockBusy = true; else if (has === 'seeker') c.seekerBusy = true;
    if (o.finished) continue;                  // only karts still racing count, also for the rank
    const d = (o.progress - r.progress) * track.spacing;
    c.n++;
    if (d > 0) { c.rank++; c.ahead = Math.min(c.ahead, d); c.toLeader = Math.max(c.toLeader, d); } else c.behind = Math.min(c.behind, -d);
  }
  return (r.lastItem = pickKind(c));
}
function nitro(r) { r.boost = Math.max(r.boost, 2.2); r.nitro = 2.2; r.speed += 10; if (r === game.player) whoosh(); events.emit('nitro', r); }
function tripleBoost(r) {
  r.charges = (r.charges || TRIPLE.charges) - 1;
  if (r.charges > 0) r.item = 'triple';                      // keeps it until the last one is spent
  r.boost = Math.min(TRIPLE.max, Math.max(0, r.boost) + TRIPLE.secs); r.nitro = r.boost; r.speed += 7;
  if (r === game.player) whoosh();
  events.emit('nitro', r);
}
function shield(r) { r.shield = SHIELD_SECS; if (r === game.player) shieldSound(); events.emit('shield', r); }
function guard(r) { r.guard = GUARD_SECS; r.orbs = GUARD_ORBS; if (r === game.player) { shieldSound(); whoosh(); } events.emit('shield', r); }
export function startSlow(owner, t = SLOW_SECS) { game.slow = { owner, t }; clockSound(); events.emit('clock', owner); }
export function useItem(r) {
  if (game.state === 'race' && balls.some(B => B.owner === r)) {   // its bomb is rolling: set it off
    if (game.net && game.net.client) game.net.boom(); else detonateBomb(r);
    return;
  }
  if (!r.item || r.rolling > 0 || game.state !== 'race') return;
  const it = r.item, net = game.net; r.item = null;
  if (net && net.client) {                  // online client: ask the host; effects on our own kart start at once
    net.useReq(it);
    if (it === 'nitro') nitro(r); else if (it === 'triple') tripleBoost(r); else if (it === 'shield') shield(r); else if (it === 'guard') guard(r);
    return;
  }
  if (it === 'missile') fireMissile(r);
  else if (it === 'nitro') nitro(r);
  else if (it === 'triple') tripleBoost(r);
  else if (it === 'shock') shockwave(r);
  else if (it === 'mine') dropMine(r);
  else if (it === 'bomb') fireBomb(r);
  else if (it === 'clock') startSlow(r);
  else if (it === 'shield') shield(r);
  else if (it === 'guard') guard(r);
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
  if (kind === 'bomb') {                      // striped so it is easy to see it roll
    const g = new THREE.Group(); g.rotation.order = 'YXZ';
    const core = new THREE.Mesh(ballGeo, ballMat); core.castShadow = true; g.add(core);
    for (const a of [0, Math.PI / 2]) { const band = new THREE.Mesh(bandGeo, bandMat); band.rotation.y = a; g.add(band); }
    return g;
  }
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
// (age in seconds: a missile sputters dark smoke once it is past half of its flight)
export function trailFx(kind, pos, ang, dt, m, age = 0) {
  if (kind === 'seeker') { m.children[0].rotation.x += dt * 6; spawn(pos.x, pos.y, pos.z, rnd(1), rnd(1), rnd(1), Math.random() < 0.5 ? 0xb06aff : 0xf3d6ff, 0.35, 0.5, 0); }
  else if (kind === 'missile' && age > MISSILE_LIFE / 2) {
    if (Math.random() < 0.6) spawn(pos.x - Math.sin(ang), pos.y, pos.z - Math.cos(ang), rnd(1.2), 1, rnd(1.2), Math.random() < 0.3 ? 0xff7a00 : 0x444444, 0.35, 0.7, 2);
  } else if (kind === 'bomb') { if (Math.random() < 0.5) spawn(pos.x, pos.y + 0.8, pos.z, rnd(1.5), 2, rnd(1.5), Math.random() < 0.5 ? 0xffd23f : 0xff7a00, 0.13, 0.35, 0); }
  else if (kind === 'missile') spawn(pos.x - Math.sin(ang) * 1, pos.y, pos.z - Math.cos(ang) * 1, rnd(0.5), 0.8, rnd(0.5), 0xbbbbbb, 0.3, 0.6, 2);
}

// missiles
export const missiles = [];
const msBody = new THREE.CylinderGeometry(0.22, 0.22, 1.5, 10).rotateX(Math.PI / 2);
const msNose = new THREE.ConeGeometry(0.22, 0.6, 10).rotateX(Math.PI / 2);
const msFin = new THREE.BoxGeometry(0.9, 0.06, 0.35);
const msWhite = new THREE.MeshStandardMaterial({ color: 0xf0f0f0 }), msRed = new THREE.MeshStandardMaterial({ color: 0xe8283a, emissive: 0x330000 });
export const MISSILE_RANGE = 0.6;   // looks for a target up to this fraction of a lap ahead
export const MISSILE_LIFE = 9;      // seconds of flight; from half of it on, it may miss (missileAccuracy in odds.js)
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
  const M = { m: g, pos, ang: r.heading, speed: Math.max(85, r.speed + 40), target, owner: r, life: MISSILE_LIFE, idx: r.idx, kind: 'missile', lock: 70, hover: 1 };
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
    const tg = M.target, dist = tg && !tg.finished ? tg.pos.distanceTo(_v2.set(M.pos.x, 0, M.pos.z)) : Infinity;
    if (dist < M.lock) {
      aim = tg.pos; close = true;
      if (M.kind === 'missile') {              // locking on: a tired missile may miss and fly past, on the roomier side
        if (M.miss === undefined) M.miss = Math.random() > missileAccuracy(1 - M.life / MISSILE_LIFE) ? tg : null;
        // keep to the road until close (a straight line would cut bends into the wall), then go for the kart
        const st = S[tg.idx], la = latAt(tg.idx, tg.pos), off = M.miss ? (la > 0 ? -5 : 5) : 0;
        if (dist > 28) { const c = S[wrap(M.idx + samplesFor(16))]; aim = _v2.copy(c.p).addScaledVector(c.side, la + off); }
        else if (M.miss) aim = _v2.copy(tg.pos).addScaledVector(st.side, off);
        if (M.miss && dist < 8) M.target = null;
      }
    } else aim = S[(M.idx + 12) % N].p;        // follow the track until close to the target
    const want = Math.atan2(aim.x - M.pos.x, aim.z - M.pos.z);
    M.ang += clamp(angDiff(want, M.ang), -5 * dt, 5 * dt);
    M.pos.x += Math.sin(M.ang) * M.speed * dt; M.pos.z += Math.cos(M.ang) * M.speed * dt;
    const hy = M.kind === 'seeker' && close ? tg.wy + 1 : S[M.idx].p.y + M.hover;   // seekers dive on the target
    M.pos.y += (hy - M.pos.y) * Math.min(1, (M.kind === 'seeker' ? 4 : 10) * dt);
    M.m.position.copy(M.pos); M.m.rotation.y = M.ang;
    trailFx(M.kind, M.pos, M.ang, dt, M.m, M.kind === 'missile' ? MISSILE_LIFE - M.life : 0);
    let hit = null;
    for (const o of game.racers) {
      if (o === M.owner || o === M.miss) continue;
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

// bombs: roll along the road by themselves; the owner steers them left and right across it
// (input.aim) and sets them off with the item button. They also blow up on contact and at the end.
export const balls = [];
export const BOMB = { life: 6, blast: 6, steer: 0.6, aiSteer: 0.35 };   // seconds, metres, max angle to the road (human / AI)
const ballGeo = new THREE.SphereGeometry(0.85, 16, 12), ballMat = new THREE.MeshStandardMaterial({ color: 0x1d1d22, metalness: 0.7, roughness: 0.35 });
const bandGeo = new THREE.TorusGeometry(0.85, 0.09, 6, 24), bandMat = new THREE.MeshBasicMaterial({ color: 0xff7a00 });
const latAt = (idx, pos) => (pos.x - S[idx].p.x) * S[idx].side.x + (pos.z - S[idx].p.z) * S[idx].side.z;
function fireBomb(r) {
  const m = makeProjMesh('bomb'); scene.add(m);
  const fwd = dirOf(r.heading), pos = r.pos.clone().addScaledVector(fwd, 3.2); pos.y = r.wy + 0.85;
  const B = { m, pos, ang: r.heading, speed: Math.max(62, r.speed + 22), owner: r, life: BOMB.life, age: 0, idx: r.idx, hover: 0.85, kind: 'bomb', aiErr: rnd(2.5) };
  balls.push(B); spawned(B);
  for (let k = 0; k < 12; k++) spawn(pos.x, pos.y + 0.3, pos.z, fwd.x * 8 + rnd(3), 1 + Math.random() * 2, fwd.z * 8 + rnd(3), 0x888888, 0.6, 0.6, 2);
  cannonSound(r === game.player ? 1 : Math.max(0, 1 - r.pos.distanceTo(game.player.pos) / 80));
}
// who steers it: people through their input (remote ones online too), AI karts towards the next kart ahead
function bombAim(B) {
  const r = B.owner;
  if (r.remote || (r === game.player && !r.finished)) return clamp(r.input.aim || 0, -1, 1) * BOMB.steer;
  let tg = null, best = 120 / track.spacing;
  for (const o of game.racers) if (o !== r && !o.finished) { const d = wrap(o.idx - B.idx); if (d < best) { best = d; tg = o; } }
  return tg ? clamp((latAt(tg.idx, tg.pos) + B.aiErr - latAt(B.idx, B.pos)) / 4, -1, 1) * BOMB.aiSteer : 0;
}
function blowUp(B) {
  for (const o of game.racers) if (o !== B.owner && Math.abs(o.wy + 0.85 - B.pos.y) < 4 && Math.hypot(o.pos.x - B.pos.x, o.pos.z - B.pos.z) < BOMB.blast) hitRacer(o);
  explode(B.pos, 1.5); ended(B, 1.5); scene.remove(B.m); balls.splice(balls.indexOf(B), 1);
}
export function detonateBomb(r) { const B = balls.find(b => b.owner === r && b.age > 0.25); if (B) blowUp(B); }
export function updateBalls(dt) {
  for (const B of [...balls]) {
    B.life -= dt; B.age += dt;
    const want = S[wrap(B.idx + samplesFor(6))].h + bombAim(B);       // the road's direction, plus the steering
    B.ang += clamp(angDiff(want, B.ang), -4 * dt, 4 * dt);
    B.pos.x += Math.sin(B.ang) * B.speed * dt; B.pos.z += Math.cos(B.ang) * B.speed * dt;
    B.idx = nearestIdx(B.pos, B.idx, 10, 60);
    throughWarps(B);
    const s = S[B.idx], lat = latAt(B.idx, B.pos), lim = track.W / 2 - 1;
    if (Math.abs(lat) > lim) {                         // rolls along the wall
      const back = (Math.abs(lat) - lim) * Math.sign(lat);
      B.pos.x -= s.side.x * back; B.pos.z -= s.side.z * back;
    }
    B.pos.y = s.p.y + B.hover;                         // flies straight over gaps
    B.m.position.copy(B.pos); B.m.rotation.y = B.ang; B.m.rotation.x += B.speed * dt / 0.85;
    trailFx('bomb', B.pos, B.ang, dt, B.m);
    const hit = game.racers.some(o => o !== B.owner && (o.pos.x - B.pos.x) ** 2 + (o.pos.z - B.pos.z) ** 2 < 2.4 * 2.4 && Math.abs(o.wy + 0.85 - B.pos.y) < 2.5);
    if (hit || B.life <= 0) blowUp(B);
  }
}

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

// ---- shockwave ----
// single-player and online host: who gets shoved and which way; also clears projectiles in range
function shockwave(r) {
  const near = P => Math.hypot(P.pos.x - r.pos.x, P.pos.z - r.pos.z) < SHOCK.radius && Math.abs(P.pos.y - r.wy) < 6;
  for (const [list, mesh] of [[missiles, 'm'], [balls, 'm'], [mines, 'g']]) for (const P of list.filter(near)) {
    if (P.owner === r && P.kind !== 'mine') continue;
    explode(P.pos, 0.7); ended(P, 0.7); scene.remove(P[mesh]); list.splice(list.indexOf(P), 1);
  }
  const shoved = [], mine = latAt(r.idx, r.pos);
  for (const o of game.racers) {
    if (o === r || o.finished || o.spin > 0 || o.hitCd > 0 || Math.abs(o.wy - r.wy) > 4 || Math.hypot(o.pos.x - r.pos.x, o.pos.z - r.pos.z) > SHOCK.radius) continue;
    if (o.orbs > 0 || o.shield > 0) { takeHit(o, true); continue; }                    // protected: costs a shield or an orb
    const la = latAt(o.idx, o.pos), d = la - mine, v = SHOCK.shove * (Math.abs(d) > 0.5 ? Math.sign(d) : la > 0 ? -1 : 1);   // away from r; straight ahead or behind: to the roomier side
    shoved.push([o.kart, v]);
    if (!o.remote) applyShove(o, v);
  }
  waveFx(r);
  if (game.net) game.net.wave(r, shoved);
}
export function applyShove(r, v) {
  r.shove = v; r.speed *= SHOCK.slow; r.boost = 0; r.drift = 0;
  r.mesh.userData.body.rotation.z += Math.sign(v) * 0.45;                              // tips over, then settles
  if (r === game.player) game.shake = Math.max(game.shake, 0.4);
  events.emit('bump', r);
}
const waves = [], waveGeo = new THREE.TorusGeometry(1, 0.06, 6, 48).rotateX(Math.PI / 2);
export function waveFx(r) {
  const m = new THREE.Mesh(waveGeo, new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.position.set(r.pos.x, r.wy + 0.7, r.pos.z); scene.add(m); waves.push({ m, r, t: 0 });
  for (let k = 0; k < 36; k++) { const a = k / 36 * Math.PI * 2; spawn(r.pos.x, r.wy + 0.5, r.pos.z, Math.sin(a) * 30, 1.5, Math.cos(a) * 30, k % 2 ? 0xffe14d : 0xffffff, 0.3, 0.45, 1); }
  shockSound(r === game.player ? 1 : Math.max(0, 1 - r.pos.distanceTo(game.player.pos) / 70));
}
export function updateWaves(dt) {
  for (let i = waves.length - 1; i >= 0; i--) {
    const w = waves[i]; w.t += dt / 0.45;
    if (w.t >= 1) { scene.remove(w.m); w.m.material.dispose(); waves.splice(i, 1); continue; }
    const s = 1 + (SHOCK.radius - 1) * (1 - (1 - w.t) ** 2);
    w.m.scale.set(s, 1 + s * 0.4, s); w.m.material.opacity = 1 - w.t; w.m.position.set(w.r.pos.x, w.r.wy + 0.7, w.r.pos.z);
  }
}

// one hit's worth of protection is gone: an orb of the guard first, else the shield
function useUp(r) { if (r.orbs > 0) { if (--r.orbs === 0) r.guard = 0; } else r.shield = 0; }
// returns false if r can't be hit right now (already spinning, or just hit)
export function hitRacer(r) {
  if (r.spin > 0 || r.hitCd > 0) return false;
  takeHit(r, r.orbs > 0 || r.shield > 0);
  return true;
}
function takeHit(r, pop) {
  if (r.remote) {                       // online host: the victim's own computer spins its kart out
    if (pop) useUp(r);
    r.hitCd = pop ? 0.5 : 2;
    hitFx(r, pop);
    if (game.net) game.net.hit(r, pop);
    return;
  }
  applyHit(r, pop);
  if (game.net && game.net.host) game.net.hit(r, pop);
}
// orbit guards: touching another kart crashes it and costs an orb (single-player and online host)
export function updateGuards() {
  for (const r of game.racers) for (const o of game.racers) {
    if (!(r.orbs > 0) || r.spin > 0 || r.finished) break;
    if (o === r || o.finished || Math.abs(o.wy - r.wy) > 2.5 || Math.hypot(o.pos.x - r.pos.x, o.pos.z - r.pos.z) > 3.9) continue;
    if (hitRacer(o)) takeHit(r, true);
  }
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
    useUp(r); r.hitCd = 0.5;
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

// remove missiles, bombs and mines, end the clock, show every item box again (race restart)
export function resetItems() {
  for (const M of missiles) scene.remove(M.m);
  missiles.length = 0;
  for (const m of mines) scene.remove(m.g);
  mines.length = 0;
  for (const B of balls) scene.remove(B.m);
  balls.length = 0;
  for (const w of waves) { scene.remove(w.m); w.m.material.dispose(); }
  waves.length = 0;
  game.slow = null;
  for (const b of itemBoxes) { b.respawn = 0; b.m.visible = true; }
}
