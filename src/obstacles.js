// ================= OBSTACLES, PORTALS, SURFACES =================
// Built per track from its data. Hazards: bumper (solid), oil (spin-out), piston (sliding block),
// spinner (rotating bar), pendulum (swinging hammer), jumppad (launch). Portals: warps (the road
// between two control points is replaced by a pair of gates) and shortcuts (small side gates).
// Game logic talks to the rest through events: 'hit' (via hitRacer), 'bump', 'slip', 'warp', 'jump'.
import * as THREE from 'three';
import { N } from './config.js';
import { glowMat } from './engine.js';
import { angDiff, canvasTex, seeded } from './utils.js';
import { S, track, at, latOf, wrap, samplesFor, ribbon } from './track.js';
import { hitRacer } from './items.js';
import { spawn } from './particles.js';
import { game, events } from './game.js';

export const obstacles = [];
export const shortcuts = [];   // { from, to, lat, pos, mesh }
let gates = [];                // animated portal discs
let simT = 0;
let rng = Math.random;          // seeded per race in buildFeatures (same hazard looks on every computer)

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });
const _p = new THREE.Vector3();

// local track frame of a racer relative to sample i: { along, lat }
function local(r, i) {
  const s = S[i], dx = r.pos.x - s.p.x, dz = r.pos.z - s.p.z;
  return { along: dx * s.t.x + dz * s.t.z, lat: dx * s.side.x + dz * s.side.z };
}
const near = (r, i, metres) => { const d = Math.abs(((r.idx - i + N + N / 2) % N) - N / 2); return d < samplesFor(metres); };
function pushOut(r, i, dLat, dAlong) { const s = S[i]; r.pos.addScaledVector(s.side, dLat).addScaledVector(s.t, dAlong); }

function stripeTex(a, b, n = 8) {
  return canvasTex(128, 32, (g, w, h) => { for (let k = 0; k < n; k++) { g.fillStyle = k % 2 ? a : b; g.fillRect(k * w / n, 0, w / n, h); } });
}
function portalTex(c1, c2) {
  const t = canvasTex(256, 256, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.25, c1); gr.addColorStop(0.8, c2); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 5;
    for (let k = 0; k < 6; k++) { g.beginPath(); for (let a = 0; a < 5; a += 0.05) { const r = a * 22; g.lineTo(w / 2 + Math.cos(a + k * 1.05) * r, h / 2 + Math.sin(a + k * 1.05) * r); } g.stroke(); }
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// ---------- hazards ----------
function themed() {
  return {
    meadow: { rock: 0x8d8f94, oil: '#1a1a1a' }, canyon: { rock: 0xa0583a, oil: '#20140c' }, frost: { rock: 0xbfe6ff, oil: '#9ad8ff' },
    lava: { rock: 0x3a3030, oil: '#ff5a10' }, space: { rock: 0x5a3aff, oil: '#b040ff' },
  }[track.def.theme];
}

function bumper(o) {
  const i = at(o.at), lat = latOf(o.lat || 0), size = o.size || 2.2, th = themed();
  const g = new THREE.Group(); const s = S[i];
  g.position.copy(s.p).addScaledVector(s.side, lat);
  if (track.def.theme === 'space') {
    const pylon = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.6, size * 0.8, 3, 8), mat(0x2a1a60, { emissive: 0x5a3aff, emissiveIntensity: 0.9 }));
    pylon.position.y = 1.5; g.add(pylon);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(size * 0.75, 0.15, 6, 20), glowMat({ color: 0x2ff0ff }, 1.0)); ring.rotation.x = Math.PI / 2; ring.position.y = 2.6; g.add(ring);
  } else if (track.def.theme === 'canyon' && rng() < 0.5) {
    const bm = mat(0xb04020, { metalness: 0.3 });
    for (const [x, z, y] of [[-0.7, 0, 0], [0.7, 0, 0], [0, 0, 1.3]]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.3, 12), bm); b.position.set(x * size / 2, 0.65 + y, z); b.castShadow = true; g.add(b); }
  } else {
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), mat(th.rock, { flatShading: true, roughness: track.def.theme === 'frost' ? 0.2 : 0.9, transparent: track.def.theme === 'frost', opacity: 0.85 }));
    rock.scale.y = 0.8; rock.position.y = size * 0.5; rock.rotation.set(rng(), rng() * 6, 0); rock.castShadow = true; g.add(rock);
  }
  track.group.add(g);
  const R = size + 1.2;
  return {
    type: 'bumper', i, lat, danger: () => [lat - R - 1, lat + R + 1],
    collide(r) {
      if (!near(r, i, 20) || r.wy - s.p.y > 2.5) return;
      const dx = r.pos.x - g.position.x, dz = r.pos.z - g.position.z, d = Math.hypot(dx, dz);
      if (d < R && d > 0.001) {
        r.pos.x += dx / d * (R - d); r.pos.z += dz / d * (R - d);
        if (r.bumpCd <= 0) { r.speed *= 0.45; r.bumpCd = 0.4; events.emit('bump', r); }
      }
    },
  };
}

