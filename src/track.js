// ================= TRACK =================
// Builds the current race from a TRACKS entry: samples S[], feature flags, road meshes.
// Everything built here lives in track.group so a track switch can dispose it in one go.
import * as THREE from 'three';
import { N, REF_SPACING } from './config.js';
import { scene } from './engine.js';
import { canvasTex } from './utils.js';
import { roadTex, curbTex, wallTex, skirtTex } from './themes.js';
import logoUrl from '../docs/uosga-wordmark.svg';

const logoImg = new Image(); logoImg.src = logoUrl;   // painted on the start banner

// S[i]: p position (y = road height), t flat unit tangent (xz), side = left vector, d distance,
// h heading, slope dy/ds. The array object never changes, only its contents.
export const S = [];

export const track = {
  def: null, theme: null, index: 0,
  W: 26,            // drivable road width
  len: 0, spacing: 1,
  k: 1,             // REF_SPACING / spacing: multiply sample counts tuned on the original track by this
  laps: 3,
  group: null,      // THREE.Group with every mesh of this track
  ctrlIdx: [],      // nearest sample of each control point
  gap: new Uint8Array(N), hidden: new Uint8Array(N), ice: new Uint8Array(N),
  warps: [],        // { from, to } sample indices: entering `from` puts you at `to`
  gaps: [],         // { start, end, ramp } sample indices
  strips: [],       // full-width boost strips (sample indices)
};

// ---------- helpers ----------
export const wrap = i => ((i % N) + N) % N;
export const samplesFor = metres => Math.round(metres / track.spacing);
// a position along the lap: fraction 0..1, or [ctrlIndex, metres]
export function at(spec) {
  if (typeof spec === 'number') return wrap(Math.round(spec * N));
  return wrap(track.ctrlIdx[spec[0]] + samplesFor(spec[1] || 0));
}
export const latOf = f => f * (track.W / 2 - 2);
export const solidAt = i => !track.gap[i] && !track.hidden[i];

// windowed search for the nearest sample around the last known index (xz distance only)
export function nearestIdx(pos, start, back = 25, fwd = 45) {
  let best = start, bd = Infinity;
  for (let k = -back; k <= fwd; k++) {
    const i = (start + k + N) % N, p = S[i].p, d = (p.x - pos.x) ** 2 + (p.z - pos.z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

// road height under (x, z) near sample i (the road is flat across its width)
export function groundAt(i, x, z) {
  const s = S[i], along = (x - s.p.x) * s.t.x + (z - s.p.z) * s.t.z;
  const o = S[along >= 0 ? (i + 1) % N : (i - 1 + N) % N];
  const seg = Math.hypot(o.p.x - s.p.x, o.p.z - s.p.z) || 1;
  return s.p.y + (o.p.y - s.p.y) * Math.min(1, Math.abs(along) / seg);
}

export function placeOnTrack(obj, i, lat, y = 0) {
  const s = S[wrap(i)];
  obj.position.copy(s.p).addScaledVector(s.side, lat); obj.position.y = s.p.y + y;
  obj.rotation.y = s.h;
}

export function disposeGroup(g) {
  g.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) { for (const k of ['map', 'bumpMap', 'emissiveMap', 'alphaMap']) if (m[k]) m[k].dispose(); m.dispose(); }
  });
  scene.remove(g);
}

// ---------- building ----------
// a strip that follows the track between two lateral offsets (y offsets are relative to the road);
// segments without road (gaps, warps) are skipped unless opts.only(i, next) says otherwise
export function ribbon(offA, offB, yA, yB, vScale, mat, opts = {}) {
  const keep = opts.only || ((i, j) => solidAt(i) && solidAt(j));
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const s = S[i % N], v = (i === N ? track.len : s.d) / vScale;
    const oa = typeof offA === 'function' ? offA(s) : offA, ob = typeof offB === 'function' ? offB(s) : offB;
    const ya = typeof yA === 'function' ? yA(s) : s.p.y + yA, yb = typeof yB === 'function' ? yB(s) : s.p.y + yB;
    pos.push(s.p.x + s.side.x * oa, ya, s.p.z + s.side.z * oa, s.p.x + s.side.x * ob, yb, s.p.z + s.side.z * ob);
    uv.push(0, v, opts.uScale ? Math.abs(ya - yb) / opts.uScale + 0.001 : 1, v);
    if (i < N && keep(i, (i + 1) % N)) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; track.group.add(m);
  return m;
}

