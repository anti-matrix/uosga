// ================= DRIVER ANIMATION =================
// Brings a character to life from state every client already has (steer, speed, height, boost, spin, drift, rank),
// so remote karts move too. Visual only: never touches physics and only uses Math.random, not the seeded generator.
// Joints: torso, head, eye/lid/low/ear + L/R, sh/el/hand + L/R, s0..s6 (scarf), dizzy. L = the driver's left (+x).
import * as THREE from 'three';
import { angDiff, clamp } from './utils.js';
import { LID, ARM, SCARF } from './models/comet.js';
import { game } from './game.js';

const SIDES = [['L', 1], ['R', -1]], Z = new THREE.Vector3(0, 0, 1);
const _t = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _u = new THREE.Vector3(), _q = new THREE.Quaternion(), _qt = new THREE.Quaternion();
const ease = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
// spring: s = [value, speed]
const spring = (s, to, k, c, dt) => { s[1] += ((to - s[0]) * k - s[1] * c) * dt; s[0] += s[1] * dt; return s[0]; };

export const makeAnim = () => ({
  t: Math.random() * 9, wave: Math.random() * 6, steer: 0, speed: 0, acc: 0, wy: 0, vy: 0, air: false, h: 0, yawRate: 0, dizzy: 0, mood: 0, up: 0, fast: 0,
  blink: 1 + Math.random() * 3, look: 2 + Math.random() * 3, lookT: 0, rival: null, glance: 0, lid: LID.open, low: LID.lowOpen, twitch: 3, ear: 0,
  sq: [0, 0], bob: [0, 0], ears: { L: [0, 0], R: [0, 0] }, scarf: SCARF.map(() => ({ y: [0, 0], p: [0, 0] })),
});

export function animateDriver(r, ud, full, steer) {
  const A = ud.anim, J = ud.joints; if (!(full > 0)) return;
  // springs stay stable whatever the frame rate
  const n = Math.min(6, Math.ceil(full / 0.017)), dt = Math.min(full, 0.1) / n;
  const vy = clamp((r.wy - A.wy) / full, -30, 30), jumped = Math.abs(r.wy - A.wy) > 8, acc = clamp((r.speed - A.speed) / full, -40, 40);
  if (A.air && !r.air && !jumped) A.sq[1] -= clamp(-A.vy * 0.22, 0.6, 3.2);        // landing: squash
  if (!A.air && r.air) A.sq[1] += 1.1;                                           // take-off: stretch
  A.wy = r.wy; A.speed = r.speed; A.air = r.air; if (!jumped) A.vy = vy;
  A.yawRate = ease(A.yawRate, clamp(angDiff(r.heading, A.h) / full, -4, 4), 10, full); A.h = r.heading;
  A.acc = ease(A.acc, acc, 8, full);
  if (r.spin > 0) A.dizzy = 1.5; else A.dizzy = Math.max(0, A.dizzy - full);
  for (let k = 0; k < n; k++) tick(r, A, J, dt, clamp(steer, -1, 1));
  pose(r, ud, A, J);
}

