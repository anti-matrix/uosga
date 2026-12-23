// ================= MENUS =================
// Title, track select, pause, controls (sensitivity + remap), remap and results screens.
// Usable with keyboard (arrows/W/S/A/D, Enter/Space, Esc), any gamepad (D-pad or stick, A, B, Start)
// and the mouse. Also handles controller hot-plug messages.
import { game } from './game.js';
import { pressed, getActivePad, getActivePadIndex, setTextCapture } from './input.js';
import { touch, askTilt } from './touch.js';
import { REMAP_STEPS, startCapture, stopCapture, pollCapture, getLayout, setLayout, clearLayout, needsRemap, describeBinding } from './gamepad.js';
import { rumbleEnabled, toggleRumble, canRumble } from './rumble.js';
import { isMuted, toggleMute, blip } from './audio.js';
import { settings, saveSettings } from './settings.js';
import { MODE_NAME, GFX, GFX_NAME } from './config.js';
import { stopConfetti } from './results.js';
import { progress, isUnlocked } from './progress.js';
import { TRACKS } from './tracks.js';
import { track } from './track.js';
import { toast, ordinal, fmtTime } from './hud.js';
import { $ } from './utils.js';
import logoUrl from '../docs/uosga-wordmark.svg';

let screen = null;        // null (closed) | 'title' | 'modes' | 'tracks' | 'main' | 'settings' | 'controls' | 'remap' | 'results'
let sel = 0, items = [], from = ['main', 0];   // from: the screen and item Settings was opened from
let remap = null;         // { index, id, step, layout }
let hooks = { restart() {}, startTrack() {}, results: () => ({}), graphics() {}, toTitle() {} };
let cur = null;           // definition of the screen on show
const extra = {};         // screens added by other modules (the online menus in src/net)
export function registerScreen(name, fn) { extra[name] = fn; }

export function initMenu(h) { hooks = h; }
export const menuOpen = () => screen !== null;
export const menuScreen = () => screen;

export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const padName = gp => esc(gp.id.replace(/\s*\(.*?\)\s*/g, ' ').trim().slice(0, 48) || 'Gamepad');
const stars = (n, of = 5) => '★'.repeat(n) + `<span class="off">${'★'.repeat(of - n)}</span>`;
export const hexc = c => '#' + c.toString(16).padStart(6, '0');
const bar = v => '▮'.repeat(v) + '▯'.repeat(10 - v);

// ---------- screens ----------
function titleScreen() {
  return {
    title: 'UOSGA', logo: true, cls: 'title',
    text: '<div class="tag">Arcade kart racing · 5 tracks</div><div class="hintline kbd">Press <b>Tab</b> during a race to show the controls.</div>',
    items: [
      { label: 'Race', run: () => show('modes', ['arcade', 'easy', 'medium', 'hard'].indexOf(settings.mode)) },
      ...(extra.online ? [{ label: 'Online', run: () => show('online') }] : []),
      { label: 'Settings', run: () => openSettings() },
    ],
  };
}

const isArcade = () => settings.mode === 'arcade';
const trackOpen = i => !isArcade() || isUnlocked(i);
const firstTrack = () => (isArcade() ? Math.max(0, Math.min(TRACKS.length, progress.unlocked) - 1) : 0);

function modesScreen() {
  const pick = m => () => { settings.mode = m; saveSettings(); show('tracks', game.state === 'menu' ? firstTrack() : track.index); };
  return {
    title: 'Choose a mode',
    text: '<b>Arcade</b>: the tracks are levels, each with faster rivals. Finish in the top 3 to unlock the next one.<br><b>Free race</b>: any track, with the rivals at the difficulty you pick.',
    items: [
      { html: '<span class="nm">Arcade</span><span class="bt">levels</span>', run: pick('arcade') },
      { html: `<span class="nm">Free race · Easy</span><span class="st">${stars(1, 3)}</span>`, run: pick('easy') },
      { html: `<span class="nm">Free race · Medium</span><span class="st">${stars(2, 3)}</span>`, run: pick('medium') },
      { html: `<span class="nm">Free race · Hard</span><span class="st">${stars(3, 3)}</span>`, run: pick('hard') },
      { label: 'Back', run: back },
    ],
  };
}

function tracksScreen() {
  return {
    title: `Choose a track · ${MODE_NAME[settings.mode]}`,
    text: isArcade() ? 'Finish in the top 3 to unlock the next track.' : `Every track is open. Rivals: <b>${MODE_NAME[settings.mode]}</b>.`,
    items: [
      ...TRACKS.map((t, i) => {
        const open = trackOpen(i), best = progress.best[t.id];
        return {
          html: open
            ? `<span class="num">${i + 1}</span><span class="nm">${esc(t.name)}</span><span class="st">${stars(t.difficulty)}</span><span class="bt">${best ? fmtTime(best) : '—'}</span>`
            : `<span class="num">🔒</span><span class="nm">${esc(t.name)}</span><span class="st">${stars(t.difficulty)}</span><span class="bt">locked</span>`,
          run: () => { if (open) { closeMenu(); hooks.startTrack(i); } else blip(160, 0.15); },
          locked: !open,
        };
      }),
      { label: 'Back', run: back },
    ],
  };
}

