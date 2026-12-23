// ================= COMET =================
// A space cat behind a carved toy mask: orange with blue, a gold star between the brows with its tail
// running up the forehead. The mask is a real relief: carve() cuts the grooves, brows and muzzle into it, place()
// wraps it round the head, and the paint sits on the same sheet, exactly on top of the carving.
import * as THREE from 'three';
import { paintCell } from './toy.js';
import { ball, lathe, loft, capsule, tube, deform, smooth, mix, plate, maskGeo, band, cut } from './shapes.js';

const ORANGE = 0xff7a00, DEEP = 0xd95a00, BLUE = 0x2255ff, NIGHT = 0x14102e, CREAM = 0xffe6c4, GOLD = 0xffc21a, PINK = 0xff6aa8;
const EYE = { x: 0.215, y: 0.03, z: 0.335, r: 0.195 };                      // eyeballs
const SPAN = 0.74;                                                         // the painted square covers -SPAN..SPAN

// distance from (x, y) to a line a-b, and a soft bump/groove along it
const seg = (x, y, [ax, ay], [bx, by]) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - ax - dx * t, y - ay - dy * t); };
const line = (x, y, a, b, w) => Math.exp(-((seg(x, y, a, b) / w) ** 2));
const hill = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);
// shared by the carving and the paint (right half, mirrored)
const BROW = [[0.1, 0.235], [0.26, 0.305], [0.43, 0.285]], WHISK = [[[0.36, -0.12], [0.56, -0.07]], [[0.35, -0.21], [0.55, -0.21]], [[0.32, -0.3], [0.47, -0.35]]];
const TAIL = [[[0, 0.33], [0, 0.5]], [[0.075, 0.32], [0.1, 0.48]]];

const socket = (x, y) => { const dx = (x - EYE.x) / 0.17, dy = (y - EYE.y - (x - EYE.x) * 0.25) / 0.175; return Math.hypot(dx, dy); };      // 1 = edge
function carve(X, y) {
  const x = Math.abs(X);
  let z = 0.15 * hill(x, y, 0.075, -0.2, 0.115, 0.095);                      // muzzle: two soft lobes
  z += 0.05 * Math.exp(-((x / 0.075) ** 2)) * smooth(-0.2, -0.05, y) * smooth(0.3, 0.12, y);   // bridge of the nose
  z += 0.06 * hill(x, y, 0.4, -0.18, 0.15, 0.13);                            // cheeks
  z += 0.095 * Math.max(line(x, y, BROW[0], BROW[1], 0.068), line(x, y, BROW[1], BROW[2], 0.064));   // brows
  z += 0.04 * hill(x, y, 0, -0.4, 0.13, 0.07);                               // chin
  for (const [a, b] of WHISK) z -= 0.03 * line(x, y, a, b, 0.026);
  for (const [a, b] of TAIL) z -= 0.028 * line(x, y, a, b, 0.024);
  z -= 0.045 * line(x, y, [0, -0.17], [0, -0.29], 0.018) + 0.035 * line(x, y, [0, -0.29], [0.13, -0.325], 0.02);   // mouth
  return z * smooth(0.98, 1.28, socket(x, y));                                // calm round the eyes, so the collars sit flush
}
// outline of the mask: radius by angle (0 = right side, 90 = up)
const deg = a => { const d = a * 180 / Math.PI; return -(Math.abs(((d + 90) % 360 + 360) % 360 - 180) - 90); };                   // left = right
function outline(a) {
  const d = deg(a), P = [[-90, 0.485], [-60, 0.5], [-30, 0.56], [0, 0.585], [30, 0.575], [60, 0.53], [90, 0.51]];
  let k = 0; while (k < P.length - 2 && d > P[k + 1][0]) k++;
  return mix(P[k][1], P[k + 1][1], smooth(P[k][0], P[k + 1][0], d));
}
// two cheek tufts on each side, and how far back the edge sits: it follows the head, furthest back at the cheeks
const tuft = a => { const d = deg(a); return 0.085 * Math.exp(-(((d + 27) / 10) ** 2)) + 0.075 * Math.exp(-(((d - 2) / 9) ** 2)); };
const edgeZ = a => 0.13 - 0.1 * Math.cos(a) ** 2;
// The mask is a round sheet wrapped over a dome: the middle is flat on to the front, so the paint lands exactly on the
// carving there, and the outer part bends back round the head without stretching. SHEET = its size in outlines.
const SHEET = 1.2, DOME = 0.54;
function place(u, v, h = carve(u, v)) {
  const a = Math.atan2(v, u), R = outline(a), s = Math.hypot(u, v) / R, t = s < 0.7 ? Math.asin(s) : 0.775 + (s - 0.7) * 1.35, k = smooth(0.55, 1.1, s);
  const r = Math.sin(t) * (R + tuft(a) * smooth(0.7, 1.15, s)) + h * k * Math.sin(t), z0 = edgeZ(a);
  return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z0 + (DOME - z0) * Math.cos(t) + h * (1 - k + k * Math.cos(t)));
}
const relief = (x, y) => place(x, y).z;

