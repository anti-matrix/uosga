// ================= HUD =================
import { LAPS, ICON } from './config.js';
import { $, clamp } from './utils.js';
import { S } from './track.js';
import { missiles } from './items.js';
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
let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
for (const s of S) { minX = Math.min(minX, s.p.x); maxX = Math.max(maxX, s.p.x); minZ = Math.min(minZ, s.p.z); maxZ = Math.max(maxZ, s.p.z); }
const mScale = 260 / Math.max(maxX - minX, maxZ - minZ);
const mx = x => 20 + (x - minX) * mScale, mz = z => 20 + (z - minZ) * mScale;
const trackPath = new Path2D();
S.forEach((s, i) => i ? trackPath.lineTo(mx(s.p.x), mz(s.p.z)) : trackPath.moveTo(mx(s.p.x), mz(s.p.z)));
trackPath.closePath();
const hex = c => '#' + c.toString(16).padStart(6, '0');

// also computes each racer's rank (used by item odds)
export function updateHUD() {
  const { racers, player, raceTime } = game;
  const sorted = [...racers].sort((a, b) =>
    (a.finished && b.finished) ? a.finishTime - b.finishTime : a.finished ? -1 : b.finished ? 1 : b.progress - a.progress);
  sorted.forEach((r, i) => r.rank = i);
  const place = player.rank + 1;
  $('pos').innerHTML = `${place}<sup>${ordinal(place).slice(-2)}</sup>`;
  $('lap').textContent = `${clamp(player.lap, 1, LAPS)}/${LAPS}`;
  $('time').textContent = fmtTime(player.finished ? player.finishTime : raceTime);
  $('speed').innerHTML = `${Math.round(Math.abs(player.speed) * 3)} <small>km/h</small>`;
  $('boostBar').style.width = clamp(player.boost / 2.2, 0, 1) * 100 + '%';
  const dc = player.driftCharge;
  $('driftBar').style.width = (player.drift ? clamp(dc / 1.6, 0, 1) * 100 : 0) + '%';
  $('driftBar').style.background = dc > 1.6 ? '#ff4fd8' : dc > 0.8 ? '#ffa500' : '#9ad7ff';
  const icons = Object.values(ICON);
  $('item').textContent = player.rolling > 0 ? icons[Math.floor(performance.now() / 70) % 3] : player.item ? ICON[player.item] : '';
  $('warn').style.display = missiles.some(m => m.target === player) ? 'block' : 'none';

  mctx.clearRect(0, 0, 300, 300);
  mctx.lineJoin = 'round';
  mctx.strokeStyle = 'rgba(0,0,0,.55)'; mctx.lineWidth = 14; mctx.stroke(trackPath);
  mctx.strokeStyle = '#e9e9e9'; mctx.lineWidth = 8; mctx.stroke(trackPath);
  mctx.fillStyle = '#111'; mctx.fillRect(mx(S[0].p.x) - 5, mz(S[0].p.z) - 5, 10, 10);
  for (const m of missiles) { mctx.fillStyle = '#ff2020'; mctx.beginPath(); mctx.arc(mx(m.pos.x), mz(m.pos.z), 4, 0, 7); mctx.fill(); }
  for (const r of racers) {
    mctx.fillStyle = hex(r.color); mctx.strokeStyle = '#fff'; mctx.lineWidth = r.isPlayer ? 4 : 2;
    mctx.beginPath(); mctx.arc(mx(r.pos.x), mz(r.pos.z), r.isPlayer ? 9 : 7, 0, 7); mctx.fill(); mctx.stroke();
  }
}
