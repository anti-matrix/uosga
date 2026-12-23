// ================= KART MODEL =================
// The shared chassis (rounded, chunky) with its driver, built with the toolkit in models/ and baked into one mesh:
// a kart is 2 draw calls, plus the exhaust glow, flames, shield and orbs while they show. The kart faces +Z.
// userData: body (tilts/spins), wheels [{ w, r }], fronts (steering pivots), wheel (steering wheel), exhaust (material
// that glows on boost), hot (its mesh), flames (meshes shown while boosting), joints (by name).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glowMat } from './engine.js';
import { canvasTex } from './utils.js';
import { bake } from './models/toy.js';
import { cometDriver } from './models/comet.js';
import { makeAnim } from './driver.js';
import { rbox, ball, loft, tube, capsule, lathe, plate, disc, deform, mirror, smooth, cut } from './models/shapes.js';

const DARK = 0x23232b, CARBON = 0x30303a, STEEL = 0xd4d8e2, TYRE = 0x1c1c21;
// wheel positions and sizes are part of the gameplay look: don't move them
const WHEELS = [[1.15, 1.25, 1], [-1.15, 1.25, 1], [1.2, -1.1, 0], [-1.2, -1.1, 0]];
const FAR = [[24, 0.5], [55, 0.3]];                       // cheaper models: from this many metres, at this detail
const PIPES = [0.36, -0.36], PIPE_END = [0.8, -1.98];     // exhaust ends: y, z

const flameTex = canvasTex(32, 64, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,220,1)'); gr.addColorStop(0.35, 'rgba(255,170,40,.9)'); gr.addColorStop(1, 'rgba(255,60,0,0)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(w / 2, h); g.quadraticCurveTo(0, h * 0.3, w / 2, 0); g.quadraticCurveTo(w, h * 0.3, w / 2, h); g.fill();
});
flameTex.wrapS = flameTex.wrapT = THREE.ClampToEdgeWrapping;
// blue-white nitrous flame, swapped in while a nitro tank burns
const nitroTex = canvasTex(32, 64, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(120,210,255,.95)'); gr.addColorStop(1, 'rgba(40,80,255,0)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(w / 2, h); g.quadraticCurveTo(0, h * 0.3, w / 2, 0); g.quadraticCurveTo(w, h * 0.3, w / 2, h); g.fill();
});
const nitroMat = new THREE.MeshBasicMaterial({ map: nitroTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });

