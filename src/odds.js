// ================= ITEM ODDS =================
// What an item box gives, decided by the situation instead of a fixed table per position.
// Pure functions (no imports), so the numbers can be checked outside the browser.
//
// 1. BASE: weights for the leader and for three points of "need" (0.15 just behind the leader,
//    0.5 mid pack, 1 far back), interpolated in between. Need = half race position, half distance to
//    the leader, so 2nd of 2 on the leader's bumper isn't treated like a straggler.
// 2. Situation: an item that would be useless right now loses weight (a missile with nobody in
//    reach, a mine with nobody behind), one that would be useful gains some.
// 3. Nitro floor: nitro always weighs at least NITRO_MARGIN times the next best item, at any place.
export const NITRO_MARGIN = 1.45;
export const KINDS = ['nitro', 'shield', 'guard', 'mine', 'missile', 'bomb', 'clock', 'seeker', 'triple', 'shock'];
//            nitro shield guard mine missile bomb clock seeker triple shock
const LEAD  = [34,   27,    16,   15,  0,      0,   0,    0,     0,     14];
const POINTS = [
  [0.15,      [32,   16,    11,   13,  14,     11,  2,    1,     3,     10]],
  [0.5,       [32,   8,     12,   6,   17,     14,  6,    5,     8,     9]],
  [1,         [34,   3,     10,   2,   14,     11,  12,   14,    14,    4]],
];

const clamp01 = v => Math.max(0, Math.min(1, v));
// 1 up to `a` metres, falling to `end` at `b`, 0 beyond
const reach = (d, a, b, end) => (d <= a ? 1 : d <= b ? 1 - (1 - end) * (d - a) / (b - a) : 0);

// ---- missile accuracy ----
// flown = fraction of its maximum flight already used when it locks on. Sure hit during the first
// half, then the chance falls steadily to MISSILE_MIN_ACC at the very end of its reach.
export const MISSILE_MIN_ACC = 0.25;
export const missileAccuracy = flown => 1 - (1 - MISSILE_MIN_ACC) * clamp01((flown - 0.5) / 0.5);

// c = { rank, n, toLeader, ahead, behind (metres, Infinity = nobody), incoming (something is homing in),
//       clockBusy, seekerBusy (one is active or already held), last (previous item of this racer) }
export function itemWeights(c) {
  let w;
  if (c.rank === 0) w = LEAD.slice();
  else {
    const need = Math.max(0.15, 0.5 * c.rank / Math.max(1, c.n - 1) + 0.5 * clamp01(c.toLeader / 300));
    let k = 0; while (k < POINTS.length - 2 && need > POINTS[k + 1][0]) k++;
    const [x0, a] = POINTS[k], [x1, b] = POINTS[k + 1], f = clamp01((need - x0) / (x1 - x0));
    w = a.map((v, i) => v + (b[i] - v) * f);
  }
  const o = Object.fromEntries(KINDS.map((k, i) => [k, w[i]]));
  const near = Math.min(c.ahead, c.behind);
  o.missile *= reach(c.ahead, 255, 370, 0.2);              // a missile gains ~41 m/s on a kart for 9 s
  o.bomb *= reach(c.ahead, 90, 140, 0.2);                  // a bomb gains ~22 m/s for 6 s
  o.mine *= c.behind < 60 ? 1.2 : c.behind < 200 ? 1 : 0.5;
  o.shield *= c.incoming ? 1.5 : c.behind < 250 ? 1 : 0.7;
  o.guard *= near < 40 ? 1.3 : near < 150 ? 1 : 0.6;       // needs karts around to be worth it
  o.shock *= (near < 20 ? 1.4 : near < 60 ? 1 : 0.4) * (c.incoming ? 1.5 : 1);   // short range; also blasts what is homing in
  if (c.clockBusy) o.clock = 0;
  if (c.seekerBusy) o.seeker = 0;
  else if (c.toLeader < 60) o.seeker *= 0.3;               // the leader is right there: anything else will do
  if (c.last && c.last !== 'nitro') o[c.last] *= 0.4;      // variety: rarely the same item twice in a row
  let top = 0; for (const k of KINDS) if (k !== 'nitro') top = Math.max(top, o[k]);
  o.nitro = Math.max(o.nitro, top * NITRO_MARGIN);
  return o;
}
export function pickKind(c, x = Math.random()) {
  const o = itemWeights(c);
  x *= KINDS.reduce((s, k) => s + o[k], 0);
  for (const k of KINDS) { x -= o[k]; if (x < 0) return k; }
  return 'nitro';
}