function oil(o) {
  const i = at(o.at), lat = latOf(o.lat || 0), th = themed(), R = 3.2;
  const tex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = th.oil;
    for (let k = 0; k < 7; k++) { g.globalAlpha = 0.85; g.beginPath(); g.arc(w / 2 + (Math.random() - 0.5) * 50, h / 2 + (Math.random() - 0.5) * 50, 18 + Math.random() * 26, 0, 7); g.fill(); }
    g.globalAlpha = 0.35; g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(w * 0.42, h * 0.4, 14, 5, -0.5, 0, 7); g.fill();
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const glow = track.def.theme === 'lava' || track.def.theme === 'space';
  const m = new THREE.Mesh(new THREE.PlaneGeometry(R * 2.4, R * 2.4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({
    map: tex, transparent: true, roughness: 0.1, metalness: 0.4, depthWrite: false, emissive: glow ? 0xffffff : 0, emissiveMap: glow ? tex : null, emissiveIntensity: 0.6,
  }));
  const s = S[i]; m.position.copy(s.p).addScaledVector(s.side, lat); m.position.y += 0.07; m.rotation.y = Math.random() * 6;
  track.group.add(m);
  return {
    type: 'oil', i, lat, danger: () => [lat - R - 1.5, lat + R + 1.5],
    collide(r) {
      if (!near(r, i, 12) || r.air || r.spin > 0 || r.hitCd > 0) return;
      if ((r.pos.x - m.position.x) ** 2 + (r.pos.z - m.position.z) ** 2 < R * R) {
        r.spin = 0.9; r.hitCd = 1.6; r.speed *= 0.6; r.drift = 0; events.emit('slip', r);
      }
    },
  };
}

function piston(o) {
  const i = at(o.at), s = S[i], phase = o.phase || 0, w = o.speed || 1.3;
  const A = track.W / 2 - 4, D = 4, Wd = 6, H = 3.2;
  const g = new THREE.Group(); g.position.copy(s.p); g.rotation.y = s.h; track.group.add(g);
  const hz = stripeTex('#ffc400', '#151515', 10);
  const block = new THREE.Mesh(new THREE.BoxGeometry(Wd, H, D), [mat(0x777e88, { metalness: 0.7, roughness: 0.35 }), mat(0x777e88, { metalness: 0.7, roughness: 0.35 }), mat(0x9aa2ac, { metalness: 0.7 }), mat(0x555, {}), mat(0xffffff, { map: hz }), mat(0xffffff, { map: hz })]);
  block.castShadow = true; block.position.y = H / 2; g.add(block);
  for (const sgn of [1, -1]) { // housings on the walls
    const hsg = new THREE.Mesh(new THREE.BoxGeometry(3, 5, D + 2), mat(0x3a3f48, { metalness: 0.5 })); hsg.position.set(sgn * (track.W / 2 + 3.6), 2.5, 0); g.add(hsg);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1, 10).rotateZ(Math.PI / 2), mat(0xd0d0d0, { metalness: 0.9, roughness: 0.2 })); rod.position.y = 1.8; g.add(rod);
    rod.userData.sgn = sgn; block.userData['rod' + sgn] = rod;
  }
  const latAt = t => A * Math.sin(t * w + phase);
  let cur = 0;
  return {
    type: 'piston', i, danger: tA => { const l = latAt(simT + tA); return [l - Wd / 2 - 2.5, l + Wd / 2 + 2.5]; },
    update(t) {
      cur = latAt(t); block.position.x = cur;    // a group turned to heading h has local +x = left = +lat
      for (const sgn of [1, -1]) { const rod = block.userData['rod' + sgn]; const wallX = sgn * (track.W / 2 + 2.1), edge = cur + sgn * Wd / 2; rod.scale.x = Math.max(0.01, Math.abs(wallX - edge)); rod.position.x = (wallX + edge) / 2; }
    },
    collide(r) {
      if (!near(r, i, 15) || r.wy - s.p.y > H) return;
      const l = local(r, i), dl = l.lat - cur;
      if (Math.abs(l.along) < D / 2 + 1.2 && Math.abs(dl) < Wd / 2 + 1.2) {
        hitRacer(r);
        const pa = Math.sign(l.along || -1) * (D / 2 + 1.25 - Math.abs(l.along)), pl = Math.sign(dl || 1) * (Wd / 2 + 1.25 - Math.abs(dl));
        if (Math.abs(pa) < Math.abs(pl)) pushOut(r, i, 0, pa); else pushOut(r, i, pl, 0);
      }
    },
  };
}

