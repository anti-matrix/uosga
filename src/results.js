// ================= CONFETTI =================
// A burst of 2D confetti over the results screen after a win (canvas overlay with its own animation
// loop). Pieces keep falling for SPAWN_SECS, then the last ones drop off screen and the loop stops.
import { $ } from './utils.js';

const SPAWN_SECS = 3;
let running = false, parts = [], last = 0, age = 0;
const COLORS = ['#ffd23f', '#ff4fd8', '#4fc3ff', '#2fbf4f', '#ff7a00', '#ffffff', '#e8283a'];

export function startConfetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = $('confetti'); c.width = innerWidth; c.height = innerHeight; c.hidden = false;
  parts = Array.from({ length: 220 }, () => newPart(c, true));
  age = 0;
  if (!running) { running = true; last = performance.now(); requestAnimationFrame(tick); }
}
export function stopConfetti() {
  running = false; parts = [];
  const c = $('confetti'); c.getContext('2d').clearRect(0, 0, c.width, c.height); c.hidden = true;
}

function newPart(c, anywhere) {
  return { x: Math.random() * c.width, y: anywhere ? Math.random() * -c.height * 0.6 : -20, vx: (Math.random() - 0.5) * 80, vy: 140 + Math.random() * 140,
    r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 10, w: 6 + Math.random() * 6, h: 10 + Math.random() * 8, col: COLORS[Math.random() * COLORS.length | 0], age: 0 };
}
function tick(now) {
  if (!running) return;
  const c = $('confetti'), g = c.getContext('2d'), dt = Math.min(0.05, (now - last) / 1000); last = now;
  age += dt;
  g.clearRect(0, 0, c.width, c.height);
  for (const p of parts) {
    p.age += dt; p.x += (p.vx + Math.sin(p.age * 3 + p.r) * 40) * dt; p.y += p.vy * dt; p.r += p.vr * dt;
    if (p.y > c.height + 20 && age < SPAWN_SECS) Object.assign(p, newPart(c, false));
    g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.scale(1, Math.abs(Math.cos(p.age * 4 + p.r))); g.fillStyle = p.col; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); g.restore();
  }
  parts = parts.filter(p => p.y <= c.height + 20);
  if (!parts.length) stopConfetti(); else requestAnimationFrame(tick);
}
