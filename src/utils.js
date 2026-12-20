// ================= UTILS =================
import * as THREE from 'three';
import { ANISO } from './engine.js';

export const $ = id => document.getElementById(id);
export const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
export const dirOf = h => new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const rnd = a => (Math.random() * 2 - 1) * a;

// procedural canvas texture helper — this is how we avoid image assets
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO;
  return t;
}
export const noise = (g, w, h, n, base, spread, tint = [0, 0, 0]) => {
  for (let i = 0; i < n; i++) {
    const c = base + Math.random() * spread | 0;
    g.fillStyle = `rgb(${c + tint[0]},${c + tint[1]},${c + tint[2]})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
};
