// ================= NET PROTOCOL =================
// JSON messages with a `t` type field. Every incoming message is checked here before anything reads
// it; malformed ones are ignored. Kart state travels as a flat number array (see STATE_*).
import { NET, KARTS } from '../config.js';

export const PROTO = NET.proto;
// room codes: no 0/O, 1/I/L
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LEN = 4;
export const NAME_MAX = 12;
export const NAME_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 -_.';

export const newCode = () => Array.from({ length: CODE_LEN }, () => CODE_ALPHABET[Math.random() * CODE_ALPHABET.length | 0]).join('');
export const cleanCode = s => [...String(s).toUpperCase()].filter(c => CODE_ALPHABET.includes(c)).join('').slice(0, CODE_LEN);
export const cleanName = s => [...String(s)].filter(c => NAME_CHARS.includes(c)).join('').trim().slice(0, NAME_MAX);

// ---------- kart state row ----------
// [kart, ts, x, z, wy, heading, speed, pitch, flags, lap, idx, steer]
export const STATE_LEN = 12;
export const F = { DRIFT_L: 1, DRIFT_R: 2, BOOST: 4, NITRO: 8, SPIN: 16, AIR: 32, SHIELD: 64, CHARGE1: 128, CHARGE2: 256, SCRAPE: 512 };
export const ORB_SHIFT = 10;                             // two bits above the flags: orbs left on the orbit guard (0..3)
export const orbsOf = f => (f >> ORB_SHIFT) & 3;
export const withOrbs = (f, n) => (f & ~(3 << ORB_SHIFT)) | (n << ORB_SHIFT);
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
export function packRacer(r, ts) {
  const f = (r.drift > 0 ? F.DRIFT_L : r.drift < 0 ? F.DRIFT_R : 0) | (r.boost > 0 ? F.BOOST : 0) | (r.nitro > 0 ? F.NITRO : 0)
    | (r.spin > 0 ? F.SPIN : 0) | (r.air ? F.AIR : 0) | (r.shield > 0 ? F.SHIELD : 0) | (r.scrape ? F.SCRAPE : 0)
    | (r.drift && r.driftCharge > 1.6 ? F.CHARGE2 : r.drift && r.driftCharge > 0.8 ? F.CHARGE1 : 0) | (r.orbs << ORB_SHIFT);
  return [r.kart, Math.round(ts), r2(r.pos.x), r2(r.pos.z), r2(r.wy), r3(r.heading), r2(r.speed), r3(r.pitch), f, r.lap, r.idx, r2(r.input.steer)];
}

// ---------- validation helpers ----------
const num = (v, a = -1e7, b = 1e7) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const str = (v, max) => typeof v === 'string' && v.length <= max;
const bool = v => typeof v === 'boolean';
const kart = v => int(v, 0, KARTS.length - 1);
const arr = (v, max) => Array.isArray(v) && v.length <= max;
export const ITEM_KINDS = ['missile', 'nitro', 'mine', 'bomb', 'clock', 'shield', 'guard', 'seeker', 'triple', 'shock'];
const PROJ_KINDS = ['missile', 'seeker', 'bomb', 'mine'];
const item = v => ITEM_KINDS.includes(v);
export function validRow(a) {
  return Array.isArray(a) && a.length === STATE_LEN && a.every(x => num(x)) && kart(a[0]) && num(a[5], -1e5, 1e5)
    && num(a[6], -100, 300) && int(a[8], 0, 4095) && int(a[9], -2, 99) && int(a[10], 0, 1e5) && num(a[11], -1, 1);
}
const projRow = a => Array.isArray(a) && a.length === 5 && int(a[0], 0, 1e9) && a.every(x => num(x));
const player = p => p && str(p.id, 64) && str(p.name, NAME_MAX) && kart(p.kart) && bool(p.ready) && num(p.ping, 0, 1e5) && bool(p.host);

