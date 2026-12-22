// ================= ONLINE MENUS =================
// Screens for the online part, added to the normal menu system: Online (host / join / name), a text
// field usable with keyboard or controller (letter picker), connecting, messages and the lobby.
// Entry point of src/net: main.js calls initNet() once; nothing here runs in single-player.
import { KARTS, AI_LEVELS, MODE_NAME } from '../config.js';
import { settings, saveSettings } from '../settings.js';
import { TRACKS } from '../tracks.js';
import { registerScreen, show, refreshScreen, menuScreen, esc, hexc } from '../menu.js';
import { toast } from '../hud.js';
import { touch } from '../touch.js';
import { blip } from '../audio.js';
import { session, ui, me, freeKarts } from './session.js';
import { hostRoom, allReady, closeHost } from './host.js';
import { joinRoom, cancelJoin, reasonText } from './client.js';
import { CODE_ALPHABET, CODE_LEN, NAME_CHARS, NAME_MAX, cleanCode, cleanName } from './protocol.js';
import { initDebug } from './debug.js';
import { initRace } from './race.js';
import { natCheck, NAT_TEXT, copyReport } from './netlog.js';

let hooks = { toTitle() {}, startTrack() {}, results: () => null };
let msg = { title: '', text: '' }, wait = { text: '', cancel: null };
let edit = null;       // { title, value, chars, max, min, pick, done(value), cancel(), doneLabel }

const TAP_KEYS = 'abcdefghijklmnopqrstuvwxyz0123456789 -_.';
const LEVELS = Object.keys(AI_LEVELS);

export function initNet(h) {
  hooks = h;
  Object.assign(ui, {
    refresh: () => refreshScreen('lobby'),
    message: (title, text) => { msg = { title, text }; show('netmsg'); },
    toast: t => toast(t),
    toTitle: () => hooks.toTitle(),
    toLobby: () => show('lobby', 1),
  });
  registerScreen('online', onlineScreen);
  registerScreen('textedit', editScreen);
  registerScreen('netwait', waitScreen);
  registerScreen('netmsg', msgScreen);
  registerScreen('lobby', lobbyScreen);
  registerScreen('netreport', reportScreen);
  initRace(h);
  initDebug();
}

// ---------- Online ----------
const myName = () => cleanName(settings.name);
function onlineScreen() {
  return {
    title: 'Online',
    text: 'Race your friends over the internet, up to 8 karts. One player <b>hosts a room</b> and shares its 4-letter code; the others <b>join</b> with it.',
    items: [
      { label: 'Host a room', run: startHosting },
      { label: 'Join a room', run: () => editText({ title: 'Room code', value: '', chars: CODE_ALPHABET, max: CODE_LEN, min: CODE_LEN, doneLabel: 'Join', done: startJoining, cancel: () => show('online', 1) }) },
      { html: `<span class="nm">Your name</span><span class="bt">${esc(myName() || 'not set')}</span>`, run: editName },
      { label: 'Copy connection report', run: () => copyReport(toast, showReport(() => show('online', 3))) },
      { label: 'Back', run: () => show('title', 1) },
    ],
    back: () => show('title', 1),
  };
}
function editName(after = () => show('online', 2)) {
  editText({ title: 'Your name', value: myName(), chars: NAME_CHARS, max: NAME_MAX, min: 1, doneLabel: 'Save',
    done: v => { settings.name = cleanName(v); saveSettings(); after(); }, cancel: () => show('online', 2) });
}
// a name is needed before going online
const needName = then => { if (myName()) then(); else { toast('Pick a name first'); editName(then); } };

function startHosting() {
  needName(async () => {
    wait = { text: 'Creating a room…', cancel: () => { closeHost(); show('online'); } };
    show('netwait');
    try { await hostRoom(); if (menuScreen() === 'netwait') show('lobby', 1); }
    catch (e) { ui.message('Could not create a room', reasonText(e.type === 'browser-incompatible' ? 'failed' : 'server', '')); }
  });
}
function startJoining(code) {
  code = cleanCode(code);
  needName(async () => {
    let cancelled = false;
    wait = { text: `Joining room <b>${code}</b>…`, cancel: () => { cancelled = true; cancelJoin(); if (session.api) session.api.leave(); show('online', 1); } };
    show('netwait');
    try { await joinRoom(code); if (cancelled) session.api.leave(); else show('lobby', 1); }
    catch (e) {
      if (cancelled) return;
      let text = reasonText(e.message, code);
      if (e.message === 'failed') {
        const nat = await natCheck();
        if (nat === 'strict' || nat === 'blocked') text += `<br><br>Your network: <b>${NAT_TEXT[nat]}</b>. Try letting the other player host.`;
        text += '<br><br>To help find the cause, choose <b>Copy connection report</b> and send it along.';
      }
      ui.message('Could not join', text);
    }
  });
}

