// ================= KART MODEL =================
import * as THREE from 'three';

// The kart faces +Z. userData holds body, wheels, fronts.
export function makeKart(color, suit) {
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
