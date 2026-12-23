// ================= COMET =================
// A space cat behind a carved toy mask: orange with blue, a gold star between the brows with its tail
// running up the forehead. The mask is a real relief: relief() is the surface the grooves, brows, muzzle and
// eye sockets are cut into, and paint() puts the painted details exactly on top of them.
import { paintCell } from './toy.js';
import { ball, lathe, tube, deform, smooth, mix, plate, maskGeo } from './shapes.js';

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

const socket = (x, y) => { const dx = (x - EYE.x) / 0.17, dy = (y - EYE.y - (x - EYE.x) * 0.25) / 0.175; return dx * dx + dy * dy; };
function relief(X, y) {
  const x = Math.abs(X);
  let z = -0.06 + 0.6 * Math.sqrt(Math.max(0, 1 - (x / 0.67) ** 2 - (y / 0.61) ** 2));
  z += 0.15 * hill(x, y, 0.075, -0.2, 0.115, 0.095);                         // muzzle: two soft lobes
  z += 0.05 * Math.exp(-((x / 0.075) ** 2)) * smooth(-0.2, -0.05, y) * smooth(0.3, 0.12, y);   // bridge of the nose
  z += 0.07 * hill(x, y, 0.4, -0.18, 0.15, 0.13);                            // cheeks
  z += 0.095 * Math.max(line(x, y, BROW[0], BROW[1], 0.06), line(x, y, BROW[1], BROW[2], 0.055));   // brows
  z += 0.04 * hill(x, y, 0, -0.4, 0.13, 0.07);                               // chin
  z -= 0.2 * smooth(1.2, 0.85, socket(x, y));                               // eye sockets
  for (const [a, b] of WHISK) z -= 0.035 * line(x, y, a, b, 0.02);
  for (const [a, b] of TAIL) z -= 0.03 * line(x, y, a, b, 0.02);
  z -= 0.045 * line(x, y, [0, -0.17], [0, -0.29], 0.018) + 0.035 * line(x, y, [0, -0.29], [0.13, -0.325], 0.02);   // mouth
  return z;
}
// outline of the mask: radius by angle (0 = right side, 90 = up); two cheek tufts on each side
function outline(a) {
  let d = a * 180 / Math.PI; d = Math.abs(((d + 90) % 360 + 360) % 360 - 180) - 90; d = -d;          // left = right
  const P = [[-90, 0.47], [-60, 0.485], [-30, 0.55], [0, 0.575], [30, 0.565], [60, 0.52], [90, 0.5]];
  let k = 0; while (k < P.length - 2 && d > P[k + 1][0]) k++;
  return mix(P[k][1], P[k + 1][1], smooth(P[k][0], P[k + 1][0], d)) + 0.08 * Math.exp(-(((d + 24) / 8) ** 2)) + 0.09 * Math.exp(-(((d - 0) / 7) ** 2));
}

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

const STAR = Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.045 : 0.095; return [Math.cos(a) * r, Math.sin(a) * r]; });
const SKULL = [0.56, 0.5, 0.52];

