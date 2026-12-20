// ================= NET LOG =================
// A diagnostic log of online sessions, kept in this browser only (localStorage 'uosga.netlog',
// the last 12 sessions). Nothing is uploaded: a player copies the report from the Online menu
// (or the error screen) and pastes it to whoever is looking into the problem.
// IP addresses are never stored: ICE candidates are logged by type only (host / srflx / prflx /
// relay), and the NAT check keeps only its verdict.
import { NET, ICE_SERVERS } from '../config.js';

const KEY = 'uosga.netlog', KEEP = 12, MAX_LINES = 600;
const BUILD = typeof __BUILD__ !== 'undefined' ? __BUILD__ : 'dev';
const VERBOSE = new URLSearchParams(location.search).has('netdebug');
// sessions written by this tab (id -> session). Saving merges them into what other tabs stored.
const mine = new Map();
let cur = null, saveT = 0;

function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(s) ? s : []; } catch (e) { return []; }
}
function merged() {
  const list = load().filter(s => !mine.has(s.id)).concat([...mine.values()]);
  return list.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0)).slice(-KEEP);
}
function flush() {
  clearTimeout(saveT); saveT = 0;
  try { localStorage.setItem(KEY, JSON.stringify(merged())); } catch (e) { /* storage full or blocked */ }
}
function save() { if (!saveT) saveT = setTimeout(flush, 400); }

function browserName() {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'other OS';
  const b = navigator.brave ? 'Brave' : /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'other browser';
  const v = (ua.match(/(?:Chrome|Firefox|Version)\/(\d+)/) || [])[1];
  return `${b}${v ? ' ' + v : ''} on ${os}`;
}

// start a new session log (host: when the room is created; client: when joining). Returns a log
// function bound to this session: callbacks that outlive it (timers, late events) keep writing to
// their own session instead of whatever session is current by then.
export function beginLog(role, code) {
  const s = {
    id: Math.random().toString(36).slice(2, 10), start: new Date().toISOString(), t0: performance.now(), role, code, proto: NET.proto,
    build: BUILD, browser: browserName(), turn: ICE_SERVERS.some(x => [].concat(x.urls).some(u => /^turns?:/.test(u))), lines: [],
  };
  Object.defineProperty(s, 't0', { enumerable: false });           // not saved
  cur = s;
  mine.set(s.id, s);
  if (mine.size > KEEP) mine.delete(mine.keys().next().value);
  save();
  return (tag, text) => logTo(s, tag, text);
}
// the host learns its room code only after the PeerJS server accepted it
export function noteCode(code) { if (cur) { cur.code = code; save(); } }
// note whether this session's ICE servers include a TURN relay (known once they are fetched)
export function noteTurn(on) { if (cur) { cur.turn = !!on; save(); } }

function logTo(s, tag, text = '') {
  if (VERBOSE) console.info('[net]', s === cur ? '' : `(${s.role} ${s.code})`, tag, text);
  if (!s) return;
  const t = s.t0 !== undefined ? (performance.now() - s.t0) / 1000 : (Date.now() - Date.parse(s.start)) / 1000;
  if (s.lines.length < MAX_LINES) s.lines.push(`${t.toFixed(2)} ${tag} ${text}`.trim());
  else if (s.lines.length === MAX_LINES) s.lines.push('… log full');
  save();
}
// one line in the current session: "12.34 tag text"
export function log(tag, text = '') { logTo(cur, tag, text); }

// page and network events that often explain a dropped connection
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (cur) log('page', document.hidden ? 'hidden (background tab: timers slow down)' : 'visible'); });
  addEventListener('offline', () => { if (cur) log('page', 'browser says: offline'); });
  addEventListener('online', () => { if (cur) log('page', 'browser says: online again'); });
  addEventListener('pagehide', () => { if (cur) { log('page', 'closed or reloaded'); flush(); } });
}

// ---------- ICE: how (and whether) two browsers reached each other ----------
const candType = s => (String(s).match(/ typ (\w+)/) || [])[1] || '?';
const candProto = s => (String(s).match(/ (udp|tcp) /i) || [])[1] || '';