function spinner(o) {
  const i = at(o.at), s = S[i], w = o.speed || 1.0, L = track.W * 0.46;
  const g = new THREE.Group(); g.position.copy(s.p); g.rotation.y = s.h; track.group.add(g);
  const neon = track.def.theme === 'space';
  const post = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.3, 2.6, 14), mat(0x3a3f48, { metalness: 0.6 })); post.position.y = 1.3; post.castShadow = true; g.add(post);
  const rot = new THREE.Group(); rot.position.y = 1.0; g.add(rot);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(L * 2, 0.7, 0.7), mat(0xffffff, { map: stripeTex(neon ? '#ff2fd0' : '#e8283a', '#ffffff', 16), emissive: neon ? 0xff2fd0 : 0, emissiveIntensity: 0.5 }));
  bar.castShadow = true; rot.add(bar);
  for (const x of [L, -L]) { const cap = new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 8), mat(0xffc400, { emissive: 0x332200 })); cap.position.x = x; rot.add(cap); }
  let ang = 0;
  return {
    type: 'spinner', i, danger: () => [-L * 0.55, L * 0.55],
    update(t) { ang = t * w + i; rot.rotation.y = ang; },
    collide(r) {
      if (!near(r, i, 30) || r.wy - s.p.y > 1.8) return;
      const l = local(r, i);
      // bar direction in the (lat, along) plane: local x = lat, local z = along, turned by ang about y
      const bx = Math.cos(ang), bz = -Math.sin(ang);
      const proj = Math.max(-L, Math.min(L, l.lat * bx + l.along * bz));
      const dLat = l.lat - proj * bx, dAl = l.along - proj * bz, d = Math.hypot(dLat, dAl);
      if (d < 1.5 || Math.hypot(l.lat, l.along) < 2.4) hitRacer(r);
    },
  };
}

function pendulum(o) {
  const i = at(o.at), s = S[i], phase = o.phase || 0, top = 13, arm = 11.6, amp = 1.0, w = 1.6;
  const g = new THREE.Group(); g.position.copy(s.p); g.rotation.y = s.h; track.group.add(g);
  const steel = mat(0x4a505a, { metalness: 0.6, roughness: 0.4 });
  for (const x of [track.W / 2 + 2.8, -track.W / 2 - 2.8]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1, top + 1, 1), steel); p.position.set(x, (top + 1) / 2, 0); p.castShadow = true; g.add(p); }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(track.W + 6.6, 1, 1.2), steel); beam.position.y = top + 0.5; g.add(beam);
  const pivot = new THREE.Group(); pivot.position.y = top; g.add(pivot);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, arm, 8), mat(0xbbbbbb, { metalness: 0.9, roughness: 0.2 })); rod.position.y = -arm / 2; pivot.add(rod);
  const headM = track.def.theme === 'frost' ? mat(0xbfe6ff, { roughness: 0.1, transparent: true, opacity: 0.9 }) : mat(0x2a2a30, { metalness: 0.6 });
  const head = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 3.2, 14).rotateX(Math.PI / 2), headM); head.position.y = -arm; head.castShadow = true; pivot.add(head);
  for (let k = 0; k < 6; k++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.9, 6), mat(0xdddddd, { metalness: 0.8 })); const a = k / 6 * 6.28; sp.position.set(Math.cos(a) * 1.6, -arm + Math.sin(a) * 1.6, 0); sp.rotation.z = a - Math.PI / 2; pivot.add(sp); }
  const thAt = t => amp * Math.sin(t * w + phase);
  let th = 0;
  return {
    type: 'pendulum', i,
    danger: tA => { const a = thAt(simT + tA), y = top - arm * Math.cos(a), l = arm * Math.sin(a); return y < 3.5 ? [l - 4.5, l + 4.5] : null; },
    update(t) { th = thAt(t); pivot.rotation.z = th; },
    collide(r) {
      if (!near(r, i, 15)) return;
      const hl = arm * Math.sin(th), hy = s.p.y + top - arm * Math.cos(th);
      if (hy - 1.6 > r.wy + 2.2) return;
      const l = local(r, i);
      if (Math.abs(l.along) < 2.6 && Math.abs(l.lat - hl) < 2.8) hitRacer(r);
    },
  };
}

