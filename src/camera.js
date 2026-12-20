// ================= CAMERA =================
// Chase camera; also moves the sun so the shadow camera follows the player.
import * as THREE from 'three';
import { camera, sun } from './engine.js';
import { dirOf, rnd } from './utils.js';
import { game } from './game.js';

const _v = new THREE.Vector3();
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();

export function initCamera() {
  const player = game.player, f = dirOf(player.heading);
  camPos.copy(player.pos).addScaledVector(f, -9).setY(4.2);
  camera.fov = 70; camera.updateProjectionMatrix();
}

export function updateCamera(dt) {
  const r = game.player, f = dirOf(r.heading);
  const desired = _v.copy(r.pos).addScaledVector(f, -9); desired.y = 4.2 + r.y * 0.5;
  camPos.lerp(desired, 1 - Math.pow(0.0004, dt));
  camera.position.copy(camPos);
  if (game.shake > 0) { camera.position.x += rnd(game.shake); camera.position.y += rnd(game.shake); game.shake = Math.max(0, game.shake - dt * 1.5); }
  camLook.copy(r.pos).addScaledVector(f, 6); camLook.y = 1.4;
  camera.lookAt(camLook);
  const fov = 68 + Math.max(0, r.speed) * 0.12 + (r.boost > 0 ? 10 : 0);
  camera.fov += (fov - camera.fov) * Math.min(1, 4 * dt); camera.updateProjectionMatrix();
  sun.position.set(r.pos.x + 40, 90, r.pos.z + 30); sun.target.position.copy(r.pos);
}
