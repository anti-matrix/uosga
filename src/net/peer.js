// ================= PEER (WebRTC via PeerJS) =================
// Thin wrapper around PeerJS: opens a peer on the free public signalling server, sends JSON over
// data connections and counts packets for the ?netdebug overlay. PeerJS is loaded on demand, so
// single-player never downloads it.
// Every link between two peers has two data connections: 'ev' (reliable, ordered: lobby, items,
// hits, start, results) and 'st' (PeerJS "unreliable" = unordered, for kart state 20 times a second).
import { ICE_SERVERS, TURN_API } from '../config.js';
import { log, noteTurn } from './netlog.js';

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

// ICE servers for this session: STUN, plus a TURN relay when the site's /api/turn function hands out
// short-lived credentials (or VITE_TURN_* is set at build time). WebRTC still tries direct paths
// first: the relay only carries traffic when two players cannot reach each other directly.
let iceCache = null;                       // { servers, turn, exp }
const hasTurn = list => list.some(x => [].concat(x.urls).some(u => /^turns?:/.test(u)));
async function iceServers() {
  if (iceCache && iceCache.exp > Date.now()) return iceCache;
  if (hasTurn(ICE_SERVERS) || !TURN_API) return (iceCache = { servers: ICE_SERVERS, turn: hasTurn(ICE_SERVERS), exp: Infinity, why: 'build settings' });
  let why = '';
  try {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(TURN_API, { cache: 'no-store', signal: ctl.signal });
    clearTimeout(timer);
    const json = /json/.test(r.headers.get('content-type') || '');
    const j = r.ok && json ? await r.json() : null;
    if (j && Array.isArray(j.iceServers) && hasTurn(j.iceServers)) {
      const ttl = Math.max(60, +j.ttl || 3600);
      return (iceCache = { servers: [ICE_SERVERS[0], ...j.iceServers], turn: true, exp: Date.now() + ttl * 800, why: 'relay server' });
    }
    why = !json ? 'this site has no relay service' : r.ok ? 'no relay in the answer' : r.status === 404 ? 'relay service not set up' : `relay service answered ${r.status}`;
  } catch (e) { why = e.name === 'AbortError' ? 'relay service timed out' : 'relay service unreachable'; }
  return (iceCache = { servers: ICE_SERVERS, turn: false, exp: Date.now() + 60000, why });
}

// open a peer with this id (host) or a random one (id = null, client). Rejects with the PeerJS
// error (err.type: 'unavailable-id', 'network', 'server-error', 'browser-incompatible'...).
export async function openPeer(id) {
  const [Peer, ice] = await Promise.all([lib(), iceServers()]);
  noteTurn(ice.turn);
  log('turn', ice.turn ? `relay available (${ice.why}): players who can't connect directly go through it` : `no relay: ${ice.why}. Direct connections only`);
  return new Promise((resolve, reject) => {
    const opts = { debug: 0, config: { iceServers: ice.servers } };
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