const homeItem = { label: 'Return to main menu', run: () => { closeMenu(); hooks.toTitle(); show('title'); } };
function mainScreen() {
  return {
    title: 'Paused', text: `<b>${esc(track.def.name)}</b> · ${MODE_NAME[settings.mode]} · lap ${Math.max(1, Math.min(game.player.lap, track.laps))}/${track.laps}<div class="hintline kbd">Press <b>Tab</b> while racing to show or hide the controls.</div>`,
    items: [
      { label: 'Resume', run: closeMenu },
      { label: 'Restart', run: () => { closeMenu(); hooks.restart(); } },
      { label: 'Change track or mode', run: () => show('modes', ['arcade', 'easy', 'medium', 'hard'].indexOf(settings.mode)) },
      { label: 'Settings', run: () => openSettings() },
      homeItem,
    ],
  };
}

// sound, rumble and controls in one place; opened from the title and both pause menus
export function openSettings() { from = [screen, sel]; show('settings'); }
function settingsScreen() {
  return {
    title: 'Settings', text: '',
    items: [
      { label: 'Controls & sensitivity', run: () => show('controls') },
      gfxItem(),
      { label: `Sound: ${isMuted() ? 'Off' : 'On'}`, run: () => { toggleMute(); show('settings', sel); } },
      { label: `Rumble: ${rumbleEnabled() ? 'On' : 'Off'}`, run: () => { toggleRumble(); show('settings', sel); } },
      { label: 'Back', run: back },
    ],
  };
}

// graphics: takes effect at once (the scenery is rebuilt for its density)
function gfxItem() {
  const names = Object.keys(GFX), i = names.indexOf(settings.gfx);
  const change = d => { settings.gfx = names[(i + d + names.length) % names.length]; saveSettings(); hooks.graphics(); show('settings', sel); };
  return { html: `<span class="nm">Graphics</span><span class="sens">◀ ${GFX_NAME[settings.gfx]} ▶</span>`, run: () => change(1), adjust: change };
}

function sensItem(key, label) {
  const change = d => { settings[key] = Math.max(1, Math.min(10, settings[key] + d)); saveSettings(); show('controls', sel); };
  return { html: `<span class="nm">${label}</span><span class="sens">◀ ${bar(settings[key])} ${settings[key]} ▶</span>`, run: () => change(settings[key] >= 10 ? -9 : 1), adjust: change };
}

function touchControls() {
  const tilt = settings.steer === 'tilt';
  const flip = () => { settings.steer = tilt ? 'buttons' : 'tilt'; saveSettings(); if (!tilt) askTilt(); show('controls', sel); };
  return {
    title: 'Controls',
    text: `${tilt && !touch.tilt ? 'No tilt sensor found (or the browser blocks it), so &lt; &gt; buttons are used.' : ''}
      <table>
        <tr><td>Steer</td><td>${tilt && touch.tilt ? 'tilt the phone like a steering wheel' : '&lt; &gt; on the left'}</td></tr>
        <tr><td>Drive</td><td>GAS and BRAKE on the right</td></tr>
        <tr><td>Drift</td><td>GAS + BRAKE together in a bend (or your thumb between them), let go of BRAKE for turbo</td></tr>
        <tr><td>Use item</td><td>tap the item slot (again: blow up your bomb)</td></tr>
        <tr><td>Back to track</td><td>↺ at the top</td></tr>
      </table>`,
    items: [
      { html: `<span class="nm">Steering</span><span class="sens">◀ ${tilt ? 'Tilt' : 'Buttons'} ▶</span>`, run: flip, adjust: flip },
      sensItem('touchSens', 'Sensitivity'),
      { label: 'Back', run: back },
    ],
  };
}

