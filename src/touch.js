// ================= TOUCH =================
// Phones and tablets: a device like the keyboard or a gamepad, read into a frame by readTouch().
// Right thumb: BRAKE and GAS pedals; both together (or a thumb on the seam between them) = drift.
// Steering: tilting the device, or < > buttons on the left when there is no tilt sensor, when the
// browser refuses it, or when the player prefers them. Tapping the item slot uses the item.
import { TILT, sensGain, keySteerRate, tiltFull } from './config.js';
import { settings } from './settings.js';
import { events } from './game.js';
import { $, clamp } from './utils.js';

export const touch = { on: false, tilt: false };   // tilt: the sensor has delivered real readings
const pts = new Map(), hits = {};                  // active touches; hits: taps shorter than a frame still count
let roll = 0, steer = 0, btnSteer = 0, triedFull = false, asked = false;

export function setTouch(on) {
  if (touch.on === on) return;
  touch.on = on; pts.clear(); roll = steer = btnSteer = 0;
  document.body.classList.toggle('touch', on);
}
export const tilting = () => touch.tilt && settings.steer === 'tilt';

// ---------- tilt ----------
// World "up" seen from the device, from the orientation angles. Its share along the screen's right
// edge is how far the device is rolled, whether it is held upright like a wheel or flat like a tray,
// so there is nothing to calibrate. angle: how far the screen content is rotated (0/90/180/270).
// Returns degrees, + = left side down = steer left.
export function rollOf(beta, gamma, angle) {
  const R = Math.PI / 180, b = beta * R, g = gamma * R, a = angle * R;
  const x = -Math.cos(b) * Math.sin(g), y = Math.sin(b);
  return Math.asin(clamp(x * Math.cos(a) - y * Math.sin(a), -1, 1)) / R;
}
export function tiltSteer(deg, sens) {
  const m = clamp((Math.abs(deg) - TILT.dead) / (tiltFull(sens) - TILT.dead), 0, 1);
  return Math.sign(deg) * m ** TILT.curve;
}
const screenAngle = () => (screen.orientation ? screen.orientation.angle : window.orientation || 0);
addEventListener('deviceorientation', e => {
  if (e.beta === null || e.gamma === null) return;   // desktops send one empty event
  touch.tilt = true; roll = rollOf(e.beta, e.gamma, screenAngle());
});
// iOS only delivers tilt after asking, and only from inside a tap
export function askTilt() {
  const D = window.DeviceOrientationEvent;
  if (!D || !D.requestPermission) return;
  asked = true;
  D.requestPermission().then(r => { if (r !== 'granted') events.emit('notilt'); }).catch(() => events.emit('notilt'));
}
addEventListener('click', () => { if (touch.on && !asked && settings.steer === 'tilt') askTilt(); }, true);

// ---------- full screen, locked to landscape so tilting can't rotate the page (Android; iPhones refuse) ----------
export function goFull(again = false) {
  if (again) triedFull = false;
  const el = document.documentElement;
  if (!touch.on || triedFull || document.fullscreenElement || !el.requestFullscreen) return;
  triedFull = true;
  el.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation.lock('landscape')).catch(() => { /* not allowed here */ });
}

// ---------- touches ----------
const inside = (r, x, y, m) => r.width > 0 && x > r.left - m && x < r.right + m && y > r.top - m && y < r.bottom + m;
// what a new touch landed on; pedals and arrows keep the thumb until it lifts, however far it slides
function grab(x, y) {
  const box = id => $(id).getBoundingClientRect();
  for (const [id, act] of [['tPause', 'pause'], ['tReset', 'reset'], ['item', 'use']]) if (inside(box(id), x, y, 8)) return { act };
  if (inside(box('tPedals'), x, y, 24)) return { act: 'pedals', mid: (box('tBrake').right + box('tGas').left) / 2 };
  const a = box('tArrows');
  if (inside(a, x, y, 20)) return { act: 'arrows', mid: (a.left + a.right) / 2 };
  return null;
}
const layer = $('touch');
layer.addEventListener('pointerdown', e => {
  const p = grab(e.clientX, e.clientY); if (!p) return;
  p.x = e.clientX; pts.set(e.pointerId, p); hits[p.act] = p;
});
layer.addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (p) p.x = e.clientX; });
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => { if (pts.delete(e.pointerId) && ev === 'pointerup') goFull(); });
layer.addEventListener('touchstart', e => e.preventDefault(), { passive: false });   // no zoom, long press or late click
layer.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('pointerdown', e => { if (e.pointerType === 'touch') setTouch(true); }, true);
addEventListener('blur', () => pts.clear());
if (matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0) setTouch(true);

// steering that ramps towards full lock: shared by the keyboard and the < > buttons
export function rampSteer(cur, dir, sens, dt) {
  const want = dir * Math.min(1, sensGain(sens)), step = keySteerRate(sens) * dt;
  return want === 0 ? 0 : Math.abs(want - cur) <= step ? want : cur + Math.sign(want - cur) * step;
}

export function readTouch(dt, aiming) {
  const all = [...pts.values(), ...Object.values(hits)], has = a => all.some(p => p.act === a);
  let gas = false, brake = false, dir = 0;
  for (const p of all) {
    if (p.act === 'pedals') { gas = gas || p.x > p.mid - TILT.seam; brake = brake || p.x < p.mid + TILT.seam; }
    else if (p.act === 'arrows') dir = p.x < p.mid ? 1 : -1;
  }
  const tilt = tilting(), drift = gas && brake;
  btnSteer = rampSteer(btnSteer, tilt ? 0 : dir, settings.touchSens, dt);
  steer += (tiltSteer(roll, settings.touchSens) - steer) * (1 - Math.exp(-dt / TILT.smooth));
  layer.classList.toggle('arrows', !tilt || aiming);
  for (const [id, on] of [['tGas', gas], ['tBrake', brake], ['tLeft', dir > 0], ['tRight', dir < 0]]) $(id).classList.toggle('on', on);
  $('tPedals').classList.toggle('drift', drift);
  for (const k in hits) delete hits[k];
  return { gas: gas ? 1 : 0, brake: brake ? 1 : 0, steer: tilt ? steer : btnSteer, drift, use: has('use'), pause: has('pause'), reset: has('reset'), aim: tilt && aiming ? dir : 0 };
}