function waitScreen() {
  return { title: 'Online', text: `<div class="big">${wait.text}</div>`, items: [{ label: 'Cancel', run: wait.cancel }], back: wait.cancel };
}
function msgScreen() {
  return { title: msg.title, text: msg.text, items: [{ label: 'OK', run: () => show('online') }, { label: 'Copy connection report', run: () => copyReport(toast, showReport(() => show('netmsg', 1))) }], back: () => show('online') };
}

// the connection report on screen, for when the browser won't let us copy it
let reportView = { text: '', back: () => show('online') };
const showReport = back => text => { reportView = { text, back }; show('netreport', 0); };
function reportScreen() {
  const select = () => { const ta = document.querySelector('textarea.report'); if (ta) { ta.focus(); ta.select(); } };
  setTimeout(select, 0);
  return {
    title: 'Connection report',
    text: `<div class="hintline">The browser didn't allow copying. Select the text below (it is already selected), copy it with Ctrl+C or a long press, and send it to whoever is helping you.</div>
      <textarea class="report" readonly>${esc(reportView.text)}</textarea>`,
    items: [{ label: 'Select all', run: select }, { label: 'Back', run: () => reportView.back() }],
    back: () => reportView.back(),
  };
}

// ---------- text field (keyboard typing, paste, or a letter picker for controllers) ----------
function editText(opts) { edit = { pick: 0, ...opts }; show('textedit', 0); }
function editScreen() {
  const e = edit, full = e.value.length >= e.max, ok = e.value.trim().length >= e.min;
  const add = ch => { if (e.value.length < e.max && e.chars.includes(ch)) e.value += ch; else blip(160, 0.08); };
  const ch = e.chars[e.pick], shownCh = ch === ' ' ? '␣' : ch;
  const isCode = e.chars === CODE_ALPHABET;
  const value = isCode ? [...Array(e.max)].map((_, i) => `<span class="slot">${esc(e.value[i] || '')}</span>`).join('')
    : `${esc(e.value)}<span class="cur">${full ? '' : '_'}</span>`;
  return {
    title: e.title,
    text: `<div class="field ${isCode ? 'code' : ''}">${value}</div>
      <div class="hintline kbd">Type on the keyboard (paste works too), or choose letters with ◀ ▶ and press A.</div>`,
    items: [
      { html: `<span class="nm">Letter</span><span class="sens">◀ ${esc(shownCh)} ▶</span>`, run: () => { add(ch); show('textedit', 0); },
        adjust: d => { e.pick = (e.pick + d + e.chars.length) % e.chars.length; show('textedit', 0); } },
      { label: 'Delete last letter', run: () => { e.value = e.value.slice(0, -1); show('textedit', 1); }, disabled: !e.value },
      { label: e.doneLabel || 'Done', run: () => e.done(e.value.trim()), disabled: !ok },
      { label: 'Cancel', run: e.cancel },
    ],
    keys: isCode ? CODE_ALPHABET : TAP_KEYS,
    // keyboard: letters go straight into the field and the selection jumps to Done
    capture: key => {
      if (key === 'Backspace') e.value = e.value.slice(0, -1);
      else add(isCode || (touch.on && /(^|[ ._-])$/.test(e.value)) ? key.toUpperCase() : key);   // tapped names get their capitals
      show('textedit', e.value.trim().length >= e.min ? 2 : 0);
    },
    back: e.cancel,
    hint: 'Type a name/code · ◀ ▶ pick a letter, Enter / A add it · Esc / B cancel',
  };
}

