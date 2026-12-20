// ================= RUMBLE =================
// Dual-rumble through gamepad.vibrationActuator.playEffect (Chrome/Edge). Feature-detected:
// on browsers or pads without it every call does nothing. Listens to game events, so game
// logic does not know rumble exists.
import { RUMBLE } from './config.js';
import { game, events } from './game.js';
import { padForSlot } from './input.js';

const SETTINGS_KEY = 'uosga.settings';
let enabled = true;
try { const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); if (s.rumble === false) enabled = false; } catch (e) { /* ignore */ }
export const rumbleEnabled = () => enabled;
export function toggleRumble() {
  enabled = !enabled;
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ rumble: enabled })); } catch (e) { /* ignore */ }
  if (enabled) play(0, RUMBLE.turbo, true);   // a little buzz so the player feels it is on
}

export const canRumble = gp => !!(gp && gp.vibrationActuator && typeof gp.vibrationActuator.playEffect === 'function');

let busyUntil = 0, busyLevel = 0;     // don't let a light buzz cut off a stronger one
function play(slot, fx, force = false, ms = fx.ms) {
  if (!enabled && !force) return;
  const gp = padForSlot(slot);
  if (!canRumble(gp)) return;
  const now = performance.now(), level = fx.strong + fx.weak;
  if (now < busyUntil && level < busyLevel) return;
  busyUntil = now + ms; busyLevel = level;
  try {
    const p = gp.vibrationActuator.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: fx.strong, weakMagnitude: fx.weak });
    if (p && p.catch) p.catch(() => {});   // 'preempted' rejections etc.
  } catch (e) { /* unsupported effect: fail silently */ }
}

// only the player's racer (slot 0) rumbles for now
const slotOf = r => (r === game.player ? 0 : -1);
events.on('hit', r => { if (slotOf(r) >= 0) play(0, RUMBLE.hit); });
events.on('turbo', (r, level) => { if (slotOf(r) >= 0) play(0, RUMBLE.turbo, false, RUMBLE.turbo.ms * level); });
events.on('nitro', r => { if (slotOf(r) >= 0) play(0, RUMBLE.nitro); });

let scrapeT = 0;
export function updateRumble(dt) {
  const p = game.player;
  scrapeT -= dt;
  if (!game.paused && p.scrape && Math.abs(p.speed) > 4 && scrapeT <= 0) { scrapeT = 0.1; play(0, RUMBLE.scrape); }
}