// messages a client may send to the host
const FROM_CLIENT = {
  hello: m => int(m.v, 0, 1e6) && str(m.name, 40),
  kart: m => kart(m.k),
  ready: m => bool(m.v),
  ping: m => num(m.c) && (m.r === undefined || num(m.r, 0, 1e5)),
  s: m => validRow(m.r),
  pick: m => int(m.i, 0, 500),
  use: m => item(m.it),
  aim: m => num(m.v, -1, 1),            // steering of the client's rolling bomb
  boom: () => true,                     // set it off
  fin: m => num(m.time, 0, 1e5),
  sync: () => true,
  leave: () => true,
};
// messages the host may send to a client
const FROM_HOST = {
  welcome: m => str(m.id, 64) && kart(m.kart) && int(m.v, 0, 1e6),
  reject: m => str(m.reason, 20),
  lobby: m => arr(m.players, NET.maxRacers) && m.players.every(player) && int(m.track, 0, 99) && int(m.laps, 1, 9) && bool(m.ai) && str(m.lvl, 10) && bool(m.run),
  pong: m => num(m.c) && num(m.h),
  start: m => int(m.track, 0, 99) && int(m.laps, 1, 9) && int(m.seed, 0, 2 ** 32) && arr(m.grid, NET.maxRacers) && m.grid.every(kart)
    && arr(m.humans, NET.maxRacers) && m.humans.every(h => h && kart(h.kart) && str(h.name, NAME_MAX) && str(h.id, 64)) && str(m.lvl, 10) && num(m.at),
  S: m => num(m.ts) && arr(m.k, NET.maxRacers) && m.k.every(validRow) && arr(m.p, 200) && m.p.every(projRow) && num(m.sl, 0, 60),
  box: m => int(m.i, 0, 500) && num(m.r, 0, 10),
  pickup: m => int(m.i, 0, 500) && bool(m.ok) && (m.it === null || item(m.it)),
  spawn: m => int(m.id, 0, 1e9) && PROJ_KINDS.includes(m.kind) && kart(m.o) && num(m.x) && num(m.y) && num(m.z) && num(m.a) && (m.tg === -1 || kart(m.tg)),
  end: m => int(m.id, 0, 1e9) && num(m.x) && num(m.y) && num(m.z) && num(m.size, 0, 3),
  hit: m => kart(m.k) && bool(m.pop),
  slow: m => kart(m.k) && num(m.d, 0, 30),
  fx: m => kart(m.k) && item(m.it),
  wave: m => kart(m.k) && arr(m.v, NET.maxRacers) && m.v.every(x => arr(x, 2) && kart(x[0]) && num(x[1], -60, 60)),   // shockwave: who is shoved, how hard
  fin: m => kart(m.k) && num(m.time, 0, 1e5),
  tolobby: () => true,
  left: m => kart(m.k) && str(m.name, NAME_MAX),
  snap: m => arr(m.boxes, 500) && m.boxes.every(b => arr(b, 2) && int(b[0], 0, 500) && num(b[1], 0, 10)) && arr(m.proj, 200) && m.proj.every(p => FROM_HOST.spawn(p))
    && arr(m.fins, NET.maxRacers) && m.fins.every(f => arr(f, 2) && kart(f[0]) && num(f[1], 0, 1e5)) && (m.slow === null || FROM_HOST.slow(m.slow)),
  kick: () => true,
  bye: () => true,
};
export const validFromClient = m => !!m && typeof m === 'object' && !Array.isArray(m) && Object.hasOwn(FROM_CLIENT, m.t) && FROM_CLIENT[m.t](m);
export const validFromHost = m => !!m && typeof m === 'object' && !Array.isArray(m) && Object.hasOwn(FROM_HOST, m.t) && FROM_HOST[m.t](m);

// token bucket: at most `rate` messages per second on average, bursts up to `burst`
export function limiter(rate, burst) {
  let tokens = burst, last = performance.now();
  return () => {
    const now = performance.now();
    tokens = Math.min(burst, tokens + (now - last) / 1000 * rate); last = now;
    if (tokens < 1) return false;
    tokens--; return true;
  };
}
