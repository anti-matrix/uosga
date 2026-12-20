// ================= CLIENT =================
// Joins a room by code: connects to the host's PeerJS id, says hello (with the protocol version),
// then follows the host's lobby. Keeps pinging the host for the round-trip time and clock offset.
import { NET } from '../config.js';
import { settings } from '../settings.js';
import { openPeer, connect, send, onData } from './peer.js';
import { PROTO, cleanName, validFromHost } from './protocol.js';
import { session, ui, resetSession, me } from './session.js';
import { clock, addPong } from './clock.js';
import { beginLog, log, logNat, watchIce, iceDetail } from './netlog.js';

export const host = { ev: null, st: null };
export const clientHandlers = {};          // race message handlers added by the race module
export const clientHooks = { onEnd: null };
let pingTimer = 0, fastPings = 0, leaving = false;
let lg = log;                              // log function of the current client session
let abortJoin = null;                      // stops a join that is still connecting

const REASONS = {
  notfound: c => `Room <b>${c}</b> was not found. Check the code, or ask the host to create the room again.`,
  full: c => `Room <b>${c}</b> is full (${NET.maxRacers} racers).`,
  running: c => `Room <b>${c}</b> is in the middle of a race. Try again when it is back in the lobby.`,
  version: () => 'This room is running a different version of UOSGA. Reload the page on both computers (Ctrl+F5) to update the game.',
  failed: c => `Could not connect to room <b>${c}</b>. Some networks and firewalls (antivirus suites often include one) block direct connections between players.`,
  cancelled: () => 'Cancelled.',
  server: () => 'Could not reach the PeerJS matchmaking server. Check your internet connection and try again.',
};
export const reasonText = (reason, code) => (REASONS[reason] || REASONS.failed)(code);

