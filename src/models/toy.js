// ================= TOYS =================
// Turns shapes into one drawable toy. Every part is painted with vertex colours and a surface (vinyl, chrome,
// rubber...) and hangs on a joint; bake() merges all of it into a single skinned mesh whose bones are the joints.
// So a whole kart with its driver is one draw call, and moving a joint still moves its parts.
import * as THREE from 'three';
import { addRim, bounceU } from '../light.js';
import { BADGE, logoTex } from '../logo.js';

// ---------- surfaces: roughness, metalness, clearcoat, glow ----------
export const SURF = {
  vinyl: [0.45, 0, 0.35, 0], metal: [0.42, 0.35, 0.2, 0], chrome: [0.2, 0.95, 0, 0], satin: [0.38, 0.7, 0, 0],
  rubber: [0.82, 0, 0, 0], cloth: [0.95, 0, 0, 0], matte: [0.65, 0, 0, 0], gloss: [0.12, 0, 1, 0], glow: [0.5, 0, 0, 1.4],
};

// ---------- the one texture all toys share ----------
// cells [x, y, w, h] in pixels; plain parts point at the white one
const SIZE = 1024;
export const CELLS = { white: [0, 0, 32, 32], badge: [40, 0, 256, 256] };
for (let n = 1; n <= 9; n++) CELLS['n' + n] = [304 + (n - 1) % 5 * 136, n > 5 ? 136 : 0, 128, 128];
const PAINT = [];                                       // cells painted by the characters
const tex = logoTex(BADGE, SIZE, SIZE, (g, w, h, put) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#14102e'; g.fillRect(...CELLS.badge); put(CELLS.badge[0], CELLS.badge[1], 256);
  g.fillStyle = '#14102e'; g.font = 'italic 900 104px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let n = 1; n <= 9; n++) { const [x, y, cw, ch] = CELLS['n' + n]; g.fillText(String(n), x + cw / 2 - 4, y + ch / 2 + 6); }
  for (const f of PAINT) f(g);
});
tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
// a character's own cell: draw(ctx, width) paints it
export function paintCell(name, rect, draw) {
  CELLS[name] = rect;
  const f = g => { g.save(); g.beginPath(); g.rect(...rect); g.clip(); g.translate(rect[0], rect[1]); draw(g, rect[2]); g.restore(); };
  PAINT.push(f); f(tex.image.getContext('2d')); tex.needsUpdate = true;
}

// ---------- the one material all toys share ----------
// aSurf carries the surface per point. Diffuse light is capped with its hue kept: strong sun would
// otherwise push bright paint past white and the tone mapper turns that into pale pink.
export const toyMat = addRim(new THREE.MeshPhysicalMaterial({ map: tex, vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.18 }));
const rim = toyMat.onBeforeCompile;
toyMat.onBeforeCompile = sh => {
  rim(sh); sh.uniforms.uBounce = bounceU;             // how much colour the light from the ground keeps (green chins)
  // rim light in the part's own colour, or flat tops seen edge-on go pale
  sh.fragmentShader = sh.fragmentShader.replace('outgoingLight += uRim * rimF', 'outgoingLight += uRim * mix( diffuseColor.rgb, vec3( 1.0 ), 0.25 ) * rimF');
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSurf; varying vec4 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vSurf;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vSurf.w;')
    .replace('#include <common>', '#include <common>\nuniform float uBounce;')
    .replace('#include <lights_fragment_end>', `irradiance = mix( vec3( dot( irradiance, vec3( 0.3, 0.5, 0.2 ) ) ), irradiance, uBounce );
	#include <lights_fragment_end>`)
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= vSurf.z;')
    .replace('#include <opaque_fragment>', `float pk = max( totalDiffuse.r, max( totalDiffuse.g, totalDiffuse.b ) ), lim = 0.5;
	if ( pk > lim ) outgoingLight -= totalDiffuse * ( 1.0 - ( lim + ( pk - lim ) / ( 1.0 + ( pk - lim ) * 2.3 ) ) / pk );
	#include <opaque_fragment>`);
};
toyMat.customProgramCacheKey = () => 'toy';

const _c = new THREE.Color(), _p = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _nm = new THREE.Matrix3();
const DEG = Math.PI / 180, E = new THREE.Euler(), Q = new THREE.Quaternion(), ONE = [1, 1, 1];

