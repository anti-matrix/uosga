// ================= SHAPES =================
// Modelling toolkit: smooth, rounded geometry to build toys from. Every function returns an indexed
// BufferGeometry with position and normal only (colour, material and texture come from toy.js).
// q scales the detail, so the same model can be built again, cheaper, for karts far away.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _v = new THREE.Vector3(), V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const mix = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const segs = (n, q, min = 3) => Math.max(min, Math.round(n * q));

function build(pos, idx, normals) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  if (normals) g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3)); else g.computeVertexNormals();
  return g;
}
// grid of rings (each `per` points round) joined into a closed skin, with a point at each end
function skin(rings, per, a, b) {
  const pos = [], idx = [], n = rings.length;
  for (const r of rings) for (const p of r) pos.push(p.x, p.y, p.z);
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < per; j++) {
    const k = (j + 1) % per, p = i * per + j, q = i * per + k, r = p + per, s = q + per;
    idx.push(p, q, r, q, s, r);
  }
  if (a) { pos.push(a.x, a.y, a.z); const c = pos.length / 3 - 1; for (let j = 0; j < per; j++) idx.push(c, (j + 1) % per, j); }
  if (b) { pos.push(b.x, b.y, b.z); const c = pos.length / 3 - 1, o = (n - 1) * per; for (let j = 0; j < per; j++) idx.push(c, o + j, o + (j + 1) % per); }
  return build(pos, idx);
}

