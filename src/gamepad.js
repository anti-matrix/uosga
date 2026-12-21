// ================= GAMEPAD =================
// Reads one gamepad into a device frame (the same shape the keyboard produces, see input.js).
// - Standard mapping (gamepad.mapping === "standard"): fixed Xbox-style layout.
// - Any pad can have a custom layout made on the remap screen, saved per gamepad id in localStorage.
//   Non-standard pads without a saved layout fall back to the standard button indices.
import { STICK_DEADZONE, STEER_CURVE, TRIGGER_DEADZONE, NAV_THRESHOLD } from './config.js';

// Standard mapping button indices
export const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };

// Actions captured on the remap screen, in order
export const REMAP_STEPS = [
  ['gas', 'Accelerate'],
  ['brake', 'Brake / reverse'],
  ['steerLeft', 'Steer left', 'push the stick or D-pad left'],
  ['steerRight', 'Steer right', 'push the stick or D-pad right'],
  ['drift', 'Drift'],
  ['use', 'Use item'],
  ['pause', 'Pause / Start'],
  ['reset', 'Back to track'],
  ['menuUp', 'Menu up'],
  ['menuDown', 'Menu down'],
];

// ---------- analog helpers ----------
// radial deadzone + response curve on a stick, returns [x, y] in -1..1
export function shapeStick(x, y) {
  const m = Math.hypot(x, y);
  if (m < STICK_DEADZONE) return [0, 0];
  const k = Math.pow(Math.min(1, (m - STICK_DEADZONE) / (1 - STICK_DEADZONE)), STEER_CURVE) / m;
  return [x * k, y * k];
}
// same idea for a single axis value (custom layouts bind steering to one axis or buttons)
function shape1D(v) {
  const m = Math.abs(v);
  if (m < STICK_DEADZONE) return 0;
  return Math.sign(v) * Math.pow(Math.min(1, (m - STICK_DEADZONE) / (1 - STICK_DEADZONE)), STEER_CURVE);
}
const trigger = v => (v < TRIGGER_DEADZONE ? 0 : v);
// analog value of a button. Triggers report pressed=true past a small threshold, so prefer .value
const btnVal = x => (!x ? 0 : x.value > 0 ? x.value : x.pressed ? 1 : 0);

// ---------- saved layouts ----------
const STORE_KEY = 'uosga.padLayouts';
let layouts = {};
try { layouts = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (e) { layouts = {}; }
function saveLayouts() { try { localStorage.setItem(STORE_KEY, JSON.stringify(layouts)); } catch (e) { /* storage blocked: layout lasts this session */ } }
export const getLayout = id => layouts[id] || null;
export function setLayout(id, layout) { layouts[id] = layout; saveLayouts(); }
export function clearLayout(id) { delete layouts[id]; saveLayouts(); }
// an unknown controller: non-standard mapping and nothing saved for it yet
export const needsRemap = gp => gp.mapping !== 'standard' && !layouts[gp.id];

// value 0..1 of one binding: { type: 'button', index } or { type: 'axis', index, rest, end }
function bindVal(gp, b) {
  if (!b) return 0;
  if (b.type === 'button') return btnVal(gp.buttons[b.index]);
  const v = gp.axes[b.index];
  if (v === undefined || b.end === b.rest) return 0;
  return Math.max(0, Math.min(1, (v - b.rest) / (b.end - b.rest)));
}

// ---------- reading a pad into a device frame ----------
export function readPad(gp) {
  const L = layouts[gp.id];
  return L ? readCustom(gp, L) : readStandard(gp);
}

// right stick, left/right: steers a rolling bomb (+1 = left)
const rightStick = gp => { const x = shapeStick(gp.axes[2] || 0, gp.axes[3] || 0)[0]; return x ? -x : 0; };
function readStandard(gp) {
  const b = gp.buttons, P = i => !!(b[i] && b[i].pressed), V = i => btnVal(b[i]);
  const [sx, sy] = shapeStick(gp.axes[0] || 0, gp.axes[1] || 0);
  let steer = -sx;                                // steer +1 = left, stick left = negative x
  if (P(BTN.LEFT)) steer = 1; if (P(BTN.RIGHT)) steer = -1;
  return {
    gas: Math.max(P(BTN.A) ? 1 : 0, trigger(V(BTN.RT))),
    brake: Math.max(P(BTN.B) ? 1 : 0, trigger(V(BTN.LT))),
    steer,
    drift: P(BTN.RB) || P(BTN.LB),
    use: P(BTN.X) || P(BTN.Y),
    pause: P(BTN.START), start: P(BTN.START),
    reset: P(BTN.BACK), mute: false,
    up: P(BTN.UP) || sy < -NAV_THRESHOLD, down: P(BTN.DOWN) || sy > NAV_THRESHOLD,
    left: P(BTN.LEFT) || sx < -NAV_THRESHOLD, right: P(BTN.RIGHT) || sx > NAV_THRESHOLD,
    ok: P(BTN.A), back: P(BTN.B), aim: rightStick(gp),
  };
}

function readCustom(gp, L) {
  const v = k => bindVal(gp, L[k]), on = k => v(k) > 0.5;
  const sl = v('steerLeft'), sr = v('steerRight');
  return {
    gas: trigger(v('gas')), brake: trigger(v('brake')),
    steer: shape1D(sl - sr),
    drift: on('drift'), use: on('use'),
    pause: on('pause'), start: on('pause'),
    reset: on('reset'), mute: false,
    up: on('menuUp'), down: on('menuDown'), left: sl > NAV_THRESHOLD, right: sr > NAV_THRESHOLD,
    ok: on('gas'), back: on('brake'), aim: gp.mapping === 'standard' ? rightStick(gp) : 0,
  };
}

// any input at all on this pad (used to pick the active controller)
export function padActive(gp) {
  if (gp.buttons.some(x => x.pressed)) return true;
  const [x, y] = shapeStick(gp.axes[0] || 0, gp.axes[1] || 0);
  return x !== 0 || y !== 0;
}

// ---------- remap capture ----------
// Waits until everything is released, then returns the first button pressed or axis moved
// (compared with the resting values seen when capture started).
let cap = null;
export function startCapture(gp) {
  cap = { index: gp.index, rest: gp.axes.slice(), armed: false };
}
export function stopCapture() { cap = null; }
export function pollCapture(gp) {
  if (!cap || !gp || gp.index !== cap.index) return null;
  const pressedBtn = gp.buttons.findIndex(x => x.pressed || x.value > 0.5);
  const movedAxis = gp.axes.findIndex((v, i) => Math.abs(v - (cap.rest[i] ?? 0)) > 0.5);
  if (!cap.armed) {
    const idle = gp.buttons.every(x => !x.pressed && x.value < 0.3) && gp.axes.every((v, i) => Math.abs(v - (cap.rest[i] ?? 0)) < 0.3);
    if (idle) cap.armed = true;
    return null;
  }
  let bind = null;
  if (pressedBtn >= 0) bind = { type: 'button', index: pressedBtn };
  else if (movedAxis >= 0) {
    const rest = cap.rest[movedAxis] ?? 0, v = gp.axes[movedAxis];
    bind = { type: 'axis', index: movedAxis, rest, end: v > rest ? 1 : -1 };
  }
  if (bind) cap.armed = false;        // next step waits for release again
  return bind;
}
export const describeBinding = b => !b ? '—' : b.type === 'button' ? `button ${b.index}` : `axis ${b.index} ${b.end > b.rest ? '+' : '−'}`;