function controlsScreen() {
  if (touch.on) return touchControls();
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
      <div class="hintline">Sensitivity: ◀ ▶ (or ← → / D-pad) to change. Lower = gentler steering, higher = sharper.</div>
      <table>
        <tr><td>Accelerate</td><td>W / ↑ · A or RT (analog)</td></tr>
        <tr><td>Brake / reverse</td><td>S / ↓ · B or LT (analog)</td></tr>
        <tr><td>Steer</td><td>A, D / ←, → · left stick or D-pad</td></tr>
        <tr><td>Drift</td><td>Space / Shift · RB or LB</td></tr>
        <tr><td>Use item</td><td>E · X or Y</td></tr>
        <tr><td>Steer a rolling bomb</td><td>the pair you don't drive with (← → or A, D) · right stick</td></tr>
        <tr><td>Blow up your bomb</td><td>E · X or Y</td></tr>
        <tr><td>Show controls in a race</td><td>Tab</td></tr>
        <tr><td>Pause</td><td>Esc / P · Start</td></tr>
        <tr><td>Back to track</td><td>R · Back / Select</td></tr>
        <tr><td>Mute</td><td>M</td></tr>
      </table>`,
    items: [
      sensItem('padSens', 'Controller sensitivity'),
      sensItem('keySens', 'Keyboard sensitivity'),
      { label: 'Remap controller', run: () => startRemap(gp), disabled: !gp },
      { label: 'Reset controller to default', run: () => { clearLayout(gp.id); toast('Controller layout reset'); show('controls', sel); }, disabled: !gp || !getLayout(gp.id) },
      { label: 'Back', run: back },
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

function resultsScreen() {
  const R = hooks.results();           // { place, time, bestLap, record, unlockedNext, standings }
  const p = R.place, win = p === 1;
  const head = win ? 'VICTORY!' : p <= 3 ? `${ordinal(p)} PLACE!` : `${ordinal(p)} place`;
  const rows = R.standings.map((s, i) => `<tr class="${s.isPlayer ? 'me' : ''}"><td>${i + 1}</td><td><i style="background:${hexc(s.color)}"></i>${esc(s.name)}</td><td>${s.finished ? fmtTime(s.time) : '<em>racing…</em>'}</td></tr>`).join('');
  const notes = [
    R.record ? '<span class="badge">NEW TRACK RECORD</span>' : '',
    R.lapRecord ? '<span class="badge">BEST LAP RECORD</span>' : '',
    R.unlockedNext ? `<span class="badge unlock">UNLOCKED: ${esc(TRACKS[track.index + 1].name)}</span>` : '',
  ].join('');
  const hasNext = track.index + 1 < TRACKS.length && trackOpen(track.index + 1);
  return {
    title: head, cls: win ? 'results win' : 'results',
    text: `<div class="podium">${podium(R.standings)}</div>
      <div class="sub">${esc(track.def.name)} · ${MODE_NAME[settings.mode]} · time <b>${fmtTime(R.time)}</b> · best lap <b>${R.bestLap ? fmtTime(R.bestLap) : '—'}</b></div>
      ${notes ? `<div class="notes">${notes}</div>` : ''}
      <table class="stand">${rows}</table>`,
    items: [
      ...(hasNext ? [{ label: `Next race: ${TRACKS[track.index + 1].name} ▶`, run: () => { closeMenu(); hooks.startTrack(track.index + 1); } }] : []),
      { label: 'Race again', run: () => { closeMenu(); hooks.restart(); } },
      { label: 'Choose track', run: () => show('tracks', track.index) },
      homeItem,
    ],
    hint: 'Enter / A select',
  };
}
export function podium(st) {
  const order = [1, 0, 2], h = [70, 96, 52];
  return order.map(i => st[i] ? `<div class="step s${i + 1} ${st[i].isPlayer ? 'me' : ''}"><div class="who"><i style="background:${hexc(st[i].color)}"></i>${esc(st[i].name)}</div><div class="blk" style="height:${h[order.indexOf(i)]}px">${i + 1}</div></div>` : '').join('');
}

// ---------- rendering ----------
const SCREENS = { title: titleScreen, modes: modesScreen, tracks: tracksScreen, main: mainScreen, settings: settingsScreen, controls: controlsScreen, remap: remapScreen, results: resultsScreen };
export function show(name, selIndex = 0) {
  if (name !== 'results' && name !== 'netresults') stopConfetti();
  const panel = $('menu').firstElementChild, top = screen === name ? panel.scrollTop : 0;   // a redraw keeps the scroll position
  screen = name;
  const def = cur = (SCREENS[name] || extra[name])();
  setTextCapture(def.capture || null);
  items = def.items;
  sel = Math.max(0, Math.min(selIndex, items.length - 1));
  if (items[sel] && items[sel].disabled) sel = items.findIndex(i => !i.disabled);
  $('menu').className = def.cls || '';
  if (def.logo) $('menuTitle').innerHTML = `<img src="${logoUrl}" alt="${esc(def.title)}">`; else $('menuTitle').textContent = def.title;
  $('menuText').innerHTML = def.text;
  $('menuHint').textContent = def.hint || '↑ ↓ / D-pad move · Enter / A select · Esc / B back';
  // touch: letters to tap for text fields (def.keys), as there is no keyboard to type on
  if (def.keys && touch.on) {
    const k = document.createElement('div'); k.className = 'keys';
    for (const ch of def.keys) { const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.textContent = ch === ' ' ? '␣' : ch; b.addEventListener('click', () => def.capture(ch)); k.appendChild(b); }
    $('menuText').appendChild(k);
  }
  const box = $('menuItems'); box.innerHTML = '';
  items.forEach((it, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.tabIndex = -1; b.disabled = !!it.disabled; b.setAttribute('role', 'menuitem');
    if (it.html) b.innerHTML = it.html; else b.textContent = it.label;
    if (it.locked) b.classList.add('locked');
    b.addEventListener('mousedown', e => e.preventDefault());   // keep focus off buttons: Enter/Space are handled by the input layer
    b.addEventListener('click', e => {
      sel = i;
      if (it.adjust) { const r = b.getBoundingClientRect(); it.adjust(e.clientX < r.left + r.width * 0.62 ? -1 : 1); } else activate();
    });
    b.addEventListener('mousemove', () => { if (sel !== i && !it.disabled) { sel = i; highlight(); } });
    box.appendChild(b);
  });
  $('menu').hidden = false; panel.scrollTop = top;
  highlight();
  if (def.keys && touch.on && sel > 0) box.children[sel].scrollIntoView({ block: 'nearest' });   // code complete: bring Join up
}
function highlight() { [...$('menuItems').children].forEach((b, i) => b.classList.toggle('sel', i === sel)); }
function move(d) {
  if (!items.length) return;
  for (let k = 0; k < items.length; k++) { sel = (sel + d + items.length) % items.length; if (!items[sel].disabled) break; }
  highlight(); $('menuItems').children[sel].scrollIntoView({ block: 'nearest' });
}
function activate() { const it = items[sel]; if (it && !it.disabled) it.run(); }

// pause: false keeps the race running behind the menu (results screen)
export function openMenu(name = 'main', pause = true) { if (pause) game.paused = true; show(name, name === 'tracks' ? track.index : 0); }
export function closeMenu() {
  stopCapture(); remap = null; setTextCapture(null);
  screen = null; cur = null; game.paused = false;
  $('menu').hidden = true;
  stopConfetti();
}
// redraw the current screen (results update live as other karts finish)
export function refreshMenu() { if (screen === 'results') { const s = sel; show('results', s); } }
// redraw a screen if it is the one showing (lobby updates, live online results)
export function refreshScreen(name) { if (screen === name) show(name, sel); }

// ---------- remap ----------
function startRemap(gp) {
  if (!gp) return;
  remap = { index: gp.index, id: gp.id, step: 0, layout: {} };
  startCapture(gp);
  if (game.state !== 'menu' && !game.net) game.paused = true;   // online races never pause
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

function back() {
  if (cur && cur.back) return cur.back();
  if (screen === 'main') closeMenu();
  else if (screen === 'settings') show(...from);
  else if (screen === 'controls') show('settings');
  else if (screen === 'tracks') show('modes', ['arcade', 'easy', 'medium', 'hard'].indexOf(settings.mode));
  else if (screen === 'modes') show(game.state === 'menu' ? 'title' : 'main', game.state === 'menu' ? 0 : 2);
  // title and results have no "back"
}

// call once per tick while the menu is open (after pollInput)
export function updateMenu() {
  if (screen === 'remap') return updateRemap();
  if (pressed('up')) move(-1);
  if (pressed('down')) move(1);
  const it = items[sel];
  if (it && it.adjust) { if (pressed('left')) it.adjust(-1); if (pressed('right')) it.adjust(1); }
  if (pressed('ok')) activate();
  else if (pressed('back')) back();
  else if (pressed('pause') && screen === 'main') closeMenu();
  else if (pressed('pause') && cur && cur.onPause) cur.onPause();
}

// ---------- hot-plug ----------
addEventListener('gamepadconnected', e => {
  const gp = e.gamepad;
  toast('Controller connected');
  if (needsRemap(gp) && screen !== 'remap') {
    toast('New controller: let\'s set up its buttons', 3.5);
    if (screen !== 'settings' && screen !== 'controls') from = [game.state === 'menu' ? 'title' : game.net ? 'netpause' : 'main', 0];
    startRemap(gp);
  } else if (screen === 'controls') show('controls', sel);
});
addEventListener('gamepaddisconnected', e => {
  toast('Controller disconnected');
  const wasActive = e.gamepad.index === getActivePadIndex();
  if (screen === 'remap' && remap && remap.index === e.gamepad.index) cancelRemap();
  else if (screen === 'controls') show('controls', sel);
  if (wasActive && !screen && game.state !== 'menu' && !game.player.finished) openMenu(game.net ? 'netpause' : 'main', !game.net);   // pause mid-race (online: overlay only)
});