// follow one data connection's ICE progress. opts.log: the session's log function (from beginLog);
// opts.onFail(summary) is called if ICE fails.
export function watchIce(conn, label, opts = {}) {
  const lg = opts.log || log;
  let tries = 0;
  const attach = () => {
    const pc = conn.peerConnection;
    if (!pc) { if (++tries < 40) setTimeout(attach, 50); else lg('ice', `${label}: no peer connection`); return; }
    const local = new Set(), remote = new Set();
    const list = set => [...set].join(' ') || 'none';
    conn._pc = pc;

    pc.addEventListener('icecandidate', e => {
      if (e.candidate && e.candidate.candidate) local.add(`${candType(e.candidate.candidate)}/${candProto(e.candidate.candidate).toLowerCase()}`);
    });
    // STUN/TURN servers that could not be used: browsers report many harmless ones (e.g. no IPv6),
    // so they are only logged when gathering ends without what that server should have given
    const srvErr = new Set();
    pc.addEventListener('icecandidateerror', e => {
      const kind = /^turns?:/.test(e.url || '') ? 'turn' : 'stun';
      const host = String(e.url || '').replace(/^(stuns?|turns?):/, '').replace(/[:?].*$/, '');   // server name only
      srvErr.add(`${kind} ${host} ${e.errorCode || ''} ${String(e.errorText || '').slice(0, 50)}`.trim());
    });
    const badServers = () => {
      const types = [...local].join(' ');
      return [...srvErr].filter(x => (x.startsWith('stun') && !/srflx/.test(types)) || (x.startsWith('turn') && !/relay/.test(types)));
    };
    conn._ice = () => {
      const bad = badServers();
      return `ICE ${pc.iceConnectionState}, signalling ${pc.signalingState}, local [${list(local)}] remote [${list(remote)}]${bad.length ? `, server errors [${bad.slice(0, 3).join(' | ')}]` : ''}`;
    };
    const turnSet = () => { try { return (pc.getConfiguration().iceServers || []).some(x => [].concat(x.urls).some(u => /^turns?:/.test(u))); } catch (e) { return false; } };
    const add = pc.addIceCandidate.bind(pc);
    let firstRemote = true;
    pc.addIceCandidate = (c, ...rest) => {
      const s = c && (c.candidate !== undefined ? c.candidate : c);
      if (s) {
        remote.add(`${candType(s)}/${candProto(s).toLowerCase()}`);
        if (firstRemote) { firstRemote = false; lg('ice', `${label}: first candidate from the other side arrived`); }
      }
      return add(c, ...rest);
    };
    // signalling: did the offer / answer get through the PeerJS server?
    let lastSig = pc.signalingState;
    pc.addEventListener('signalingstatechange', () => {
      const st = pc.signalingState;
      const what = st === 'have-local-offer' ? 'offer sent' : st === 'have-remote-offer' ? 'offer received'
        : st === 'stable' ? (lastSig === 'have-local-offer' ? 'answer received' : lastSig === 'have-remote-offer' ? 'answer sent' : 'stable') : st;
      lastSig = st;
      lg('sig', `${label}: ${what}`);
    });
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState !== 'complete') return;
      lg('ice', `${label}: gathered ${list(local)}`);
      const types = [...local].join(' '), bad = badServers();
      if (turnSet() && !/relay/.test(types)) lg('ice', `${label}: no relay candidate although a TURN server is set`);
      if (bad.length) lg('ice', `${label}: server errors: ${bad.slice(0, 4).join(' | ')}`);
    });
    pc.addEventListener('iceconnectionstatechange', () => {
      const st = pc.iceConnectionState;
      lg('ice', `${label}: ${st}${st === 'checking' ? `, remote [${list(remote)}]` : ''}`);
      if (st === 'connected' || st === 'completed') describePath(pc, label, lg);
      if (st === 'disconnected') checkStats(pc).then(d => lg('ice', `${label}: disconnected · ${d}`));
      if (st === 'failed') {
        const summary = `local [${list(local)}] remote [${list(remote)}]`;
        checkStats(pc).then(d => lg('ice', `${label}: FAILED with ${summary} · ${d}`));
        if (opts.onFail) opts.onFail(summary);
      }
    });
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') lg('pc', `${label}: ${pc.connectionState}`);
    });
  };
  attach();
}

// one-line ICE state of a watched connection (for logs written when giving up on it)
export const iceSummary = conn => (conn && conn._ice ? conn._ice() : 'ICE not watched');
// the same plus the connectivity-check counters (async: reads getStats)
export async function iceDetail(conn) {
  if (!conn || !conn._pc) return iceSummary(conn);
  const sum = conn._ice();
  let hint = '';
  if (/local \[none\]/.test(sum)) hint = ' → this browser found no address to offer (privacy setting, VPN or firewall)';
  else if (/remote \[none\]/.test(sum)) hint = ' → no candidates came from the other side (their browser found none, or signalling lost them)';
  return `${sum} · ${await checkStats(conn._pc)}${hint}`;
}

// ICE connectivity checks, summed over all candidate pairs. Shows which direction is blocked:
// checks sent but none received = the other side's packets never reach us (a firewall here, or
// theirs drops what they send); checks received but none of ours answered = ours never reach them.
export async function checkStats(pc) {
  try {
    const stats = await pc.getStats();
    let pairs = 0, sent = 0, answered = 0, recv = 0, relayLocal = 0;
    const states = {};
    stats.forEach(r => {
      if (r.type === 'local-candidate' && r.candidateType === 'relay') relayLocal++;
      if (r.type !== 'candidate-pair') return;
      pairs++;
      states[r.state] = (states[r.state] || 0) + 1;
      sent += r.requestsSent || 0; answered += r.responsesReceived || 0; recv += r.requestsReceived || 0;
    });
    if (!pairs) return 'no candidate pairs to try';
    const st = Object.entries(states).map(([k, v]) => `${k} ${v}`).join(', ');
    let hint = '';
    if (sent && !recv && !answered) hint = ' → nothing arrives from the other side';
    else if (recv && !answered) hint = ' → their checks arrive, ours get no answer';
    return `pairs ${pairs} (${st}) · checks sent ${sent}, answered ${answered}, received ${recv}${relayLocal ? ` · relay candidates ${relayLocal}` : ''}${hint}`;
  } catch (e) { return 'no stats'; }
}

