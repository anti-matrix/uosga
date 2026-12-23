// ================= SHOWROOM (dev only, ?showroom) =================
// A turntable on a neutral stage: any racer from the front, side, back or chase camera, keys for every
// state the animations react to, and a draw call / triangle counter. Drives the real racerVisuals().
import * as THREE from 'three';
import { scene, camera, renderer, fitSun, gfx } from './engine.js';
import { THEMES } from './themes.js';
import { applyLight } from './light.js';
import { setGrade, renderFrame } from './post.js';
import { S, track } from './track.js';
import { allRacers, racerVisuals } from './racer.js';
import { updateParts } from './particles.js';
import { KARTS } from './config.js';
import { bake } from './models/toy.js';
import { cometHead } from './models/comet.js';
import { canvasTex, clamp } from './utils.js';
import { game } from './game.js';

const STUDIO = {
  sky: ['#5b6072', '#a4a9b8'], fog: ['#a4a9b8', 60, 200],
  light: { dir: [0.5, 0.75, 0.55], sun: [0xfff0dc, 2.4], hemi: [0xdfe8ff, 0x6a6470, 0.5], env: 0.9, ground: '#5a5a66', rim: [0xffffff, 0.45],
    panels: [[180, 50, 26, 10, 0xffffff, 2.2], [80, 30, 12, 18, 0xffffff, 1.6], [300, 30, 10, 18, 0xffe0c0, 1.6]] },
  grade: { exposure: 1, bloom: 0.4, sat: 1.05, contrast: 1.05, shadow: 0xffffff, light: 0xffffff, vig: 0.25 },
};
const LOOKS = { studio: STUDIO, ...THEMES }, VIEWS = { front: 0.45, face: 0, side: Math.PI / 2, back: Math.PI, chase: null };
// key -> [label, state to hold while on]
const ACT = {
  q: ['steer left', r => { r.input.steer = 1; r.turn = 2; }], e: ['steer right', r => { r.input.steer = -1; r.turn = -2; }],
  d: ['drift', r => { r.drift = 1; r.driftCharge += 0.016; }], b: ['boost', r => { r.boost = 1; }], n: ['nitro', r => { r.boost = 1; r.nitro = 1; }],
  h: ['hit (spin)', r => { r.spin = 1; }], s: ['shield', r => { r.shield = 5; }], g: ['orbit guard', r => { r.guard = 5; r.orbs = 3; }], j: ['hop', null], w: ['won', r => { r.finished = true; r.rank = 0; }], l: ['lost', r => { r.finished = true; r.rank = 7; }], z: ['full speed', r => { r.speed = 40; }],
};
const KEYS = '1-8 racer · F front  A straight on  V side  K back  C chase · Space stop/start turning · T light · X black silhouette · Q/E steer · D drift · B boost · N nitro · H hit · S shield · G guard · J hop · Z full speed · W won · L lost · M head alone';

