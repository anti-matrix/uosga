// ================= ITEMS =================
// Item boxes, boost pads, missiles (follow the track, then home in on the target), mines.
import * as THREE from 'three';
import { N } from './config.js';
import { scene } from './engine.js';
import { angDiff, dirOf, clamp, rnd, canvasTex } from './utils.js';
import { S, track, placeOnTrack, nearestIdx, at, latOf, wrap, samplesFor } from './track.js';
import { spawn } from './particles.js';
import { blip, boom, whoosh } from './audio.js';
import { game, events } from './game.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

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
    itemBoxes.push({ m, idx: i, lat, respawn: 0, baseY: m.position.y, spin: Math.random() * 6 });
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

function pickItem(r) {
  const leader = r.rank === 0, w = leader ? [0.2, 0.3, 0.5] : [0.45, 0.35, 0.2];
  const x = Math.random();
  return x < w[0] ? 'missile' : x < w[0] + w[1] ? 'nitro' : 'mine';
}
export function useItem(r) {
  if (!r.item || r.rolling > 0 || game.state !== 'race') return;
  const it = r.item; r.item = null;
  if (it === 'missile') fireMissile(r);
  else if (it === 'nitro') { r.boost = Math.max(r.boost, 2.2); r.speed += 10; if (r === game.player) whoosh(); events.emit('nitro', r); }
  else dropMine(r);
}

export function updateBoxesAndPads(dt, t) {
  const { racers, player } = game;
  for (const b of itemBoxes) {
    if (b.respawn > 0) { b.respawn -= dt; if (b.respawn <= 0) b.m.visible = true; continue; }
    b.m.rotation.x = t * 0.9 + b.spin; b.m.rotation.z = t * 0.7 + b.spin;
    b.m.position.y = b.baseY + Math.sin(t * 2 + b.spin) * 0.25;
    for (const r of racers) {
      if ((r.pos.x - b.m.position.x) ** 2 + (r.pos.z - b.m.position.z) ** 2 < 2.4 * 2.4) {
        b.m.visible = false; b.respawn = 3;
        for (let k = 0; k < 14; k++) spawn(b.m.position.x, b.m.position.y, b.m.position.z, rnd(6), rnd(6), rnd(6), Math.random() < 0.5 ? 0xff4fd8 : 0x4fc3ff, 0.25, 0.5);
        if (!r.item && r.rolling <= 0) { r.rolling = r.isPlayer ? 1.1 : 0.6; r.pending = pickItem(r); }
        if (r === player) blip(520, 0.08);
        break;
      }
    }
  }
  padTex.offset.y += dt * 1.6;
  for (const p of pads) for (const r of racers) {
    const d = _v.copy(r.pos).sub(p.m.position); d.y = 0;
    const s = S[p.idx];
    if (!r.air && Math.abs(d.dot(s.t)) < p.l && Math.abs(d.dot(s.side)) < p.w) {
      if (r.boost < 0.9 && r === player) whoosh();
      r.boost = Math.max(r.boost, 1.0);
    }
  }
}

// missiles
export const missiles = [];
const msBody = new THREE.CylinderGeometry(0.22, 0.22, 1.5, 10).rotateX(Math.PI / 2);
const msNose = new THREE.ConeGeometry(0.22, 0.6, 10).rotateX(Math.PI / 2);
const msFin = new THREE.BoxGeometry(0.9, 0.06, 0.35);
const msWhite = new THREE.MeshStandardMaterial({ color: 0xf0f0f0 }), msRed = new THREE.MeshStandardMaterial({ color: 0xe8283a, emissive: 0x330000 });
function fireMissile(r) {
  let target = null, best = Infinity;
  for (const o of game.racers) {
    if (o === r || o.finished) continue;
    const dp = o.progress - r.progress;
    if (dp > 0 && dp < N * 0.35 && dp < best) { best = dp; target = o; }
  }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(msBody, msWhite));
  const nose = new THREE.Mesh(msNose, msRed); nose.position.z = 1.05; g.add(nose);
  const f1 = new THREE.Mesh(msFin, msRed); f1.position.z = -0.6; g.add(f1);
  const f2 = f1.clone(); f2.rotation.z = Math.PI / 2; g.add(f2);
  scene.add(g);
  const fwd = dirOf(r.heading);
  const pos = r.pos.clone().addScaledVector(fwd, 3); pos.y = r.wy + 1;
  missiles.push({ m: g, pos, ang: r.heading, speed: Math.max(85, r.speed + 40), target, owner: r, life: 5, idx: r.idx });
  if (r === game.player) whoosh();
}
export function updateMissiles(dt) {
  for (let i = missiles.length - 1; i >= 0; i--) {
    const M = missiles[i]; M.life -= dt;
    M.idx = nearestIdx(M.pos, M.idx, 10, 60);
    for (const w of track.warps) if (wrap(M.idx - w.from) < samplesFor(24)) { // missiles use portals too
      const s0 = S[w.from], lat0 = (M.pos.x - s0.p.x) * s0.side.x + (M.pos.z - s0.p.z) * s0.side.z, s1 = S[wrap(w.to + 1)];
      M.ang = s1.h + angDiff(M.ang, s0.h); M.pos.set(s1.p.x + s1.side.x * lat0, 0, s1.p.z + s1.side.z * lat0); M.idx = wrap(w.to + 1);
    }
    let aim;
    const tg = M.target;
    if (tg && !tg.finished && tg.pos.distanceTo(_v2.set(M.pos.x, 0, M.pos.z)) < 40) aim = tg.pos;
    else aim = S[(M.idx + 12) % N].p;        // follow the track until close to the target
    const want = Math.atan2(aim.x - M.pos.x, aim.z - M.pos.z);
    M.ang += clamp(angDiff(want, M.ang), -5 * dt, 5 * dt);
    M.pos.x += Math.sin(M.ang) * M.speed * dt; M.pos.z += Math.cos(M.ang) * M.speed * dt;
    M.pos.y += ((S[M.idx].p.y + 1) - M.pos.y) * Math.min(1, 10 * dt);   // hug the road over hills
    M.m.position.copy(M.pos); M.m.rotation.y = M.ang;
    spawn(M.pos.x - Math.sin(M.ang) * 1, M.pos.y, M.pos.z - Math.cos(M.ang) * 1, rnd(0.5), 0.8, rnd(0.5), 0xbbbbbb, 0.3, 0.6, 2);
    let hit = null;
    for (const o of game.racers) {
      if (o === M.owner) continue;
      if ((o.pos.x - M.pos.x) ** 2 + (o.pos.z - M.pos.z) ** 2 < 2.3 * 2.3 && Math.abs(o.wy + 1 - M.pos.y) < 3) { hit = o; break; }
    }
    const s = S[M.idx], lat = _v.set(M.pos.x - s.p.x, 0, M.pos.z - s.p.z).dot(s.side);
    if (hit || M.life <= 0 || Math.abs(lat) > track.W / 2 + 1.4) {
      if (hit) hitRacer(hit);
      explode(M.pos); scene.remove(M.m); missiles.splice(i, 1);
    }
  }
}