// box with rounded edges and corners (r = radius)
export function rbox(w, h, d, r = 0.08, q = 1) {
  const k = segs(2, q, 1), n = 2 * k + 1, half = [w / 2, h / 2, d / 2], R = Math.min(r, ...half);
  let g = new THREE.BoxGeometry(1, 1, 1, n, n, n); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const p = g.attributes.position, nor = [];
  for (let i = 0; i < p.count; i++) {
    const c = [p.getX(i), p.getY(i), p.getZ(i)].map((u, a) => {        // grid line -> flat middle, bunched up in the corners
      const s = Math.round((u + 0.5) * n), t = s <= k ? -Math.cos(s / k * Math.PI / 2) : Math.cos((n - s) / k * Math.PI / 2);
      return [Math.sign(t || (s <= k ? -1 : 1)) * (half[a] - R), t];
    });
    _v.set(c[0][1], c[1][1], c[2][1]).normalize();
    p.setXYZ(i, c[0][0] + _v.x * R, c[1][0] + _v.y * R, c[2][0] + _v.z * R); nor.push(_v.x, _v.y, _v.z);
  }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
// ball with even detail all over (a rounded cube). fn(dir, p) may move each point: that's how masks are carved
export function ball(rx, ry = rx, rz = rx, n = 8, q = 1, fn = null) {
  const s = segs(n, q, 2);
  let g = new THREE.BoxGeometry(2, 2, 2, s, s, s); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const p = g.attributes.position, d = V(0, 0, 0), o = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) {
    d.set(...['getX', 'getY', 'getZ'].map(f => Math.tan(p[f](i) * Math.PI / 4))).normalize();
    o.set(d.x * rx, d.y * ry, d.z * rz); if (fn) fn(d, o); p.setXYZ(i, o.x, o.y, o.z);
  }
  g.computeVertexNormals();
  return g;
}
// skin over cross-sections along z: [z, y, half width, half height, squareness (2 = round, 4 = boxy)]
export function loft(sections, per = 24, steps = 24, q = 1) {
  const P = segs(per, q, 8), N = segs(steps, q, sections.length), L = sections.length - 1;
  const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  const rings = [], at = u => { const i = Math.min(L - 1, Math.floor(u)), t = u - i, S = k => sections[clamp(k, 0, L)]; return [0, 1, 2, 3, 4].map(c => cr(S(i - 1)[c] ?? 2.6, S(i)[c] ?? 2.6, S(i + 1)[c] ?? 2.6, S(i + 2)[c] ?? 2.6, t)); };
  for (let i = 0; i <= N; i++) {
    const [z, y, w, h, e] = at(i / N * L), ring = [];
    for (let j = 0; j < P; j++) { const a = j / P * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); ring.push(V(Math.sign(c) * Math.abs(c) ** (2 / e) * Math.max(0.001, w), y + Math.sign(s) * Math.abs(s) ** (2 / e) * Math.max(0.001, h), z)); }
    rings.push(ring);
  }
  const A = sections[0], B = sections[L], up = B[0] > A[0];
  const g = skin(rings, P, V(0, A[1], A[0]), V(0, B[1], B[0]));
  return up ? g : flip(g);
}
// tube along points with a radius at each one; rounded ends, or closed into a ring. flat squashes it sideways
export function tube(pts, radii, { per = 10, steps = 16, closed = false, flat = 1, q = 1, round = true } = {}) {
  const P = segs(per, q, 5), N = segs(steps, q, 3), curve = new THREE.CatmullRomCurve3(pts.map(p => V(...p)), closed), F = curve.computeFrenetFrames(N, closed);
  const R = t => { if (!Array.isArray(radii)) return radii; const u = t * (radii.length - 1), i = Math.min(radii.length - 2, Math.floor(u)); return mix(radii[i], radii[i + 1], smooth(0, 1, u - i)); };
  const ring = (c, i, r) => Array.from({ length: P }, (_, j) => { const a = j / P * Math.PI * 2; return c.clone().addScaledVector(F.normals[i], Math.cos(a) * r).addScaledVector(F.binormals[i], Math.sin(a) * r * flat); });
  const rings = []; for (let i = 0; i <= N; i++) rings.push(ring(curve.getPointAt(i / N), i, R(i / N)));
  if (closed) {                                          // first and last ring are the same place: share their normals, no seam
    const g = skin(rings, P), m = g.attributes.normal, o = N * P;
    for (let j = 0; j < P; j++) { _v.set(m.getX(j) + m.getX(o + j), m.getY(j) + m.getY(o + j), m.getZ(j) + m.getZ(o + j)).normalize(); m.setXYZ(j, _v.x, _v.y, _v.z); m.setXYZ(o + j, _v.x, _v.y, _v.z); }
    return g;
  }
  const cap = (i, s) => { const r = R(i / N), c = curve.getPointAt(i / N), T = F.tangents[i]; return [0.5, 0.85].map(k => ring(c.clone().addScaledVector(T, s * r * k * 0.9), i, r * Math.sqrt(1 - k * k))); };
  const a = curve.getPointAt(0), b = curve.getPointAt(1);
  if (!round) return skin(rings, P, a, b);
  return skin([...cap(0, -1).reverse(), ...rings, ...cap(N, 1)], P, a.addScaledVector(F.tangents[0], -R(0) * 0.9), b.addScaledVector(F.tangents[N], R(1) * 0.9));
}
export const capsule = (r, len, q = 1, r2 = r) => tube([[0, -len / 2, 0], [0, 0, 0], [0, len / 2, 0]], [r, mix(r, r2, 0.5), r2], { per: 12, steps: 3, q });
// profile [[radius, height], ...] turned round the y axis; soft = rounded between the points.
// fn(angle, k, p) may change a point: tread, dents
export function lathe(profile, per = 24, { soft = true, steps = 14, q = 1, fn = null, closed = false } = {}) {
  const P = segs(per, q, 8), pts = soft ? new THREE.CatmullRomCurve3(profile.map(p => V(p[0], p[1], 0)), closed, 'centripetal').getPoints(segs(steps, q, profile.length)) : profile.map(p => V(p[0], p[1], 0));
  const cap = !closed, rings = pts.map((p, k) => Array.from({ length: P }, (_, j) => { const a = -j / P * Math.PI * 2, o = V(Math.max(0.0005, p.x), p.y, 0); if (fn) fn(-a, k / (pts.length - 1), o); return V(Math.cos(a) * o.x, o.y, Math.sin(a) * o.x); }));
  return skin(rings, P, cap && V(0, pts[0].y, 0), cap && V(0, pts[pts.length - 1].y, 0));
}
// flat outline [[x, y], ...] with thickness and bevelled edges, facing +Z
export function plate(outline, depth, bevel = 0.03, { q = 1, curve = true } = {}) {
  const s = new THREE.Shape(); if (curve) { s.moveTo(...outline[0]); s.splineThru([...outline.slice(1), outline[0]].map(p => new THREE.Vector2(...p))); } else s.setFromPoints(outline.map(p => new THREE.Vector2(...p)));
  let g = new THREE.ExtrudeGeometry(s, { depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: segs(3, q, 1), curveSegments: segs(8, q, 3) });
  g.deleteAttribute('uv'); g.translate(0, 0, -depth / 2);
  return g;                                             // keeps its own normals: flat faces stay flat
}
// flat ellipse facing +Z
export function disc(rx, ry = rx, per = 24, q = 1) {
  const n = segs(per, q, 10), pos = [0, 0, 0], idx = [], nor = [0, 0, 1];
  for (let j = 0; j < n; j++) { const a = j / n * Math.PI * 2; pos.push(Math.cos(a) * rx, Math.sin(a) * ry, 0); nor.push(0, 0, 1); idx.push(0, j + 1, (j + 1) % n + 1); }
  return build(pos, idx, nor);
}