// after connecting: which candidate pair won (direct or relayed) and its round trip
async function describePath(pc, label, lg = log) {
  try {
    const stats = await pc.getStats();
    let pair = null;
    stats.forEach(r => { if (r.type === 'transport' && r.selectedCandidatePairId) pair = stats.get(r.selectedCandidatePairId); });
    if (!pair) stats.forEach(r => { if (!pair && r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pair = r; });
    if (!pair) return;
    const l = stats.get(pair.localCandidateId) || {}, r = stats.get(pair.remoteCandidateId) || {};
    const relay = l.candidateType === 'relay' || r.candidateType === 'relay';
    const rtt = pair.currentRoundTripTime ? ` rtt ${Math.round(pair.currentRoundTripTime * 1000)} ms` : '';
    lg('path', `${label}: ${relay ? 'RELAYED (TURN)' : 'direct'} ${l.candidateType || '?'}→${r.candidateType || '?'} ${l.protocol || ''}${rtt}`);
  } catch (e) { /* stats not available */ }
}

// ---------- NAT check ----------
// Asks two STUN servers for this browser's public address. If they see different public ports,
// the router gives every destination its own port ("symmetric" / strict NAT): direct connections
// to such a player often fail without TURN. No public address at all usually means UDP is blocked
// or the browser hides it (privacy settings, VPNs).
let natPromise = null;
export const NAT_TEXT = {
  open: 'normal NAT: direct connections should work',
  strict: 'strict (symmetric) NAT: direct connections often fail',
  blocked: 'no public address found: UDP may be blocked, or the browser hides it (privacy settings, VPN)',
  unknown: 'could not be tested',
};
export function natCheck() {
  if (natPromise) return natPromise;
  natPromise = new Promise(resolve => {
    let pc;
    try { pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] }); }
    catch (e) { resolve('unknown'); return; }
    const ports = new Map();                  // public address -> set of public ports (kept in memory only)
    let done = false;
    const finish = () => {
      if (done) return; done = true; clearTimeout(timer);
      try { pc.close(); } catch (e) { /* ignore */ }
      if (!ports.size) return resolve('blocked');
      resolve([...ports.values()].some(s => s.size > 1) ? 'strict' : 'open');
    };
    pc.onicecandidate = e => {
      if (!e.candidate) return finish();
      const parts = e.candidate.candidate.split(' ');    // foundation component protocol priority address port typ type ...
      if (parts[7] !== 'srflx' || parts[2].toLowerCase() !== 'udp') return;
      if (!ports.has(parts[4])) ports.set(parts[4], new Set());
      ports.get(parts[4]).add(parts[5]);
    };
    pc.createDataChannel('nat');
    pc.createOffer().then(o => pc.setLocalDescription(o)).catch(finish);
    const timer = setTimeout(finish, 5000);
  });
  return natPromise;
}
// run the NAT check and write the verdict into the current log
export function logNat(lg = log) { natCheck().then(n => lg('nat', `${n}: ${NAT_TEXT[n]}`)); }

// ---------- report ----------
// plain text for the recent sessions, newest last, ready to paste into a chat or an issue
export function report(n = 8) {
  const out = [`UOSGA connection report · ${new Date().toISOString()} · ${browserName()} · protocol ${NET.proto} · build ${BUILD}`];
  flush();
  const list = merged().slice(-n);
  if (!list.length) out.push('(no online sessions logged yet)');
  for (const s of list) {
    out.push('', `== ${s.role} · room ${s.code} · ${s.start} · ${s.browser}${s.build && s.build !== BUILD ? ' · build ' + s.build : ''} · TURN ${s.turn ? 'available' : 'not available'}`);
    out.push(...s.lines);
  }
  return out.join('\n');
}
// copy the report; if the browser refuses (no permission, controller press), showText(text) puts it
// on screen to copy by hand
export function copyReport(toast, showText) {
  const text = report();
  const ok = () => toast('Connection report copied: paste it to whoever is helping you');
  const fallback = () => {               // older browsers / no clipboard permission
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    let done = false; try { done = document.execCommand('copy'); } catch (e) { /* ignore */ }
    ta.remove();
    if (done) ok(); else showText(text);
  };
  if (!navigator.clipboard || !navigator.clipboard.writeText) return fallback();
  // some browsers leave the promise pending (permission prompt): don't wait forever
  let settled = false;
  const once = fn => () => { if (!settled) { settled = true; fn(); } };
  navigator.clipboard.writeText(text).then(once(ok), once(fallback));
  setTimeout(once(fallback), 1500);
}