// ---------- the head ----------
// Joints: head, eyeL/R (look), lidL/R (upper lids, blink), lowL/R (lower lids), earL/R. L = the cat's left (+x).
// Lids are half shells round the eyeballs: x rotation LID.open .. LID.shut.
export const LID = { open: -1.0, shut: 0.35, lowOpen: 0.95, lowShut: -0.05 };
export function cometHead(T, parent, x, y, z, q) {
  T.joint('head', parent, x, y, z);
  // skull: flat in front, behind the mask
  T.add('head', ball(SKULL[0], SKULL[1], SKULL[2], 9, q, (d, p) => { if (d.z > 0) p.z *= 0.6; }), ORANGE, 'vinyl');
  T.add('head', maskGeo(outline, relief, { per: 84, rings: 22, back: 0.15, q }), 0xffffff, 'vinyl', { cell: 'comet', uv: p => [0.5 + p.x / SPAN / 2, 0.5 + p.y / SPAN / 2] });
  // back of the head, which is what the player sees: stripes over the crown down to the mask's strap and its star buckle
  for (const [x, w, a0, a1] of [[0, 0.075, -25, 72], [0.23, 0.06, -8, 66], [-0.23, 0.06, -8, 66]]) {
    const k = Math.sqrt(1 - (x / SKULL[0]) ** 2) * 0.965, pts = Array.from({ length: 6 }, (_, i) => { const t = mix(a0, a1, i / 5) * Math.PI / 180; return [x * (1 + 0.12 * Math.sin(t)), Math.cos(t) * SKULL[1] * k, -Math.sin(t) * SKULL[2] * k * (t < 0 ? 0.6 : 1)]; });
    T.add('head', tube(pts, [w * 0.4, w, w, w * 0.35], { steps: 14, per: 8, q }), BLUE, 'vinyl');
  }
  T.add('head', tube(Array.from({ length: 9 }, (_, i) => { const t = i / 8 * Math.PI; return [Math.cos(t) * (SKULL[0] + 0.005), 0.02 - 0.05 * Math.sin(t), -Math.sin(t) * (SKULL[2] + 0.005) + 0.05]; }), 0.055, { steps: 22, per: 8, q, round: false }), NIGHT, 'cloth');
  T.add('head', plate(STAR.map(([x, y]) => [x * 1.75, y * 1.75]), 0.05, 0.025, { curve: false, q }), GOLD, 'vinyl', { at: [0, -0.03, -SKULL[2] - 0.02], rot: [0, 180, 0] });
  // muzzle details
  const nz = relief(0, -0.115);
  T.add('head', ball(0.066, 0.045, 0.045, 5, q, (d, p) => { p.x *= 1 - 0.65 * smooth(0.4, -1, d.y); }), PINK, 'gloss', { at: [0, -0.11, nz + 0.012] });
  for (const s of [1, -1]) T.add('head', lathe([[0, -0.055], [0.012, -0.045], [0.027, 0]], 8, { q, soft: false }), 0xffffff, 'gloss', { at: [s * 0.085, -0.325, relief(0.085, -0.325) - 0.012], rot: [-8, 0, 0] });
  // whiskers
  for (const s of [1, -1]) for (const [y, up] of [[-0.19, 0.07], [-0.25, -0.03]]) T.add('head', tube([[s * 0.2, y, relief(0.2, y) - 0.01], [s * 0.5, y + up * 0.7, 0.42], [s * 0.82, y + up, 0.24]], [0.011, 0.01, 0.004], { steps: 6, per: 5, q, round: false }), 0xffffff, 'vinyl');
  // gold star between the brows
  T.add('head', plate(STAR, 0.03, 0.018, { curve: false, q }), GOLD, 'vinyl', { at: [0, 0.265, relief(0, 0.265) + 0.005], rot: [-22, 0, 0] });
  for (const [n, s] of [['L', 1], ['R', -1]]) {
    const at = [s * EYE.x, EYE.y, EYE.z];
    T.joint('eye' + n, 'head', ...at);
    T.add('eye' + n, ball(EYE.r, EYE.r, EYE.r, 7, q), 0xffffff, 'gloss', { cell: 'cometEye', uv: p => (p.z > 0 ? [0.5 + s * p.x / EYE.r / 2, 0.5 + p.y / EYE.r / 2] : [0.02, 0.02]) });
    // carved rim round the eye
    T.add('head', tube(Array.from({ length: 14 }, (_, i) => { const a = i / 14 * Math.PI * 2, c = Math.cos(a), u = Math.sin(a), x = EYE.x + c * 0.176, y = EYE.y + u * 0.18 + c * 0.04; return [s * x, y, EYE.z + 0.09 - 0.035 * c]; }), 0.034, { closed: true, steps: 28, per: 7, q }), NIGHT, 'vinyl');
    const shell = up => ball(EYE.r + (up > 0 ? 0.014 : 0.007), EYE.r + (up > 0 ? 0.014 : 0.007), EYE.r + (up > 0 ? 0.014 : 0.007), 5, q, (d, p) => { if (d.y * up < 0) p.y = 0; });
    const lid = T.joint('lid' + n, 'head', ...at), low = T.joint('low' + n, 'head', ...at);
    lid.rotation.set(LID.open, 0, s * 0.16); low.rotation.set(LID.lowOpen, 0, s * 0.1);
    T.add('lid' + n, shell(1), DEEP, 'vinyl'); T.add('low' + n, shell(-1), DEEP, 'vinyl');
    // ears: upright cat triangles, blue inside, cream tips
    const ear = T.joint('ear' + n, 'head', s * 0.33, 0.33, 0.0); ear.rotation.set(-0.08, s * 0.22, -s * 0.3);
    const cup = (w, h, d) => deform(lathe([[0, 0], [w, 0.01], [w * 1.02, h * 0.16], [w * 0.8, h * 0.42], [w * 0.5, h * 0.68], [w * 0.22, h * 0.9], [0, h]], 18, { steps: 12, q }), p => { p.z = p.z * d - 0.07 * smooth(0, 0.5, p.y) ** 2; });
    T.add('ear' + n, cup(0.24, 0.56, 0.42), (px, py) => (py > 0.4 ? CREAM : ORANGE), 'vinyl', { at: [0, -0.08, 0] });
    T.add('ear' + n, cup(0.155, 0.4, 0.5), BLUE, 'cloth', { at: [0, -0.01, 0.055] });
  }
  // gold ring through the left ear
  T.add('earL', tube(Array.from({ length: 8 }, (_, i) => { const a = i / 8 * Math.PI * 2; return [Math.cos(a) * 0.075, Math.sin(a) * 0.075, 0]; }), 0.018, { closed: true, steps: 16, per: 6, q }), GOLD, 'satin', { at: [0.165, 0.07, -0.01], rot: [0, 25, 0] });
}
