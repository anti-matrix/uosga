// ================= CAMERA =================
// Chase camera (follows height and snaps through portals), orbit mode for the title screen and the
// results screen. Also moves the sun so the shadow camera follows the action.
import * as THREE from 'three';
import { camera, fitSun } from './engine.js';
import { dirOf, rnd } from './utils.js';
import { S } from './track.js';
import { game, events } from './game.js';

const _v = new THREE.Vector3();
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), lookTarget = new THREE.Vector3();
let mode = 'chase', orbitT = 0;
export const setCameraMode = m => { mode = m; orbitT = 0; };

export function initCamera() {
  const player = game.player, f = dirOf(player.heading);
  camPos.copy(player.pos).addScaledVector(f, -9); camPos.y = player.wy + 4.2;
  camLook.copy(player.pos).addScaledVector(f, 6); camLook.y = player.wy + 1.4;
  camera.fov = 70; camera.updateProjectionMatrix();
}

// a portal moves the kart instantly: move the camera by the same amount so it doesn't fly across the map
events.on('warp', (r, dx, dy, dz) => {
  if (r !== game.player) return;
  camPos.x += dx; camPos.y += dy; camPos.z += dz; camLook.x += dx; camLook.y += dy; camLook.z += dz;
});

export function updateCamera(dt) {
  const r = game.player;
  orbitT += dt;
  if (mode === 'title') {
    const c = S[40].p, a = orbitT * 0.08;
    camPos.set(c.x + Math.cos(a) * 60, c.y + 22 + Math.sin(orbitT * 0.2) * 4, c.z + Math.sin(a) * 60);
    camera.position.copy(camPos); camera.lookAt(c.x, c.y + 2, c.z);
  } else if (mode === 'orbit') {
    const a = r.heading + Math.PI * 0.75 + orbitT * 0.35;
    _v.set(r.pos.x + Math.sin(a) * 11, r.wy + 3.6, r.pos.z + Math.cos(a) * 11);
    camPos.lerp(_v, 1 - Math.pow(0.02, dt));
    camera.position.copy(camPos);
    camLook.lerp(lookTarget.set(r.pos.x, r.wy + 1.2, r.pos.z), 1 - Math.pow(0.001, dt));
    camera.lookAt(camLook);
  } else {
    const f = dirOf(r.heading);
    const desired = _v.copy(r.pos).addScaledVector(f, -9); desired.y = r.wy + 4.2 + Math.max(0, -r.pitch) * 6;
    camPos.lerp(desired, 1 - Math.pow(0.0004, dt));
    if (camPos.y < r.wy + 1.5) camPos.y = r.wy + 1.5;
    camera.position.copy(camPos);
    if (game.shake > 0) { camera.position.x += rnd(game.shake); camera.position.y += rnd(game.shake); game.shake = Math.max(0, game.shake - dt * 1.5); }
    lookTarget.copy(r.pos).addScaledVector(f, 6); lookTarget.y = r.wy + 1.4;
    camLook.lerp(lookTarget, 1 - Math.pow(0.00001, dt));
    camera.lookAt(camLook);
  }
  const fov = mode === 'chase' ? 68 + Math.max(0, r.speed) * 0.12 + (r.boost > 0 ? 10 : 0) : 60;
  camera.fov += (fov - camera.fov) * Math.min(1, 4 * dt); camera.updateProjectionMatrix();
  // shadows: around the action, mostly ahead of the kart
  if (mode === 'title') fitSun(S[40].p.x, S[40].p.y, S[40].p.z, 70);
  else { const k = mode === 'chase' ? 26 : 0; fitSun(r.pos.x + Math.sin(r.heading) * k, r.wy, r.pos.z + Math.cos(r.heading) * k, 40); }
}
