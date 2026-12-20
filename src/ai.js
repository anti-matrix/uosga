// ================= AI =================
// Follows the track with a lookahead point, slows for bends, goes for item boxes,
// uses items, light rubber-banding.
import * as THREE from 'three';
import { W, N } from './config.js';
import { angDiff, clamp, rnd } from './utils.js';
import { S } from './track.js';
import { itemBoxes, useItem } from './items.js';
import { game } from './game.js';

const _v = new THREE.Vector3();

export function aiInput(r, dt) {
  const { player, racers } = game;
  r.aiTimer -= dt;
  if (r.aiTimer <= 0) { r.aiTimer = 1.5 + Math.random() * 2.5; r.aiLat = rnd(W / 2 - 3); }
  // steer toward empty item boxes nearby when holding nothing
  let lat = r.aiLat;
  if (!r.item && !r.rolling) {
    for (const b of itemBoxes) {
      const ahead = (b.idx - r.idx + N) % N;
      if (b.respawn <= 0 && ahead > 10 && ahead < 60) { lat = b.lat; break; }
    }
  }
  const look = Math.round(8 + Math.max(0, r.speed) * 0.35), s = S[(r.idx + look) % N];
  const tgt = _v.copy(s.p).addScaledVector(s.side, lat);
  const diff = angDiff(Math.atan2(tgt.x - r.pos.x, tgt.z - r.pos.z), r.heading);
  r.input.steer = clamp(diff * 2.5, -1, 1);
  const bend = Math.abs(angDiff(S[(r.idx + 40) % N].h, S[r.idx].h));
  const cap = r.maxSpeed * (1 - Math.min(0.35, bend * 0.35));
  r.input.throttle = r.speed < cap ? 1 : (r.speed > cap + 3 ? -1 : 0);
  r.input.drift = false;
  if (!r.isPlayer) {
    const dp = player.progress - r.progress;           // light rubber-banding
    r.maxSpeed = r.baseMax + clamp(dp / 60, -4, 5);
  }
  if (r.item && r.rolling <= 0) {
    r.itemTimer -= dt;
    if (r.itemTimer <= 0) {
      let go = true;
      if (r.item === 'mine') go = racers.some(o => o !== r && r.progress - o.progress > 0 && r.progress - o.progress < 50) || r.itemTimer < -6;
      if (r.item === 'nitro') go = bend < 0.25;
      if (r.item === 'missile') go = racers.some(o => o !== r && o.progress - r.progress > 0 && o.progress - r.progress < N * 0.3);
      if (go) useItem(r);
    }
  }
}
