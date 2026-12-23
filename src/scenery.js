// ================= SCENERY =================
// Everything around the road for the current theme: sky, ground, trees, grass, mountains,
// weather. Built into track.group by buildScenery(); updateScenery() animates it.
import * as THREE from 'three';
import { N } from './config.js';
import { camera, sunDir, gfx, glowMat } from './engine.js';
import { applyLight } from './light.js';
import { setGrade } from './post.js';
import { canvasTex, angDiff } from './utils.js';
import { S, track, placeOnTrack, at, wrap, samplesFor, solidAt, disposeGroup } from './track.js';
import { WORD, WORD_NAVY, logoTex } from './logo.js';
import { groundTex, skirtTex, skyTex } from './themes.js';

const SRGB = THREE.SRGBColorSpace;
let root = null;        // everything below hangs here (inside track.group), so it can be rebuilt on its own
const windTime = { value: 0 };
let anim = [];          // per-track animation callbacks (dt, t)
let skyDome = null, sunSprite = null, weather = null;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.random() * arr.length | 0];

// ---------- placement ----------
let groundY = 0;        // the ground lies just under the lowest stretch of road, or it would cover it
let checkPts = [];      // [x, z, clearance] every few samples (embankments need more room)
let bounds = null;
function prepPlacement() {
  checkPts = [];
  const base = track.theme.base === 'lava' ? -3.4 : -0.6;
  for (let i = 0; i < N; i += 4) {
    if (track.hidden[i]) continue;
    const p = S[i].p; checkPts.push([p.x, p.z, track.W / 2 + 3 + Math.max(0, p.y - base) * 0.9 + 1.5]);
  }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of S) { minX = Math.min(minX, s.p.x); maxX = Math.max(maxX, s.p.x); minZ = Math.min(minZ, s.p.z); maxZ = Math.max(maxZ, s.p.z); }
  let low = 0; for (const s of S) low = Math.min(low, s.p.y);
  groundY = track.theme.ground && track.theme.base !== 'lava' && low < -0.02 ? low - 0.1 : 0;
  bounds = { minX: minX - 140, maxX: maxX + 140, minZ: minZ - 140, maxZ: maxZ + 140 };
}
const avoid = [];        // extra keep-out circles (grandstand)
function freeAt(x, z, margin) {
  for (const [px, pz, c] of checkPts) { const m = c + margin; if ((px - x) ** 2 + (pz - z) ** 2 < m * m) return false; }
  for (const [ax, az, r] of avoid) if ((ax - x) ** 2 + (az - z) ** 2 < r * r) return false;
  return true;
}
function scatter(count, margin, tries = count * 8) {
  const out = [];
  for (let t = 0; t < tries && out.length < count; t++) {
    const x = rand(bounds.minX, bounds.maxX), z = rand(bounds.minZ, bounds.maxZ);
    if (freeAt(x, z, margin)) out.push([x, z]);
  }
  return out;
}
// spots in a band just outside the walls (where grass and flowers look best)
function nearRoad(count, minOff, maxOff) {
  const out = [];
  for (let t = 0; t < count * 6 && out.length < count; t++) {
    const i = Math.random() * N | 0, s = S[i];
    if (track.hidden[i] || track.gap[i] || s.p.y > 1.2) continue;
    const side = Math.random() < 0.5 ? 1 : -1, off = side * (track.W / 2 + rand(minOff, maxOff));
    const x = s.p.x + s.side.x * off, z = s.p.z + s.side.z * off;
    if (freeAt(x, z, 0.3)) out.push([x, z]);
  }
  return out;
}

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), eu = new THREE.Euler(), col = new THREE.Color();
function instanced(geo, material, list, place, shadow = true) {
  if (!list.length) return null;
  const im = new THREE.InstancedMesh(geo, material, list.length);
  list.forEach((it, i) => { place(it, i, im); im.setMatrixAt(i, m4); });
  im.castShadow = shadow; im.receiveShadow = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.position.y = groundY;
  root.add(im);
  return im;
}
const compose = (x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => { q.setFromEuler(eu.set(rx, ry, rz)); m4.compose(ps.set(x, y, z), q, sc.set(sx, sy, sz)); };

// ---------- trees & flora ----------
function pines(n, snowy) {
  const spots = scatter(n, 4).map(([x, z]) => [x, z, rand(0.7, 1.5), Math.random() * 6]);
  instanced(new THREE.CylinderGeometry(0.3, 0.45, 3, 6), mat(0x6a4024), spots, ([x, z, s]) => compose(x, 1.5 * s, z, s, s, s));
  const tiers = [[2.9, 3.6, 3.2], [2.3, 3.1, 5.2], [1.6, 2.6, 7.0], [0.9, 1.9, 8.5]];
  tiers.forEach(([r, h, y], k) => {
    const leaf = mat(snowy ? 0x2c5a3c : 0x2f8a3a, { flatShading: true });
    instanced(new THREE.ConeGeometry(r, h, 8), leaf, spots, ([x, z, s, rot], i, im) => {
      compose(x, y * s, z, s, s, s, 0, rot + k);
      im.setColorAt(i, col.setHSL(snowy ? 0.38 : 0.28 + Math.random() * 0.07, snowy ? 0.3 : 0.5 + Math.random() * 0.15, (snowy ? 0.22 : 0.24) + Math.random() * 0.1, SRGB));
    });
    if (snowy) instanced(new THREE.ConeGeometry(r * 0.82, h * 0.45, 8), mat(0xf4f8ff, { flatShading: true }), spots, ([x, z, s, rot]) => compose(x, (y + h * 0.3) * s, z, s, s, s, 0, rot + k));
  });
}
function roundTrees(n) {
  const spots = scatter(n, 4).map(([x, z]) => [x, z, rand(0.8, 1.4)]);
  instanced(new THREE.CylinderGeometry(0.35, 0.5, 4, 6), mat(0x6a4024), spots, ([x, z, s]) => compose(x, 2 * s, z, s, s, s));
  const blob = new THREE.IcosahedronGeometry(1, 1);
  for (const [dx, dy, dz, r] of [[0, 5.2, 0, 2.6], [1.3, 4.4, 0.6, 1.8], [-1.2, 4.6, -0.5, 1.9], [0.2, 6.6, -0.3, 1.7]]) {
    instanced(blob, mat(0x3f8f2f, { flatShading: true }), spots, ([x, z, s], i, im) => {
      compose(x + dx * s, dy * s, z + dz * s, r * s, r * s * 0.9, r * s);
      im.setColorAt(i, col.setHSL(0.24 + Math.random() * 0.08, 0.5, 0.3 + Math.random() * 0.12, SRGB));
    });
  }
}
function bushes(n, dry) {
  const spots = [...nearRoad(n / 2, 6, 30), ...scatter(n / 2, 2)].map(([x, z]) => [x, z, rand(0.6, 1.3)]);
  const g = new THREE.IcosahedronGeometry(1, 1);
  for (const [dx, dz, r] of [[0, 0, 1.2], [0.9, 0.4, 0.8], [-0.8, -0.3, 0.9]]) {
    instanced(g, mat(dry ? 0x8a7a3a : 0x2f7a2a, { flatShading: true }), spots, ([x, z, s], i, im) => {
      compose(x + dx * s, r * 0.6 * s, z + dz * s, r * s, r * s * 0.75, r * s);
      im.setColorAt(i, dry ? col.setHSL(0.12, 0.4, 0.3 + Math.random() * 0.1, SRGB) : col.setHSL(0.27 + Math.random() * 0.06, 0.55, 0.22 + Math.random() * 0.1, SRGB));
    });
  }
}
function flowers(n) {
  const clumps = nearRoad(n / 8, 4, 40);
  const list = [];
  for (const [x, z] of clumps) { const c = pick([0xff3b3b, 0xffd23f, 0xffffff, 0xb05cff, 0xff8ad8]); for (let k = 0; k < 8; k++) list.push([x + rand(-1.6, 1.6), z + rand(-1.6, 1.6), c]); }
  instanced(new THREE.IcosahedronGeometry(0.16, 0), mat(0xffffff), list, ([x, z, c], i, im) => {
    compose(x, rand(0.35, 0.6), z, 1, 1, 1); im.setColorAt(i, col.set(c));
  }, false);
}
function cacti(n) {
  const spots = scatter(n, 3).map(([x, z]) => [x, z, rand(0.8, 1.6), Math.random() * 6]);
  const g = new THREE.CylinderGeometry(0.45, 0.5, 1, 8), cm = mat(0x3f8a4a, { flatShading: true });
  instanced(g, cm, spots, ([x, z, s]) => compose(x, 2.5 * s, z, s, 5 * s, s));
  for (const side of [1, -1]) {
    instanced(g, cm, spots, ([x, z, s, r]) => { const c = Math.cos(r) * side, d = Math.sin(r) * side; compose(x + c * 1.1 * s, (2.6 + side * 0.4) * s, z + d * 1.1 * s, 0.7 * s, 2 * s, 0.7 * s); });
    instanced(g, cm, spots, ([x, z, s, r]) => { const c = Math.cos(r) * side, d = Math.sin(r) * side; compose(x + c * 0.6 * s, (1.8 + side * 0.4) * s, z + d * 0.6 * s, 0.6 * s, 1.1 * s, 0.6 * s, 0, -r, Math.PI / 2); });
  }
}
function rocks(n, color = 0x8d8f94, snowy = false) {
  const spots = scatter(n, 2).map(([x, z]) => [x, z, rand(0.6, 2.4)]);
  instanced(new THREE.IcosahedronGeometry(1.4, 1), mat(color, { flatShading: true }), spots, ([x, z, s], i, im) => {
    compose(x, 0.35 * s, z, s, s * rand(0.5, 0.8), s * rand(0.8, 1.2), Math.random(), Math.random() * 6, Math.random());
    im.setColorAt(i, col.set(color).offsetHSL(0, 0, rand(-0.05, 0.05)));
  });
  if (snowy) instanced(new THREE.IcosahedronGeometry(1.2, 1), mat(0xf4f8ff, { flatShading: true }), spots, ([x, z, s]) => compose(x, 0.75 * s, z, s * 0.9, s * 0.35, s));
}
function mesas(n) {
  const tex = skirtTex({ skirt: 'redrock' }); tex.repeat.set(2, 1);
  const spots = scatter(n, 25).map(([x, z]) => [x, z, rand(14, 36), rand(10, 28)]);
  instanced(new THREE.CylinderGeometry(1, 1.25, 1, 9), mat(0xc0603a, { map: tex, flatShading: true }), spots, ([x, z, r, h]) => compose(x, h / 2, z, r, h, r * rand(0.7, 1.1), 0, Math.random() * 6));
}
function spires(n) {
  const tex = skirtTex({ skirt: 'basalt' });
  const spots = scatter(n, 6).map(([x, z]) => [x, z, rand(2, 6), rand(8, 30)]);
  instanced(new THREE.ConeGeometry(1, 1, 6), mat(0x3a3030, { map: tex, flatShading: true, emissive: 0xff7020, emissiveMap: tex, emissiveIntensity: 1.6 }), spots, ([x, z, r, h]) => compose(x, h / 2 - 3, z, r, h, r, 0, Math.random() * 6));
}
function asteroids(n) {
  const list = [];
  for (let k = 0; k < n; k++) {
    const x = rand(bounds.minX - 200, bounds.maxX + 200), z = rand(bounds.minZ - 200, bounds.maxZ + 200);
    if (!freeAt(x, z, 10)) continue;
    list.push([x, rand(-60, 90), z, rand(2, 14)]);
  }
  const im = instanced(new THREE.IcosahedronGeometry(1, 0), mat(0x6a6470, { flatShading: true }), list, ([x, y, z, s], i, m) => { compose(x, y, z, s, s * 0.8, s, Math.random(), Math.random(), 0); m.setColorAt(i, col.setHSL(0.75, 0.1, rand(0.25, 0.45), SRGB)); });
  if (im) anim.push((dt, t) => { im.rotation.y = t * 0.01; });
}
function crystals(n) {
  const list = [];
  for (let k = 0; k < n; k++) {
    const x = rand(bounds.minX, bounds.maxX), z = rand(bounds.minZ, bounds.maxZ);
    if (freeAt(x, z, 8)) list.push([x, rand(-20, 70), z, rand(1.5, 5)]);
  }
  instanced(new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x40e0ff, emissive: 0x2a9ae0, emissiveIntensity: 1.2, roughness: 0.2, metalness: 0.3, flatShading: true }), list, ([x, y, z, s], i, m) => {
    compose(x, y, z, s * 0.6, s * 1.6, s * 0.6, rand(-0.3, 0.3), 0, rand(-0.3, 0.3)); m.setColorAt(i, col.set(pick([0x40e0ff, 0xff4fd8, 0x9a6aff])));
  }, false);
}

