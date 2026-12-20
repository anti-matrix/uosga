// ================= PAUSE MENU / CONTROLS / REMAP =================
// Usable with keyboard (arrows/W/S, Enter/Space, Esc), any gamepad (D-pad or stick, A, B, Start)
// and the mouse. Also handles controller hot-plug messages.
import { game } from './game.js';
import { pressed, getActivePad, getActivePadIndex } from './input.js';
import { REMAP_STEPS, startCapture, stopCapture, pollCapture, getLayout, setLayout, clearLayout, needsRemap, describeBinding } from './gamepad.js';
import { rumbleEnabled, toggleRumble, canRumble } from './rumble.js';
import { isMuted, toggleMute } from './audio.js';
import { toast } from './hud.js';
import { $ } from './utils.js';

let screen = null;        // null (closed) | 'main' | 'controls' | 'remap'
let sel = 0, items = [];
let remap = null;         // { index, id, step, layout }
let hooks = { restart() {} };

export function initMenu(h) { hooks = h; }
export const menuOpen = () => screen !== null;

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const padName = gp => esc(gp.id.replace(/\s*\(.*?\)\s*/g, ' ').trim().slice(0, 48) || 'Gamepad');

// ---------- screens ----------
function mainScreen() {
  return {
    title: game.player.finished ? 'Race over' : 'Paused',
    text: '',
    items: [
      { label: 'Resume', run: closeMenu },
      { label: 'Restart', run: () => { closeMenu(); hooks.restart(); } },
      { label: 'Controls', run: () => show('controls') },
      { label: `Rumble: ${rumbleEnabled() ? 'On' : 'Off'}`, run: () => { toggleRumble(); show('main', sel); } },
      { label: `Sound: ${isMuted() ? 'Off' : 'On'}`, run: () => { toggleMute(); show('main', sel); } },
    ],
  };
}

function controlsScreen() {
  const gp = getActivePad();
  let status;
  if (!gp) status = 'No controller detected. Browsers only expose a gamepad after you <b>press a button</b> on it while this page is open.';
  else {
    const kind = getLayout(gp.id) ? 'custom layout' : gp.mapping === 'standard' ? 'standard layout' : 'non-standard, not set up yet';
    status = `Controller: <b>${padName(gp)}</b><br>${kind} · rumble ${canRumble(gp) ? 'supported' : 'not available in this browser'}`;
  }
  return {
    title: 'Controls',
    text: `${status}
      <table>
        <tr><td>Accelerate</td><td>W / ↑ · A or RT (analog)</td></tr>
        <tr><td>Brake / reverse</td><td>S / ↓ · B or LT (analog)</td></tr>
        <tr><td>Steer</td><td>A, D / ←, → · left stick or D-pad</td></tr>
        <tr><td>Drift</td><td>Space / Shift · RB or LB</td></tr>
        <tr><td>Use item</td><td>E · X or Y</td></tr>
        <tr><td>Pause</td><td>Esc / P · Start</td></tr>
        <tr><td>Back to track</td><td>R · Back / Select</td></tr>
        <tr><td>Mute</td><td>M</td></tr>
      </table>`,
    items: [
      { label: 'Remap controller', run: () => startRemap(gp), disabled: !gp },
      { label: 'Reset controller to default', run: () => { clearLayout(gp.id); toast('Controller layout reset'); show('controls', sel); }, disabled: !gp || !getLayout(gp.id) },
      { label: 'Back', run: () => show('main', 2) },
    ],
  };
}

function remapScreen() {
  const [, label, hint] = REMAP_STEPS[remap.step];
  const done = REMAP_STEPS.slice(0, remap.step).map(([k, l]) => `<tr><td>${l}</td><td>${describeBinding(remap.layout[k])}</td></tr>`).join('');
  return {
    title: 'Set up controller',
    text: `Step ${remap.step + 1} of ${REMAP_STEPS.length}
      <div class="big">Press the button for <b>${label}</b>…</div>
      ${hint ? `<div>(${hint})</div>` : ''}
      <div style="opacity:.8;margin-top:6px">Keyboard: Backspace skips this action, Esc cancels.</div>
      ${done ? `<table>${done}</table>` : ''}`,
    items: [
      { label: 'Skip this action', run: nextRemapStep },
      { label: 'Cancel', run: cancelRemap },
    ],
    hint: 'Controller input is being recorded · mouse or keyboard to skip/cancel',
  };
}

