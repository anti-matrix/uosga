// ================= LIGHT =================
// Light of the current theme: sun, sky fill and an environment map made in code (sky gradient, sun, ground
// and a few soft light panels), which is what metal, chrome and clearcoat reflect. Also the rim light on karts.
import * as THREE from 'three';
import { scene, renderer, hemi, sun, sunDir } from './engine.js';

let pmrem = null, envRT = null;
const C = c => new THREE.Color(c);

// light panels: [azimuth, elevation, width, height, colour, strength] (degrees; 0 = +Z)
function envScene(theme) {
  const L = theme.light, s = new THREE.Scene();
  const geo = new THREE.SphereGeometry(50, 64, 40), p = geo.attributes.position, col = [], v = new THREE.Vector3(), c = new THREE.Color();
  const top = C(theme.sky[0]).lerp(C(0x9098a8), 0.35), hor = C(theme.sky[1]), gnd = C(L.ground).multiplyScalar(L.groundGlow || 1), sunC = C(L.sun[0]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    if (v.y > 0) c.lerpColors(hor, top, Math.min(1, v.y * 1.5)); else c.lerpColors(hor, gnd, Math.min(1, -v.y * 6));
    const k = Math.max(0, v.dot(sunDir));
    const g = 0.6 * k ** 24 + 14 * k ** 700;        // soft halo and a bright disc: the highlight on paint and chrome
    col.push(c.r + sunC.r * g, c.g + sunC.g * g, c.b + sunC.b * g);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  s.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  for (const [az, el, w, h, color, k] of L.panels || []) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: C(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.setFromSphericalCoords(30, (90 - el) * Math.PI / 180, az * Math.PI / 180); m.lookAt(0, 0, 0); s.add(m);
  }
  return s;
}

export function applyLight(theme) {
  const L = theme.light;
  sunDir.set(...L.dir).normalize();
  sun.color.set(L.sun[0]); sun.intensity = L.sun[1];
  hemi.color.set(L.hemi[0]); hemi.groundColor.set(L.hemi[1]); hemi.intensity = L.hemi[2];
  scene.fog.color.set(theme.fog[0]); scene.fog.near = theme.fog[1]; scene.fog.far = theme.fog[2];
  scene.background.set(theme.sky[1]);
  rimU.value.set(L.rim[0]).multiplyScalar(L.rim[1]);
  bounceU.value = L.bounce ?? 1;
  const s = envScene(theme), old = envRT;
  pmrem ||= new THREE.PMREMGenerator(renderer);
  envRT = pmrem.fromScene(s, 0.02);
  scene.environment = envRT.texture; scene.environmentIntensity = L.env;
  s.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  if (old) old.dispose();
}

// thin band of light round the silhouette, stronger on top: lifts a kart off the road behind it
export const bounceU = { value: 1 };                    // light.bounce: 0 = grey fill light on toys, 1 = fully coloured
const rimU = { value: new THREE.Color(0, 0, 0) };
export function addRim(m) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uRim = rimU;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRim;')
      .replace('#include <opaque_fragment>', `float rimF = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 3.0 );
	outgoingLight += uRim * rimF * ( 0.3 + 0.7 * saturate( dot( normal, ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) ) );
	#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'rim';
  return m;
}
