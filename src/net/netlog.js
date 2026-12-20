// ================= NET LOG =================
// A diagnostic log of online sessions, kept in this browser only (localStorage 'uosga.netlog',
// the last 5 sessions). Nothing is uploaded: a player copies the report from the Online menu
// (or the error screen) and pastes it to whoever is looking into the problem.
// IP addresses are never stored: ICE candidates are logged by type only (host / srflx / prflx /
// relay), and the NAT check keeps only its verdict.
import { NET, ICE_SERVERS } from '../config.js';

const KEY = 'uosga.netlog', KEEP = 5, MAX_LINES = 400;
const VERBOSE = new URLSearchParams(location.search).has('netdebug');
// sessions written by this tab (id -> session). Saving merges them into what other tabs stored.
const mine = new Map();
let cur = null, t0 = 0, saveT = 0;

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

// start a new session log (host: when the room is created; client: when joining)
export function beginLog(role, code) {
  t0 = performance.now();
  cur = {
    id: Math.random().toString(36).slice(2, 10), start: new Date().toISOString(), role, code, proto: NET.proto, browser: browserName(),
    turn: ICE_SERVERS.some(s => [].concat(s.urls).some(u => /^turns?:/.test(u))), lines: [],
  };
  mine.set(cur.id, cur);
  if (mine.size > KEEP) mine.delete(mine.keys().next().value);
  save();
}
// one line in the current session: "12.34 tag text"
export function log(tag, text = '') {
  if (VERBOSE) console.info('[net]', tag, text);
  if (!cur) return;
  if (cur.lines.length < MAX_LINES) cur.lines.push(`${((performance.now() - t0) / 1000).toFixed(2)} ${tag} ${text}`.trim());
  else if (cur.lines.length === MAX_LINES) cur.lines.push('… log full');
  save();
}

// ---------- ICE: how (and whether) two browsers reached each other ----------
const candType = s => (String(s).match(/ typ (\w+)/) || [])[1] || '?';
const candProto = s => (String(s).match(/ (udp|tcp) /i) || [])[1] || '';

// follow one data connection's ICE progress. opts.onFail(summary) is called if ICE fails.
export function watchIce(conn, label, opts = {}) {
  let tries = 0;
  const attach = () => {
    const pc = conn.peerConnection;
    if (!pc) { if (++tries < 40) setTimeout(attach, 50); else log('ice', `${label}: no peer connection`); return; }
    const local = new Set(), remote = new Set();
    conn._ice = () => `ICE ${pc.iceConnectionState}, local [${[...local].join(' ') || 'none'}] remote [${[...remote].join(' ') || 'none'}]`;
    pc.addEventListener('icecandidate', e => {
      if (e.candidate && e.candidate.candidate) local.add(`${candType(e.candidate.candidate)}/${candProto(e.candidate.candidate).toLowerCase()}`);
    });
    const add = pc.addIceCandidate.bind(pc);
    pc.addIceCandidate = (c, ...rest) => {
      const s = c && (c.candidate !== undefined ? c.candidate : c);
      if (s) remote.add(`${candType(s)}/${candProto(s).toLowerCase()}`);
      return add(c, ...rest);
    };
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') log('ice', `${label}: gathered ${[...local].join(' ') || 'nothing'}`);
    });
    pc.addEventListener('iceconnectionstatechange', () => {
      const st = pc.iceConnectionState;
      log('ice', `${label}: ${st}`);
      if (st === 'connected' || st === 'completed') describePath(pc, label);
      if (st === 'failed') {
        const summary = `local [${[...local].join(' ') || 'none'}] remote [${[...remote].join(' ') || 'none'}]`;
        log('ice', `${label}: FAILED with ${summary}`);
        if (opts.onFail) opts.onFail(summary);
      }
    });
  };
  attach();
}

// one-line ICE state of a watched connection (for logs written when giving up on it)
export const iceSummary = conn => (conn && conn._ice ? conn._ice() : 'ICE not watched');

// after connecting: which candidate pair won (direct or relayed) and its round trip
async function describePath(pc, label) {
  try {
    const stats = await pc.getStats();
    let pair = null;
    stats.forEach(r => { if (r.type === 'transport' && r.selectedCandidatePairId) pair = stats.get(r.selectedCandidatePairId); });
    if (!pair) stats.forEach(r => { if (!pair && r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pair = r; });
    if (!pair) return;
    const l = stats.get(pair.localCandidateId) || {}, r = stats.get(pair.remoteCandidateId) || {};
    const relay = l.candidateType === 'relay' || r.candidateType === 'relay';
    const rtt = pair.currentRoundTripTime ? ` rtt ${Math.round(pair.currentRoundTripTime * 1000)} ms` : '';
    log('path', `${label}: ${relay ? 'RELAYED (TURN)' : 'direct'} ${l.candidateType || '?'}→${r.candidateType || '?'} ${l.protocol || ''}${rtt}`);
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
export function logNat() { natCheck().then(n => log('nat', `${n}: ${NAT_TEXT[n]}`)); }

// ---------- report ----------
// plain text for the last few sessions, newest last, ready to paste into a chat or an issue
export function report(n = 3) {
  const out = [`UOSGA connection report · ${new Date().toISOString()} · ${browserName()} · protocol ${NET.proto}`];
  flush();
  const list = merged().slice(-n);
  if (!list.length) out.push('(no online sessions logged yet)');
  for (const s of list) {
    out.push('', `== ${s.role} · room ${s.code} · ${s.start} · ${s.browser} · TURN ${s.turn ? 'configured' : 'not configured'}`);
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