// ---------- tall grass (wind-animated shader) ----------
function tuftGeometry(blades = 7) {
  const pos = [], colr = [];
  for (let b = 0; b < blades; b++) {
    const a = Math.random() * 6.28, r = Math.random() * 0.35, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = rand(0.6, 1.3), lean = rand(-0.25, 0.25), w = rand(0.06, 0.11), dir = Math.random() * 6.28;
    const cx = Math.cos(dir) * w, cz = Math.sin(dir) * w;
    pos.push(x - cx, 0, z - cz, x + cx, 0, z + cz, x + Math.cos(dir + 1.57) * lean, h, z + Math.sin(dir + 1.57) * lean);
    colr.push(0, 0, 0, 0, 0, 0, 1, 1, 1); // 0 = root colour, 1 = tip colour (mixed in the shader)
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('tip', new THREE.Float32BufferAttribute(colr.filter((_, i) => i % 3 === 0), 1));
  g.computeVertexNormals();
  return g;
}
function tallGrass(n, [root, tip]) {
  const spots = [...nearRoad(n * 0.6, 2.6, 26), ...scatter(n * 0.4, 0.5)];
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  const rootC = new THREE.Color(root), tipC = new THREE.Color(tip);
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = windTime; sh.uniforms.uRoot = { value: rootC }; sh.uniforms.uTip = { value: tipC };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float tip;\nuniform float uTime;\nuniform vec3 uRoot;\nuniform vec3 uTip;\nvarying vec3 vGrass;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float hh = tip * tip;
        float gust = sin(uTime * 1.7 + ip.x * 0.07 + ip.z * 0.05) * 0.6 + sin(uTime * 3.3 + ip.x * 0.23 + ip.z * 0.31) * 0.25;
        transformed.x += gust * hh * 0.45;
        transformed.z += gust * hh * 0.25;
        vGrass = mix(uRoot, uTip, tip);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrass;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( vGrass, opacity );');
  };
  instanced(tuftGeometry(), m, spots, ([x, z]) => { const s = rand(0.7, 1.4); compose(x, 0, z, s, s * rand(0.8, 1.3), s); }, false);
}