export function buildTrack(def, theme, index) {
  if (track.group) disposeGroup(track.group);
  track.group = new THREE.Group(); scene.add(track.group);
  Object.assign(track, { def, theme, index, W: def.width, laps: def.laps || 3 });
  track.gap.fill(0); track.hidden.fill(0); track.ice.fill(0);

  // samples
  const curve = new THREE.CatmullRomCurve3(def.ctrl.map(p => new THREE.Vector3(p[0], p[2] || 0, p[1])), true, 'centripetal');
  const pts = curve.getSpacedPoints(N);
  S.length = 0;
  for (let i = 0; i < N; i++) {
    const t = curve.getTangentAt(i / N); const tf = new THREE.Vector3(t.x, 0, t.z).normalize();
    S.push({ p: pts[i].clone(), t: tf, side: new THREE.Vector3(tf.z, 0, -tf.x), d: 0, h: Math.atan2(tf.x, tf.z), slope: 0 });
  }
  let dist = 0;
  for (let i = 1; i < N; i++) { dist += S[i].p.distanceTo(S[i - 1].p); S[i].d = dist; }
  track.len = dist + S[N - 1].p.distanceTo(S[0].p);
  track.spacing = track.len / N;
  track.k = REF_SPACING / track.spacing;
  track.ctrlIdx = def.ctrl.map(c => {
    let b = 0, bd = Infinity;
    S.forEach((s, i) => { const q = (s.p.x - c[0]) ** 2 + (s.p.z - c[1]) ** 2 + (s.p.y - (c[2] || 0)) ** 2; if (q < bd) { bd = q; b = i; } });
    return b;
  });

  // features that change the road itself
  track.warps = (def.warps || []).map(ci => {
    const from = track.ctrlIdx[ci], to = track.ctrlIdx[(ci + 1) % def.ctrl.length];
    for (let i = wrap(from + 1); i !== to; i = wrap(i + 1)) track.hidden[i] = 1;
    return { from, to };
  });
  track.gaps = (def.gaps || []).map(([spec, len]) => {
    const start = at(spec), end = wrap(start + samplesFor(len)), ramp = samplesFor(13);
    for (let i = start; i !== end; i = wrap(i + 1)) track.gap[i] = 1;
    for (let k = 0; k <= ramp; k++) { const u = k / ramp; S[wrap(start - ramp + k)].p.y += 1.7 * u * u; } // launch ramp
    return { start, end, ramp };
  });
  // kicker ramps without a gap: the road rises for 13 m then drops back, so karts fly off the lip
  for (const spec of def.ramps || []) {
    const lip = at(spec), ramp = samplesFor(13);
    for (let k = 0; k <= ramp; k++) { const u = k / ramp; S[wrap(lip - ramp + k)].p.y += 1.5 * u * u; }
  }
  track.strips = [...track.gaps.map(g => wrap(g.start - g.ramp - samplesFor(40))), ...(def.strips || []).map(at)];
  for (const [spec, len] of def.ice || []) { const a = at(spec), n = samplesFor(len); for (let k = 0; k < n; k++) track.ice[wrap(a + k)] = 1; }
  for (let i = 0; i < N; i++) {
    const a = S[i].p, b = S[(i + 1) % N].p;
    S[i].slope = (b.y - a.y) / (Math.hypot(b.x - a.x, b.z - a.z) || 1);
  }

  buildRoad(theme);
  buildGantry(theme);
  return track;
}