// carved mask facing +Z: a round sheet of rings, place(u, v) puts each point of the sheet in space. radius(angle) = size of
// the sheet, hole(u, v) = leave this out (eye sockets). userData.sheet keeps u, v per point for the paint
export function maskGeo(place, radius, hole, { per = 96, rings = 24, q = 1 } = {}) {
  const P = segs(per, q, 24), N = segs(rings, q, 7), uv = [], R = [];
  const at = (u, v) => { uv.push(u, v); return place(u, v); };
  for (let i = 1; i <= N; i++) R.push(Array.from({ length: P }, (_, j) => { const a = j / P * Math.PI * 2, r = radius(a) * i / N; return at(Math.cos(a) * r, Math.sin(a) * r); }));
  const g = flip(skin(R, P, at(0, 0), null)), x = g.index.array, keep = [];
  for (let k = 0; k < x.length; k += 3) if (![0, 1, 2].every(c => hole(uv[x[k + c] * 2], uv[x[k + c] * 2 + 1]))) keep.push(x[k], x[k + 1], x[k + 2]);
  g.setIndex(keep); g.userData.sheet = uv;
  return g;
}
// rings of points (all the same length) joined into an open skin
export const band = rings => skin(rings, rings[0].length);

// ---------- changing shapes ----------
export function flip(g) { const i = g.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } g.computeVertexNormals(); return g; }
// moves every point with fn(p) and smooths again (bulge, pinch, bend, taper)
export function deform(g, fn) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); fn(_v); p.setXYZ(i, _v.x, _v.y, _v.z); } g.computeVertexNormals(); return g; }
// drops the triangles whose middle fails keep(x, y, z): parts nobody can see
export function cut(g, keep) {
  const p = g.attributes.position, x = g.index ? g.index.array : [...Array(p.count).keys()], out = [], m = f => k => (f.call(p, x[k]) + f.call(p, x[k + 1]) + f.call(p, x[k + 2])) / 3;
  const X = m(p.getX), Y = m(p.getY), Z = m(p.getZ);
  for (let k = 0; k < x.length; k += 3) if (keep(X(k), Y(k), Z(k))) out.push(x[k], x[k + 1], x[k + 2]);
  g.setIndex(out);
  return g;
}
export function mirror(g) {                             // the other side (x)
  const m = g.clone(), p = m.attributes.position, n = m.attributes.normal;
  if (!m.index) m.setIndex([...Array(p.count).keys()]);
  for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); n.setX(i, -n.getX(i)); }
  const x = m.index.array; for (let k = 0; k < x.length; k += 3) { const t = x[k]; x[k] = x[k + 1]; x[k + 1] = t; }
  return m;
}