// ---------- mountains / horizon ----------
function horizon(kind) {
  const cx = (bounds.minX + bounds.maxX) / 2, cz = (bounds.minZ + bounds.maxZ) / 2;
  const R = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) / 2 + 380;
  if (kind === 'planets') {
    const planetTex = (hue) => canvasTex(256, 128, (g, w, h) => {
      for (let y = 0; y < h; y++) { g.fillStyle = `hsl(${hue + Math.sin(y * 0.2) * 20},${50 + Math.sin(y * 0.07) * 20}%,${40 + Math.sin(y * 0.13 + 1) * 15}%)`; g.fillRect(0, y, w, 1); }
    });
    for (const [a, el, r, hue, ring] of [[0.6, 0.25, 160, 25, true], [2.4, 0.12, 90, 200, false], [4.1, 0.4, 60, 300, false]]) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16), new THREE.MeshStandardMaterial({ map: planetTex(hue), roughness: 1, fog: false }));
      p.position.set(cx + Math.cos(a) * (R + 600), 120 + el * 700, cz + Math.sin(a) * (R + 600)); root.add(p);
      if (ring) { const rg = new THREE.Mesh(new THREE.TorusGeometry(r * 1.6, r * 0.18, 2, 64), new THREE.MeshBasicMaterial({ color: 0xd8b890, transparent: true, opacity: 0.6, fog: false })); rg.rotation.x = 1.2; rg.scale.z = 0.05; p.add(rg); }
    }
    return;
  }
  const n = kind === 'mesa' ? 20 : 30;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + Math.random() * 0.15, r = R + Math.random() * 160;
    let h = 90 + Math.random() * 120;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (kind === 'mesa') {
      h *= 0.5;
      const tex = skirtTex({ skirt: 'redrock' }); tex.repeat.set(4, 2);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.9, h * 1.1, h, 7), mat(0xb05a36, { map: tex, flatShading: true }));
      m.position.set(x, h / 2 - 2, z); root.add(m); continue;
    }
    const body = { green: [0.3, 0.25, 0.32], snow: [0.6, 0.08, 0.55], volcano: [0.02, 0.15, 0.14] }[kind];
    if (kind === 'snow') h *= 1.35;
    const mt = new THREE.Mesh(new THREE.ConeGeometry(h * 0.9, h, 7), mat(new THREE.Color().setHSL(body[0], body[1], body[2] + Math.random() * 0.08, SRGB), { flatShading: true }));
    mt.position.set(x, h / 2 - 2, z); mt.rotation.y = Math.random() * 3; root.add(mt);
    if (kind === 'green' && h > 150 || kind === 'snow') {
      const capH = h * (kind === 'snow' ? 0.45 : 0.25);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(h * 0.9 * capH / h + 1, capH, 7), mat(0xf6f9ff, { flatShading: true }));
      cap.position.set(x, h - capH / 2 - 2 + 0.5, z); cap.rotation.y = mt.rotation.y; root.add(cap);
    }
    if (kind === 'volcano' && i % 3 === 0) {
      const glow = new THREE.Mesh(new THREE.ConeGeometry(h * 0.16, h * 0.12, 7), glowMat({ color: 0xff6a10 }, 1.0));
      glow.position.set(x, h * 0.95 - 2, z); root.add(glow);
    }
  }
}

