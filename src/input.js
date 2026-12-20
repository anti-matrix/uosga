// ================= INPUT =================
// One abstraction for every device. Each device (the keyboard, each gamepad) produces a
// "frame" every tick:
//   { gas 0..1, brake 0..1, steer -1..1 (+1 = left), drift, use, pause, start, reset, mute,
//     up, down, left, right, ok, back }
// A *slot* is one player: a list of devices whose frames are merged and written into that
// player's racer input object { throttle, steer, drift, use }. Game logic only ever sees the
// input object, never the device.
//
// Today there is one slot (keyboard + any gamepad). For split-screen, add a slot per player
// with one device each, e.g.  slots.push({ devices: ['pad:0'] })  and call applySlot(1, racer2.input).
import { readPad, padActive } from './gamepad.js';
import { sensGain, keySteerRate } from './config.js';
import { settings } from './settings.js';
import { audioInit } from './audio.js';

// ---------- keyboard device ----------
const keys = {}, hits = {};   // hits: pressed since the last poll, so a tap shorter than a frame still counts
// text fields: while set, printable keys and Backspace go to this function instead of the game
let textCapture = null;
export const setTextCapture = fn => { textCapture = fn; };
addEventListener('keydown', e => {
  if (textCapture && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || e.key === 'Backspace')) {
    e.preventDefault(); audioInit(); textCapture(e.key); return;
  }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (!keys[e.code]) hits[e.code] = true;
  keys[e.code] = true; audioInit();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('paste', e => { if (textCapture) for (const ch of (e.clipboardData && e.clipboardData.getData('text')) || '') textCapture(ch); });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

let kbSteer = 0;   // keyboard steering ramps towards full lock at a speed set by keyboard sensitivity
function readKeyboard(dt) {
  const K = c => !!(keys[c] || hits[c]);
  const want = (((K('KeyA') || K('ArrowLeft')) ? 1 : 0) - ((K('KeyD') || K('ArrowRight')) ? 1 : 0)) * Math.min(1, sensGain(settings.keySens));
  const step = keySteerRate(settings.keySens) * dt;
  kbSteer = want === 0 ? 0 : Math.abs(want - kbSteer) <= step ? want : kbSteer + Math.sign(want - kbSteer) * step;
  const f = {
    gas: (K('KeyW') || K('ArrowUp')) ? 1 : 0,
    brake: (K('KeyS') || K('ArrowDown')) ? 1 : 0,
    steer: kbSteer,
    drift: K('Space') || K('ShiftLeft') || K('ShiftRight'),
    use: K('KeyE') || K('KeyK'),
    pause: K('Escape') || K('KeyP'), start: K('Enter'),
    reset: K('KeyR'), mute: K('KeyM'),
    up: K('ArrowUp') || K('KeyW'), down: K('ArrowDown') || K('KeyS'),
    left: K('ArrowLeft') || K('KeyA'), right: K('ArrowRight') || K('KeyD'),
    ok: K('Enter') || K('Space'), back: K('Escape') || K('Backspace'),
    skip: K('Backspace'),   // remap screen only
  };
  for (const k in hits) delete hits[k];
  return f;
}

// ---------- device registry ----------
// frames[id] / prev[id]: current and previous frame of each device ('keyboard', 'pad:0', ...)
const frames = {}, prev = {};
let activePad = -1;            // index of the gamepad used most recently (rumble, disconnect pause)
export const getActivePadIndex = () => activePad;
export function getActivePad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  return (activePad >= 0 && pads[activePad]) || null;
}
export const connectedPads = () => (navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : []);

export const slots = [{ devices: ['keyboard', 'pad:any'] }];

// read every device once per tick, call before anything asks for input
export function pollInput(dt = 1 / 60) {
  for (const id in frames) prev[id] = frames[id];
  frames.keyboard = readKeyboard(dt);
  const seen = new Set(['keyboard']);
  for (const gp of connectedPads()) {
    const id = 'pad:' + gp.index;
    const f = readPad(gp); seen.add(id);
    f.steer = Math.max(-1, Math.min(1, f.steer * sensGain(settings.padSens)));   // controller sensitivity
    frames[id] = f;
    if (padActive(gp)) audioInit();   // starts sound in browsers that accept pad input as a gesture (Firefox)
    if (!frames['pad:' + activePad] || padActive(gp)) activePad = gp.index;
  }
  // a vanished pad keeps activePad until another pad is used, so the disconnect handler can tell
  // whether the active controller was the one unplugged
  for (const id in frames) if (!seen.has(id)) { delete frames[id]; delete prev[id]; }
}

const matches = (spec, id) => spec === id || (spec === 'pad:any' && id.startsWith('pad:'));
const deviceIds = filter => Object.keys(frames).filter(id => !filter || (Array.isArray(filter) ? filter : [filter]).some(s => matches(s, id)));

// action went from released to pressed this tick on any device (optionally only some devices)
export function pressed(action, filter) {
  return deviceIds(filter).some(id => frames[id][action] && !(prev[id] && prev[id][action]));
}

// merge a slot's devices and write the result into a racer input object
export function applySlot(i, inp) {
  const ids = deviceIds(slots[i].devices);
  let gas = 0, brake = 0, steer = 0, drift = false;
  for (const id of ids) {
    const f = frames[id];
    gas = Math.max(gas, f.gas); brake = Math.max(brake, f.brake);
    if (Math.abs(f.steer) > Math.abs(steer)) steer = f.steer;
    drift = drift || f.drift;
  }
  inp.throttle = gas > 0 ? gas : -brake;   // gas wins over brake, as before
  inp.steer = steer;
  inp.drift = drift;
  inp.use = pressed('use', slots[i].devices);
}

// the gamepad that belongs to a slot (for rumble): a fixed pad, or the active one for 'pad:any'
export function padForSlot(i) {
  const spec = slots[i] && slots[i].devices.find(s => s.startsWith('pad:'));
  if (!spec) return null;
  if (spec === 'pad:any') return getActivePad();
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  return pads[+spec.slice(4)] || null;
}