// ---------- paint ----------
paintCell('comet', [0, 480, 512, 512], (g, w) => {
  const X = x => (0.5 + x / SPAN / 2) * w, Y = y => (0.5 - y / SPAN / 2) * w, L = l => l / SPAN / 2 * w, css = c => '#' + c.toString(16).padStart(6, '0');
  const stroke = (pts, width, c) => { for (const s of [1, -1]) { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(X(s * x), Y(y)) : g.moveTo(X(s * x), Y(y)))); g.lineWidth = L(width); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = c; g.stroke(); } };
  const blob = (x, y, rx, ry, c, rot = 0) => { for (const s of [1, -1]) { g.beginPath(); g.ellipse(X(s * x), Y(y), L(rx), L(ry), s * rot, 0, 7); g.fillStyle = c; g.fill(); } };
  g.fillStyle = css(ORANGE); g.fillRect(0, 0, w, w);
  const sh = g.createRadialGradient(X(0), Y(0.05), L(0.3), X(0), Y(0), L(0.68)); sh.addColorStop(0, 'rgba(190,60,0,0)'); sh.addColorStop(1, 'rgba(190,60,0,.75)'); g.fillStyle = sh; g.fillRect(0, 0, w, w);
  // cream lower face: muzzle, chin and cheeks
  g.fillStyle = css(CREAM); g.beginPath(); g.moveTo(X(0), Y(0.0));
  g.bezierCurveTo(X(0.1), Y(-0.06), X(0.16), Y(-0.1), X(0.3), Y(-0.1)); g.bezierCurveTo(X(0.42), Y(-0.1), X(0.5), Y(-0.2), X(0.74), Y(-0.3)); g.lineTo(X(0.74), Y(-0.74)); g.lineTo(X(-0.74), Y(-0.74)); g.lineTo(X(-0.74), Y(-0.3));
  g.bezierCurveTo(X(-0.5), Y(-0.2), X(-0.42), Y(-0.1), X(-0.3), Y(-0.1)); g.bezierCurveTo(X(-0.16), Y(-0.1), X(-0.1), Y(-0.06), X(0), Y(0)); g.fill();
  // eye surrounds: blue flash sweeping outwards, night-coloured liner
  g.fillStyle = css(BLUE);
  for (const s of [1, -1]) { g.beginPath(); g.moveTo(X(s * 0.06), Y(-0.03)); g.bezierCurveTo(X(s * 0.02), Y(0.2), X(s * 0.2), Y(0.27), X(s * 0.36), Y(0.24)); g.quadraticCurveTo(X(s * 0.5), Y(0.22), X(s * 0.6), Y(0.2)); g.quadraticCurveTo(X(s * 0.5), Y(0.08), X(s * 0.42), Y(-0.04)); g.bezierCurveTo(X(s * 0.34), Y(-0.2), X(s * 0.12), Y(-0.18), X(s * 0.06), Y(-0.03)); g.fill(); }
  blob(EYE.x, EYE.y, 0.172, 0.176, css(NIGHT), -0.15);
  stroke(BROW, 0.085, css(CREAM));
  for (const l of WHISK) stroke(l, 0.034, css(BLUE));
  for (const l of TAIL) stroke(l, 0.04, css(BLUE));
  stroke([[0, -0.16], [0, -0.285], [0.07, -0.325], [0.14, -0.315]], 0.022, css(NIGHT));
  for (const [x, y] of [[0.12, -0.18], [0.16, -0.215], [0.11, -0.235]]) blob(x, y, 0.009, 0.009, css(DEEP));
});
paintCell('cometEye', [520, 480, 256, 256], (g, w) => {
  const c = w / 2, R = w / 2, disc = (x, y, rx, ry, f) => { g.fillStyle = f; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
  g.fillStyle = '#fffaf0'; g.fillRect(0, 0, w, w);
  const sh = g.createLinearGradient(0, 0, 0, w); sh.addColorStop(0.1, 'rgba(60,50,120,.55)'); sh.addColorStop(0.5, 'rgba(60,50,120,0)'); g.fillStyle = sh; g.fillRect(0, 0, w, w);
  disc(c, c, R * 0.64, R * 0.68, '#0b2f8f');
  const ir = g.createLinearGradient(0, c - R * 0.6, 0, c + R * 0.6); ir.addColorStop(0, '#0f62d8'); ir.addColorStop(0.55, '#35d6ff'); ir.addColorStop(1, '#c4fbff'); disc(c, c, R * 0.57, R * 0.61, ir);
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2; for (let k = 0; k < 24; k++) { const a = k / 24 * 6.283; g.beginPath(); g.moveTo(c + Math.cos(a) * R * 0.34, c + Math.sin(a) * R * 0.42); g.lineTo(c + Math.cos(a) * R * 0.53, c + Math.sin(a) * R * 0.57); g.stroke(); }
  disc(c, c, R * 0.27, R * 0.46, '#0b0820');
  disc(c + R * 0.2, c - R * 0.26, R * 0.15, R * 0.17, '#fff'); disc(c - R * 0.2, c + R * 0.26, R * 0.07, R * 0.07, 'rgba(255,255,255,.9)');
});

// scarf: cyan and deep blue running out to a bright end, like a comet's tail, covered in stars
paintCell('cometScarf', [528, 744, 160, 272], (g, w) => {
  const h = 272, gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#35d6ff'); gr.addColorStop(0.25, '#2f9bff'); gr.addColorStop(0.5, '#3a35d8'); gr.addColorStop(0.85, '#35d6ff'); gr.addColorStop(1, '#a8f4ff'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (const [x, y, r, c] of [[40, 22, 11, 0], [104, 34, 15, 1], [28, 66, 14, 1], [84, 78, 11, 0], [134, 88, 14, 1], [50, 112, 16, 1], [108, 132, 12, 0], [22, 152, 12, 0], [72, 168, 17, 1], [134, 174, 13, 1], [36, 208, 15, 1], [98, 214, 13, 0], [140, 232, 12, 1], [62, 246, 12, 1]]) {
    g.fillStyle = c ? '#ffd23f' : '#fff'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 + x, k = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); } g.fill();
  }
});