// ---------- sky, sun, clouds ----------
function sky(theme) {
  skyDome = new THREE.Mesh(new THREE.SphereGeometry(1600, 32, 16), new THREE.MeshBasicMaterial({ map: skyTex(theme), side: THREE.BackSide, fog: false, depthWrite: false }));
  skyDome.renderOrder = -1; root.add(skyDome);
  const sunTex = canvasTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.18, 'rgba(255,250,220,.95)'); gr.addColorStop(0.4, 'rgba(255,230,170,.25)'); gr.addColorStop(1, 'rgba(255,220,150,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  if (theme.base !== 'void') {
    sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, fog: false, depthWrite: false, transparent: true, color: theme.light.sun[0] }));
    sunSprite.scale.set(260, 260, 1); root.add(sunSprite);
  } else sunSprite = null;
  if (theme.clouds) {
    const cloudTex = canvasTex(256, 128, (g, w, h) => {
      for (let k = 0; k < 14; k++) {
        const x = rand(50, w - 50), y = rand(50, h - 30), r = rand(20, 46);
        const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      }
    });
    cloudTex.wrapS = cloudTex.wrapT = THREE.ClampToEdgeWrapping;
    const cm = new THREE.SpriteMaterial({ map: cloudTex, fog: false, depthWrite: false, transparent: true, opacity: 0.9, color: new THREE.Color(1.25, 1.25, 1.25) });
    const clouds = [];
    for (let k = 0; k < theme.clouds; k++) {
      const c = new THREE.Sprite(cm); const s = rand(140, 320);
      c.scale.set(s, s * 0.45, 1); c.position.set(rand(-900, 900), rand(170, 300), rand(-900, 900));
      root.add(c); clouds.push(c);
    }
    anim.push(dt => { for (const c of clouds) { c.position.x += dt * 4; if (c.position.x - camera.position.x > 1000) c.position.x -= 2000; } });
  }
}

