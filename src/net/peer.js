// ================= PEER (WebRTC via PeerJS) =================
// Thin wrapper around PeerJS: opens a peer on the free public signalling server, sends JSON over
// data connections and counts packets for the ?netdebug overlay. PeerJS is loaded on demand, so
// single-player never downloads it.
// Every link between two peers has two data connections: 'ev' (reliable, ordered: lobby, items,
// hits, start, results) and 'st' (PeerJS "unreliable" = unordered, for kart state 20 times a second).
import { ICE_SERVERS } from '../config.js';

let PeerCls = null;
async function lib() {
  if (!PeerCls) { const m = await import('peerjs'); PeerCls = m.Peer || m.default; }
  return PeerCls;
}

// packet counters for the debug overlay (per second, recomputed by tickStats)
export const stats = { inN: 0, outN: 0, inPs: 0, outPs: 0, _t: performance.now() };
export function tickStats() {
  const now = performance.now(), s = (now - stats._t) / 1000;
  if (s >= 1) { stats.inPs = Math.round(stats.inN / s); stats.outPs = Math.round(stats.outN / s); stats.inN = stats.outN = 0; stats._t = now; }
}

// open a peer with this id (host) or a random one (id = null, client). Rejects with the PeerJS
// error (err.type: 'unavailable-id', 'network', 'server-error', 'browser-incompatible'...).
export async function openPeer(id) {
  const Peer = await lib();
  return new Promise((resolve, reject) => {
    const opts = { debug: 0, config: { iceServers: ICE_SERVERS } };
    const peer = id ? new Peer(id, opts) : new Peer(opts);
    const fail = e => { peer.off('open', ok); try { peer.destroy(); } catch (_) { /* ignore */ } reject(e); };
    const ok = () => { peer.off('error', fail); resolve(peer); };
    peer.once('open', ok);
    peer.once('error', fail);
  });
}

export const connect = (peer, id, ch) => peer.connect(id, { reliable: ch === 'ev', serialization: 'json', metadata: { ch } });

// ---------- network conditions simulator (testing on one machine) ----------
// ?netdebug&lag=150&loss=5 : adds about `lag` ms to the round trip (half on what this tab sends,
// half on what it receives, ±15 % jitter) and drops `loss` % of kart-state packets ('s' / 'S').
// Reliable messages are never dropped: a "lost" one arrives a full round trip later instead, and
// they keep their order, like a real reliable channel.
const Q = new URLSearchParams(location.search);
export const SIM = Q.has('netdebug') ? { lag: Math.max(0, Math.min(2000, +Q.get('lag') || 0)), loss: Math.max(0, Math.min(90, +Q.get('loss') || 0)) } : { lag: 0, loss: 0 };
const simOn = SIM.lag > 0 || SIM.loss > 0;
const isState = msg => msg && (msg.t === 's' || msg.t === 'S');
function simDelay(conn, msg, dir, fn) {
  if (!simOn) return fn();
  const state = isState(msg), lost = Math.random() * 100 < SIM.loss;
  if (state && lost) return;                                      // dropped
  let ms = SIM.lag / 2 * (0.85 + Math.random() * 0.3) + (lost ? SIM.lag : 0);
  if (!state) {                                                   // reliable: keep the order per connection
    const key = '_simDue' + dir, due = performance.now() + ms;
    conn[key] = Math.max(due, conn[key] || 0);
    ms = conn[key] - performance.now();
  }
  setTimeout(fn, ms);
}

// send one message on a data connection (ignored if it isn't open)
export function send(conn, msg) {
  if (!conn || !conn.open) return false;
  stats.outN++;
  simDelay(conn, msg, 'out', () => { if (conn.open) try { conn.send(msg); } catch (e) { /* closed meanwhile */ } });
  return true;
}
// listen for messages on a data connection
export function onData(conn, fn) { conn.on('data', d => { stats.inN++; simDelay(conn, d, 'in', () => fn(d)); }); }
