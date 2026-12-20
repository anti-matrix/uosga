// ================= TRACK =================
import * as THREE from 'three';
import { W, N } from './config.js';
import { scene } from './engine.js';
import { canvasTex, noise } from './utils.js';

export const ctrl = [[0,-150],[100,-160],[170,-110],[180,-20],[120,30],[60,10],[10,50],[20,120],[90,150],[160,140],[200,190],[150,240],[30,240],[-80,210],[-150,150],[-170,50],[-120,-30],[-160,-100],[-100,-160]];
const curve = new THREE.CatmullRomCurve3(ctrl.map(p => new THREE.Vector3(p[0], 0, p[1])), true, 'centripetal');
const pts = curve.getSpacedPoints(N);
// S[i]: p position, t tangent, side left vector, d distance along the track, h heading
export const S = [];
let dist = 0;
for (let i = 0; i < N; i++) {
  const p = pts[i], t = curve.getTangentAt(i / N).normalize();
  if (i > 0) dist += p.distanceTo(pts[i - 1]);
  S.push({ p, t, side: new THREE.Vector3(t.z, 0, -t.x), d: dist, h: Math.atan2(t.x, t.z) });
}
export const trackLen = dist + pts[N - 1].distanceTo(pts[0]);

// a strip that follows the track between two lateral offsets (or a vertical wall when offA==offB)
export function ribbon(offA, offB, yA, yB, vScale, mat) {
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

export function placeOnTrack(obj, i, lat, y = 0) {
  const s = S[((i % N) + N) % N];
  obj.position.copy(s.p).addScaledVector(s.side, lat); obj.position.y = y;
  obj.rotation.y = s.h;
}

// windowed search for the nearest track sample around the last known index
export function nearestIdx(pos, start, back = 25, fwd = 45) {
  let best = start, bd = Infinity;
  for (let k = -back; k <= fwd; k++) {
    const i = (start + k + N) % N, d = S[i].p.distanceToSquared(pos);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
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