// ---------- weather / particles that follow the camera ----------
function dotTex(color, core = 0.35) {
  return canvasTex(32, 32, (g, w, h) => {
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, color); gr.addColorStop(core, color); gr.addColorStop(1, color.replace(/,1\)$/, ',0)'));   // same colour, or the edge turns grey
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}
function buildWeather(kind) {
  weather = null;
  if (!kind) return;
  if (kind === 'stars') {
    const n = 2500, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const v = new THREE.Vector3().randomDirection ? new THREE.Vector3().randomDirection() : new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(); v.multiplyScalar(1400); pos.set([v.x, Math.abs(v.y) * 0.9 + v.y * 0.1, v.z], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 4.5, map: dotTex('rgba(255,255,255,1)', 0.05), transparent: true, depthWrite: false, fog: false, sizeAttenuation: false }));
    root.add(pts);
    anim.push(() => pts.position.copy(camera.position));
    return;
  }
  const n = kind === 'snow' ? 2200 : 700, box = 120, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([rand(-box, box), rand(0, 60), rand(-box, box)], i * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({
    size: kind === 'snow' ? 0.8 : 0.6, map: dotTex(kind === 'snow' ? 'rgba(255,255,255,1)' : 'rgba(255,150,40,1)'),
    transparent: true, depthWrite: false, blending: kind === 'embers' ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const pts = new THREE.Points(g, m); root.add(pts);
  const origin = new THREE.Vector3();
  weather = { pts, kind };
  anim.push((dt, t) => {
    const a = g.attributes.position.array;
    origin.set(camera.position.x, 0, camera.position.z);
    for (let i = 0; i < n; i++) {
      let x = a[i * 3], y = a[i * 3 + 1], z = a[i * 3 + 2];
      if (kind === 'snow') { y -= dt * 6; x += Math.sin(t + i) * dt * 1.2; } else { y += dt * (3 + (i % 5)); x += Math.sin(t * 2 + i) * dt * 2; }
      // keep the cloud of flakes centred on the camera
      const wx = x + pts.position.x - origin.x, wz = z + pts.position.z - origin.z;
      if (wx > box) x -= box * 2; else if (wx < -box) x += box * 2;
      if (wz > box) z -= box * 2; else if (wz < -box) z += box * 2;
      if (y < camera.position.y - 30) y += 60; if (y > camera.position.y + 30) y -= 60;
      a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z;
    }
    g.attributes.position.needsUpdate = true;
  });
}

// ---------- grandstand ----------
function grandstand(theme, def) {
  const i = at(def.grandstand ?? 0.03), s = S[i];
  if (s.p.y > 1.5) return;
  const g = new THREE.Group(); placeOnTrack(g, i, track.W / 2 + 18, 0); g.position.y = groundY; root.add(g);
  avoid.push([g.position.x, g.position.z, 30]);
  const crowdTex = canvasTex(512, 64, (c, w, h) => {
    c.fillStyle = '#5b6270'; c.fillRect(0, 0, w, h);
    const cols = ['#e8283a', '#ffd400', '#2f7bff', '#ffffff', '#2fbf4f', '#ff7a00', '#f9c4a0', '#8a5a3a'];
    for (let i = 0; i < 1600; i++) { const x = Math.random() * w, y = Math.random() * h; c.fillStyle = '#f2c49a'; c.fillRect(x, y, 3, 2); c.fillStyle = cols[Math.random() * cols.length | 0]; c.fillRect(x - 0.5, y + 2, 4, 4); }
  });
  crowdTex.repeat.set(2, 1);
  const crowdM = new THREE.MeshStandardMaterial({ map: crowdTex }), concrete = mat(0x9aa0a8);
  for (let k = 0; k < 5; k++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2 + k * 1.2, 44), [concrete, crowdM, concrete, concrete, concrete, concrete]);
    step.position.set(k * 2.4, (1.2 + k * 1.2) / 2, 0); step.castShadow = step.receiveShadow = true; g.add(step);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(14, 0.4, 46), mat(theme.stand, { metalness: 0.3, roughness: 0.5 }));
  roof.position.set(5, 10, 0); roof.castShadow = true; g.add(roof);
  for (const z of [-21, 0, 21]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 10, 8), mat(0x555a62, { metalness: 0.6 })); p.position.set(11, 5, z); g.add(p); }
  // flags
  const flagM = [0xe8283a, 0xffd400, 0x2f7bff].map(c => new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide }));
  for (let k = 0; k < 6; k++) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4, 6), mat(0xdddddd)); pole.position.set(-0.5 + k * 0.01, 12, -20 + k * 8); g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1, 4, 1), flagM[k % 3]); flag.position.set(-0.5, 13.4, -19.2 + k * 8); g.add(flag);
    anim.push((dt, t) => { flag.rotation.y = Math.sin(t * 3 + k) * 0.35; });
  }
}

