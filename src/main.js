import * as THREE from 'three';
import './style.css';

// ================= CONFIG =================
const W = 18;          // road width
const N = 1200;        // track samples
const LAPS = 3;
const ACC = 28, BRAKE = 45, DRAG = 10, TURN = 2.1;
const ICON = { missile: '🚀', nitro: '🔥', mine: '💣' };

const $ = id => document.getElementById(id);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const dirOf = h => new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ================= RENDERER / SCENE =================
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
const ANISO = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fd3ff);
scene.fog = new THREE.Fog(0x8fd3ff, 160, 720);
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 1500);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

scene.add(new THREE.HemisphereLight(0xffffff, 0x4a7a3a, 0.75));
const sun = new THREE.DirectionalLight(0xfff4e0, 0.9);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 220 });
scene.add(sun, sun.target);

// procedural canvas texture helper — this is how we avoid image assets
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO;
  return t;
}
const noise = (g, w, h, n, base, spread, tint = [0, 0, 0]) => {
  for (let i = 0; i < n; i++) {
    const c = base + Math.random() * spread | 0;
    g.fillStyle = `rgb(${c + tint[0]},${c + tint[1]},${c + tint[2]})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
};

// ================= TRACK =================
const ctrl = [[0,-150],[100,-160],[170,-110],[180,-20],[120,30],[60,10],[10,50],[20,120],[90,150],[160,140],[200,190],[150,240],[30,240],[-80,210],[-150,150],[-170,50],[-120,-30],[-160,-100],[-100,-160]];
const curve = new THREE.CatmullRomCurve3(ctrl.map(p => new THREE.Vector3(p[0], 0, p[1])), true, 'centripetal');
const pts = curve.getSpacedPoints(N);
const S = [];
let dist = 0;
for (let i = 0; i < N; i++) {
  const p = pts[i], t = curve.getTangentAt(i / N).normalize();
  if (i > 0) dist += p.distanceTo(pts[i - 1]);
  S.push({ p, t, side: new THREE.Vector3(t.z, 0, -t.x), d: dist, h: Math.atan2(t.x, t.z) });
}
const trackLen = dist + pts[N - 1].distanceTo(pts[0]);

// a strip that follows the track between two lateral offsets (or a vertical wall when offA==offB)
function ribbon(offA, offB, yA, yB, vScale, mat) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const s = S[i % N], v = (i === N ? trackLen : s.d) / vScale;
    const a = s.p.clone().addScaledVector(s.side, offA), b = s.p.clone().addScaledVector(s.side, offB);
    pos.push(a.x, yA, a.z, b.x, yB, b.z); uv.push(0, v, 1, v);
    if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m);
  return m;
}

const roadTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#55585e'; g.fillRect(0, 0, w, h);
  noise(g, w, h, 3500, 70, 40, [0, 0, 4]);
  g.fillStyle = '#f2f2f2'; g.fillRect(8, 0, 8, h); g.fillRect(w - 16, 0, 8, h);
  g.fillStyle = '#f5d142'; g.fillRect(w / 2 - 4, 0, 8, h * 0.5);
});
const curbTex = canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = '#e8283a'; g.fillRect(0, 0, w, h / 2);
  g.fillStyle = '#ffffff'; g.fillRect(0, h / 2, w, h / 2);
});
const wallTex = canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = '#1f5fd6'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w / 2, h);
});
const side2 = THREE.DoubleSide;
ribbon(W / 2, -W / 2, 0.02, 0.02, 14, new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.9, side: side2 }));
const curbMat = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.7, side: side2 });
ribbon(W / 2 + 1.6, W / 2, 0.04, 0.04, 5, curbMat);
ribbon(-W / 2, -W / 2 - 1.6, 0.04, 0.04, 5, curbMat);
const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.6, side: side2 });
for (const o of [W / 2 + 1.6, -W / 2 - 1.6]) {
  const wm = ribbon(o, o, 0, 1.1, 6, wallMat); wm.castShadow = true;
}

// ground
const grassTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#5fae46'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 4000; i++) {
    g.fillStyle = `hsl(${95 + Math.random() * 20},${45 + Math.random() * 20}%,${34 + Math.random() * 14}%)`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 3);
  }
});
grassTex.repeat.set(90, 90);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.position.y = -0.03; ground.receiveShadow = true; scene.add(ground);

function placeOnTrack(obj, i, lat, y = 0) {
  const s = S[((i % N) + N) % N];
  obj.position.copy(s.p).addScaledVector(s.side, lat); obj.position.y = y;
  obj.rotation.y = s.h;
}

// start line + gantry
const checkTex = canvasTex(128, 32, (g, w, h) => {
  for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) {
    g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8);
  }
});
const startLine = new THREE.Mesh(new THREE.PlaneGeometry(W, 3).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: checkTex }));
placeOnTrack(startLine, 0, 0, 0.05); scene.add(startLine);
{
  const g = new THREE.Group(); placeOnTrack(g, 0, 0, 0); scene.add(g);
  const postM = new THREE.MeshStandardMaterial({ color: 0x333a44, metalness: 0.4, roughness: 0.5 });
  for (const x of [W / 2 + 2.6, -W / 2 - 2.6]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.8, 8, 0.8), postM); p.position.set(x, 4, 0); p.castShadow = true; g.add(p);
  }
  const bannerTex = canvasTex(512, 64, (c, w, h) => {
    for (let x = 0; x < 64; x++) for (let y = 0; y < 8; y++) { c.fillStyle = (x + y) % 2 ? '#111' : '#fff'; c.fillRect(x * 8, y * 8, 8, 8); }
    c.fillStyle = '#e8283a'; c.fillRect(w / 2 - 110, 6, 220, h - 12);
    c.fillStyle = '#fff'; c.font = 'bold 44px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('START', w / 2, h / 2 + 2);
  });
  bannerTex.wrapS = bannerTex.wrapT = THREE.ClampToEdgeWrapping;
  const banner = new THREE.Mesh(new THREE.BoxGeometry(W + 6, 1.6, 0.4), [postM, postM, postM, postM, new THREE.MeshStandardMaterial({ map: bannerTex }), new THREE.MeshStandardMaterial({ map: bannerTex })]);
  banner.position.y = 8; banner.castShadow = true; g.add(banner);
}

// grandstand near the start
const standPos = new THREE.Vector3();
{
  const g = new THREE.Group(); placeOnTrack(g, 40, W / 2 + 16, 0); scene.add(g); standPos.copy(g.position);
  const crowdTex = canvasTex(256, 64, (c, w, h) => {
    c.fillStyle = '#6b7280'; c.fillRect(0, 0, w, h);
    const cols = ['#e8283a', '#ffd400', '#2f7bff', '#ffffff', '#2fbf4f', '#ff7a00', '#f9c4a0'];
    for (let i = 0; i < 700; i++) { c.fillStyle = cols[Math.random() * cols.length | 0]; c.fillRect(Math.random() * w, Math.random() * h, 3, 4); }
  });
  crowdTex.repeat.set(3, 1);
  const crowdM = new THREE.MeshStandardMaterial({ map: crowdTex }), concrete = new THREE.MeshStandardMaterial({ color: 0x9aa0a8 });
  for (let k = 0; k < 4; k++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2 + k * 1.2, 40), [concrete, crowdM, concrete, concrete, concrete, concrete]);
    step.position.set(k * 2.4, (1.2 + k * 1.2) / 2, 0); step.castShadow = step.receiveShadow = true; g.add(step);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(12, 0.4, 42), new THREE.MeshStandardMaterial({ color: 0xe8283a }));
  roof.position.set(4, 8.5, 0); roof.castShadow = true; g.add(roof);
}

// scenery: instanced trees and rocks, kept away from the road
function farFromTrack(x, z, margin) {
  for (let i = 0; i < N; i += 4) { const p = S[i].p; if ((p.x - x) ** 2 + (p.z - z) ** 2 < margin * margin) return false; }
  return Math.hypot(x - standPos.x, z - standPos.z) > 26;
}
{
  const spots = [];
  for (let tries = 0; tries < 2500 && spots.length < 260; tries++) {
    const x = -300 + Math.random() * 620, z = -280 + Math.random() * 640;
    if (farFromTrack(x, z, W / 2 + 7)) spots.push([x, z, 0.7 + Math.random() * 0.8]);
  }
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.5, 3, 6), new THREE.MeshStandardMaterial({ color: 0x7a4a26 }), spots.length);
  const leaves = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 6, 7), new THREE.MeshStandardMaterial({ color: 0x2f8a3a, flatShading: true }), spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
  spots.forEach(([x, z, s], i) => {
    sc.set(s, s, s);
    m.compose(ps.set(x, 1.5 * s, z), q, sc); trunk.setMatrixAt(i, m);
    m.compose(ps.set(x, 5.5 * s, z), q, sc); leaves.setMatrixAt(i, m);
    leaves.setColorAt(i, new THREE.Color().setHSL(0.3 + Math.random() * 0.06, 0.55, 0.28 + Math.random() * 0.1));
  });
  trunk.castShadow = leaves.castShadow = true;
  scene.add(trunk, leaves);

  const rocks = [];
  for (let tries = 0; tries < 800 && rocks.length < 70; tries++) {
    const x = -300 + Math.random() * 620, z = -280 + Math.random() * 640;
    if (farFromTrack(x, z, W / 2 + 5)) rocks.push([x, z]);
  }
  const rock = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.4, 0), new THREE.MeshStandardMaterial({ color: 0x8d8f94, flatShading: true }), rocks.length);
  rocks.forEach(([x, z], i) => {
    const s = 0.6 + Math.random() * 1.4;
    q.setFromEuler(new THREE.Euler(Math.random(), Math.random() * 6, Math.random()));
    m.compose(ps.set(x, 0.4 * s, z), q, sc.set(s, s * 0.7, s)); rock.setMatrixAt(i, m);
  });
  rock.castShadow = true; scene.add(rock);

  // distant mountains
  for (let i = 0; i < 28; i++) {
    const a = i / 28 * Math.PI * 2 + Math.random() * 0.1, r = 560 + Math.random() * 120, h = 80 + Math.random() * 110;
    const mt = new THREE.Mesh(new THREE.ConeGeometry(h * 0.9, h, 6), new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.36, 0.25, 0.32 + Math.random() * 0.1), flatShading: true }));
    mt.position.set(20 + Math.cos(a) * r, h / 2 - 2, 40 + Math.sin(a) * r); mt.rotation.y = Math.random() * 3; scene.add(mt);
  }
}

// ================= KART MODEL =================
function makeKart(color, suit) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const M = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.15 });
  const paint = M(color), dark = M(0x1d1d22), suitM = M(suit), helmet = M(0xffffff);
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd0d0d0, metalness: 0.85, roughness: 0.25 });
  const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  add(new THREE.BoxGeometry(1.7, 0.4, 3.0), paint, 0, 0.55, 0);
  add(new THREE.BoxGeometry(1.3, 0.35, 1.0), paint, 0, 0.5, 1.85);
  add(new THREE.BoxGeometry(2.3, 0.25, 0.35), dark, 0, 0.38, 2.3);
  add(new THREE.BoxGeometry(1.0, 0.8, 0.3), dark, 0, 1.05, -0.75);
  add(new THREE.BoxGeometry(0.12, 0.6, 0.12), dark, 0.6, 1.05, -1.4);
  add(new THREE.BoxGeometry(0.12, 0.6, 0.12), dark, -0.6, 1.05, -1.4);
  add(new THREE.BoxGeometry(2.1, 0.12, 0.55), paint, 0, 1.38, -1.45);
  for (const x of [0.45, -0.45]) add(new THREE.CylinderGeometry(0.16, 0.2, 0.6, 10).rotateX(Math.PI / 2), chrome, x, 0.65, -1.65);
  add(new THREE.CylinderGeometry(0.35, 0.45, 0.75, 10), suitM, 0, 1.15, -0.3);
  add(new THREE.SphereGeometry(0.43, 16, 12), helmet, 0, 1.78, -0.3);
  add(new THREE.BoxGeometry(0.66, 0.2, 0.14), dark, 0, 1.8, 0.08);
  add(new THREE.BoxGeometry(0.1, 0.5, 0.1), paint, 0, 2.05, -0.3); // helmet stripe/fin
  const sw = add(new THREE.TorusGeometry(0.28, 0.05, 6, 14), dark, 0, 1.2, 0.42); sw.rotation.x = -0.6;
  const tire = M(0x18181b), wheels = [], fronts = [];
  const hubGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.06, 10).rotateZ(Math.PI / 2);
  for (const [x, z, f] of [[1.15, 1.05, 1], [-1.15, 1.05, 1], [1.2, -1.05, 0], [-1.2, -1.05, 0]]) {
    const r = f ? 0.45 : 0.55;
    const piv = new THREE.Group(); piv.position.set(x, r, z); body.add(piv);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, f ? 0.42 : 0.55, 14).rotateZ(Math.PI / 2), tire);
    w.castShadow = true; piv.add(w);
    const hub = new THREE.Mesh(hubGeo, chrome); hub.position.x = x > 0 ? 0.25 : -0.25; w.add(hub);
    wheels.push({ w, r }); if (f) fronts.push(piv);
  }
  g.userData = { body, wheels, fronts };
  return g;
}

// ================= RACERS =================
class Racer {
  constructor(name, color, suit, isPlayer, baseMax) {
    Object.assign(this, {
      name, color, isPlayer, baseMax, maxSpeed: baseMax,
      mesh: makeKart(color, suit), pos: new THREE.Vector3(), heading: 0, speed: 0,
      idx: 0, lap: 0, half: true, item: null, pending: null, rolling: 0, itemTimer: 0,
      boost: 0, spin: 0, drift: 0, driftCharge: 0, y: 0, vy: 0, scrape: 0, lat: 0, turn: 0,
      finished: false, finishTime: 0, rank: 0, aiTimer: 0, aiLat: 0, hitCd: 0,
      input: { throttle: 0, steer: 0, drift: false }
    });
    scene.add(this.mesh);
  }
  get progress() { return this.lap * N + this.idx; }
}
const player = new Racer('You', 0xff7a00, 0x2255ff, true, 44);
const racers = [
  new Racer('Red', 0xe8283a, 0x222222, false, 41),
  new Racer('Green', 0x2fbf4f, 0xffffff, false, 40),
  new Racer('Blue', 0x2f7bff, 0xffd400, false, 40.5),
  player
];
[[N - 12, 4.5], [N - 12, -4.5], [N - 24, 4.5], [N - 24, -4.5]].forEach(([i, lat], k) => {
  const r = racers[k], s = S[i];
  r.pos.copy(s.p).addScaledVector(s.side, lat); r.heading = s.h; r.idx = i; r.aiLat = lat;
});

function nearestIdx(pos, start, back = 25, fwd = 45) {
  let best = start, bd = Infinity;
  for (let k = -back; k <= fwd; k++) {
    const i = (start + k + N) % N, d = S[i].p.distanceToSquared(pos);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

let raceTime = 0, state = 'countdown', countdown = 3.6, lastCount = 4;

function onLap(r) {
  if (r.lap > LAPS && !r.finished) {
    r.finished = true; r.finishTime = raceTime;
    if (r === player) {
      const place = racers.filter(o => o.finished).length;
      showMsg(`FINISHED ${ordinal(place)}!<small>${fmtTime(raceTime)} · press Enter to race again</small>`, 9999);
      blip(880, 0.4);
    }
  } else if (r === player && r.lap > 1) {
    showMsg(r.lap === LAPS ? 'FINAL LAP!' : 'LAP ' + r.lap, 1.4); blip(660, 0.2);
  }
}

function updateIdx(r) {
  const prev = r.idx, i = nearestIdx(r.pos, prev);
  if (prev > N * 0.85 && i < N * 0.15) { if (r.half) { r.lap++; r.half = false; onLap(r); } }
  else if (prev < N * 0.15 && i > N * 0.85) { r.lap--; r.half = true; }
  if (i > N * 0.4 && i < N * 0.6) r.half = true;
  r.idx = i;
}

function updateRacer(r, dt) {
  const live = state === 'race' && r.spin <= 0;
  const inp = live ? r.input : { throttle: 0, steer: 0, drift: false };
  const max = r.maxSpeed * (r.boost > 0 ? 1.45 : 1);
  r.hitCd -= dt;

  if (r.spin > 0) { r.spin -= dt; r.speed *= Math.pow(0.12, dt); }
  else {
    if (inp.throttle > 0) r.speed += ACC * dt * (r.boost > 0 ? 1.8 : 1);
    else if (inp.throttle < 0) r.speed -= (r.speed > 0 ? BRAKE : ACC * 0.6) * dt;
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
      if (r.driftCharge > 1.6) { r.boost = Math.max(r.boost, 1.3); if (r === player) blip(990, 0.15); }
      else if (r.driftCharge > 0.8) { r.boost = Math.max(r.boost, 0.7); if (r === player) blip(740, 0.12); }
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
const rnd = a => (Math.random() * 2 - 1) * a;

// ================= AI =================
function aiInput(r, dt) {
  r.aiTimer -= dt;
  if (r.aiTimer <= 0) { r.aiTimer = 1.5 + Math.random() * 2.5; r.aiLat = rnd(W / 2 - 3); }
  // steer toward empty item boxes nearby when holding nothing
  let lat = r.aiLat;
  if (!r.item && !r.rolling) {
    for (const b of itemBoxes) {
      const ahead = (b.idx - r.idx + N) % N;
      if (b.respawn <= 0 && ahead > 10 && ahead < 60) { lat = b.lat; break; }
    }
  }
  const look = Math.round(8 + Math.max(0, r.speed) * 0.35), s = S[(r.idx + look) % N];
  const tgt = _v.copy(s.p).addScaledVector(s.side, lat);
  const diff = angDiff(Math.atan2(tgt.x - r.pos.x, tgt.z - r.pos.z), r.heading);
  r.input.steer = clamp(diff * 2.5, -1, 1);
  const bend = Math.abs(angDiff(S[(r.idx + 40) % N].h, S[r.idx].h));
  const cap = r.maxSpeed * (1 - Math.min(0.35, bend * 0.35));
  r.input.throttle = r.speed < cap ? 1 : (r.speed > cap + 3 ? -1 : 0);
  r.input.drift = false;
  if (!r.isPlayer) {
    const dp = player.progress - r.progress;           // light rubber-banding
    r.maxSpeed = r.baseMax + clamp(dp / 60, -4, 5);
  }
  if (r.item && r.rolling <= 0) {
    r.itemTimer -= dt;
    if (r.itemTimer <= 0) {
      let go = true;
      if (r.item === 'mine') go = racers.some(o => o !== r && r.progress - o.progress > 0 && r.progress - o.progress < 50) || r.itemTimer < -6;
      if (r.item === 'nitro') go = bend < 0.25;
      if (r.item === 'missile') go = racers.some(o => o !== r && o.progress - r.progress > 0 && o.progress - r.progress < N * 0.3);
      if (go) useItem(r);
    }
  }
}

// ================= ITEMS =================
const boxTex = canvasTex(128, 128, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#ff4fd8'); gr.addColorStop(1, '#4fc3ff');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
  g.fillStyle = '#fff'; g.font = 'bold 88px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', w / 2, h / 2 + 6);
});
const boxMat = new THREE.MeshStandardMaterial({ map: boxTex, transparent: true, opacity: 0.88, emissive: 0x331133 });
const boxGeo = new THREE.BoxGeometry(1.8, 1.8, 1.8);
const itemBoxes = [];
for (const i of [150, 450, 780, 1050]) for (const lat of [-5.5, 0, 5.5]) {
  const m = new THREE.Mesh(boxGeo, boxMat); placeOnTrack(m, i, lat, 1.6); m.castShadow = true; scene.add(m);
  itemBoxes.push({ m, idx: i, lat, respawn: 0, baseY: 1.6, spin: Math.random() * 6 });
}

const padTex = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#ff6a00'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffe14d';
  for (let k = 0; k < 2; k++) {           // chevrons pointing toward canvas bottom = forward on the road
    const y = k * 64;
    g.beginPath(); g.moveTo(12, y + 10); g.lineTo(64, y + 46); g.lineTo(116, y + 10); g.lineTo(116, y + 28); g.lineTo(64, y + 62); g.lineTo(12, y + 28); g.closePath(); g.fill();
  }
});
padTex.repeat.set(1, 2);
const pads = [];
for (const [i, lat] of [[300, 0], [620, -4], [930, 4]]) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(5, 8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: padTex }));
  placeOnTrack(m, i, lat, 0.06); scene.add(m);
  pads.push({ m, idx: i });
}

function pickItem(r) {
  const leader = r.rank === 0, w = leader ? [0.2, 0.3, 0.5] : [0.45, 0.35, 0.2];
  const x = Math.random();
  return x < w[0] ? 'missile' : x < w[0] + w[1] ? 'nitro' : 'mine';
}
function useItem(r) {
  if (!r.item || r.rolling > 0 || state !== 'race') return;
  const it = r.item; r.item = null;
  if (it === 'missile') fireMissile(r);
  else if (it === 'nitro') { r.boost = Math.max(r.boost, 2.2); r.speed += 10; if (r === player) whoosh(); }
  else dropMine(r);
}

function updateBoxesAndPads(dt, t) {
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
    const d = _v.copy(r.pos).sub(p.m.position);
    const s = S[p.idx];
    if (Math.abs(d.dot(s.t)) < 4 && Math.abs(d.dot(s.side)) < 2.8) {
      if (r.boost < 0.9 && r === player) whoosh();
      r.boost = Math.max(r.boost, 1.0);
    }
  }
}

// missiles
const missiles = [];
const msBody = new THREE.CylinderGeometry(0.22, 0.22, 1.5, 10).rotateX(Math.PI / 2);
const msNose = new THREE.ConeGeometry(0.22, 0.6, 10).rotateX(Math.PI / 2);
const msFin = new THREE.BoxGeometry(0.9, 0.06, 0.35);
const msWhite = new THREE.MeshStandardMaterial({ color: 0xf0f0f0 }), msRed = new THREE.MeshStandardMaterial({ color: 0xe8283a, emissive: 0x330000 });
function fireMissile(r) {
  let target = null, best = Infinity;
  for (const o of racers) {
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
  const pos = r.pos.clone().addScaledVector(fwd, 3); pos.y = 1;
  missiles.push({ m: g, pos, ang: r.heading, speed: Math.max(85, r.speed + 40), target, owner: r, life: 5, idx: r.idx });
  if (r === player) whoosh();
}
function updateMissiles(dt) {
  for (let i = missiles.length - 1; i >= 0; i--) {
    const M = missiles[i]; M.life -= dt;
    M.idx = nearestIdx(M.pos, M.idx, 10, 60);
    let aim;
    const tg = M.target;
    if (tg && !tg.finished && tg.pos.distanceTo(_v2.set(M.pos.x, 0, M.pos.z)) < 40) aim = tg.pos;
    else aim = S[(M.idx + 12) % N].p;        // follow the track until close to the target
    const want = Math.atan2(aim.x - M.pos.x, aim.z - M.pos.z);
    M.ang += clamp(angDiff(want, M.ang), -5 * dt, 5 * dt);
    M.pos.x += Math.sin(M.ang) * M.speed * dt; M.pos.z += Math.cos(M.ang) * M.speed * dt;
    M.m.position.copy(M.pos); M.m.rotation.y = M.ang;
    spawn(M.pos.x - Math.sin(M.ang) * 1, 1, M.pos.z - Math.cos(M.ang) * 1, rnd(0.5), 0.8, rnd(0.5), 0xbbbbbb, 0.3, 0.6, 2);
    let hit = null;
    for (const o of racers) {
      if (o === M.owner) continue;
      if ((o.pos.x - M.pos.x) ** 2 + (o.pos.z - M.pos.z) ** 2 < 2.3 * 2.3) { hit = o; break; }
    }
    const s = S[M.idx], lat = _v.set(M.pos.x - s.p.x, 0, M.pos.z - s.p.z).dot(s.side);
    if (hit || M.life <= 0 || Math.abs(lat) > W / 2 + 1.4) {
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
  g.position.set(pos.x, 0.6, pos.z); scene.add(g);
  mines.push({ g, light, arm: 0.5, t: 0 });
  if (mines.length > 20) { const old = mines.shift(); scene.remove(old.g); }
}
function updateMines(dt) {
  for (let i = mines.length - 1; i >= 0; i--) {
    const m = mines[i]; m.arm -= dt; m.t += dt;
    m.light.visible = Math.sin(m.t * 10) > 0;
    if (m.arm > 0) continue;
    for (const r of racers) {
      if ((r.pos.x - m.g.position.x) ** 2 + (r.pos.z - m.g.position.z) ** 2 < 1.9 * 1.9) {
        hitRacer(r); explode(m.g.position); scene.remove(m.g); mines.splice(i, 1); break;
      }
    }
  }
}

let shake = 0;
function hitRacer(r) {
  if (r.spin > 0 || r.hitCd > 0) return;
  r.spin = 1.3; r.hitCd = 2; r.speed *= 0.25; r.vy = 7; r.drift = 0; r.boost = 0;
  if (r === player) shake = 0.6;
}
function explode(p) {
  spawn(p.x, 1, p.z, 0, 0, 0, 0xfff2a8, 1.6, 0.3, 3);
  for (let k = 0; k < 26; k++) spawn(p.x, 1, p.z, rnd(10), 3 + Math.random() * 8, rnd(10), [0xff4d00, 0xffa500, 0xffe066][k % 3], 0.35, 0.6, 1, 14);
  for (let k = 0; k < 10; k++) spawn(p.x + rnd(1), 1, p.z + rnd(1), rnd(2), 2 + Math.random() * 2, rnd(2), 0x555555, 0.8, 1.1, 2.5);
  const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
  if (d < 60) { shake = Math.max(shake, 0.5 * (1 - d / 60)); boom(1 - d / 60); }
}

// ================= PARTICLES =================
const parts = [], partPool = [], partGeo = new THREE.IcosahedronGeometry(1, 0);
function spawn(x, y, z, vx, vy, vz, color, size, life, grow = 1, grav = 0) {
  if (parts.length > 600) return;
  let m = partPool.pop();
  if (!m) m = new THREE.Mesh(partGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  m.material.color.set(color); m.material.opacity = 1;
  m.position.set(x, y, z); m.scale.setScalar(size); scene.add(m);
  parts.push({ m, vx, vy, vz, life, max: life, size, grow, grav });
}
function updateParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life -= dt;
    if (p.life <= 0) { scene.remove(p.m); partPool.push(p.m); parts.splice(i, 1); continue; }
    p.vy -= p.grav * dt;
    p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
    const k = p.life / p.max;
    p.m.material.opacity = k; p.m.scale.setScalar(p.size * (1 + (1 - k) * p.grow));
  }
}

// ================= COLLISIONS BETWEEN KARTS =================
function kartCollisions() {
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

// ================= INPUT =================
const keys = {};
let usePressed = false, padUsePrev = false;
addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (!keys[e.code] && (e.code === 'KeyE' || e.code === 'KeyK')) usePressed = true;
  if (e.code === 'KeyR' && !keys.KeyR) respawn(player);
  if (e.code === 'KeyM' && !keys.KeyM) muted = !muted;
  if (e.code === 'Enter' && player.finished) location.reload();
  keys[e.code] = true; audioInit();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
addEventListener('pointerdown', audioInit);

function readPlayerInput() {
  const k = keys;
  let throttle = (k.KeyW || k.ArrowUp) ? 1 : (k.KeyS || k.ArrowDown) ? -1 : 0;
  let steer = ((k.KeyA || k.ArrowLeft) ? 1 : 0) - ((k.KeyD || k.ArrowRight) ? 1 : 0);
  let drift = !!(k.Space || k.ShiftLeft || k.ShiftRight);
  const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(Boolean) : null;
  if (gp) {
    const B = i => gp.buttons[i] && gp.buttons[i].pressed;
    const ax = gp.axes[0] || 0;
    if (Math.abs(ax) > 0.15) steer = -ax;
    if (B(14)) steer = 1; if (B(15)) steer = -1;
    if (B(0) || B(7)) throttle = 1; else if (B(1) || B(6)) throttle = -1;
    if (B(5) || B(4)) drift = true;
    const use = B(2) || B(3);
    if (use && !padUsePrev) usePressed = true;
    padUsePrev = use;
    if (B(9) && player.finished) location.reload();
  }
  Object.assign(player.input, { throttle, steer, drift });
}
function respawn(r) {
  const s = S[r.idx];
  r.pos.copy(s.p); r.heading = s.h; r.speed = 0; r.drift = 0; r.spin = 0;
}

// ================= AUDIO (synthesized, no sound files) =================
let actx = null, engOsc, engGain, muted = false;
function audioInit() {
  if (actx) return;
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    engOsc = actx.createOscillator(); engOsc.type = 'sawtooth';
    const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
    engGain = actx.createGain(); engGain.gain.value = 0;
    engOsc.connect(f).connect(engGain).connect(actx.destination); engOsc.start();
  } catch (e) { actx = null; }
}
function blip(freq, dur) {
  if (!actx || muted) return;
  const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
  o.type = 'square'; o.frequency.value = freq;
  g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur);
}
function noiseBurst(dur, vol, freq) {
  if (!actx || muted) return;
  const len = actx.sampleRate * dur | 0, buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
  src.buffer = buf; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
  src.connect(f).connect(g).connect(actx.destination); src.start();
}
const boom = v => noiseBurst(0.8, 0.5 * v, 500);
const whoosh = () => noiseBurst(0.5, 0.15, 2500);
function updateAudio() {
  if (!actx) return;
  const t = actx.currentTime;
  engOsc.frequency.setTargetAtTime(50 + Math.abs(player.speed) * 3 + (player.boost > 0 ? 35 : 0), t, 0.05);
  engGain.gain.setTargetAtTime(muted ? 0 : 0.035, t, 0.1);
}

// ================= HUD =================
const ordinal = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
const fmtTime = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
let msgTimer = 0;
function showMsg(html, dur) { $('center').innerHTML = html; msgTimer = dur; }

const mini = $('mini'), mctx = mini.getContext('2d');
let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
for (const s of S) { minX = Math.min(minX, s.p.x); maxX = Math.max(maxX, s.p.x); minZ = Math.min(minZ, s.p.z); maxZ = Math.max(maxZ, s.p.z); }
const mScale = 260 / Math.max(maxX - minX, maxZ - minZ);
const mx = x => 20 + (x - minX) * mScale, mz = z => 20 + (z - minZ) * mScale;
const trackPath = new Path2D();
S.forEach((s, i) => i ? trackPath.lineTo(mx(s.p.x), mz(s.p.z)) : trackPath.moveTo(mx(s.p.x), mz(s.p.z)));
trackPath.closePath();
const hex = c => '#' + c.toString(16).padStart(6, '0');

function updateHUD() {
  const sorted = [...racers].sort((a, b) =>
    (a.finished && b.finished) ? a.finishTime - b.finishTime : a.finished ? -1 : b.finished ? 1 : b.progress - a.progress);
  sorted.forEach((r, i) => r.rank = i);
  const place = player.rank + 1;
  $('pos').innerHTML = `${place}<sup>${ordinal(place).slice(-2)}</sup>`;
  $('lap').textContent = `${clamp(player.lap, 1, LAPS)}/${LAPS}`;
  $('time').textContent = fmtTime(player.finished ? player.finishTime : raceTime);
  $('speed').innerHTML = `${Math.round(Math.abs(player.speed) * 3)} <small>km/h</small>`;
  $('boostBar').style.width = clamp(player.boost / 2.2, 0, 1) * 100 + '%';
  const dc = player.driftCharge;
  $('driftBar').style.width = (player.drift ? clamp(dc / 1.6, 0, 1) * 100 : 0) + '%';
  $('driftBar').style.background = dc > 1.6 ? '#ff4fd8' : dc > 0.8 ? '#ffa500' : '#9ad7ff';
  const icons = Object.values(ICON);
  $('item').textContent = player.rolling > 0 ? icons[Math.floor(performance.now() / 70) % 3] : player.item ? ICON[player.item] : '';
  $('warn').style.display = missiles.some(m => m.target === player) ? 'block' : 'none';

  mctx.clearRect(0, 0, 300, 300);
  mctx.lineJoin = 'round';
  mctx.strokeStyle = 'rgba(0,0,0,.55)'; mctx.lineWidth = 14; mctx.stroke(trackPath);
  mctx.strokeStyle = '#e9e9e9'; mctx.lineWidth = 8; mctx.stroke(trackPath);
  mctx.fillStyle = '#111'; mctx.fillRect(mx(S[0].p.x) - 5, mz(S[0].p.z) - 5, 10, 10);
  for (const m of missiles) { mctx.fillStyle = '#ff2020'; mctx.beginPath(); mctx.arc(mx(m.pos.x), mz(m.pos.z), 4, 0, 7); mctx.fill(); }
  for (const r of racers) {
    mctx.fillStyle = hex(r.color); mctx.strokeStyle = '#fff'; mctx.lineWidth = r.isPlayer ? 4 : 2;
    mctx.beginPath(); mctx.arc(mx(r.pos.x), mz(r.pos.z), r.isPlayer ? 9 : 7, 0, 7); mctx.fill(); mctx.stroke();
  }
}

// ================= CAMERA =================
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
{
  const f = dirOf(player.heading);
  camPos.copy(player.pos).addScaledVector(f, -9).setY(4.2);
}
function updateCamera(dt) {
  const r = player, f = dirOf(r.heading);
  const desired = _v.copy(r.pos).addScaledVector(f, -9); desired.y = 4.2 + r.y * 0.5;
  camPos.lerp(desired, 1 - Math.pow(0.0004, dt));
  camera.position.copy(camPos);
  if (shake > 0) { camera.position.x += rnd(shake); camera.position.y += rnd(shake); shake = Math.max(0, shake - dt * 1.5); }
  camLook.copy(r.pos).addScaledVector(f, 6); camLook.y = 1.4;
  camera.lookAt(camLook);
  const fov = 68 + Math.max(0, r.speed) * 0.12 + (r.boost > 0 ? 10 : 0);
  camera.fov += (fov - camera.fov) * Math.min(1, 4 * dt); camera.updateProjectionMatrix();
  sun.position.set(r.pos.x + 40, 90, r.pos.z + 30); sun.target.position.copy(r.pos);
}

// ================= MAIN LOOP =================
showMsg('3', 1);
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = now / 1000;

  if (state === 'countdown') {
    countdown -= dt;
    const c = Math.ceil(countdown - 0.6);
    if (c < lastCount && c > 0) { lastCount = c; showMsg(String(c), 1); blip(440, 0.15); }
    if (countdown <= 0.6) { state = 'race'; showMsg('GO!', 0.9); blip(880, 0.3); }
  } else if (racers.some(r => !r.finished)) raceTime += dt;

  if (player.finished) aiInput(player, dt); else readPlayerInput();
  for (const r of racers) if (!r.isPlayer) aiInput(r, dt);

  for (const r of racers) {
    if (r.rolling > 0) { r.rolling -= dt; if (r.rolling <= 0) { r.item = r.pending; r.itemTimer = 1 + Math.random() * 3; if (r === player) blip(780, 0.1); } }
    updateRacer(r, dt);
  }
  if (usePressed) useItem(player);
  usePressed = false;

  kartCollisions();
  updateBoxesAndPads(dt, t);
  updateMissiles(dt);
  updateMines(dt);
  updateParts(dt);
  updateCamera(dt);
  updateHUD();
  updateAudio();

  if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) $('center').innerHTML = ''; }
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);