function buildRoad(theme) {
  const W = track.W, edge = W / 2 + 1.6, side2 = THREE.DoubleSide;
  const rt = roadTex(theme); rt.repeat.set(1, 1);
  const neon = !!theme.road.neon;
  ribbon(W / 2, -W / 2, 0.02, 0.02, 18, new THREE.MeshStandardMaterial({
    map: rt, bumpMap: rt, bumpScale: 0.04, roughness: neon ? 0.35 : 0.88, metalness: neon ? 0.3 : 0,
    emissive: neon ? 0x2a1050 : 0x000000, emissiveMap: neon ? rt : null, side: side2,
  }));
  const curbMat = new THREE.MeshStandardMaterial({ map: curbTex(theme), roughness: 0.6, side: side2, emissive: neon ? 0x401050 : 0 });
  ribbon(edge, W / 2, 0.05, 0.05, 5, curbMat);
  ribbon(-W / 2, -edge, 0.05, 0.05, 5, curbMat);
  const wt = wallTex(theme);
  const wallMat = new THREE.MeshStandardMaterial({
    map: wt, roughness: 0.6, side: side2,
    transparent: theme.wall === 'neon', opacity: theme.wall === 'neon' ? 0.85 : 1,
    emissive: theme.wall === 'neon' ? 0xffffff : 0, emissiveMap: theme.wall === 'neon' ? wt : null, emissiveIntensity: 0.6,
  });
  for (const o of [edge, -edge]) { const wm = ribbon(o, o, 0, 1.2, 8, wallMat); wm.castShadow = true; }
  // wall tops (a thin cap so walls look solid from above)
  const capMat = new THREE.MeshStandardMaterial({ color: theme.wall === 'neon' ? 0x2ff0ff : 0xdddddd, roughness: 0.5, emissive: theme.wall === 'neon' ? 0x1a8090 : 0 });
  ribbon(edge + 0.35, edge, 1.2, 1.2, 8, capMat); ribbon(-edge, -edge - 0.35, 1.2, 1.2, 8, capMat);

  // embankments / undersides
  const st = skirtTex(theme);
  const skirtMat = new THREE.MeshStandardMaterial({ map: st, bumpMap: st, bumpScale: 0.08, roughness: 0.95, side: side2, flatShading: false });
  const out = edge + 0.35;
  if (theme.base === 'void') {
    const under = s => s.p.y - 3.5;
    ribbon(out, W * 0.32, 0, under, 10, skirtMat);
    ribbon(-W * 0.32, -out, under, 0, 10, skirtMat);
    ribbon(W * 0.32, -W * 0.32, under, under, 10, skirtMat);
  } else {
    const baseY = theme.base === 'lava' ? -3.4 : -0.6;
    const spread = s => Math.max(0, s.p.y - baseY) * 0.9 + 1.5;
    ribbon(out, s => out + spread(s), 0, () => baseY, 14, skirtMat);
    ribbon(s => -out - spread(s), -out, () => baseY, 0, 14, skirtMat);
  }
}

function buildGantry(theme) {
  const W = track.W;
  const checkTex = canvasTex(128, 32, (g) => {
    for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); }
  });
  checkTex.repeat.set(W / 18, 1);
  const startLine = new THREE.Mesh(new THREE.PlaneGeometry(W, 3).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: checkTex }));
  placeOnTrack(startLine, 0, 0, 0.06); track.group.add(startLine);
  const g = new THREE.Group(); placeOnTrack(g, 0, 0, 0); track.group.add(g);
  const postM = new THREE.MeshStandardMaterial({ color: 0x333a44, metalness: 0.5, roughness: 0.4 });
  for (const x of [W / 2 + 2.8, -W / 2 - 2.8]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.9, 9, 0.9), postM); p.position.set(x, 4.5, 0); p.castShadow = true; g.add(p);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 1.6), postM); foot.position.set(x, 0.25, 0); g.add(foot);
  }
  // banner, drawn in centimetres so nothing gets stretched
  const bw = (W + 6.5) * 100;
  const drawBanner = (c, w, h) => {
    c.setTransform(w / bw, 0, 0, h / 200, 0, 0);
    for (let x = 0; x * 25 < bw; x++) for (let y = 0; y < 8; y++) { c.fillStyle = (x + y) % 2 ? '#111' : '#fff'; c.fillRect(x * 25, y * 25, 25, 25); }
    c.fillStyle = '#14102e'; c.fillRect(bw / 2 - 650, 0, 1300, 200);
    if (logoImg.complete && logoImg.naturalWidth) c.drawImage(logoImg, bw / 2 - 605, 8, 661, 184);
    c.fillStyle = '#fff'; c.font = 'italic 900 135px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('START', bw / 2 + 345, 106, 500);
  };
  const bannerTex = canvasTex(2048, 128, drawBanner);
  if (!logoImg.complete) logoImg.addEventListener('load', () => { const b = bannerTex.image; drawBanner(b.getContext('2d'), b.width, b.height); bannerTex.needsUpdate = true; }, { once: true });
  bannerTex.wrapS = bannerTex.wrapT = THREE.ClampToEdgeWrapping;
  const bm = new THREE.MeshStandardMaterial({ map: bannerTex, emissive: 0x222222 });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(W + 6.5, 2, 0.5), [postM, postM, postM, postM, bm, bm]);
  banner.position.y = 9; banner.castShadow = true; g.add(banner);
  // start lights
  const lights = [];
  for (let k = 0; k < 3; k++) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0x000000 }));
    l.position.set(-1.6 + k * 1.6, 7.4, -0.4); g.add(l); lights.push(l);
  }
  track.startLights = lights;
}