// ---------- trackside boards ----------
const BOARDS = { max: 5, apart: 130, w: 9, h: 3 };   // boards per track, metres between them, size
function boardSpots(def) {
  const m = samplesFor, spots = [], step = m(6), lane = BOARDS.w / 2 + 3;
  const busy = [0, ...(def.obstacles || []).map(o => at(o.at))];
  const gapTo = (a, b) => { const d = Math.abs(a - b); return Math.min(d, N - d) * track.spacing; };
  const cand = [];
  for (let i = 0; i < N; i += step) {
    if (gapTo(i, 0) < 60 || busy.some(b => gapTo(i, b) < 14)) continue;
    let bend = 0, ok = true;
    for (let k = -m(70); k <= m(15) && ok; k += 4) { const j = wrap(i + k); ok = solidAt(j); bend = Math.max(bend, Math.abs(angDiff(S[j].h, S[i].h))); }
    if (ok && bend < 0.4) cand.push([bend, i]);
  }
  cand.sort((a, b) => a[0] - b[0]);
  for (const [, i] of cand) {
    if (spots.length >= BOARDS.max) break;
    if (spots.some(s => gapTo(s.i, i) < BOARDS.apart)) continue;
    const first = spots.length % 2 ? -1 : 1;
    for (const side of [first, -first]) {
      const lat = side * (track.W / 2 + 2.4 + BOARDS.w / 2), x = S[i].p.x + S[i].side.x * lat, z = S[i].p.z + S[i].side.z * lat;
      // clear of the grandstand and of every other stretch of road
      if (avoid.some(([ax, az, r]) => (ax - x) ** 2 + (az - z) ** 2 < r * r)) continue;
      if (S.some((s, j) => !track.hidden[j] && gapTo(i, j) > 40 && (s.p.x - x) ** 2 + (s.p.z - z) ** 2 < (track.W / 2 + 3 + lane) ** 2)) continue;
      spots.push({ i, side, lat }); break;
    }
  }
  return spots;
}
function boards(theme, def) {
  const spots = boardSpots(def); if (!spots.length) return;
  const face = (img, bg, trim) => {
    const t = logoTex(img, 768, 256, (c, w, h, put) => {
      c.fillStyle = bg; c.fillRect(0, 0, w, h);
      for (let x = 0; x < w / 16; x++) for (let y = 0; y < 2; y++) { c.fillStyle = (x + y) % 2 ? trim : '#ffffff'; c.fillRect(x * 16, y * 16, 16, 16); c.fillRect(x * 16, h - 32 + y * 16, 16, 16); }
      const dw = img === WORD ? 610 : 600; put((w - dw) / 2, h / 2 - dw * img.naturalHeight / (img.naturalWidth || 1) / 2, dw);
    });
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: theme.base === 'lava' || theme.base === 'void' ? 0.4 : 0.25 });
  };
  const faces = [face(WORD, '#14102e', '#14102e'), face(WORD_NAVY, '#ffc21a', '#14102e')], frame = mat(0x333a44, { metalness: 0.5, roughness: 0.4 });
  const baseY = theme.base === 'lava' ? -3.4 : -0.6, y = 3.6;
  spots.forEach(({ i, side, lat }, n) => {
    const g = new THREE.Group(); placeOnTrack(g, i, lat, 0);
    g.rotation.y = S[i].h + Math.PI + side * 0.35;      // towards oncoming karts, turned a little to the road
    root.add(g); avoid.push([g.position.x, g.position.z, 9]);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(BOARDS.w, BOARDS.h, 0.25), [frame, frame, frame, frame, faces[n % 2], frame]);
    panel.position.y = y; panel.castShadow = true; g.add(panel);
    if (theme.base === 'void') return;                  // in space the boards just float
    const h = y + Math.max(0, S[i].p.y - baseY) + 0.5;  // posts reach the ground through the embankment
    for (const x of [-3.4, 3.4]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.28, h, 0.28), frame); p.position.set(x, y - h / 2, -0.25); p.castShadow = true; g.add(p); }
  });
}