export function startShowroom() {
  document.getElementById('hud').style.display = 'none'; document.getElementById('menu').hidden = true;
  track.ice.fill(0);
  S.length = 0; S.push({ p: new THREE.Vector3(), t: new THREE.Vector3(0, 0, 1), side: new THREE.Vector3(1, 0, 0), d: 0, h: 0, slope: 0 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(70, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a8f9c, roughness: 0.8 })); floor.receiveShadow = true;
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.5, 0.16, 72), new THREE.MeshStandardMaterial({ color: 0xd9dce4, roughness: 0.5, map: canvasTex(8, 8, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }) }));
  disc.position.y = -0.08; disc.receiveShadow = true; floor.position.y = -0.16; scene.add(floor, disc);
  // backdrop: a plain scene.background would count as glowing and bloom over the model
  const back = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false })); scene.add(back);
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:14px;top:12px;color:#fff;font:600 14px/1.5 system-ui;text-shadow:0 1px 3px #000;white-space:pre-line;pointer-events:none;max-width:70vw';
  document.body.appendChild(box);
  // M: Comet's head on its own, close up
  const bust = new THREE.Group(), bustToy = bake(bust, (T, q) => { T.joint('body', null, 0, 1.15, 0); cometHead(T, 'body', 0, 0, 0, q); }, 2, [[26, 0.5]]); bust.visible = false; scene.add(bust);
  let head = false, cam = null;                 // cam: [angle, distance, height, look height], for the clip tool
  let pick = 5, view = 'front', look = 'studio', turn = true, ang = 0, t = 0, black = false, hopV = 0;
  const on = new Set(), dark = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const setLook = n => { look = n; applyLight(LOOKS[n]); setGrade(LOOKS[n].grade); back.material.color.set(LOOKS[n].sky[1]); };
  const select = i => { pick = i; allRacers.forEach((r, k) => { r.mesh.visible = k === i; r.reset(); }); game.player = allRacers[i]; };
  const act = k => { if (k === 'm') { head = !head; bust.visible = head; allRacers[pick].mesh.visible = !head; return; } if (k === 'j') { hopV = 5; return; } if (on.has(k)) on.delete(k); else on.add(k); };
  const setView = v => { view = v; turn = false; ang = 0; };
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (k >= '1' && k <= '8') select(+k - 1);
    else if (k === 'f') setView('front'); else if (k === 'a') setView('face'); else if (k === 'v') setView('side'); else if (k === 'k') setView('back'); else if (k === 'c') setView('chase');
    else if (k === ' ') turn = !turn; else if (k === 'x') black = !black;
    else if (k === 't') { const n = Object.keys(LOOKS); setLook(n[(n.indexOf(look) + 1) % n.length]); } else if (ACT[k] || k === 'm') act(k);
  });
  setLook('studio'); select(5);
  const frame = dt => {
    const r = allRacers[pick]; t += dt;
    if (turn) ang += dt * 0.6;
    r.finished = false; Object.assign(r.input, { steer: 0, throttle: 0 }); r.turn = r.drift = 0;
    for (const k of on) ACT[k][1](r);
    if (!on.has('d')) r.driftCharge = 0;
    for (const f of ['boost', 'spin', 'shield']) if (r[f] > 0) r[f] = Math.max(0, r[f] - dt);
    if (hopV || r.wy > 0) { hopV -= 25 * dt; r.wy += hopV * dt; if (r.wy <= 0) { r.wy = 0; hopV = 0; } }
    r.y = r.wy; r.vy = hopV; r.air = r.wy > 0; r.heading = 0; if (!on.has('z')) r.speed = 0;
    racerVisuals(r, dt, 0, r.input.steer, 0); updateParts(dt);
    disc.rotation.y = 0;
    const chase = view === 'chase', a = ang + (chase ? Math.PI : VIEWS[view]), d = chase ? 9 : head ? 2.9 : 6.2, hgt = chase ? 4.2 : head ? 1.45 : 2.1;
    camera.position.set(Math.sin(a) * d, hgt, Math.cos(a) * d);
    camera.fov = chase ? 70 : 42; camera.updateProjectionMatrix();
    if (chase) camera.lookAt(-Math.sin(a) * 6, 1.4, -Math.cos(a) * 6); else camera.lookAt(0, head ? 1.24 : 1.05, 0);
    if (cam) { camera.position.set(Math.sin(cam[0]) * cam[1], cam[2], Math.cos(cam[0]) * cam[1]); camera.fov = 42; camera.updateProjectionMatrix(); camera.lookAt(0, cam[3], 0); }
    fitSun(0, 0, 0, head ? 3 : 8);
    scene.overrideMaterial = black ? dark : null; floor.visible = disc.visible = !black; scene.fog.near = black ? 900 : 60; scene.fog.far = black ? 1000 : 200;
    renderFrame();
    if (!black) { const I = renderer.info.render; stats = `${I.calls} draw calls (with shadows) · ${I.triangles.toLocaleString('en')} triangles`; }
    let own = 0, tri = 0; (head ? bust : r.mesh).traverseVisible(o => { if (o.isMesh) { own++; tri += o.geometry.index.count / 3; } });
    box.textContent = `${KARTS[pick].name} · ${view} · light: ${look} · graphics: ${gfx().post ? 'post on' : 'low'}\n${stats}\n${head ? 'head' : 'kart'} alone: ${own} draw calls, ${tri.toLocaleString('en')} triangles\n${[...on].map(k => ACT[k][0]).join(', ')}\n${KEYS}`;
  };
  let stats = '', last = performance.now();
  const loop = now => { requestAnimationFrame(loop); frame(Math.min(0.05, (now - last) / 1000)); last = now; };
  requestAnimationFrame(loop);
  window.__showroom = { bust: bustToy.toy.names, racers: allRacers, select, frame, reset: () => { on.clear(); hopV = 0; select(pick); }, cam: c => { cam = c; }, hide: () => { box.style.display = 'none'; }, view: setView, act, look: setLook, black: v => { black = v; } };
}
