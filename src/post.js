// ================= POST-PROCESSING =================
// Medium and High: the scene goes to a multisampled HDR target, whatever glows (glow mask, see engine.js) is
// blurred from half resolution down and added back, then one last pass does exposure, tone mapping,
// per-theme grading, vignette and a dither against banding. Low draws straight to the screen.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { renderer, scene, camera, gfx, applyRenderer } from './engine.js';

const LEVELS = 4;                          // 1/2, 1/4, 1/8, 1/16
const TONES = { aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping };
const TONE_FN = { aces: 'ACESFilmicToneMapping', agx: 'AgXToneMapping', neutral: 'NeutralToneMapping' };
let tone = 'neutral', rt = null, mips = [];
const canHDR = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');

const vert = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const pass = (uniforms, fragmentShader, extra) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...extra }));
const T = () => ({ value: null }), V2 = () => ({ value: new THREE.Vector2() });
// scene colour where it glows; capped so one tiny hot pixel can't flicker
const pick = pass({ t: T(), px: V2() }, `uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
  vec3 s( vec2 o ) { vec4 c = texture2D( t, vUv + o * px ); return min( c.rgb, 4.0 ) * clamp( c.a, 0.0, 1.0 ); }
  void main() { gl_FragColor = vec4( 0.25 * ( s( vec2( -.5, -.5 ) ) + s( vec2( .5, -.5 ) ) + s( vec2( -.5, .5 ) ) + s( vec2( .5, .5 ) ) ), 1.0 ); }`);
const down = pass({ t: T(), px: V2() }, `uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
  void main() { gl_FragColor = vec4( texture2D( t, vUv ).rgb * 0.5 + 0.125 * ( texture2D( t, vUv + px ).rgb + texture2D( t, vUv - px ).rgb
    + texture2D( t, vUv + vec2( px.x, -px.y ) ).rgb + texture2D( t, vUv + vec2( -px.x, px.y ) ).rgb ), 1.0 ); }`);
const up = pass({ t: T(), px: V2() }, `uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
  vec3 s( float x, float y ) { return texture2D( t, vUv + vec2( x, y ) * px ).rgb; }
  void main() { gl_FragColor = vec4( ( s( -1., 0. ) + s( 1., 0. ) + s( 0., -1. ) + s( 0., 1. ) ) / 6.0 + ( s( -.5, -.5 ) + s( .5, -.5 ) + s( -.5, .5 ) + s( .5, .5 ) ) / 12.0, 1.0 ); }`,
{ blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
const final = pass({
  t: T(), b: T(), bloom: { value: 0 }, toneMappingExposure: { value: 1 }, sat: { value: 1 }, contrast: { value: 1 },
  shadow: { value: new THREE.Color() }, light: { value: new THREE.Color() }, vig: { value: 0 },
}, `#include <common>
  #include <tonemapping_pars_fragment>
  uniform sampler2D t; uniform sampler2D b; uniform float bloom; uniform float sat; uniform float contrast; uniform float vig;
  uniform vec3 shadow; uniform vec3 light; varying vec2 vUv;
  void main() {
    vec3 c = TONE( texture2D( t, vUv ).rgb + texture2D( b, vUv ).rgb * bloom );
    float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    c = max( mix( vec3( l ), c, sat ), 0.0 );
    c *= mix( shadow, light, smoothstep( 0.0, 0.6, l ) );                   // split toning
    c = pow( c, vec3( contrast ) ) * pow( 0.35, 1.0 - contrast );            // contrast around a mid grey
    vec2 d = vUv - 0.5; c *= 1.0 - vig * smoothstep( 0.15, 0.75, dot( d, d ) * 1.6 );
    gl_FragColor = vec4( c, 1.0 );
    #include <colorspace_fragment>
    gl_FragColor.rgb += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) / 255.0;
  }`, { defines: { TONE: TONE_FN[tone] } });

function resize() {
  for (const r of [rt, ...mips]) if (r) r.dispose();
  rt = null; mips = [];
  if (!gfx().post || !canHDR) return;
  const s = renderer.getDrawingBufferSize(new THREE.Vector2()), o = { type: THREE.HalfFloatType, depthBuffer: false };
  rt = new THREE.WebGLRenderTarget(s.x, s.y, { type: THREE.HalfFloatType, samples: gfx().samples, resolveDepthBuffer: false });
  for (let k = 1; k <= LEVELS; k++) mips.push(new THREE.WebGLRenderTarget(Math.max(1, s.x >> k), Math.max(1, s.y >> k), o));
}
addEventListener('resize', resize);

let G = { exposure: 1, bloom: 0.5, sat: 1, contrast: 1, shadow: 0xffffff, light: 0xffffff, vig: 0.2 };
export function setGrade(g) { G = { ...G, ...g }; applyGrade(); }
function applyGrade() {
  const u = final.material.uniforms;
  renderer.toneMapping = TONES[tone]; renderer.toneMappingExposure = u.toneMappingExposure.value = G.exposure;
  u.bloom.value = G.bloom; u.sat.value = G.sat; u.contrast.value = G.contrast; u.vig.value = G.vig;
  u.shadow.value.set(G.shadow); u.light.value.set(G.light);
}
export function setTone(name) { tone = name; final.material.defines.TONE = TONE_FN[name]; final.material.needsUpdate = true; applyGrade(); }
// after the graphics setting changed
export function applyGfx() { applyRenderer(); resize(); }

const run = (q, to, clear = true) => { renderer.setRenderTarget(to); renderer.autoClear = clear; q.render(renderer); };
const px = (q, r, k = 1) => { q.material.uniforms.t.value = r.texture; q.material.uniforms.px.value.set(k / r.width, k / r.height); };
export function renderFrame() {
  renderer.info.reset();
  if (!rt) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
  renderer.setRenderTarget(rt); renderer.render(scene, camera);
  px(pick, rt, 1); run(pick, mips[0]);
  for (let k = 1; k < LEVELS; k++) { px(down, mips[k - 1]); run(down, mips[k]); }
  for (let k = LEVELS - 1; k > 0; k--) { px(up, mips[k]); run(up, mips[k - 1], false); }
  final.material.uniforms.t.value = rt.texture; final.material.uniforms.b.value = mips[0].texture;
  run(final, null);
  renderer.autoClear = true;
}
applyGrade(); resize();