const STAR = Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.045 : 0.095; return [Math.cos(a) * r, Math.sin(a) * r]; });
const SKULL = [0.56, 0.5, 0.52];

// ---------- the head ----------
// Joints: head, eyeL/R (look), lidL/R (upper lids, blink), lowL/R (lower lids), earL/R. L = the cat's left (+x).
// Lids are half shells round the eyeballs: x rotation LID.open .. LID.shut.
export const LID = { open: -0.67, shut: 0.35, lowOpen: 0.95, lowShut: -0.05 };
export function cometHead(T, parent, x, y, z, q) {
  T.joint('head', parent, x, y, z);
  const fine = q > 0.7;
  // skull: flat in front, open behind the mask
  T.add('head', cut(ball(SKULL[0], SKULL[1], SKULL[2], 9, q, (d, p) => { if (d.z > 0) p.z *= 0.6; }), (px, py, pz) => pz < 0.2), ORANGE, 'vinyl');
  const sheet = maskGeo((u, v) => place(u, v, carve(u, v) - 0.12 * smooth(1.03, 0.9, socket(Math.abs(u), v))), a => outline(a) * SHEET, (u, v) => socket(Math.abs(u), v) < 1, { per: 96, rings: 24, q }), uv = sheet.userData.sheet;
  T.add('head', sheet, 0xffffff, 'vinyl', { cell: 'comet', uv: (p, i) => [0.5 + uv[i * 2] / SPAN / 2, 0.5 + uv[i * 2 + 1] / SPAN / 2] });
  // the mask's edge: a thick rounded roll lying on the head
  T.add('head', tube(Array.from({ length: 64 }, (_, i) => { const a = i / 64 * Math.PI * 2, r = outline(a) * SHEET, p = place(Math.cos(a) * r, Math.sin(a) * r, 0); return [p.x * 0.965, p.y * 0.965, p.z - 0.012]; }), 0.05, { closed: true, steps: 76, per: 6, q }), DEEP, 'vinyl');
  // back of the head, which is what the player sees: a gold star on the crown with a comet's tail of stripes, and the strap
  for (const [x, w, a0, a1] of [[0, 0.075, 8, 80], [0.23, 0.06, 0, 66], [-0.23, 0.06, 0, 66]]) {
    const k = Math.sqrt(1 - (x / SKULL[0]) ** 2) * 0.965, pts = Array.from({ length: 6 }, (_, i) => { const t = mix(a0, a1, i / 5) * Math.PI / 180; return [x * (1 + 0.12 * Math.sin(t)), Math.cos(t) * SKULL[1] * k, -Math.sin(t) * SKULL[2] * k]; });
    T.add('head', tube(pts, [w * 0.4, w, w, w * 0.35], { steps: 12, per: 7, q }), BLUE, 'vinyl');
  }
  T.add('head', tube(Array.from({ length: 9 }, (_, i) => { const t = i / 8 * Math.PI; return [Math.cos(t) * (SKULL[0] + 0.015), 0.02 - 0.05 * Math.sin(t), -Math.sin(t) * (SKULL[2] + 0.015) + 0.03]; }), 0.05, { steps: 20, per: 6, q, round: false }), NIGHT, 'cloth');
  T.add('head', ball(0.1, 0.1, 0.045, 3, q), GOLD, 'vinyl', { at: [0, -0.03, -SKULL[2] - 0.02] });
  T.add('head', plate(STAR.map(([x, y]) => [x * 2.3, y * 2.3]), 0.07, 0.03, { curve: false, q: 0.5 }), GOLD, 'vinyl', { at: [0, 0.73, -0.15], rot: [-14, 180, 0] });
  T.add('head', capsule(0.05, 0.14, q * 0.7), GOLD, 'vinyl', { at: [0, 0.52, -0.1], rot: [-14, 0, 0] });
  // muzzle details
  const nz = relief(0, -0.115);
  T.add('head', ball(0.066, 0.045, 0.045, 5, q, (d, p) => { p.x *= 1 - 0.65 * smooth(0.4, -1, d.y); }), PINK, 'gloss', { at: [0, -0.11, nz + 0.012] });
  if (fine) for (const s of [1, -1]) T.add('head', lathe([[0, -0.055], [0.012, -0.045], [0.027, 0]], 8, { q, soft: false }), 0xffffff, 'gloss', { at: [s * 0.085, -0.325, relief(0.085, -0.325) - 0.012], rot: [-8, 0, 0] });
  // whiskers
  if (fine) for (const s of [1, -1]) for (const [y, up] of [[-0.19, 0.07], [-0.25, -0.03]]) T.add('head', tube([[s * 0.2, y, relief(0.2, y) - 0.01], [s * 0.5, y + up * 0.7, 0.42], [s * 0.82, y + up, 0.24]], [0.011, 0.01, 0.004], { steps: 6, per: 5, q, round: false }), 0xffffff, 'vinyl');
  // gold star between the brows
  T.add('head', plate(STAR, 0.03, 0.018, { curve: false, q: 0.5 }), GOLD, 'vinyl', { at: [0, 0.265, relief(0, 0.265) + 0.008], rot: [-22, 0, 0] });
  for (const [n, s] of [['L', 1], ['R', -1]]) {
    const at = [s * EYE.x, EYE.y, EYE.z];
    T.joint('eye' + n, 'head', ...at);
    T.add('eye' + n, cut(ball(EYE.r, EYE.r, EYE.r, 8, q), (px, py, pz) => pz > -0.05), 0xffffff, 'gloss', { cell: 'cometEye', uv: p => (p.z > 0 ? [0.5 + s * p.x / EYE.r / 2, 0.5 + p.y / EYE.r / 2] : [0.02, 0.02]) });
    // collar round the eye: its own smooth rings, from flush with the mask over a round lip down to the eyeball
    const M = Math.max(12, Math.round(36 * q)), collar = [[1.2, -0.012], [1.14, 0.01], [1.06, 0.019], [0.98, 0.012], [0.93, -0.015], [0.9, -0.09]].map(([d, h]) => Array.from({ length: M }, (_, i) => {
      const a = i / M * Math.PI * 2, dx = 0.17 * d * Math.cos(a), x = EYE.x + dx, y = EYE.y + 0.175 * d * Math.sin(a) + dx * 0.25, p = place(x, y, carve(x, y) + h); p.x *= s; return p; }));
    T.add('head', s > 0 ? band(collar) : band(collar.reverse()), NIGHT, 'vinyl');
    const shell = up => { const R = EYE.r + (up > 0 ? 0.014 : 0.007); return cut(ball(R, R, R, 6, q, (d, p) => { if (d.y * up < 0.02) { p.y = 0; const l = Math.hypot(p.x, p.z) || 1; p.x *= R / l; p.z *= R / l; } }), (px, py) => Math.abs(py) > 0.001); };
    const lid = T.joint('lid' + n, 'head', ...at), low = T.joint('low' + n, 'head', ...at);
    lid.rotation.set(LID.open, 0, s * 0.16); low.rotation.set(LID.lowOpen, 0, s * 0.1);
    T.add('lid' + n, shell(1), DEEP, 'vinyl'); T.add('low' + n, shell(-1), DEEP, 'vinyl');
    // ears: upright cat triangles, blue inside, cream tips
    const ear = T.joint('ear' + n, 'head', s * 0.37, 0.31, 0.0); ear.userData.rest = [-0.08, s * 0.22, -s * 0.42]; ear.rotation.set(...ear.userData.rest);
    const cup = (w, h, d) => deform(lathe([[0, 0], [w, 0.01], [w * 1.02, h * 0.16], [w * 0.8, h * 0.42], [w * 0.5, h * 0.68], [w * 0.22, h * 0.9], [0, h]], 16, { steps: 10, q }), p => { p.z = p.z * d - 0.07 * smooth(0, 0.5, p.y) ** 2; });
    T.add('ear' + n, cup(0.24, 0.56, 0.42), (px, py) => (py > 0.4 ? CREAM : ORANGE), 'vinyl', { at: [0, -0.08, 0] });
    T.add('ear' + n, cup(0.155, 0.4, 0.5), BLUE, 'cloth', { at: [0, -0.01, 0.055] });
  }
  // gold ring through the left ear
  T.add('earL', tube(Array.from({ length: 8 }, (_, i) => { const a = i / 8 * Math.PI * 2; return [Math.cos(a) * 0.075, Math.sin(a) * 0.075, 0]; }), 0.018, { closed: true, steps: 14, per: 5, q }), GOLD, 'satin', { at: [0.165, 0.07, -0.01], rot: [0, 25, 0] });
}