const fireMat = new THREE.MeshBasicMaterial({ map: flameTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
const flameGeo = new THREE.PlaneGeometry(0.55, 1.1);
const hotGeo = mergeGeometries(PIPES.map(x => new THREE.CircleGeometry(0.135, 16).rotateY(Math.PI).rotateX(0.2).translate(x, PIPE_END[0] + 0.004, PIPE_END[1] - 0.05)));
let blobTex = null;
// orbit guard: one ball and its six spikes, shared by all karts
const orbGeo = new THREE.IcosahedronGeometry(0.42, 2), spikeGeo = mergeGeometries([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(d => {
  const v = new THREE.Vector3(...d); return new THREE.ConeGeometry(0.13, 0.4, 8).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v)).translate(...v.multiplyScalar(0.52).toArray());
}));
const orbMat = new THREE.MeshStandardMaterial({ color: 0x3dffb0, emissive: 0x12b070, emissiveIntensity: 1, roughness: 0.3 }), spikeMat = glowMat({ color: 0xeaffd0 }, 0.8);

// ---------- wheels ----------
function wheel(T, name, x, z, front, color, q) {
  const r = front ? 0.45 : 0.56, w = front ? 0.42 : 0.56, out = Math.sign(x), h = w / 2, side = [0, 0, -90 * out];
  T.joint(name, 'body', x, r, z); T.joint(name + 'spin', name);
  const J = name + 'spin', lugs = 10;
  const far = q < 0.4;
  // fat tyre: round shoulders with tread blocks cut into them, two grooves round the middle (open inside: the rim covers it)
  const tread = far ? [[r * 0.62, -h], [r * 0.95, -h * 0.9], [r, 0], [r * 0.95, h * 0.9], [r * 0.62, h]]
    : [[r * 0.64, -h * 0.75], [r * 0.82, -h], [r * 0.95, -h * 0.82], [r, -h * 0.5], [r, -h * 0.2], [r * 0.95, -h * 0.1], [r * 0.95, h * 0.1], [r, h * 0.2], [r, h * 0.5], [r * 0.95, h * 0.82], [r * 0.82, h], [r * 0.62, h * 0.7]];
  T.add(J, cut(lathe(tread, 28, { soft: false, q, fn: (a, k, p) => { const e = Math.abs(p.y) / h; if (q > 0.7 && e > 0.3 && e < 0.97 && p.x > r * 0.86 && Math.round(a / (Math.PI * 2) * lugs * 3) % 3 === 0) p.x -= 0.035; } }),
    (X, Y, Z) => Math.hypot(X, Z) > r * 0.45 || Y < 0), TYRE, 'rubber', { rot: side });
  // dished rim (outside only), five fat spokes, painted cap
  T.add(J, cut(lathe(far ? [[r * 0.66, h * 0.8], [r * 0.6, h * 0.98], [0, h * 0.5]] : [[r * 0.66, h * 0.7], [r * 0.64, h * 0.98], [r * 0.57, h * 0.96], [r * 0.5, h * 0.5], [r * 0.36, h * 0.35], [0, h * 0.35]], 20, { soft: false, q }), (X, Y) => far || Y > h * 0.3 + 0.001 && Y < h * 0.699 || Y > h * 0.71), STEEL, 'metal', { rot: side });
  for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; T.add(J, cut(ball(0.05, r * 0.23, r * 0.1, 2, q), X => X * out > -0.01), color, 'vinyl', { at: [out * h * 0.68, Math.cos(a) * r * 0.32, Math.sin(a) * r * 0.32], rot: [k * 72, 0, 0] }); }
  T.add(J, cut(ball(0.07, r * 0.2, r * 0.2, 3, q), X => X * out > -0.02), STEEL, 'metal', { at: [out * h * 0.86, 0, 0] });
}

