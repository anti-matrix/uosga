// ================= KART MODEL =================
// Built from primitives with canvas textures. The kart faces +Z.
// userData: body (tilts/spins), wheels [{ w, r }], fronts (steering pivots), exhaust (material that
// glows on boost), flames (meshes shown while boosting).
import * as THREE from 'three';
import { glowMat } from './engine.js';
import { canvasTex } from './utils.js';
import { addRim } from './light.js';
import { BADGE, logoTex } from './logo.js';

const hex = c => '#' + new THREE.Color(c).getHexString();

function tireTex() {
  // U runs around the tyre, so the tread chevrons repeat along x
  const t = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#1b1b1e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#0c0c0e';
    for (let x = 0; x < w; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 8, h / 2); g.lineTo(x, h); g.lineTo(x + 5, h); g.lineTo(x + 13, h / 2); g.lineTo(x + 5, 0); g.fill(); }
  });
  return t;
}
function numberTex(n, color) {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(w / 2, h / 2, 58, 0, 7); g.fill();
    g.lineWidth = 8; g.strokeStyle = hex(color); g.stroke();
    g.fillStyle = '#111'; g.font = 'bold 76px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), w / 2, h / 2 + 4);
  });
}
function stripeTex(color) {
  return canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = hex(color); g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff'; g.fillRect(0, h * 0.38, w, h * 0.1); g.fillRect(0, h * 0.54, w, h * 0.1);
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, h - 6, w, 6);
  });
}
// rear flap: kart colour, white stripe, the U badge in the middle
function flapTex(color) {
  return logoTex(BADGE, 512, 128, (g, w, h, put) => {
    g.fillStyle = hex(color); g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff'; g.fillRect(0, h * 0.42, w, h * 0.16);
    g.fillStyle = hex(color); g.fillRect(w / 2 - 74, 0, 148, h);
    put(w / 2 - 60, 4, 120);
  });
}
function helmetTex(color, suit) {
  return canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = hex(color); g.fillRect(0, 0, w, h);
    for (const x of [0, 0.5, 1]) {                       // stripe over the top: front (0.5) and back (the seam)
      g.fillStyle = '#ffffff'; g.fillRect(w * (x - 0.03), 0, w * 0.06, h);
      g.fillStyle = hex(suit); g.fillRect(w * (x - 0.06), 0, w * 0.02, h); g.fillRect(w * (x + 0.04), 0, w * 0.02, h);
    }
  });
}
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
let sharedTire = null;