// ---------- ground ----------
function ground(theme) {
  if (theme.base === 'void') return;
  const size = 3200, seg = 64;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  const colors = [], p = geo.attributes.position, dark = theme.ground === 'snow' ? 0.07 : 0.28;     // snow stays white
  for (let i = 0; i < p.count; i++) { // large-scale tint variation so the repeating texture doesn't show
    const x = p.getX(i), y = p.getY(i);
    const v = 1 - dark + dark * (Math.sin(x * 0.011) * Math.cos(y * 0.013) * 0.6 + Math.sin(x * 0.031 + y * 0.027) * 0.4);
    colors.push(v, v, v);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const tex = groundTex(theme); tex.repeat.set(size / 22, size / 22);
  const lava = theme.base === 'lava';
  // lava only shines by itself: lit, the sun and sky reflect in it and wash it out to pink
  const m = lava ? glowMat({ map: tex, vertexColors: true }, 0.5) : new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 1 });
  const g = new THREE.Mesh(geo, m); g.rotation.x = -Math.PI / 2; g.position.y = lava ? -3 : groundY - 0.03; g.receiveShadow = !lava;
  root.add(g);
  if (lava) anim.push((dt, t) => { tex.offset.set(Math.sin(t * 0.05) * 0.2, t * 0.01); m.color.setScalar(1 + Math.sin(t * 2) * 0.08); });
}