function tick(r, A, J, dt, steer) {
  A.t += dt;
  const done = r.finished, happy = done && r.rank < 3, fast = clamp(Math.abs(r.speed) / 40, 0, 1);
  A.fast = ease(A.fast, fast, 4, dt);
  A.steer = ease(A.steer, clamp(steer + (r.drift || 0) * 0.5, -1.2, 1.2), 9, dt);
  A.mood = ease(A.mood, !done ? 0 : happy ? 1 : -1, 4, dt); A.up = ease(A.up, happy ? 1 : 0, 6, dt);
  spring(A.sq, r.air ? 0.07 : 0, 260, 13, dt);
  spring(A.bob, clamp(-A.acc * 0.006, -0.16, 0.16), 90, 9, dt);                    // thrown back when it speeds up
  // now and then a look at a rival close by
  if ((A.look -= dt) <= 0) {
    A.look = 2 + Math.random() * 3; A.rival = null;
    for (const o of game.racers) if (o !== r && o.mesh.visible) { const d = Math.hypot(o.pos.x - r.pos.x, o.pos.z - r.pos.z); if (d > 1 && d < 13) { A.rival = o; A.lookT = 0.9; break; } }
  }
  let g = 0;
  if ((A.lookT -= dt) > 0 && A.rival && !A.dizzy) { g = angDiff(Math.atan2(A.rival.pos.x - r.pos.x, A.rival.pos.z - r.pos.z), r.heading); g = clamp(g, -1.15, 1.15); }
  A.glance = ease(A.glance, g, 9, dt);
  if ((A.blink -= dt) < -0.13) A.blink = 1.6 + Math.random() * 3.4;
  const hurt = A.dizzy > 0, wide = hurt || r.air;
  const lid = hurt ? -1.0 : A.mood < -0.3 ? -0.2 : r.boost > 0 ? -0.33 : A.mood > 0.3 ? -0.62 : wide ? -1.0 : LID.open;
  const low = r.boost > 0 && !hurt ? 0.44 : A.mood > 0.3 ? 0.42 : LID.lowOpen;
  A.lid = ease(A.lid, lid, 14, dt); A.low = ease(A.low, low, 14, dt);
  // ears: laid back by speed, thrown by turns and bumps, a twitch now and then, drooping when sad
  if ((A.twitch -= dt) <= 0) { A.twitch = 2 + Math.random() * 4; A.ears[Math.random() < 0.5 ? 'L' : 'R'][1] += 7; }
  for (const [n] of SIDES) spring(A.ears[n], -0.28 * A.fast - clamp(A.vy, -12, 12) * 0.025 - A.acc * 0.006 - (hurt ? 0.3 : 0) + Math.sin(A.t * 23) * 0.03 * A.fast, 170, 11, dt);
  // scarf: each piece follows the one before it with a softer spring; wind lifts it, turning swings it (pose() adds the wave that runs down it)
  const S = A.scarf;
  A.wave += dt * (3 + 9 * A.fast);
  for (let i = 0; i < S.length; i++) {
    const f = i / (S.length - 1), k = 120 - 70 * f, c = 9 - 3 * f, p = S[i];
    const yaw = 0.62 - 0.12 * A.fast - A.yawRate * (0.12 + 0.3 * f), rest = -0.2 - 0.55 * f, blown = 0.3 + 0.1 * f;
    const pit = rest + (blown - rest) * smoothstep(A.fast) - clamp(A.vy, -14, 14) * 0.03 * (0.4 + f);
    spring(p.y, i ? yaw * 0.6 + S[i - 1].y[0] * 0.4 : yaw, k, c, dt); spring(p.p, i ? pit * 0.6 + S[i - 1].p[0] * 0.4 : pit, k, c, dt);
    p.y[0] = clamp(p.y[0], -1.4, 1.6); p.p[0] = clamp(p.p[0], -1.25, 1.1);
  }
}
const smoothstep = t => t * t * (3 - 2 * t);