// ---------- rendering ----------
function show(name, selIndex = 0) {
  screen = name;
  const def = name === 'main' ? mainScreen() : name === 'controls' ? controlsScreen() : remapScreen();
  items = def.items;
  sel = Math.min(selIndex, items.length - 1);
  if (items[sel] && items[sel].disabled) sel = items.findIndex(i => !i.disabled);
  $('menuTitle').textContent = def.title;
  $('menuText').innerHTML = def.text;
  $('menuHint').textContent = def.hint || '↑ ↓ / D-pad move · Enter / A select · Esc / B back';
  const box = $('menuItems'); box.innerHTML = '';
  items.forEach((it, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = it.label; b.disabled = !!it.disabled; b.tabIndex = -1;
    b.setAttribute('role', 'menuitem');
    b.addEventListener('mousedown', e => e.preventDefault());   // keep focus off buttons: Enter/Space are handled by the input layer
    b.addEventListener('click', () => { sel = i; activate(); });
    b.addEventListener('mousemove', () => { if (sel !== i && !it.disabled) { sel = i; highlight(); } });
    box.appendChild(b);
  });
  $('menu').hidden = false;
  highlight();
}
function highlight() {
  [...$('menuItems').children].forEach((b, i) => b.classList.toggle('sel', i === sel));
}
function move(d) {
  if (!items.length) return;
  for (let k = 0; k < items.length; k++) {
    sel = (sel + d + items.length) % items.length;
    if (!items[sel].disabled) break;
  }
  highlight();
}
function activate() { const it = items[sel]; if (it && !it.disabled) it.run(); }

export function openMenu(name = 'main') { game.paused = true; show(name); }
export function closeMenu() {
  stopCapture(); remap = null;
  screen = null; game.paused = false;
  $('menu').hidden = true;
}

// ---------- remap ----------
function startRemap(gp) {
  if (!gp) return;
  remap = { index: gp.index, id: gp.id, step: 0, layout: {} };
  startCapture(gp);
  game.paused = true;
  show('remap');
}
function nextRemapStep() {
  remap.step++;
  if (remap.step >= REMAP_STEPS.length) {
    setLayout(remap.id, remap.layout);
    stopCapture(); remap = null;
    toast('Controller layout saved');
    show('controls');
  } else show('remap');
}
function cancelRemap() { stopCapture(); remap = null; show('controls'); }

function updateRemap() {
  if (pressed('pause', 'keyboard')) return cancelRemap();     // Esc / P
  if (pressed('skip', 'keyboard')) return nextRemapStep();    // Backspace
  const gp = navigator.getGamepads ? navigator.getGamepads()[remap.index] : null;
  if (!gp) { toast('Controller disconnected'); return cancelRemap(); }
  const b = pollCapture(gp);
  if (b) { remap.layout[REMAP_STEPS[remap.step][0]] = b; nextRemapStep(); }
}

// call once per tick while the menu is open (after pollInput)
export function updateMenu() {
  if (screen === 'remap') return updateRemap();
  if (pressed('up')) move(-1);
  if (pressed('down')) move(1);
  if (pressed('ok')) activate();
  else if (pressed('back')) { if (screen === 'main') closeMenu(); else show('main', screen === 'controls' ? 2 : 0); }
  else if (pressed('pause')) closeMenu();
}

// ---------- hot-plug ----------
addEventListener('gamepadconnected', e => {
  const gp = e.gamepad;
  toast('Controller connected');
  if (needsRemap(gp) && screen !== 'remap') {
    toast('New controller: let\'s set up its buttons', 3.5);
    startRemap(gp);
  } else if (screen === 'controls') show('controls', sel);
});
addEventListener('gamepaddisconnected', e => {
  toast('Controller disconnected');
  const wasActive = e.gamepad.index === getActivePadIndex();
  if (screen === 'remap' && remap && remap.index === e.gamepad.index) cancelRemap();
  else if (screen === 'controls') show('controls', sel);
  if (wasActive && !screen && !game.player.finished) openMenu('main');   // pause mid-race
});