// ---------- entry points ----------
export function buildScenery(theme, def) {
  anim = []; avoid.length = 0; weather = null;
  if (root && root.parent) disposeGroup(root);
  root = new THREE.Group(); track.group.add(root);
  applyLight(theme); setGrade(theme.grade);
  prepPlacement();
  sky(theme);
  ground(theme);
  grandstand(theme, def);
  boards(theme, def);
  const f = {}; for (const k in theme.flora) f[k] = Math.round(theme.flora[k] * gfx().density);
  if (f.pines) pines(f.pines, false);
  if (f.snowpines) pines(f.snowpines, true);
  if (f.round) roundTrees(f.round);
  if (f.bushes) bushes(f.bushes, theme.ground === 'sand');
  if (f.flowers) flowers(f.flowers);
  if (f.cacti) cacti(f.cacti);
  if (f.rocks) rocks(f.rocks, { sand: 0xb07a50, snow: 0x8a909a, lava: 0x3a3232 }[theme.ground] || 0x8d8f94, theme.ground === 'snow');
  if (f.mesas) mesas(f.mesas);
  if (f.spires) spires(f.spires);
  if (f.asteroids) asteroids(f.asteroids);
  if (f.crystals) crystals(f.crystals);
  if (f.grass) tallGrass(f.grass, theme.grass);
  horizon(theme.mountains);
  buildWeather(theme.weather);
}
// new scenery density: replace the scenery, keep the track and the race
export function rebuildScenery() { if (track.def) buildScenery(track.theme, track.def); }

export function updateScenery(dt, t) {
  windTime.value = t;
  if (skyDome) skyDome.position.copy(camera.position);
  if (sunSprite) sunSprite.position.copy(camera.position).addScaledVector(sunDir, 1200);
  for (const f of anim) f(dt, t);
}