// resolves when the host welcomes us, rejects with a reason key from REASONS
export async function joinRoom(code) {
  cancelJoin();
  resetSession('client'); clock.reset(); leaving = false;
  session.code = code;
  const L = lg = beginLog('client', code); logNat(L);
  let aborted = false;
  abortJoin = () => { aborted = true; };
  let peer;
  try { peer = await openPeer(null); }
  catch (e) { L('signal', `PeerJS server failed: ${e.type || e.message}`); throw new Error(aborted ? 'cancelled' : 'server'); }
  if (aborted) { L('join', 'cancelled'); peer._closing = true; try { peer.destroy(); } catch (_) { /* ignore */ } throw new Error('cancelled'); }
  L('signal', 'connected to the PeerJS server');
  session.peer = peer;
  return new Promise((resolve, reject) => {
    let done = false, ev = null;
    const fail = reason => {
      if (done) return; done = true; clearTimeout(timer);
      if (abortJoin === stop) abortJoin = null;
      L('join', `failed: ${reason}`);
      peer._closing = true;
      try { peer.destroy(); } catch (_) { /* ignore */ }
      if (session.peer === peer) resetSession(null);       // never reset a newer join or room
      reject(new Error(reason));
    };
    const stop = abortJoin = () => fail('cancelled');
    const timer = setTimeout(() => {
      iceDetail(ev).then(d => { L('join', `no answer from the host after 15 s: ${d}`); fail('failed'); });
    }, 15000);
    peer.on('error', e => {
      L('peer-error', e.type);
      if (!done) fail(e.type === 'peer-unavailable' ? 'notfound' : ['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type) ? 'server' : 'failed');
      else if (e.type !== 'peer-unavailable') console.warn('[net] client peer error', e.type);
    });
    peer.on('disconnected', () => { if (!peer._closing) L('signal', 'lost the PeerJS server'); });
    ev = host.ev = connect(peer, NET.peerPrefix + code, 'ev');
    watchIce(ev, 'host/ev', { log: L });
    ev.on('open', () => { L('ev', 'open, saying hello'); send(ev, { t: 'hello', v: PROTO, name: cleanName(settings.name) || 'Racer' }); });
    ev.on('error', e => { L('ev', `error ${e && (e.type || e.message)}`); fail('failed'); });
    let closed = false;
    ev.on('close', () => {
      if (closed) return; closed = true;
      L('ev', 'closed');
      if (!done) fail('failed'); else if (!leaving && session.peer === peer) endSession('Disconnected', 'The host left the room, or the connection was lost.');
    });
    onData(ev, m => {
      if (!validFromHost(m)) return;
      if (!done) {
        if (m.t === 'reject') return fail(m.reason);
        if (m.t !== 'welcome') return;
        if (m.v !== PROTO) return fail('version');
        done = true; clearTimeout(timer);
        if (abortJoin === stop) abortJoin = null;
        L('join', `welcomed, kart ${m.kart}`);
        Object.assign(session, { myId: m.id, api: clientApi });
        session.players = [{ id: m.id, name: cleanName(settings.name) || 'Racer', kart: m.kart, ready: false, ping: 0, host: false }];
        openStateChannel(peer, code, L);
        startPinging();
        resolve();
        return;
      }
      if (session.peer === peer) onHostMessage(m);
    });
  });
}
// stop a join that is still connecting (the Cancel button). It never touches a newer session.
export function cancelJoin() { if (abortJoin) { const a = abortJoin; abortJoin = null; a(); } }

function openStateChannel(peer, code, L) {
  const st = connect(peer, NET.peerPrefix + code, 'st');
  watchIce(st, 'host/st', { log: L });
  let closed = false;
  st.on('open', () => { L('st', 'open'); host.st = st; });
  st.on('close', () => { if (!closed) { closed = true; L('st', 'closed'); } if (host.st === st) host.st = null; });
  onData(st, m => { if (validFromHost(m) && clientHandlers[m.t]) clientHandlers[m.t](m); });
}

function startPinging() {
  fastPings = 8;
  const ping = () => {
    send(host.ev, { t: 'ping', c: performance.now(), ...(clock.rtt ? { r: Math.round(clock.rtt) } : {}) });
    clearTimeout(pingTimer);
    pingTimer = setTimeout(ping, fastPings-- > 0 ? 250 : 1000);
  };
  ping();
}
export const pingSoon = () => { fastPings = 6; };

function onHostMessage(m) {
  switch (m.t) {
    case 'pong': addPong(m.c, m.h); break;
    case 'lobby': {
      Object.assign(session, { players: m.players, track: m.track, laps: m.laps, aiFill: m.ai, aiLevel: m.lvl, running: m.run });
      const p = me(); if (p) p.ping = Math.round(clock.rtt);
      ui.refresh();
      break;
    }
    case 'kick': endSession('Removed from the room', 'The host removed you from the room.'); break;
    case 'bye': endSession('Room closed', 'The host closed the room.'); break;
    case 'reject': endSession('Disconnected', reasonText(m.reason, session.code)); break;
    default: if (clientHandlers[m.t]) clientHandlers[m.t](m);
  }
}

export function sendHost(msg) { return send(host.ev, msg); }
export function sendState(msg) { return send(host.st && host.st.open ? host.st : host.ev, msg); }

const clientApi = {
  setKart(k) { sendHost({ t: 'kart', k }); },
  setReady(v) { sendHost({ t: 'ready', v }); },
  leave() { lg('session', 'left the room'); leaving = true; sendHost({ t: 'leave' }); closeClient(); },
};

function closeClient() {
  clearTimeout(pingTimer);
  const peer = session.peer;
  if (peer) peer._closing = true;
  setTimeout(() => { try { peer && peer.destroy(); } catch (_) { /* ignore */ } }, 200);
  host.ev = host.st = null;
  resetSession(null);
}

// the session is over (host left, kicked, connection lost): back to the title with a message
export function endSession(title, text) {
  if (leaving || session.role !== 'client') return;
  lg('session', `ended: ${title}`);
  leaving = true;
  closeClient();
  if (clientHooks.onEnd) clientHooks.onEnd();
  ui.toTitle();
  ui.message(title, text);
}
