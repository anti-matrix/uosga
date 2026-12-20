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

// send one message on a data connection (ignored if it isn't open)
export function send(conn, msg) {
  if (!conn || !conn.open) return false;
  try { conn.send(msg); stats.outN++; return true; } catch (e) { return false; }
}
// listen for messages on a data connection
export function onData(conn, fn) { conn.on('data', d => { stats.inN++; fn(d); }); }