// ---------- the body ----------
// Joints: torso, sh/el/hand L/R (arms), s0.. (scarf), dizzy (stars that circle the head after a hit). driver.js moves them.
export const ARM = [0.37, 0.36], SCARF = [0.27, 0.27, 0.27, 0.27, 0.27, 0.27, 0.27];     // lengths: upper arm, forearm; scarf pieces
export function cometDriver(T, q) {
  const fine = q > 0.7, B = 'torso', y0 = 0.94;
  const t = T.joint(B, 'body', 0, y0, -0.3); t.userData.y = y0;
  T.add(B, lathe([[0.36, 0.04], [0.42, 0.14], [0.41, 0.3], [0.34, 0.47], [0.2, 0.58], [0, 0.6]], 18, { steps: 8, q }), BLUE, 'cloth');
  T.add(B, ball(0.27, 0.27, 0.1, 5, q), CREAM, 'cloth', { at: [0, 0.27, 0.34], rot: [-12, 0, 0] });       // bib
  if (fine) T.add(B, plate(STAR, 0.03, 0.012, { curve: false, q: 0.5 }), GOLD, 'vinyl', { at: [0, 0.3, 0.445], rot: [-14, 0, 0] });
  // scarf: a fat roll round the neck and one long end
  const wrapUv = p => [0.5 + (p.y - 0.56) * 2, 1 - 0.45 * Math.abs(Math.atan2(p.x, p.z)) / Math.PI];
  T.add(B, tube(Array.from({ length: 10 }, (_, i) => { const a = i / 10 * Math.PI * 2; return [Math.cos(a) * 0.31, 0.56 + 0.03 * Math.sin(a) - 0.03 * Math.cos(a), Math.sin(a) * 0.29]; }), 0.115, { closed: true, steps: 22, per: 9, q }), 0xffffff, 'cloth', { cell: 'cometScarf', uv: wrapUv });
  T.add(B, ball(0.13, 0.12, 0.12, 3, q), 0xffffff, 'cloth', { at: [0.27, 0.6, -0.24], cell: 'cometScarf', uv: p => [0.5 + p.x * 2, 0.96 + p.y * 0.2] });
  const L = SCARF.reduce((a, b) => a + b);
  SCARF.forEach((l, i) => { T.joint('s' + i, i ? 's' + (i - 1) : B, ...(i ? [0, 0, -SCARF[i - 1]] : [0.3, 0.6, -0.26])); });
  const share = p => { const u = Math.max(0, Math.min(SCARF.length - 1.001, -p.z / SCARF[0] - 0.5)), i = Math.floor(u), f = u - i; return [['s' + i, 1 - f], ['s' + (i + 1), f]]; };
  T.add('s0', loft([[0, 0, 0.09, 0.05, 2.4], [-L * 0.12, 0, 0.13, 0.036, 3], [-L * 0.5, 0, 0.21, 0.03, 3], [-L * 0.9, 0, 0.28, 0.03, 3], [-L, 0, 0.28, 0.026, 3]], 10, 22, q), 0xffffff, 'cloth', { cell: 'cometScarf', uv: p => [0.5 + p.x / 0.6, 1 + p.z / L], weights: share });
  for (const [n, s] of [['L', 1], ['R', -1]]) {
    T.joint('sh' + n, B, s * 0.36, 0.42, 0.02); T.joint('el' + n, 'sh' + n, 0, 0, ARM[0]);
    T.add('sh' + n, tube([[0, 0, 0], [0, 0, ARM[0] / 2], [0, 0, ARM[0]]], [0.15, 0.125, 0.105], { steps: 3, per: 9, q }), BLUE, 'cloth');
    T.add('el' + n, tube([[0, 0, 0], [0, 0, ARM[1] / 2], [0, 0, ARM[1] - 0.06]], [0.105, 0.105, 0.115], { steps: 3, per: 9, q }), ORANGE, 'cloth');
    // chunky glove: cuff, palm, three fingers curled round the rim, thumb
    T.add('el' + n, tube(Array.from({ length: 8 }, (_, i) => { const a = i / 8 * Math.PI * 2; return [Math.cos(a) * 0.1, Math.sin(a) * 0.1, ARM[1] - 0.07]; }), 0.045, { closed: true, steps: 12, per: 6, q }), GOLD, 'vinyl');
    const H = T.joint('hand' + n, B, s * 0.25, 0.3, 0.6); H.userData.s = s;
    T.add('hand' + n, ball(0.125, 0.135, 0.115, 5, q), CREAM, 'vinyl');
    if (fine) {
      for (const k of [-1, 0, 1]) T.add('hand' + n, tube([[s * 0.04, k * 0.078, -0.05], [-s * 0.03, k * 0.082 + 0.01, 0.1], [-s * 0.1, k * 0.078 + 0.01, 0.04]], 0.046, { steps: 4, per: 6, q }), CREAM, 'vinyl');
      T.add('hand' + n, capsule(0.045, 0.09, 0.7), CREAM, 'vinyl', { at: [-s * 0.09, 0.09, -0.07], rot: [0, 0, s * 50] });
    }
  }
  cometHead(T, B, 0, 1.03, 0.02, q);
  T.joint('dizzy', 'head', 0, 0.42, 0);                 // hidden (shrunk) by driver.js until needed
  for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; T.add('dizzy', plate(STAR, 0.03, 0.012, { curve: false, q: 0.3 }), GOLD, 'glow', { at: [Math.cos(a) * 0.8, 0, Math.sin(a) * 0.8], rot: [0, 90 - k * 120, 0], size: 1.1 }); }
}
