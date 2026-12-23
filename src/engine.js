// ================= RENDERER / SCENE =================
import * as THREE from 'three';
import { GFX } from './config.js';
import { settings } from './settings.js';

// ---- glow mask: only things that glow may bloom ----
// The HDR target's alpha says how much a pixel glows (read by post.js). Lit materials write it from their
// emissive light, unlit ones only when made with glowMat(), additive blending adds its own alpha, and
// normal blending just covers what is behind it (blend function below).
THREE.ShaderChunk.opaque_fragment = THREE.ShaderChunk.opaque_fragment.replace('diffuseColor.a = 1.0;', `
#if defined( GLOW )
	diffuseColor.a = GLOW;
#elif defined( STANDARD ) || defined( LAMBERT )
	diffuseColor.a = smoothstep( 0.3, 1.1, max( totalEmissiveRadiance.r, max( totalEmissiveRadiance.g, totalEmissiveRadiance.b ) ) );
#else
	diffuseColor.a = 0.0;
#endif`);
// shadows fade out towards the edge of the shadow map instead of ending in a hard line
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace('return mix( 1.0, shadow, shadowIntensity );', `
	vec2 edge = abs( shadowCoord.xy * 2.0 - 1.0 );
	return mix( 1.0, shadow, shadowIntensity * ( 1.0 - smoothstep( 0.8, 1.0, max( edge.x, edge.y ) ) ) );`);

// unlit material that blooms (k = how much, 0..1)
export function glowMat(params, k = 1) { const m = new THREE.MeshBasicMaterial(params); m.defines = { GLOW: k.toFixed(2) }; return m; }

// No alpha in the canvas itself: on Low the scene is drawn straight to it, and the glow mask would make it see-through.
const canvas = document.createElement('canvas'), ctxOpts = { alpha: false, antialias: settings.gfx === 'low', powerPreference: 'high-performance' };
export const renderer = new THREE.WebGLRenderer({ canvas, context: canvas.getContext('webgl2', ctxOpts) || undefined, ...ctxOpts });
{
  const gl = renderer.getContext(), blend = gl.blendFuncSeparate.bind(gl);
  gl.blendFuncSeparate = (a, b, c, d) => blend(a, b, a === gl.SRC_ALPHA && b === gl.ONE_MINUS_SRC_ALPHA ? gl.ZERO : c, d);
}
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.info.autoReset = false;      // a frame is several render calls: post.js resets the counters
document.body.prepend(renderer.domElement);
export const ANISO = renderer.capabilities.getMaxAnisotropy();

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fd3ff);
scene.fog = new THREE.Fog(0x8fd3ff, 160, 720);
export const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.3, 4000);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// colours and strengths come from the theme (light.js)
export const hemi = new THREE.HemisphereLight(0xffffff, 0x4a7a3a, 0.5);
scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xfff4e0, 2.5);
sun.castShadow = true;
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.035; sun.shadow.radius = 1.6;
Object.assign(sun.shadow.camera, { near: 1, far: 260 });
scene.add(sun, sun.target);
export const sunDir = new THREE.Vector3(0.45, 0.8, 0.35).normalize();   // towards the sun

// Fits the shadow map around (x, y, z), `range` metres each way. The centre moves in whole shadow texels
// (in the light's own axes), so shadow edges don't crawl while the camera moves.
const _f = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _o = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
export function fitSun(x, y, z, range) {
  const c = sun.shadow.camera;
  if (c.right !== range) { Object.assign(c, { left: -range, right: range, top: range, bottom: -range }); c.updateProjectionMatrix(); }
  const texel = 2 * range / sun.shadow.mapSize.x;
  _q.setFromRotationMatrix(_m.lookAt(sunDir, _o, _up));
  _f.set(x, y, z).applyQuaternion(_q.invert());
  _f.x = Math.round(_f.x / texel) * texel; _f.y = Math.round(_f.y / texel) * texel;
  _f.applyQuaternion(_q.invert());
  sun.target.position.copy(_f); sun.position.copy(_f).addScaledVector(sunDir, 130);
}

export const gfx = () => GFX[settings.gfx];
// pixel ratio and shadow size of the graphics setting (post.js does the rest)
export function applyRenderer() {
  const G = gfx(), s = sun.shadow;
  renderer.setPixelRatio(Math.min(devicePixelRatio, G.ratio));
  if (s.mapSize.x !== G.shadow) { s.mapSize.set(G.shadow, G.shadow); if (s.map) { s.map.dispose(); s.map = null; } }
}
applyRenderer();