// mines
const mines = [];
const mineGeo = new THREE.SphereGeometry(0.7, 12, 8), mineMat = new THREE.MeshStandardMaterial({ color: 0x222226, metalness: 0.5, roughness: 0.4 });
const spikeGeo = new THREE.ConeGeometry(0.12, 0.4, 6);
function dropMine(r) {
  const g = new THREE.Group(); const core = new THREE.Mesh(mineGeo, mineMat); core.castShadow = true; g.add(core);
  for (let k = 0; k < 6; k++) {
    const sp = new THREE.Mesh(spikeGeo, mineMat);
    const a = k / 6 * Math.PI * 2; sp.position.set(Math.cos(a) * 0.75, 0, Math.sin(a) * 0.75); sp.rotation.z = -Math.PI / 2; sp.rotation.y = -a; g.add(sp);
  }
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020 }));
  light.position.y = 0.7; g.add(light);
  const pos = r.pos.clone().addScaledVector(dirOf(r.heading), -3.2);
  const mi = nearestIdx(pos, r.idx, 15, 5);
  if (track.gap[mi]) return;                         // dropped over a hole: it just falls away
  g.position.set(pos.x, S[mi].p.y + 0.6, pos.z); scene.add(g);
  mines.push({ g, light, arm: 0.5, t: 0 });
  if (mines.length > 20) { const old = mines.shift(); scene.remove(old.g); }
}
export function updateMines(dt) {
  for (let i = mines.length - 1; i >= 0; i--) {
    const m = mines[i]; m.arm -= dt; m.t += dt;
    m.light.visible = Math.sin(m.t * 10) > 0;
    if (m.arm > 0) continue;
    for (const r of game.racers) {
      if ((r.pos.x - m.g.position.x) ** 2 + (r.pos.z - m.g.position.z) ** 2 < 1.9 * 1.9 && Math.abs(r.wy + 0.6 - m.g.position.y) < 2) {
        hitRacer(r); explode(m.g.position); scene.remove(m.g); mines.splice(i, 1); break;
      }
    }
  }
}

export function hitRacer(r) {
  if (r.spin > 0 || r.hitCd > 0) return;
  r.spin = 1.3; r.hitCd = 2; r.speed *= 0.25; r.vy = 7; r.air = true; r.drift = 0; r.boost = 0;
  if (r === game.player) game.shake = 0.6;
  events.emit('hit', r);
}
export function explode(p) {
  const y = (p.y || 0) + 0.5;
  spawn(p.x, y, p.z, 0, 0, 0, 0xfff2a8, 1.6, 0.3, 3);
  for (let k = 0; k < 26; k++) spawn(p.x, y, p.z, rnd(10), 3 + Math.random() * 8, rnd(10), [0xff4d00, 0xffa500, 0xffe066][k % 3], 0.35, 0.6, 1, 14);
  for (let k = 0; k < 10; k++) spawn(p.x + rnd(1), y, p.z + rnd(1), rnd(2), 2 + Math.random() * 2, rnd(2), 0x555555, 0.8, 1.1, 2.5);
  const player = game.player;
  const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
  if (d < 60) { game.shake = Math.max(game.shake, 0.5 * (1 - d / 60)); boom(1 - d / 60); }
}

// remove missiles and mines, show every item box again (race restart)
export function resetItems() {
  for (const M of missiles) scene.remove(M.m);
  missiles.length = 0;
  for (const m of mines) scene.remove(m.g);
  mines.length = 0;
  for (const b of itemBoxes) { b.respawn = 0; b.m.visible = true; }
}
