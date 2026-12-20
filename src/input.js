// ================= INPUT =================
// Keyboard and gamepad.
import { game } from './game.js';
import { respawn } from './racer.js';
import { audioInit, toggleMute } from './audio.js';

const keys = {};
let usePressed = false, padUsePrev = false;
addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (!keys[e.code] && (e.code === 'KeyE' || e.code === 'KeyK')) usePressed = true;
  if (e.code === 'KeyR' && !keys.KeyR) respawn(game.player);
  if (e.code === 'KeyM' && !keys.KeyM) toggleMute();
  if (e.code === 'Enter' && game.player.finished) location.reload();
  keys[e.code] = true; audioInit();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

// returns true once per "use item" press since the last call
export function consumeUse() { const u = usePressed; usePressed = false; return u; }

export function readPlayerInput() {
  const k = keys, player = game.player;
  let throttle = (k.KeyW || k.ArrowUp) ? 1 : (k.KeyS || k.ArrowDown) ? -1 : 0;
  let steer = ((k.KeyA || k.ArrowLeft) ? 1 : 0) - ((k.KeyD || k.ArrowRight) ? 1 : 0);
  let drift = !!(k.Space || k.ShiftLeft || k.ShiftRight);
  const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(Boolean) : null;
  if (gp) {
    const B = i => gp.buttons[i] && gp.buttons[i].pressed;
    const ax = gp.axes[0] || 0;
    if (Math.abs(ax) > 0.15) steer = -ax;
    if (B(14)) steer = 1; if (B(15)) steer = -1;
    if (B(0) || B(7)) throttle = 1; else if (B(1) || B(6)) throttle = -1;
    if (B(5) || B(4)) drift = true;
    const use = B(2) || B(3);
    if (use && !padUsePrev) usePressed = true;
    padUsePrev = use;
    if (B(9) && player.finished) location.reload();
  }
  Object.assign(player.input, { throttle, steer, drift });
}
