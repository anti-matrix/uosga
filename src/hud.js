// ================= HUD =================
import { ICONS, ITEMS } from './icons.js';
import { $, clamp } from './utils.js';
import { S, track } from './track.js';
import { missiles, balls, TRIPLE } from './items.js';
import { aimLabel } from './input.js';
import { touch } from './touch.js';
import { game } from './game.js';

export const ordinal = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
export const fmtTime = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
let msgTimer = 0;
export function showMsg(html, dur) { $('center').innerHTML = html; msgTimer = dur; }
// short message at the top (controller connected, settings saved...); independent of the game clock
let toastTimer = 0;
export function toast(text, secs = 2.5) {
  const el = $('toast'); el.textContent = text; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), secs * 1000);
}
export function updateMsg(dt) {
  if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) $('center').innerHTML = ''; }
}

const mini = $('mini'), mctx = mini.getContext('2d');
let mx = x => x, mz = z => z, trackPath = new Path2D(), gapPath = new Path2D(), portals = [];
// called after a track is built
export function buildMinimap() {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of S) { minX = Math.min(minX, s.p.x); maxX = Math.max(maxX, s.p.x); minZ = Math.min(minZ, s.p.z); maxZ = Math.max(maxZ, s.p.z); }
  const sc = 260 / Math.max(maxX - minX, maxZ - minZ);
  const ox = 20 + (260 - (maxX - minX) * sc) / 2, oz = 20 + (260 - (maxZ - minZ) * sc) / 2;
  mx = x => ox + (x - minX) * sc; mz = z => oz + (z - minZ) * sc;
  trackPath = new Path2D(); gapPath = new Path2D();
  let pen = false, gpen = false;
  S.forEach((s, i) => {
    const x = mx(s.p.x), z = mz(s.p.z);
    if (track.hidden[i]) { pen = false; gpen = false; return; }
    if (pen) trackPath.lineTo(x, z); else { trackPath.moveTo(x, z); pen = true; }
    if (track.gap[i]) { if (gpen) gapPath.lineTo(x, z); else { gapPath.moveTo(x, z); gpen = true; } } else gpen = false;
  });
  trackPath.lineTo(mx(S[0].p.x), mz(S[0].p.z));
  portals = track.warps.flatMap(w => [S[w.from].p, S[w.to].p]);
}
const hex = c => '#' + c.toString(16).padStart(6, '0');

let shownIcon = null, shownN = 0;
// n: how many uses are left (shown as a badge), 0 = no badge
const setIcon = (name, n = 0) => { if (name === shownIcon && n === shownN) return; shownIcon = name; shownN = n; $('item').innerHTML = name ? `<img src="${ICONS[name]}" alt="${name}">${n ? `<b class="n">×${n}</b>` : ''}` : ''; };

// ranks come from rankRacers() in the simulation step
export function updateHUD() {
  const { racers, player, raceTime } = game;
  const place = player.rank + 1;
  $('pos').innerHTML = `${place}<sup>${ordinal(place).slice(-2)}</sup>`;
  $('lap').textContent = `${clamp(player.lap, 1, track.laps)}/${track.laps}`;
  $('time').textContent = fmtTime(player.finished ? player.finishTime : raceTime);
  $('speed').innerHTML = `${Math.round(Math.abs(player.speed) * 3)} <small>km/h</small>`;
  $('boostBar').style.width = clamp(player.boost / 2.2, 0, 1) * 100 + '%';
  const dc = player.driftCharge;
  $('driftBar').style.width = (player.drift ? clamp(dc / 1.6, 0, 1) * 100 : 0) + '%';
  $('driftBar').style.background = dc > 1.6 ? '#ff4fd8' : dc > 0.8 ? '#ffa500' : '#9ad7ff';
  setIcon(player.rolling > 0 ? ITEMS[Math.floor(performance.now() / 70) % ITEMS.length] : player.item, player.rolling <= 0 && player.item === 'triple' ? player.charges || TRIPLE.charges : 0);
  const slowed = game.slow && game.slow.owner !== player, mine = game.slow && game.slow.owner === player;
  $('slowfx').className = slowed ? 'on' : mine ? 'mine' : '';
  $('shieldTag').style.display = player.shield > 0 || player.orbs > 0 ? 'block' : 'none';
  $('shieldTag').textContent = player.orbs > 0 ? `GUARD ${'●'.repeat(player.orbs)}` : 'SHIELD';
  const st = $('slowTag');
  if (slowed || mine) { st.className = mine ? 'mine' : 'on'; st.innerHTML = `<img src="${ICONS.clock}" alt="">${mine ? 'TIME SLOW' : 'SLOWED'} ${game.slow.t.toFixed(1)}s`; }
  else st.className = '';
  // only while it is still coming (one that missed is already past)
  const coming = (P, d) => { const dx = player.pos.x - P.pos.x, dz = player.pos.z - P.pos.z; return dx * Math.sin(P.ang) + dz * Math.cos(P.ang) > 0 && Math.hypot(dx, dz) < d; };
  const warn = missiles.some(m => m.target === player && coming(m, Infinity)) ? '⚠ MISSILE LOCKED ON YOU' : balls.some(b => b.owner !== player && coming(b, 45)) ? '⚠ BOMB BEHIND YOU' : '';
  $('warn').textContent = warn; $('warn').style.display = warn ? 'block' : 'none';
  const bomb = !player.finished && balls.some(b => b.owner === player);
  $('bombTag').style.display = bomb ? 'block' : 'none';
  if (bomb) $('bombTag').textContent = `BOMB: ${aimLabel() ? aimLabel() + ' steer · ' : ''}${touch.on ? 'tap the item slot to blow' : 'item button blows'} it up`;

  mctx.clearRect(0, 0, 300, 300);
  mctx.lineJoin = 'round';
  mctx.strokeStyle = 'rgba(0,0,0,.55)'; mctx.lineWidth = 14; mctx.stroke(trackPath);
  mctx.strokeStyle = '#e9e9e9'; mctx.lineWidth = 8; mctx.stroke(trackPath);
  mctx.strokeStyle = '#ff5a3a'; mctx.lineWidth = 8; mctx.stroke(gapPath);
  mctx.fillStyle = '#111'; mctx.fillRect(mx(S[0].p.x) - 5, mz(S[0].p.z) - 5, 10, 10);
  for (const p of portals) { mctx.fillStyle = '#b06aff'; mctx.beginPath(); mctx.arc(mx(p.x), mz(p.z), 6, 0, 7); mctx.fill(); }
  for (const m of missiles) { mctx.fillStyle = m.kind === 'seeker' ? '#b06aff' : '#ff2020'; mctx.beginPath(); mctx.arc(mx(m.pos.x), mz(m.pos.z), 4, 0, 7); mctx.fill(); }
  for (const b of balls) { mctx.fillStyle = '#ff7a00'; mctx.beginPath(); mctx.arc(mx(b.pos.x), mz(b.pos.z), 5, 0, 7); mctx.fill(); }
  for (const r of racers) {
    mctx.fillStyle = hex(r.color); mctx.strokeStyle = '#fff'; mctx.lineWidth = r.isPlayer ? 4 : 2;
    mctx.beginPath(); mctx.arc(mx(r.pos.x), mz(r.pos.z), r.isPlayer ? 9 : 7, 0, 7); mctx.fill(); mctx.stroke();
  }
}
