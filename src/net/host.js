// ================= HOST =================
// The host owns the room: it registers the PeerJS id "uosga-<code>", accepts clients, keeps the lobby
// (players, karts, track, laps, AI fill) and sends it to everyone. Clients only connect to the host.
import { NET, KARTS } from '../config.js';
import { settings } from '../settings.js';
import { TRACKS } from '../tracks.js';
import { openPeer, send, onData } from './peer.js';
import { PROTO, newCode, cleanName, validFromClient, limiter } from './protocol.js';
import { session, ui, resetSession, freeKarts, roomFull } from './session.js';
import { clock } from './clock.js';

export const links = new Map();   // peer id -> { id, ev, st, player, lim, stLim }
let lobbyTimer = 0;
// race handlers added by the race module (phase 2): message type -> fn(link, msg)
export const raceHandlers = {};
export const hostHooks = { onLeave: null };

export const displayName = () => cleanName(settings.name) || 'Host';

export async function hostRoom() {
  resetSession('host'); clock.reset();
  let peer = null, code = '';
  for (let k = 0; k < 6 && !peer; k++) {
    code = newCode();
    try { peer = await openPeer(NET.peerPrefix + code); }
    catch (e) { if (e.type !== 'unavailable-id' || k === 5) throw e; }   // code taken: pick another
  }
  Object.assign(session, { peer, code, myId: 'host', api: hostApi });
  session.players = [{ id: 'host', name: displayName(), kart: 5, ready: true, ping: 0, host: true }];
  peer.on('connection', onConnection);
  peer.on('disconnected', () => { if (!peer.destroyed) try { peer.reconnect(); } catch (_) { /* retried by PeerJS */ } });
  peer.on('error', e => console.warn('[net] host peer error', e.type));
  lobbyTimer = setInterval(() => { if (!session.running) broadcastLobby(); }, 2000);   // ping updates
  broadcastLobby();
}

function onConnection(conn) {
  const ch = conn.metadata && conn.metadata.ch;
  if (ch === 'st') {                                  // second (state) channel of a known client
    const L = links.get(conn.peer);
    if (!L) { conn.close(); return; }
    L.st = conn;
    onData(conn, d => { if (L.stLim() && validFromClient(d) && d.t === 's' && raceHandlers.s) raceHandlers.s(L, d); });
    conn.on('close', () => { if (L.st === conn) L.st = null; });
    return;
  }
  if (ch !== 'ev') { conn.close(); return; }
  const old = links.get(conn.peer); if (old) dropLink(old, true);
  const L = { id: conn.peer, ev: conn, st: null, player: null, lim: limiter(40, 80), stLim: limiter(45, 60) };
  links.set(conn.peer, L);
  onData(conn, d => onEvent(L, d));
  conn.on('close', () => dropLink(L));
  conn.on('error', () => dropLink(L));
  setTimeout(() => { if (!L.player && links.get(L.id) === L) dropLink(L, true); }, 15000);   // never said hello
}

function reject(L, reason) {
  send(L.ev, { t: 'reject', reason });
  setTimeout(() => dropLink(L, true), 500);
}

function onEvent(L, m) {
  if (!L.lim() || !validFromClient(m)) return;            // flood or malformed: ignore
  if (m.t === 'hello') {
    if (L.player) return;
    if (m.v !== PROTO) return reject(L, 'version');
    if (session.running) return reject(L, 'running');
    if (roomFull()) return reject(L, 'full');
    const name = cleanName(m.name) || 'Racer';
    L.player = { id: L.id, name, kart: freeKarts()[0], ready: false, ping: 0, host: false };
    session.players.push(L.player);
    send(L.ev, { t: 'welcome', id: L.id, kart: L.player.kart, v: PROTO });
    ui.toast(`${name} joined`);
    broadcastLobby();
    return;
  }
  if (!L.player) return;
  const p = L.player;
  switch (m.t) {
    case 'ping': send(L.ev, { t: 'pong', c: m.c, h: performance.now() }); if (m.r !== undefined) p.ping = Math.round(m.r); break;
    case 'kart': if (!session.running && freeKarts(p.id).includes(m.k)) { p.kart = m.k; broadcastLobby(); } break;
    case 'ready': if (!session.running) { p.ready = m.v; broadcastLobby(); } break;
    case 'leave': dropLink(L); break;
    default: if (raceHandlers[m.t]) raceHandlers[m.t](L, m);
  }
}

export function dropLink(L, quiet = false) {
  if (links.get(L.id) !== L) return;
  links.delete(L.id);
  try { L.ev.close(); } catch (_) { /* already closed */ }
  try { if (L.st) L.st.close(); } catch (_) { /* already closed */ }
  if (!L.player) return;
  const i = session.players.indexOf(L.player);
  if (i >= 0) session.players.splice(i, 1);
  if (!quiet) ui.toast(`${L.player.name} left`);
  if (hostHooks.onLeave) hostHooks.onLeave(L.player);
  broadcastLobby();
}

export function lobbyMsg() {
  return {
    t: 'lobby', players: session.players.map(({ id, name, kart, ready, ping, host }) => ({ id, name, kart, ready, ping, host })),
    track: session.track, laps: session.laps, ai: session.aiFill, lvl: session.aiLevel, run: session.running,
  };
}
export function broadcast(msg, except = null) { for (const L of links.values()) if (L.player && L !== except) send(L.ev, msg); }
export function broadcastLobby() { broadcast(lobbyMsg()); ui.refresh(); }

export const allReady = () => session.players.every(p => p.host || p.ready);

export const hostApi = {
  setKart(k) { const p = session.players[0]; if (freeKarts(p.id).includes(k)) { p.kart = k; broadcastLobby(); } },
  setReady() {},
  setTrack(i) { session.track = (i + TRACKS.length) % TRACKS.length; broadcastLobby(); },
  setLaps(n) { session.laps = Math.max(1, Math.min(9, n)); broadcastLobby(); },
  setAi(v) { session.aiFill = v; broadcastLobby(); },
  setAiLevel(l) { session.aiLevel = l; broadcastLobby(); },
  kick(id) { const L = links.get(id); if (L) { send(L.ev, { t: 'kick' }); setTimeout(() => dropLink(L, true), 300); ui.toast(`${L.player ? L.player.name : 'Player'} was removed`); } },
  start() { if (hostApi.onStart) hostApi.onStart(); else ui.toast('Online racing is not available yet'); },
  onStart: null,          // set by the race module
  leave() { closeHost(); },
};

export function closeHost() {
  clearInterval(lobbyTimer);
  broadcast({ t: 'bye' });
  const peer = session.peer;
  setTimeout(() => { for (const L of [...links.values()]) dropLink(L, true); try { peer && peer.destroy(); } catch (_) { /* ignore */ } }, 200);
  resetSession(null);
}

export const kartName = k => KARTS[k].name;