// ---------- chassis ----------
function chassis(T, color, suit, number, q) {
  const B = 'body', both = (geo, c, s, o) => { T.add(B, geo, c, s, o); T.add(B, mirror(geo), c, s, { ...o, at: [-o.at[0], o.at[1], o.at[2]], rot: o.rot && [o.rot[0], -o.rot[1], -o.rot[2]] }); };
  T.add(B, rbox(1.86, 0.16, 3.3, 0.08, q * 0.5), CARBON, 'matte', { at: [0, 0.32, 0] });
  // tub: one smooth body from the round nose to the engine
  T.add(B, cut(loft([[2.36, 0.52, 0.08, 0.05, 2], [2.32, 0.52, 0.26, 0.15, 2.2], [2.16, 0.53, 0.43, 0.25, 2.4], [1.8, 0.56, 0.54, 0.3, 2.6], [1.2, 0.61, 0.62, 0.33, 2.8], [0.6, 0.65, 0.66, 0.34, 3], [-0.1, 0.66, 0.7, 0.36, 3.2], [-0.8, 0.64, 0.66, 0.34, 3.2], [-1.0, 0.63, 0.6, 0.3, 3], [-1.06, 0.62, 0.45, 0.2, 2.6]], 28, 22, q), (X, Y, Z) => Y > 0.36 || Z > 1.6), color, 'vinyl');
  // raised stripe down the nose, in the suit's colour
  T.add(B, loft([[2.3, 0.6, 0.05, 0.02, 3], [2.2, 0.72, 0.13, 0.04, 3], [1.8, 0.85, 0.17, 0.04, 3], [1.2, 0.935, 0.19, 0.04, 3], [0.7, 0.98, 0.2, 0.04, 3]], 14, 10, q), suit, 'vinyl');
  // number: a white roundel standing on the nose
  T.add(B, lathe([[0, 0], [0.29, 0], [0.31, 0.03], [0.29, 0.06], [0, 0.06]], 28, { soft: false, q }), suit, 'vinyl', { at: [0, 0.905, 1.495], rot: [10, 0, 0] });
  T.add(B, disc(0.255, 0.255, 28, q), 0xffffff, 'vinyl', { at: [0, 0.968, 1.507], rot: [-80, 0, 0], cell: 'n' + number, uv: p => [0.5 + p.x / 0.51, 0.5 + p.y / 0.51] });
  // cockpit: padded rim round a dark hole
  const rimPts = Array.from({ length: 12 }, (_, i) => { const a = i / 12 * Math.PI * 2; return [Math.cos(a) * 0.52, 1.0 + 0.07 * Math.cos(a) ** 2 - 0.05 * Math.sin(a), 0.02 + Math.sin(a) * 0.68]; });
  T.add(B, tube(rimPts, 0.1, { closed: true, steps: 30, per: 8, q }), DARK, 'rubber');
  T.add(B, disc(0.5, 0.66, 24, q), 0x0c0c12, 'matte', { at: [0, 0.985, 0.02], rot: [-90, 0, 0] });
  // seat back
  T.add(B, deform(rbox(0.86, 0.8, 0.22, 0.1, q), p => { p.x *= 1 - 0.22 * smooth(0, 0.4, p.y); p.z += 0.25 * p.x * p.x; }), DARK, 'rubber', { at: [0, 1.16, -0.68], rot: [-8, 0, 0] });
  // side pods with a scoop and a stripe
  both(cut(loft([[0.78, 0.55, 0.16, 0.15, 2.6], [0.74, 0.55, 0.23, 0.21, 3], [0.3, 0.56, 0.27, 0.23, 3], [-0.4, 0.55, 0.26, 0.22, 3], [-0.72, 0.52, 0.17, 0.15, 2.6], [-0.78, 0.52, 0.06, 0.06, 2]], 18, 14, q), X => X > -0.2), color, 'vinyl', { at: [0.86, 0, 0] });
  both(disc(0.17, 0.14, 18, q), 0x0c0c12, 'matte', { at: [0.86, 0.55, 0.785] });
  both(rbox(0.05, 0.12, 0.95, 0.024, q * 0.5), suit, 'vinyl', { at: [1.115, 0.58, -0.02] });
  // axles
  for (const s of [1, -1]) for (const [y, z, x] of [[0.52, 1.36, 0.98], [0.4, 1.12, 0.98], [0.56, -1.1, 0.98]]) T.add(B, tube([[s * 0.4, y + 0.06, z], [s * 0.7, y + 0.03, z], [s * x, y, z > 0 ? 1.25 : z]], 0.05, { steps: 3, per: 6, q, round: false }), DARK, 'metal');
  // front bumper: a fat bar with round ends
  T.add(B, tube([[-1.08, 0.36, 2.26], [-0.6, 0.36, 2.42], [0, 0.36, 2.48], [0.6, 0.36, 2.42], [1.08, 0.36, 2.26]], [0.1, 0.12, 0.13, 0.12, 0.1], { steps: 16, per: 10, q }), CARBON, 'matte');
  both(ball(0.13, 0.17, 0.2, 3, q), color, 'vinyl', { at: [1.08, 0.38, 2.26] });
  // engine: block, two finned cylinders, fat curved pipes
  T.add(B, rbox(0.98, 0.46, 0.66, 0.12, q * 0.5), 0x4a4a56, 'metal', { at: [0, 0.72, -1.2] });
  both(lathe([[0, 0], [0.15, 0], ...(q < 0.4 ? [] : [0, 1, 2]).flatMap(k => [[0.15, 0.04 + k * 0.08], [0.2, 0.055 + k * 0.08], [0.2, 0.085 + k * 0.08], [0.15, 0.1 + k * 0.08]]), [0.13, 0.3], [0, 0.31]], 10, { soft: false, q }), STEEL, 'metal', { at: [0.24, 0.9, -1.2], rot: [0, 0, -14] });
  for (const x of PIPES) {
    const s = Math.sign(x);
    T.add(B, tube([[x + s * 0.2, 0.78, -1.15], [x + s * 0.2, 0.72, -1.45], [x + s * 0.06, 0.74, -1.7], [x, PIPE_END[0], PIPE_END[1]]], [0.09, 0.1, 0.12, 0.165], { steps: 12, per: 14, q, round: false }), STEEL, 'chrome');
    T.add(B, lathe([[0.12, -0.02], [0.165, -0.02], [0.18, 0.01], [0.165, 0.04], [0.12, 0.03]], 16, { q, steps: 6, closed: true }), STEEL, 'chrome', { at: [x, PIPE_END[0], PIPE_END[1]], rot: [-78, 0, 0] });
    T.add(B, disc(0.135, 0.135, 16, q), 0x101014, 'matte', { at: [x, PIPE_END[0] + 0.004, PIPE_END[1] - 0.04], rot: [12, 180, 0] });
  }
  T.add(B, tube([[-0.86, 0.42, -1.72], [0, 0.42, -1.86], [0.86, 0.42, -1.72]], 0.11, { steps: 12, per: 10, q }), DARK, 'rubber');
  // rear wing: low and swept, so the driver stays in view; its upright edge carries the badge
  both(rbox(0.09, 0.5, 0.2, 0.04, q * 0.5), DARK, 'matte', { at: [0.62, 1.0, -1.58], rot: [-10, 0, 0] });
  const sweep = p => { p.z += 0.12 * p.x * p.x; p.y += 0.06 * p.x * p.x; };
  T.add(B, deform(rbox(2.1, 0.09, 0.5, 0.044, q), sweep), color, 'vinyl', { at: [0, 1.22, -1.66] });
  T.add(B, deform(rbox(2.1, 0.36, 0.09, 0.044, q), sweep), color, 'vinyl', { at: [0, 1.36, -1.88], rot: [10, 0, 0] });
  both(deform(rbox(0.62, 0.09, 0.03, 0.014, q * 0.5), p => { p.z += 0.12 * (p.x + 0.62) ** 2; p.y += 0.06 * (p.x + 0.62) ** 2; }), 0xffffff, 'vinyl', { at: [0.62, 1.36, -1.93], rot: [10, 0, 0] });
  both(ball(0.07, 0.27, 0.34, 4, q), suit, 'vinyl', { at: [1.07, 1.35, -1.6] });
  const b = 0.2, sq = Array.from({ length: 28 }, (_, i) => { const a = i / 28 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** 0.42 * b, Math.sign(s) * Math.abs(s) ** 0.42 * b]; });
  T.add(B, plate(sq, 0.04, 0.012, { curve: false, q }), 0xffffff, 'vinyl', { at: [0, 1.37, -1.95], rot: [-10, 180, 0], cell: 'badge', uv: p => [0.5 + p.x / 0.43, 0.5 + p.y / 0.43] });
}
// steering wheel on its own joint: turns with the front wheels
function steering(T, q) {
  T.add('body', capsule(0.045, 0.5, q), DARK, 'matte', { at: [0, 1.04, 0.6], rot: [-52, 0, 0] });
  const j = T.joint('wheel', 'body', 0, 1.2, 0.42); j.rotation.x = 0.62;           // its axis points at the driver
  T.add('wheel', tube(Array.from({ length: 10 }, (_, i) => { const a = i / 10 * Math.PI * 2; return [Math.cos(a) * 0.27, Math.sin(a) * 0.23, 0]; }), 0.05, { closed: true, steps: 20, per: 7, q }), DARK, 'rubber');
  T.add('wheel', rbox(0.5, 0.08, 0.05, 0.024, q * 0.5), STEEL, 'satin'); T.add('wheel', ball(0.08, 0.08, 0.05, 4, q), 0xffc21a, 'vinyl');
}

