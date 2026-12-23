// ================= PARTICLES =================
import * as THREE from 'three';
import { scene } from './engine.js';

const parts = [], partPool = [], partGeo = new THREE.IcosahedronGeometry(1, 0);
export function spawn(x, y, z, vx, vy, vz, color, size, life, grow = 1, grav = 0) {
  if (parts.length > 600) return;
  let m = partPool.pop();
  if (!m) m = new THREE.Mesh(partGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  const c = m.material.color.set(color); m.material.opacity = 1;
  // coloured ones are sparks and flames: additive, so they glow. Greyish ones are smoke, dust and snow.
  m.material.blending = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) > 0.45 ? THREE.AdditiveBlending : THREE.NormalBlending;
  m.position.set(x, y, z); m.scale.setScalar(size); scene.add(m);
  parts.push({ m, vx, vy, vz, life, max: life, size, grow, grav });
}
export function updateParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life -= dt;
    if (p.life <= 0) { scene.remove(p.m); partPool.push(p.m); parts.splice(i, 1); continue; }
    p.vy -= p.grav * dt;
    p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
    const k = p.life / p.max;
    p.m.material.opacity = k; p.m.scale.setScalar(p.size * (1 + (1 - k) * p.grow));
  }
}

export function clearParts() {
  for (const p of parts) { scene.remove(p.m); partPool.push(p.m); }
  parts.length = 0;
}
