// ================= INTERPOLATION =================
// Remote karts and projectiles are drawn a little in the past (NET.interpMs) from a buffer of the
// states received, so they move smoothly even though updates arrive only ~20 times a second and not
// always on time. Past the newest state they are extrapolated briefly, then held.
import { N } from '../config.js';
import { angDiff } from '../utils.js';
import { S, track, groundAt } from '../track.js';
import { racerVisuals } from '../racer.js';
import { F, orbsOf } from './protocol.js';

const MAX_EXTRAP = 250;   // ms of extrapolation when updates are late
const JUMP = 15;          // metres: a bigger step between two states is a teleport (portal, respawn), not motion

// ---------- karts ----------
const kartBufs = new Map();    // kart -> rows, oldest first (row layout: protocol.js STATE_*)
export function clearInterp() { kartBufs.clear(); projBufs.clear(); }
export function pushKart(row) {
  let b = kartBufs.get(row[0]);
  if (!b) kartBufs.set(row[0], b = []);
  if (b.length && row[1] <= b[b.length - 1][1]) return;   // duplicate or out of order (unordered channel)
  b.push(row);
  if (b.length > 40) b.shift();
}
export const buffered = () => { let n = 0; for (const b of kartBufs.values()) n += b.length; return n; };
export const latestKart = k => { const b = kartBufs.get(k); return b && b.length ? b[b.length - 1] : null; };

const out = { x: 0, z: 0, wy: 0, h: 0, speed: 0, pitch: 0, flags: 0, lap: 0, idx: 0, steer: 0 };
function fill(a) { out.x = a[2]; out.z = a[3]; out.wy = a[4]; out.h = a[5]; out.speed = a[6]; out.pitch = a[7]; out.flags = a[8]; out.lap = a[9]; out.idx = a[10]; out.steer = a[11]; }
// state of kart k at time T (host clock, ms), or null if nothing was received yet
export function sampleKart(k, T) {
  const b = kartBufs.get(k);
  if (!b || !b.length) return null;
  while (b.length > 2 && b[1][1] <= T) b.shift();          // keep one state older than T
  const a = b[0], last = b[b.length - 1];
  if (T <= a[1]) { fill(a); return out; }
  if (T >= last[1]) {                                        // late: extrapolate along the heading
    fill(last);
    const late = Math.min(MAX_EXTRAP, T - last[1]) / 1000;
    out.x += Math.sin(last[5]) * last[6] * late; out.z += Math.cos(last[5]) * last[6] * late;
    return out;
  }
  const c = b[1], f = (T - a[1]) / (c[1] - a[1]);
  if (Math.hypot(c[2] - a[2], c[3] - a[3]) > JUMP) { fill(f < 0.5 ? a : c); return out; }
  fill(f < 0.5 ? a : c);                                    // discrete fields from the nearer state
  out.x = a[2] + (c[2] - a[2]) * f; out.z = a[3] + (c[3] - a[3]) * f; out.wy = a[4] + (c[4] - a[4]) * f;
  out.h = a[5] + angDiff(c[5], a[5]) * f; out.speed = a[6] + (c[6] - a[6]) * f; out.pitch = a[7] + (c[7] - a[7]) * f;
  out.steer = a[11] + (c[11] - a[11]) * f;
  return out;
}

// put a remote kart where the sample says and run its visuals. keepShield: the host knows shields itself.
export function applyKart(r, s, dt, keepShield) {
  r.pos.set(s.x, 0, s.z); r.wy = s.wy;
  r.heading = r.moveH = s.h; r.speed = s.speed; r.pitch = s.pitch;
  const f = s.flags;
  r.drift = f & F.DRIFT_L ? 1 : f & F.DRIFT_R ? -1 : 0;
  r.driftCharge = f & F.CHARGE2 ? 1.7 : f & F.CHARGE1 ? 1 : 0;
  r.boost = f & F.BOOST ? 0.3 : 0;
  r.nitro = f & F.NITRO ? 0.3 : 0;
  r.spin = f & F.SPIN ? 0.3 : 0;
  r.air = !!(f & F.AIR);
  r.scrape = f & F.SCRAPE ? 1 : 0;
  if (!keepShield) { r.shield = f & F.SHIELD ? 3 : 0; r.orbs = orbsOf(f); r.guard = r.orbs ? 3 : 0; }
  r.lap = s.lap; r.idx = Math.max(0, Math.min(N - 1, s.idx | 0));
  r.input.steer = s.steer;
  const solid = !track.gap[r.idx] && !track.hidden[r.idx];
  const gy = solid ? groundAt(r.idx, r.pos.x, r.pos.z) : -Infinity;
  r.y = Number.isFinite(gy) ? Math.max(0, r.wy - gy) : 99;
  r.lat = (r.pos.x - S[r.idx].p.x) * S[r.idx].side.x + (r.pos.z - S[r.idx].p.z) * S[r.idx].side.z;
  racerVisuals(r, dt, gy, s.steer, 0);
}

// ---------- projectiles (clients) ----------
const projBufs = new Map();    // id -> [[ts, x, y, z, ang], ...]
export function pushProj(id, ts, x, y, z, a) {
  let b = projBufs.get(id);
  if (!b) projBufs.set(id, b = []);
  if (b.length && ts <= b[b.length - 1][0]) return;
  b.push([ts, x, y, z, a]);
  if (b.length > 20) b.shift();
}
export const dropProj = id => projBufs.delete(id);
// writes the position at time T into P.pos / P.ang; false if there is nothing yet
export function sampleProj(id, T, P) {
  const b = projBufs.get(id);
  if (!b || !b.length) return false;
  while (b.length > 2 && b[1][0] <= T) b.shift();
  const a = b[0], c = b[1];
  if (!c || T <= a[0]) { P.pos.set(a[1], a[2], a[3]); P.ang = a[4]; return true; }
  const f = Math.min(1.5, (T - a[0]) / (c[0] - a[0]));
  P.pos.set(a[1] + (c[1] - a[1]) * f, a[2] + (c[2] - a[2]) * f, a[3] + (c[3] - a[3]) * f);
  P.ang = a[4] + angDiff(c[4], a[4]) * f;
  return true;
}