// ---------- lobby ----------
const kartTag = k => `<i style="background:${hexc(KARTS[k].color)}"></i>${esc(KARTS[k].name)}`;
function cycleKart(d) {
  const p = me(); if (!p) return;
  const free = freeKarts(p.id);
  if (free.length < 2) return blip(160, 0.08);
  let k = p.kart;
  do k = (k + d + KARTS.length) % KARTS.length; while (!free.includes(k));
  p.kart = k;                                  // shown at once; the host confirms with the next lobby update
  session.api.setKart(k);
  refreshScreen('lobby');
}
let natShown = false, natNow = null;
function lobbyScreen() {
  if (!session.role) return msgScreenFallback();
  const host = session.role === 'host', p = me() || { kart: 0, ready: false };
  if (host && !natShown) { natShown = true; natCheck().then(n => { natNow = n; if (menuScreen() === 'lobby') refreshScreen('lobby'); }); }
  const natWarn = host && (natNow === 'strict' || natNow === 'blocked')
    ? `<div class="hintline">Your network: <b>${NAT_TEXT[natNow]}</b>. If friends can't join, let one of them host.</div>` : '';
  const rows = session.players.map(q => `<tr class="${q.id === session.myId ? 'me' : ''}">
      <td>${esc(q.name)}${q.host ? ' <span class="tagh">HOST</span>' : ''}</td><td>${kartTag(q.kart)}</td>
      <td>${q.host ? '—' : q.ping ? q.ping + ' ms' : '…'}</td><td>${q.host ? '' : q.ready ? '<b class="ok">READY</b>' : '<span class="off">not ready</span>'}</td></tr>`).join('');
  const t = TRACKS[session.track];
  const aiCount = session.aiFill ? 8 - session.players.length : 0;
  const leave = () => { session.api.leave(); hooks.toTitle(); show('online'); };
  const items = [
    { label: 'Copy room code', run: () => { (navigator.clipboard ? navigator.clipboard.writeText(session.code) : Promise.reject()).then(() => toast(`Copied ${session.code}`), () => toast(`Room code: ${session.code}`)); } },
    { html: `<span class="nm">Kart</span><span class="sens">◀ ${kartTag(p.kart)} ▶</span>`, run: () => cycleKart(1), adjust: cycleKart },
  ];
  if (host) {
    const ready = allReady();
    items.push(
      { html: `<span class="nm">Track</span><span class="sens">◀ ${esc(t.name)} ▶</span>`, run: () => session.api.setTrack(session.track + 1), adjust: d => session.api.setTrack(session.track + d) },
      { html: `<span class="nm">Laps</span><span class="sens">◀ ${session.laps} ▶</span>`, run: () => session.api.setLaps(session.laps % 9 + 1), adjust: d => session.api.setLaps(session.laps + d) },
      { html: `<span class="nm">Fill with AI karts</span><span class="bt">${session.aiFill ? 'On' : 'Off'}</span>`, run: () => session.api.setAi(!session.aiFill), adjust: () => session.api.setAi(!session.aiFill) },
      { html: `<span class="nm">AI level</span><span class="sens">◀ ${MODE_NAME[session.aiLevel]} ▶</span>`, disabled: !session.aiFill,
        run: () => session.api.setAiLevel(LEVELS[(LEVELS.indexOf(session.aiLevel) + 1) % LEVELS.length]),
        adjust: d => session.api.setAiLevel(LEVELS[(LEVELS.indexOf(session.aiLevel) + d + LEVELS.length) % LEVELS.length]) },
      { label: ready ? 'Start race ▶' : 'Start race (waiting for everyone to be ready)', run: () => session.api.start(), disabled: !ready },
      ...session.players.filter(q => !q.host).map(q => ({ label: `Remove ${q.name}`, run: () => session.api.kick(q.id) })),
    );
  } else {
    items.push({ html: `<span class="nm">Ready</span><span class="bt">${p.ready ? '<b class="ok">Yes</b>' : 'No'}</span>`, run: () => { p.ready = !p.ready; session.api.setReady(p.ready); refreshScreen('lobby'); } });
  }
  items.push({ label: 'Leave room', run: leave });
  return {
    title: 'Online lobby', cls: 'lobby',
    text: `<div class="roomcode"><small>ROOM CODE</small>${esc(session.code)}</div>
      <table class="stand lobbyt">${rows}</table>
      <div class="sub">${esc(t.name)} · ${session.laps} lap${session.laps > 1 ? 's' : ''} · ${aiCount ? `${aiCount} AI kart${aiCount > 1 ? 's' : ''} (${MODE_NAME[session.aiLevel]})` : 'no AI karts'}${session.running ? ' · <b>race in progress</b>' : ''}</div>
      ${host ? natWarn : '<div class="hintline">The host picks the track and starts the race when everyone is ready.</div>'}`,
    items,
    back: leave,
  };
}
// the room went away while this screen was being drawn
function msgScreenFallback() { return { title: 'Online', text: 'Not connected.', items: [{ label: 'OK', run: () => show('online') }], back: () => show('online') }; }