export class Toy {
  // skip: parts smaller than this radius are left out (models for far away)
  constructor(root = new THREE.Group(), skip = 0) { this.skip = skip; this.root = root; this.joints = []; this.names = {}; this.parts = []; }
  // a moving point; parent = another joint's name (or null for the toy itself)
  joint(name, parent, x = 0, y = 0, z = 0) {
    const o = new THREE.Object3D(); o.position.set(x, y, z); o.name = name;
    (parent ? this.names[parent] : this.root).add(o); this.names[name] = o; this.joints.push(o);
    return o;
  }
  // color: hex, or (x, y, z) => hex from the point's place in the shape. at / rot (degrees) / size place it on the joint.
  // cell + uv(p) => [0..1, 0..1]: paint from the texture
  add(joint, geo, color, surf = 'vinyl', { at = [0, 0, 0], rot = [0, 0, 0], size = ONE, cell = null, uv = null, weights = null } = {}) {
    if (this.skip) { geo.computeBoundingSphere(); if (geo.boundingSphere.radius < this.skip) { geo.dispose(); return; } }
    this.parts.push({ j: this.joints.indexOf(this.names[joint]), geo, color, surf: SURF[surf], at, rot, size: Array.isArray(size) ? size : [size, size, size], cell, uv, weights });
  }
  // everything merged, in the toy's own space at rest
  geometry() {
    this.root.updateMatrixWorld(true);
    const inv = this.root.matrixWorld.clone().invert(), pos = [], nor = [], col = [], srf = [], uvs = [], si = [], sw = [], idx = [];
    for (const P of this.parts) {
      const p = P.geo.attributes.position, n = P.geo.attributes.normal, base = pos.length / 3, fn = typeof P.color === 'function', cell = CELLS[P.cell || 'white'];
      _m.compose(new THREE.Vector3(...P.at), Q.setFromEuler(E.set(...P.rot.map(a => a * DEG))), new THREE.Vector3(...P.size)).premultiply(this.joints[P.j].matrixWorld).premultiply(inv);
      _nm.getNormalMatrix(_m); if (!fn) _c.set(P.color);
      for (let i = 0; i < p.count; i++) {
        _p.fromBufferAttribute(p, i); if (fn) _c.set(P.color(_p.x, _p.y, _p.z));
        const [u, v] = P.uv ? P.uv(_p, i) : [0.5, 0.5], w = P.weights && P.weights(_p);     // weights: [[joint, share], ...]
        uvs.push((cell[0] + u * cell[2]) / SIZE, 1 - (cell[1] + (1 - v) * cell[3]) / SIZE);
        for (let k = 0; k < 4; k++) { si.push(w && w[k] ? this.joints.indexOf(this.names[w[k][0]]) : k ? 0 : P.j); sw.push(w ? (w[k] ? w[k][1] : 0) : k ? 0 : 1); }
        _p.applyMatrix4(_m); _n.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize();
        pos.push(_p.x, _p.y, _p.z); nor.push(_n.x, _n.y, _n.z); col.push(_c.r, _c.g, _c.b); srf.push(...P.surf);
      }
      if (P.geo.index) for (const i of P.geo.index.array) idx.push(base + i); else for (let i = 0; i < p.count; i++) idx.push(base + i);
      P.geo.dispose();
    }
    const g = new THREE.BufferGeometry(), F = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    F('position', pos, 3); F('normal', nor, 3); F('color', col, 3); F('uv', uvs, 2); F('aSurf', srf, 4); F('skinWeight', sw, 4);
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setIndex(idx);
    return g;
  }
}
// make(toy, q) builds the model at detail q. Returns the full model with cheaper copies for further away;
// all of them share one skeleton. far = [[distance, q], ...]
export function bake(root, make, radius, far = []) {
  const T = new Toy(root); make(T, 1);
  const skins = [T.geometry()], inv = root.matrixWorld.clone().invert();
  const bones = new THREE.Skeleton(T.joints, T.joints.map(j => new THREE.Matrix4().multiplyMatrices(inv, j.matrixWorld).invert()));
  for (const [, q] of far) { const t = new Toy(undefined, q < 0.4 ? 0.19 : 0.06); make(t, q); skins.push(t.geometry()); }
  const lod = new THREE.LOD();
  skins.forEach((g, i) => {
    const m = new THREE.SkinnedMesh(g, toyMat); m.castShadow = true; m.bind(bones, new THREE.Matrix4());
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), radius);         // roomy: moving parts stay inside
    lod.addLevel(m, i ? far[i - 1][0] : 0, 0.05);
  });
  root.add(lod);
  if (import.meta.env.DEV) T.sizes = T.parts.map(P => [T.joints[P.j].name, (P.geo.index ? P.geo.index.count : P.geo.attributes.position.count) / 3]);
  T.parts = [];
  return { toy: T, lod };
}