function pose(r, ud, A, J) {
  const st = A.steer, sad = Math.max(0, -A.mood), joy = Math.max(0, A.mood), hurt = Math.min(1, A.dizzy * 2), hop = joy * Math.abs(Math.sin(A.t * 7)), sq = clamp(A.sq[0], -0.24, 0.24);
  // whole kart a little, the driver more
  ud.body.scale.set(1 - sq * 0.2, 1 + sq * 0.4, 1 - sq * 0.2);
  J.torso.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);
  J.torso.position.y = J.torso.userData.y + hop * 0.09;
  J.torso.rotation.set(A.bob[0] + 0.1 * A.fast + sad * 0.22, st * 0.12, -st * 0.26 + joy * Math.sin(A.t * 7) * 0.08);
  const wob = hurt * 0.3;
  J.head.rotation.set(-A.bob[0] * 0.8 - 0.06 * A.fast + sad * 0.36 - joy * 0.16 + Math.cos(A.t * 9) * wob, clamp(st * 0.42 + A.glance * 0.75, -1.05, 1.05) + sad * Math.sin(A.t * 2.4) * 0.22, st * 0.1 + Math.sin(A.t * 9) * wob);
  const shut = A.blink < 0 && !hurt ? 1 - Math.abs(A.blink + 0.065) / 0.065 : 0;
  for (const [n, s] of SIDES) {
    J['eye' + n].rotation.set(hurt ? Math.cos(A.t * 13 * s) * 0.3 : sad * 0.25, hurt ? Math.sin(A.t * 13 * s) * 0.3 : clamp(st * 0.2 + A.glance * 0.25, -0.3, 0.3), 0);
    J['lid' + n].rotation.x = A.lid + (LID.shut - A.lid) * shut; J['low' + n].rotation.x = A.low + (LID.lowShut - A.low) * shut;
    J['lid' + n].rotation.z = s * (0.16 - 0.34 * sad);
    const e = J['ear' + n].userData.rest; J['ear' + n].rotation.set(e[0] + clamp(A.ears[n][0], -0.9, 0.5), e[1], e[2] - s * (sad * 0.6 + Math.abs(A.ears[n][0]) * 0.25));
    arm(J, n, s, A);
  }
  let py = 0, pp = 0;
  A.scarf.forEach((s, i) => {
    const f = i / (A.scarf.length - 1), amp = (0.05 + 0.42 * A.fast) * (0.25 + f), y = -s.y[0] + Math.sin(A.wave * 0.8 - i * 0.8) * amp * 0.7, p = s.p[0] + Math.sin(A.wave - i * 1.15) * amp;
    J['s' + i].rotation.set(p - pp, y - py, i ? 0.09 : 0.45); pp = p; py = y;
  });
  J.dizzy.scale.setScalar(Math.max(0.001, hurt)); J.dizzy.rotation.set(0.12, A.t * 5, 0);
}

// two-bone reach: hands hold the wheel (and turn with it), or go up to cheer
function arm(J, n, s, A) {
  const sh = J['sh' + n], hand = J['hand' + n], T = J.torso, W = J.wheel;
  _t.set(s * 0.25, 0.03, -0.04).applyEuler(W.rotation).add(W.position).sub(T.position).applyQuaternion(_qt.copy(T.quaternion).invert()).divide(T.scale);
  hand.quaternion.copy(_qt).multiply(W.quaternion);
  if (A.up > 0.01) {
    const pump = Math.sin(A.t * 14 + (s > 0 ? 0 : 1.6)); _u.set(s * (0.88 + pump * 0.04), 1.3 + pump * 0.12, 0.08); _t.lerp(_u, A.up);
    hand.quaternion.slerp(_q.setFromAxisAngle(Z, -s * 0.25 + pump * 0.15), A.up);
  }
  _d.subVectors(_t, sh.position); let d = _d.length(); const k = 1 + 0.38 * A.up, a = ARM[0] * k, b = ARM[1] * k, max = a + b - 0.005;
  if (d > max) { _d.multiplyScalar(max / d); d = max; } hand.position.copy(sh.position).add(_d);
  sh.scale.setScalar(k);                                 // cartoon arms: they stretch to get past the big head
  _d.normalize();
  const along = (a * a - b * b + d * d) / (2 * d), out = Math.sqrt(Math.max(0, a * a - along * along));
  _u.set(s * 0.9, -0.7, -0.35); _u.addScaledVector(_d, -_u.dot(_d)).normalize();          // elbows out and down
  _e.copy(_d).multiplyScalar(along).addScaledVector(_u, out);                            // elbow, from the shoulder
  sh.quaternion.setFromUnitVectors(Z, _u.copy(_e).normalize());
  _d.copy(hand.position).sub(sh.position).sub(_e).normalize().applyQuaternion(_q.copy(sh.quaternion).invert());
  J['el' + n].quaternion.setFromUnitVectors(Z, _d);
}
