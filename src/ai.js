// ================= AI =================
// Follows the track with a lookahead point, slows for bends and ice, lines up straight and flat out
// for gap jumps, steers around hazards, goes for item boxes and (on harder tracks) shortcut portals,
// uses items, light rubber-banding. Sample counts were tuned on the original track, so they are
// scaled by track.k to mean the same distance on every track.
import * as THREE from 'three';
import { N } from './config.js';
import { angDiff, clamp, rnd } from './utils.js';
import { S, track, wrap, samplesFor } from './track.js';
import { itemBoxes, useItem, missiles, balls } from './items.js';
import { dangersAhead, shortcuts } from './obstacles.js';
import { aiBase, aiProfile } from './racer.js';
import { game } from './game.js';

const _v = new THREE.Vector3();

// lateral position closest to `want` that keeps clear of the danger intervals
function avoid(want, intervals) {
  if (!intervals.length) return want;
  const lim = track.W / 2 - 2.5;
  const blocked = l => intervals.some(([a, b]) => l > a && l < b);
  if (!blocked(want)) return want;
  let best = want, bestCost = Infinity;
  for (let l = -lim; l <= lim; l += 1) {
    if (blocked(l)) continue;
    const c = Math.abs(l - want); if (c < bestCost) { bestCost = c; best = l; }
  }
  return best;
}

export function aiInput(r, dt) {
  const { player, racers } = game, k = track.k, P = aiProfile();
  r.aiTimer -= dt;
  if (r.aiTimer <= 0) { r.aiTimer = 1.5 + Math.random() * 2.5; r.aiLat = rnd((track.W / 2 - 4) * (r.isPlayer ? 1 : P.wander)); }
  let lat = r.aiLat;
  // steer toward item boxes nearby when holding nothing
  if (!r.item && !r.rolling) {
    for (const b of itemBoxes) {
      const ahead = wrap(b.idx - r.idx);
      if (b.respawn <= 0 && ahead > 10 * k && ahead < 60 * k) { lat = b.lat; break; }
    }
  }
  // shortcut portals: decided once per approach
  for (const sc of shortcuts) {
    const ahead = wrap(sc.from - r.idx);
    if (ahead < samplesFor(90) && ahead > 2) {
      if (r.aiScKey !== sc.from) { r.aiScKey = sc.from; r.aiShortcut = !r.isPlayer && Math.random() < P.shortcut; }
      if (r.aiShortcut) lat = sc.lat;
    }
  }
  // gap ahead: centre line, flat out
  let gapAhead = false;
  for (const g of track.gaps) { const a = wrap(g.start - r.idx); if (a < samplesFor(110)) { gapAhead = true; lat = 0; } }
  if (!gapAhead) lat = avoid(lat, dangersAhead(r, 6, 55));

  const look = Math.round((8 + Math.max(0, r.speed) * 0.35) * k), s = S[(r.idx + look) % N];
  const tgt = _v.copy(s.p).addScaledVector(s.side, lat);
  const diff = angDiff(Math.atan2(tgt.x - r.pos.x, tgt.z - r.pos.z), r.heading);
  r.input.steer = clamp(diff * 2.5, -1, 1);
  const bend = Math.abs(angDiff(S[(r.idx + Math.round(40 * k)) % N].h, S[r.idx].h));
  const bf = r.isPlayer ? 0.35 : P.bend;                 // how much this driver slows for bends
  let cap = r.maxSpeed * (1 - Math.min(bf, bend * bf));
  if (track.ice[r.idx] || track.ice[wrap(r.idx + samplesFor(25))]) cap = Math.min(cap, r.maxSpeed * (1 - Math.min(0.5, bend * bf * 1.7)));
  if (gapAhead) cap = r.maxSpeed * 1.5;
  r.input.throttle = r.speed < cap ? 1 : (r.speed > cap + 3 ? -1 : 0);
  r.input.drift = false;
  if (!r.isPlayer) {
    const dp = ((game.bandRef || player).progress - r.progress) / k;       // rubber-banding (in original samples)
    r.maxSpeed = aiBase(r) + clamp(dp / 60, P.band[0], P.band[1]);
  }
  if (r.item && r.rolling <= 0 && !balls.some(b => b.owner === r)) {   // (using an item would set off its own rolling bomb)
    r.itemTimer -= dt;
    if (r.itemTimer <= 0) {
      const ahead = o => o.progress - r.progress, late = r.itemTimer < -6;   // holding it too long: just use it
      const inFront = (a, b) => racers.some(o => { const d = ahead(o) * track.spacing; return o !== r && !o.finished && d > a && d < b; });   // someone a to b metres ahead
      const threat = missiles.some(m => m.target === r) || balls.some(b => b.owner !== r && wrap(r.idx - b.idx) < samplesFor(35));
      let go = true;
      if (r.item === 'mine') go = racers.some(o => o !== r && -ahead(o) > 0 && -ahead(o) < 50 * k) || late;
      else if (r.item === 'nitro') go = bend < 0.25;
      else if (r.item === 'triple') go = bend < 0.25 && r.boost <= 0;         // one after the other
      else if (r.item === 'shock') go = missiles.some(m => m.target === r && m.pos.distanceTo(r.mesh.position) < 13) || racers.some(o => o !== r && !o.finished && o.pos.distanceTo(r.pos) < 9) || late;
      else if (r.item === 'missile') go = inFront(0, 255) || late;      // close enough for a sure hit
      else if (r.item === 'bomb') go = inFront(8, 90) || late;
      else if (r.item === 'guard') go = threat || racers.some(o => o !== r && !o.finished && Math.abs(ahead(o)) * track.spacing < 14) || late;
      else if (r.item === 'shield') go = threat || late;   // raise it when something is coming
      else if (r.item === 'seeker') go = r.rank > 0 || late;
      else if (r.item === 'clock') go = !game.slow;
      if (go) useItem(r);
    }
  }
}