function jumppad(o) {
  const i = at(o.at), lat = latOf(o.lat || 0), s = S[i];
  const tex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#1a1030'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2ff0ff';
    for (let k = 0; k < 3; k++) { const y = 100 - k * 36; g.beginPath(); g.moveTo(20, y); g.lineTo(64, y - 30); g.lineTo(108, y); g.lineTo(108, y + 12); g.lineTo(64, y - 18); g.lineTo(20, y + 12); g.fill(); }
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(9, 5).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.3 }));
  m.position.copy(s.p).addScaledVector(s.side, lat); m.position.y += 0.08; m.rotation.y = s.h + Math.PI; track.group.add(m);
  return {
    type: 'jumppad', i, lat,
    collide(r) {
      if (!near(r, i, 10) || r.air) return;
      const l = local(r, i);
      if (Math.abs(l.along) < 2.5 && Math.abs(l.lat - lat) < 4.5) { r.vy = 15; r.air = true; events.emit('jump', r); }
    },
  };
}

// ---------- portals ----------
function gate(i, radius, colors, lat = 0, scaleY = 1) {
  const s = S[i], g = new THREE.Group();
  g.position.copy(s.p).addScaledVector(s.side, lat); g.rotation.y = s.h; track.group.add(g);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.55, 10, 40, Math.PI), mat(0x30304a, { metalness: 0.7, roughness: 0.3, emissive: new THREE.Color(colors[0]), emissiveIntensity: 1.4 }));
  ring.scale.y = scaleY; g.add(ring);
  const tex = portalTex(colors[0], colors[1]);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius - 0.3, 40, 0, Math.PI), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  disc.scale.y = scaleY; g.add(disc);
  gates.push({ disc, tex, s: Math.random() * 3 });
  return g;
}

export function teleport(r, toIdx, lat, fromIdx) {
  const s = S[toIdx], before = r.pos.clone(), wyBefore = r.wy;
  r.heading = s.h + angDiff(r.heading, S[fromIdx].h);
  r.moveH = r.heading;
  r.pos.copy(s.p).addScaledVector(s.side, lat); r.pos.y = 0;
  r.wy = s.p.y + Math.max(0, r.wy - S[fromIdx].p.y);
  if ((fromIdx < N * 0.6 && toIdx > N * 0.4) || toIdx < fromIdx) r.half = true;
  r.idx = toIdx;
  events.emit('warp', r, r.pos.x - before.x, r.wy - wyBefore, r.pos.z - before.z);
  for (let k = 0; k < 18; k++) spawn(r.pos.x, r.wy + 1, r.pos.z, (Math.random() - 0.5) * 8, Math.random() * 5, (Math.random() - 0.5) * 8, k % 2 ? 0xb06aff : 0x6af0ff, 0.25, 0.6);
}

