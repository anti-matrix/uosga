// ================= ITEM ICONS =================
// HUD icons for every item, drawn on a canvas once and turned into data URLs (no image files).
export const ITEMS = ['missile', 'nitro', 'mine', 'bomb', 'clock', 'shield', 'guard', 'seeker', 'triple', 'shock'];
export const ITEM_NAME = { missile: 'Missile', nitro: 'Nitro tank', mine: 'Mine', bomb: 'Bomb', clock: 'Time clock', shield: 'Shield', guard: 'Orbit guard', seeker: 'Seeker', triple: 'Triple nitro', shock: 'Shockwave' };

const S = 128;
function icon(draw) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'); g.lineJoin = 'round'; g.lineCap = 'round';
  draw(g);
  return c.toDataURL();
}
const ring = (g, x, y, r, fill, stroke, lw = 6) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } };
const shine = (g, x, y, r) => { const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.75)'); gr.addColorStop(0.35, 'rgba(255,255,255,.08)'); gr.addColorStop(1, 'rgba(0,0,0,.25)'); return gr; };

export const ICONS = {
  missile: icon(g => {
    g.translate(64, 64); g.rotate(-Math.PI / 4);
    const fl = g.createLinearGradient(0, 30, 0, 62); fl.addColorStop(0, '#fff3a0'); fl.addColorStop(0.5, '#ff9a00'); fl.addColorStop(1, 'rgba(255,60,0,0)');
    g.fillStyle = fl; g.beginPath(); g.moveTo(-10, 30); g.quadraticCurveTo(0, 70, 10, 30); g.fill();
    g.fillStyle = '#e8283a'; g.beginPath(); g.moveTo(-12, 18); g.lineTo(-26, 34); g.lineTo(-12, 30); g.fill(); g.beginPath(); g.moveTo(12, 18); g.lineTo(26, 34); g.lineTo(12, 30); g.fill();
    const b = g.createLinearGradient(-12, 0, 12, 0); b.addColorStop(0, '#bdbdbd'); b.addColorStop(0.45, '#ffffff'); b.addColorStop(1, '#9a9a9a');
    g.fillStyle = b; g.fillRect(-12, -26, 24, 58);
    g.fillStyle = '#e8283a'; g.beginPath(); g.moveTo(-12, -26); g.quadraticCurveTo(0, -60, 12, -26); g.fill();
    g.fillStyle = '#e8283a'; g.fillRect(-12, 4, 24, 6);
  }),
  // nitrous tank: blue cylinder, chrome valve, pressure gauge, N2O label
  nitro: icon(g => {
    const body = g.createLinearGradient(34, 0, 94, 0); body.addColorStop(0, '#0b3d91'); body.addColorStop(0.35, '#4fb3ff'); body.addColorStop(0.55, '#2a7de1'); body.addColorStop(1, '#082c6c');
    g.fillStyle = body; g.beginPath(); g.moveTo(34, 44); g.quadraticCurveTo(34, 28, 64, 28); g.quadraticCurveTo(94, 28, 94, 44); g.lineTo(94, 110); g.quadraticCurveTo(94, 118, 86, 118); g.lineTo(42, 118); g.quadraticCurveTo(34, 118, 34, 110); g.closePath(); g.fill();
    g.strokeStyle = '#06204f'; g.lineWidth = 4; g.stroke();
    const ch = g.createLinearGradient(54, 0, 74, 0); ch.addColorStop(0, '#888'); ch.addColorStop(0.5, '#fff'); ch.addColorStop(1, '#777');
    g.fillStyle = ch; g.fillRect(56, 14, 16, 16); g.fillRect(48, 8, 32, 8); g.fillRect(72, 18, 16, 7);
    ring(g, 64, 60, 13, '#f4f4f4', '#333', 3);
    g.strokeStyle = '#e8283a'; g.lineWidth = 3; g.beginPath(); g.moveTo(64, 60); g.lineTo(72, 52); g.stroke();
    g.fillStyle = '#fff'; g.fillRect(38, 80, 52, 24); g.fillStyle = '#e8283a'; g.font = 'bold 19px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N₂O', 64, 93);
  }),
  mine: icon(g => {
    g.fillStyle = '#333'; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; g.save(); g.translate(64, 70); g.rotate(a); g.beginPath(); g.moveTo(-6, -32); g.lineTo(0, -48); g.lineTo(6, -32); g.fill(); g.restore(); }
    ring(g, 64, 70, 34, '#26262b'); ring(g, 64, 70, 34, shine(g, 64, 70, 34));
    ring(g, 64, 40, 8, '#ff2020', '#111', 3);
  }),
  // bomb with an orange band and steering arrows on both sides
  bomb: icon(g => {
    ring(g, 64, 66, 34, '#1d1d22'); ring(g, 64, 66, 34, shine(g, 64, 66, 34));
    g.strokeStyle = '#ff7a00'; g.lineWidth = 8; g.beginPath(); g.ellipse(64, 66, 12, 32, 0, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#d9c39a'; g.lineWidth = 5; g.beginPath(); g.moveTo(64, 32); g.quadraticCurveTo(66, 16, 82, 18); g.stroke(); ring(g, 85, 18, 7, '#ffd23f', '#ff7a00', 3);
    g.fillStyle = '#fff'; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(64 + d * 60, 66); g.lineTo(64 + d * 42, 52); g.lineTo(64 + d * 42, 80); g.fill(); }
  }),
  // stopwatch with a slowed (blue) sweep
  clock: icon(g => {
    g.fillStyle = '#c9a227'; g.fillRect(56, 10, 16, 14); g.fillRect(50, 6, 28, 7); g.save(); g.translate(64, 70); g.rotate(0.8); g.fillRect(-5, -54, 10, 12); g.restore();
    ring(g, 64, 70, 44, '#ffd23f', '#8a6d10', 4); ring(g, 64, 70, 36, '#ffffff');
    g.fillStyle = 'rgba(79,195,255,.55)'; g.beginPath(); g.moveTo(64, 70); g.arc(64, 70, 36, -Math.PI / 2, 0.6); g.fill();
    g.strokeStyle = '#222'; g.lineWidth = 3; for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; g.beginPath(); g.moveTo(64 + Math.cos(a) * 30, 70 + Math.sin(a) * 30); g.lineTo(64 + Math.cos(a) * 35, 70 + Math.sin(a) * 35); g.stroke(); }
    g.lineWidth = 5; g.beginPath(); g.moveTo(64, 70); g.lineTo(64, 44); g.stroke(); g.beginPath(); g.moveTo(64, 70); g.lineTo(84, 82); g.stroke();
    ring(g, 64, 70, 5, '#222');
  }),
  // hexagon bubble shield
  shield: icon(g => {
    const gr = g.createRadialGradient(64, 64, 10, 64, 64, 54); gr.addColorStop(0, 'rgba(120,230,255,.15)'); gr.addColorStop(0.8, 'rgba(80,200,255,.55)'); gr.addColorStop(1, 'rgba(200,250,255,.95)');
    ring(g, 64, 64, 52, gr, '#c8f6ff', 4);
    g.save(); g.beginPath(); g.arc(64, 64, 50, 0, Math.PI * 2); g.clip();
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const cx = x * 20 + (y % 2) * 10 - 6, cy = y * 17; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + Math.PI / 6; g.lineTo(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10); } g.closePath(); g.stroke(); }
    g.restore();
    ring(g, 44, 42, 10, 'rgba(255,255,255,.7)');
  }),
  // triple nitro: three small blue tanks side by side
  triple: icon(g => {
    for (const [x, y] of [[36, 12], [92, 12], [64, 0]]) {
      const b = g.createLinearGradient(x - 17, 0, x + 17, 0); b.addColorStop(0, '#0b3d91'); b.addColorStop(0.4, '#4fb3ff'); b.addColorStop(1, '#082c6c');
      g.fillStyle = '#ddd'; g.fillRect(x - 6, y + 16, 12, 12); g.fillRect(x - 11, y + 12, 22, 6);
      g.fillStyle = b; g.strokeStyle = '#06204f'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x - 17, y + 42); g.quadraticCurveTo(x - 17, y + 27, x, y + 27); g.quadraticCurveTo(x + 17, y + 27, x + 17, y + 42); g.lineTo(x + 17, y + 108); g.lineTo(x - 17, y + 108); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.fillRect(x - 15, y + 62, 30, 18); g.fillStyle = '#e8283a'; g.font = 'bold 13px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N₂O', x, y + 71);
    }
  }),
  // shockwave: rings bursting out from the middle
  shock: icon(g => {
    ring(g, 64, 64, 54, null, 'rgba(255,225,77,.45)', 5); ring(g, 64, 64, 40, null, 'rgba(255,225,77,.75)', 7); ring(g, 64, 64, 25, null, '#ffe14d', 8);
    g.fillStyle = '#fff'; for (let k = 0; k < 8; k++) { g.save(); g.translate(64, 64); g.rotate(k * Math.PI / 4); g.beginPath(); g.moveTo(-5, -14); g.lineTo(0, -48); g.lineTo(5, -14); g.fill(); g.restore(); }
    ring(g, 64, 64, 14, '#ff7a00', '#fff', 4);
  }),
  // orbit guard: three spiked orbs on a ring
  guard: icon(g => {
    g.strokeStyle = 'rgba(61,255,176,.55)'; g.lineWidth = 8; g.beginPath(); g.arc(64, 66, 40, 0, Math.PI * 2); g.stroke();
    ring(g, 64, 66, 14, '#ff7a00', '#fff', 4);
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * Math.PI * 2 - Math.PI / 2, x = 64 + Math.cos(a) * 40, y = 66 + Math.sin(a) * 40;
      g.fillStyle = '#eaffd0'; for (let j = 0; j < 8; j++) { const b = j / 8 * Math.PI * 2; g.beginPath(); g.moveTo(x + Math.cos(b) * 24, y + Math.sin(b) * 24); g.lineTo(x + Math.cos(b + 0.4) * 13, y + Math.sin(b + 0.4) * 13); g.lineTo(x + Math.cos(b - 0.4) * 13, y + Math.sin(b - 0.4) * 13); g.fill(); }
      ring(g, x, y, 15, '#22d692'); ring(g, x, y, 15, shine(g, x, y, 15));
    }
  }),
  // seeker: glowing purple orb with wings and a target reticle
  seeker: icon(g => {
    g.fillStyle = '#5a1f9e'; g.beginPath(); g.moveTo(30, 64); g.lineTo(4, 44); g.lineTo(14, 72); g.closePath(); g.fill(); g.beginPath(); g.moveTo(98, 64); g.lineTo(124, 44); g.lineTo(114, 72); g.closePath(); g.fill();
    const gr = g.createRadialGradient(56, 54, 4, 64, 64, 36); gr.addColorStop(0, '#f3d6ff'); gr.addColorStop(0.4, '#b06aff'); gr.addColorStop(1, '#4a1290');
    ring(g, 64, 64, 34, gr);
    g.strokeStyle = '#fff'; g.lineWidth = 4; ring(g, 64, 64, 16, null, '#fff', 4);
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { g.beginPath(); g.moveTo(64 + dx * 10, 64 + dy * 10); g.lineTo(64 + dx * 26, 64 + dy * 26); g.stroke(); }
  }),
};