// ---------- the plain helmet driver, until each racer has a character ----------
function helmetDriver(T, color, suit, q) {
  const B = 'body';
  T.add(B, lathe([[0, 0], [0.4, 0], [0.44, 0.2], [0.38, 0.55], [0.24, 0.72], [0, 0.76]], 20, { q }), suit, 'cloth', { at: [0, 0.85, -0.3] });
  for (const s of [1, -1]) {
    T.add(B, tube([[s * 0.36, 1.42, -0.22], [s * 0.5, 1.2, 0.05], [s * 0.27, 1.2, 0.36]], [0.13, 0.12, 0.09], { steps: 8, per: 10, q }), suit, 'cloth');
    T.add(B, ball(0.12, 0.12, 0.12, 4, q), DARK, 'rubber', { at: [s * 0.26, 1.21, 0.4] });
  }
  T.add(B, ball(0.44, 0.44, 0.46, 9, q), color, 'vinyl', { at: [0, 1.86, -0.3] });
  T.add(B, ball(0.37, 0.17, 0.3, 7, q), 0x0e141c, 'gloss', { at: [0, 1.88, -0.12] });
  T.add(B, loft([[-0.47, 0, 0.09, 0.1, 3], [-0.3, 0, 0.1, 0.36, 3], [0, 0, 0.1, 0.465, 3], [0.3, 0.02, 0.1, 0.34, 3], [0.42, 0.24, 0.08, 0.03, 3]], 16, 12, q), 0xffffff, 'vinyl', { at: [0, 1.86, -0.3] });
  T.add(B, rbox(0.09, 0.26, 0.44, 0.04, q), color, 'vinyl', { at: [0, 2.32, -0.42] });
}