// called by racer.js right after the track index is updated
export function tryWarp(r) {
  for (const w of track.warps) {
    const d = wrap(r.idx - w.from);
    if (d < samplesFor(24)) {
      const s = S[w.from], lat = (r.pos.x - s.p.x) * s.side.x + (r.pos.z - s.p.z) * s.side.z;
      teleport(r, wrap(w.to + 1), lat, w.from);
      return true;
    }
  }
  for (const sc of shortcuts) {
    if (r.air && r.wy - S[sc.from].p.y > 3) continue;
    if ((r.pos.x - sc.pos.x) ** 2 + (r.pos.z - sc.pos.z) ** 2 < 3.4 * 3.4) { teleport(r, sc.to, sc.lat * 0.4, sc.from); return true; }
  }
  return false;
}

// ---------- build / update ----------
export function buildFeatures(def, seed = 1) {
  rng = seeded(seed);
  obstacles.length = 0; shortcuts.length = 0; gates = [];
  const make = { bumper, oil, piston, spinner, pendulum, jumppad };
  for (const o of def.obstacles || []) obstacles.push(make[o.type](o));

  for (const w of track.warps) {
    gate(w.from, track.W / 2 + 2.6, ['#b06aff', '#4a1a9a'], 0, 0.8);
    gate(w.to, track.W / 2 + 2.6, ['#6af0ff', '#1a5a9a'], 0, 0.8);
  }
  for (const [fromSpec, latF, toSpec] of def.shortcuts || []) {
    const from = at(fromSpec), to = at(toSpec), lat = latOf(latF);
    const g = gate(from, 3.2, ['#ffb030', '#a02a00'], lat, 1.1);
    gate(to, 3.2, ['#ffe080', '#a06a00'], lat * 0.4, 1.1);
    shortcuts.push({ from, to, lat, pos: g.position.clone(), mesh: g });
  }

  // ice sheets
  if (track.ice.some(Boolean)) {
    const iceTex = canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = 'rgba(200,235,255,.75)'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.5;
      for (let k = 0; k < 14; k++) { g.beginPath(); g.moveTo(Math.random() * w, Math.random() * h); g.lineTo(Math.random() * w, Math.random() * h); g.stroke(); }
    });
    ribbon(track.W / 2, -track.W / 2, 0.045, 0.045, 10, new THREE.MeshStandardMaterial({ map: iceTex, transparent: true, roughness: 0.05, metalness: 0.2, depthWrite: false }),
      { only: (a, b) => track.ice[a] && track.ice[b] && !track.hidden[a] && !track.gap[a] });
  }
  // launch ramps painted with warning chevrons
  const rampSet = new Uint8Array(N);
  for (const gp of track.gaps) for (let k = 0; k <= gp.ramp; k++) rampSet[wrap(gp.start - gp.ramp + k)] = 1;
  if (track.gaps.length) {
    const chev = canvasTex(128, 64, (g, w, h) => {
      g.fillStyle = '#ffc400'; g.fillRect(0, 0, w, h); g.fillStyle = '#151515';
      for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 16, 0); g.lineTo(x + 32, h); g.lineTo(x + 24, h); g.lineTo(x + 16, 16); g.lineTo(x + 8, h); g.fill(); }
    });
    ribbon(track.W / 2, -track.W / 2, 0.05, 0.05, 6, new THREE.MeshStandardMaterial({ map: chev, roughness: 0.6 }), { only: (a, b) => rampSet[a] && rampSet[b] && !track.gap[b] });
  }
}

// t: online the hazards run on the shared race clock so they are in the same place for everyone
export function updateFeatures(dt, t) {
  simT = t === undefined ? simT + dt : t;
  for (const o of obstacles) if (o.update) o.update(simT);
  for (const g of gates) { g.tex.rotation = simT * 1.5 + g.s; g.tex.center.set(0.5, 0.5); }
  for (const r of game.racers) { if (r.remote) continue; r.bumpCd -= dt; for (const o of obstacles) o.collide(r); }
}

// for the AI: lateral intervals to keep out of, for hazards between `fromM` and `toM` metres ahead
export function dangersAhead(r, fromM, toM) {
  const out = [], a = samplesFor(fromM), b = samplesFor(toM);
  for (const o of obstacles) {
    if (!o.danger) continue;
    const d = wrap(o.i - r.idx);
    if (d < a || d > b) continue;
    const tA = (d * track.spacing) / Math.max(8, r.speed);
    const iv = o.danger(tA); if (iv) out.push(iv);
  }
  return out;
}
export const resetFeatures = () => { simT = 0; };