export function makeKart(color, suit, number = 1) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.15 });
  const M = (c, r = 0.5, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const dark = M(0x1d1d22, 0.6), carbon = M(0x26262c, 0.35, 0.4), suitM = M(suit, 0.8, 0);
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe0e0e0, metalness: 0.95, roughness: 0.18 });
  const exhaust = new THREE.MeshStandardMaterial({ color: 0x17171c, metalness: 0.2, roughness: 0.7, emissive: 0xff5a00, emissiveIntensity: 0 });
  const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };

  // chassis and bodywork
  add(new THREE.BoxGeometry(1.9, 0.14, 3.3), carbon, 0, 0.32, 0);                         // floor
  add(new THREE.BoxGeometry(1.25, 0.5, 1.9), paint, 0, 0.62, 0.15);                       // tub
  const nose = add(new THREE.ConeGeometry(0.62, 1.5, 4, 1).rotateY(Math.PI / 4).rotateX(Math.PI / 2), paint, 0, 0.6, 1.85);
  nose.scale.set(1.15, 0.62, 1);
  const plate = add(new THREE.CircleGeometry(0.3, 20), new THREE.MeshStandardMaterial({ map: numberTex(number, color), roughness: 0.4 }), 0, 0.8, 1.62);
  plate.rotation.x = -0.78; plate.castShadow = false;
  for (const sx of [1, -1]) {                                                           // side pods with intakes
    add(new THREE.BoxGeometry(0.5, 0.42, 1.5), paint, sx * 0.88, 0.56, -0.05);
    add(new THREE.BoxGeometry(0.42, 0.3, 0.05), dark, sx * 0.88, 0.58, 0.72);
  }
  // front wing
  add(new THREE.BoxGeometry(2.4, 0.08, 0.5), carbon, 0, 0.36, 2.35);
  for (const sx of [1, -1]) add(new THREE.BoxGeometry(0.06, 0.32, 0.56), paint, sx * 1.2, 0.46, 2.35);
  // rear wing with livery stripes
  for (const sx of [0.62, -0.62]) add(new THREE.BoxGeometry(0.1, 0.62, 0.12), dark, sx, 1.05, -1.42);
  add(new THREE.BoxGeometry(2.2, 0.1, 0.62), new THREE.MeshStandardMaterial({ map: stripeTex(color), roughness: 0.4 }), 0, 1.4, -1.46);
  for (const sx of [1, -1]) add(new THREE.BoxGeometry(0.06, 0.45, 0.72), paint, sx * 1.12, 1.34, -1.46);
  // upright flap on the wing's trailing edge, facing the chase camera
  const ft = flapTex(color), flapM = new THREE.MeshStandardMaterial({ map: ft, roughness: 0.4, emissive: 0xffffff, emissiveMap: ft, emissiveIntensity: 0.3 });
  add(new THREE.BoxGeometry(2.16, 0.54, 0.05), [paint, paint, paint, paint, paint, flapM], 0, 1.68, -1.7).rotation.x = 0.2;
  // engine, exhausts, rear bumper
  add(new THREE.BoxGeometry(0.95, 0.55, 0.7), M(0x3a3a40, 0.4, 0.6), 0, 0.72, -1.0);
  add(new THREE.CylinderGeometry(0.28, 0.28, 0.75, 12).rotateZ(Math.PI / 2), chrome, 0, 0.95, -1.0);
  const flames = [];
  for (const x of [0.36, -0.36]) {
    add(new THREE.CylinderGeometry(0.13, 0.17, 0.62, 12).rotateX(Math.PI / 2 + 0.25), chrome, x, 0.78, -1.62);
    add(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 12).rotateX(Math.PI / 2 + 0.25), exhaust, x, 0.856, -1.922);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 1.1), new THREE.MeshBasicMaterial({ map: flameTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    fl.rotation.x = -Math.PI / 2 - 0.25; fl.position.set(x, 0.66, -2.45); fl.visible = false; fl.userData = { fire: fl.material, nitro: nitroMat }; body.add(fl); flames.push(fl);
  }
  add(new THREE.BoxGeometry(1.9, 0.2, 0.22), dark, 0, 0.42, -1.82);
  // seat and driver
  add(new THREE.BoxGeometry(0.9, 0.85, 0.22), dark, 0, 1.05, -0.62);
  add(new THREE.CylinderGeometry(0.36, 0.46, 0.75, 12), suitM, 0, 1.15, -0.3);            // torso
  add(new THREE.SphereGeometry(0.2, 10, 8), M(0xf2c49a, 0.8, 0), 0, 1.58, -0.28);         // neck
  for (const sx of [1, -1]) {                                                           // arms to the wheel
    const arm = add(new THREE.CylinderGeometry(0.11, 0.12, 0.72, 8), suitM, sx * 0.34, 1.22, 0.05);
    arm.rotation.x = 1.15; arm.rotation.z = -sx * 0.35;
    add(new THREE.SphereGeometry(0.11, 8, 6), dark, sx * 0.22, 1.18, 0.38);             // gloves
  }
  const helmet = add(new THREE.SphereGeometry(0.43, 20, 14), new THREE.MeshPhysicalMaterial({ map: helmetTex(color, suit), roughness: 0.25, clearcoat: 1 }), 0, 1.8, -0.3);
  helmet.rotation.y = -Math.PI / 2;
  const visor = add(new THREE.SphereGeometry(0.44, 16, 8, -0.9, 1.8, 1.1, 0.7), new THREE.MeshStandardMaterial({ color: 0x15202e, metalness: 0.9, roughness: 0.1 }), 0, 1.8, -0.3);
  visor.castShadow = false; visor.rotation.y = Math.PI / 2;     // faces +Z like the kart
  add(new THREE.BoxGeometry(0.08, 0.32, 0.4), paint, 0, 2.2, -0.42);                      // helmet fin
  const sw = add(new THREE.TorusGeometry(0.26, 0.05, 6, 16), dark, 0, 1.22, 0.42); sw.rotation.x = -0.6;
  add(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 6), dark, 0, 1.0, 0.6).rotation.x = -0.6;

  // wheels: treaded tyres, chrome rims with a painted centre cap
  if (!sharedTire) sharedTire = tireTex();
  const tireMat = new THREE.MeshStandardMaterial({ map: sharedTire, roughness: 0.9, color: 0xffffff });
  const sideMat = M(0x161618, 0.85), capMat = paint;
  const wheels = [], fronts = [];
  for (const [x, z, f] of [[1.15, 1.25, 1], [-1.15, 1.25, 1], [1.2, -1.1, 0], [-1.2, -1.1, 0]]) {
    const r = f ? 0.45 : 0.56, wdt = f ? 0.42 : 0.56;
    const piv = new THREE.Group(); piv.position.set(x, r, z); body.add(piv);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, wdt, 20).rotateZ(Math.PI / 2), [tireMat, sideMat, sideMat]);
    w.castShadow = true; piv.add(w);
    const out = x > 0 ? 1 : -1;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.06, 16).rotateZ(Math.PI / 2), chrome); rim.position.x = out * (wdt / 2 + 0.005); w.add(rim);
    for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.04, r * 1.1, 0.07), chrome); sp.rotation.x = k / 5 * Math.PI; sp.position.x = out * (wdt / 2 + 0.03); w.add(sp); }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.2, r * 0.2, 0.08, 12).rotateZ(Math.PI / 2), capMat); cap.position.x = out * (wdt / 2 + 0.05); w.add(cap);
    wheels.push({ w, r }); if (f) fronts.push(piv);
  }
  // soft contact shadow so karts stay grounded visually even when the shadow map is far away
  const blobTex = canvasTex(64, 64, (c, w, h) => { const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 4.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
  blob.position.y = 0.04; g.add(blob);
  // shield bubble (shown while the shield item is up)
  const shield = new THREE.Mesh(new THREE.SphereGeometry(2.6, 24, 16), new THREE.MeshBasicMaterial({ color: 0x7fe0ff, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
  shield.position.y = 1.0; shield.visible = false; g.add(shield);
  // orbit guard: three glowing spiked orbs (racer.js moves them, one disappears per hit)
  const guard = new THREE.Group(); guard.position.y = 1.0; guard.visible = false; g.add(guard);
  const orbMat = new THREE.MeshStandardMaterial({ color: 0x3dffb0, emissive: 0x12b070, emissiveIntensity: 1, roughness: 0.3 }), spikeMat = glowMat({ color: 0xeaffd0 }, 0.8);
  for (let k = 0; k < 3; k++) {
    const orb = new THREE.Group(); orb.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), orbMat));
    for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.4, 6), spikeMat);
      sp.position.set(x * 0.52, y * 0.52, z * 0.52); sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, y, z)); orb.add(sp);
    }
    guard.add(orb);
  }
  g.traverse(o => { for (const m of [o.material].flat()) if (m && m.isMeshStandardMaterial) addRim(m); });
  g.userData = { body, wheels, fronts, exhaust, flames, blob, shield, guard };
  return g;
}