const CHARS = { comet: cometDriver };

export function makeKart(color, suit, number = 1, char = null) {
  const g = new THREE.Group();
  const { toy, lod } = bake(g, (T, q) => {
    T.joint('body', null);
    chassis(T, color, suit, number, q); steering(T, q);
    WHEELS.forEach(([x, z, f], i) => wheel(T, 'w' + i, x, z, f, color, q));
    if (CHARS[char]) CHARS[char](T, q); else helmetDriver(T, color, suit, q);
  }, 4.2, FAR);
  const J = toy.names; if (J.dizzy) J.dizzy.scale.setScalar(0.001);
  const body = J.body;
  const wheels = WHEELS.map(([, , f], i) => ({ w: J[`w${i}spin`], r: f ? 0.45 : 0.56 })), fronts = [J.w0, J.w1];
  // exhaust glow: hot discs in the pipes, only drawn while they glow
  const exhaust = new THREE.MeshStandardMaterial({ color: 0x17171c, roughness: 0.7, emissive: 0xff5a00, emissiveIntensity: 0 });
  const hot = new THREE.Mesh(hotGeo, exhaust); hot.visible = false; body.add(hot);
  const flames = PIPES.map(x => {
    const fl = new THREE.Mesh(flameGeo, fireMat);
    fl.rotation.x = -Math.PI / 2 - 0.25; fl.position.set(x, 0.7, -2.5); fl.visible = false; fl.userData = { fire: fireMat, nitro: nitroMat }; body.add(fl); return fl;
  });
  // soft contact shadow so karts stay grounded visually even when the shadow map is far away
  blobTex ||= canvasTex(64, 64, (c, w, h) => { const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 4.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
  blob.position.y = 0.04; g.add(blob);
  // shield bubble (shown while the shield item is up)
  const shield = new THREE.Mesh(new THREE.SphereGeometry(2.6, 24, 16), new THREE.MeshBasicMaterial({ color: 0x7fe0ff, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
  shield.position.y = 1.0; shield.visible = false; g.add(shield);
  // orbit guard: three glowing spiked orbs (racer.js moves them, one disappears per hit)
  const guard = new THREE.Group(); guard.position.y = 1.0; guard.visible = false; g.add(guard);
  for (let k = 0; k < 3; k++) {
    const orb = new THREE.Group(); orb.add(new THREE.Mesh(orbGeo, orbMat), new THREE.Mesh(spikeGeo, spikeMat));
    guard.add(orb);
  }
  g.userData = { body, wheels, fronts, wheel: J.wheel, exhaust, hot, flames, blob, shield, guard, joints: J, lod, sizes: toy.sizes, anim: CHARS[char] ? makeAnim() : null };
  return g;
}
