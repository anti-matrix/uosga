// ================= SCENERY =================
// Ground, grandstand, instanced trees and rocks, distant mountains. Side effects only.
import * as THREE from 'three';
import { W, N } from './config.js';
import { scene } from './engine.js';
import { canvasTex } from './utils.js';
import { S, placeOnTrack } from './track.js';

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
