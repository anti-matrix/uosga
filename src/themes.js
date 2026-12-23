// ================= THEMES =================
// light (light.js): direction to the sun, sun, hemisphere fill [sky, ground, strength], env = strength of the
// environment map, ground colour and soft panels reflected in it, rim light on karts,
// bounce = how much of the ground's colour the fill light puts on karts and characters (1 = all).
// grade (post.js): exposure (also on Low), bloom, saturation, contrast, tint of shadows and lights, vignette.
// Look of each track: sky, light, fog, procedural textures and which scenery to scatter.
// All textures are painted on canvases at load time (no image files).
import * as THREE from 'three';
import { canvasTex, noise } from './utils.js';

export const THEMES = {
  meadow: {
    sky: ['#1f74e4', '#a9dcff'], fog: ['#b4defc', 220, 1100],
    light: { dir: [0.5, 0.68, 0.36], sun: [0xffedcf, 3.9], hemi: [0xf2f4ff, 0x8aa060, 1.3], env: 0.8, ground: '#4f8a38', bounce: 0.3, rim: [0xfff2d8, 0.4],
      panels: [[180, 50, 26, 10, 0xffffff, 1.0], [80, 35, 12, 16, 0xd8ecff, 1.4]] },
    grade: { exposure: 1.15, bloom: 0.35, sat: 1.08, contrast: 1.0, shadow: 0xfafaff, light: 0xfffcf6, vig: 0.16 },
    base: 'ground', ground: 'grass', road: { base: [85, 88, 94], line: '#f2f2f2', center: '#f5d142' },
    curb: ['#e8283a', '#ffffff'], wall: 'barrier', skirt: 'dirt',
    flora: { pines: 170, round: 90, bushes: 140, flowers: 500, grass: 6500, rocks: 60 },
    grass: ['#2f6b22', '#9ad04a'], mountains: 'green', clouds: 22, stand: 0xe8283a,
  },
  canyon: {
    sky: ['#3d7fc4', '#ffc98a'], fog: ['#f7c48c', 220, 1100],
    light: { dir: [0.62, 0.5, 0.3], sun: [0xffd09a, 4.3], hemi: [0xe6e2ff, 0xc08860, 1.3], env: 0.75, ground: '#b87440', rim: [0xffd9a0, 0.5],
      panels: [[180, 50, 26, 10, 0xfff0dc, 1.0], [80, 35, 12, 16, 0xc8d8ff, 1.2]] },
    grade: { exposure: 1.2, bloom: 0.35, sat: 1.12, contrast: 1.0, shadow: 0xf8f4ff, light: 0xfffaf0, vig: 0.18 },
    base: 'ground', ground: 'sand', road: { base: [104, 92, 84], line: '#f4e6d0', center: '#ffb347' },
    curb: ['#e86a1a', '#fff3e0'], wall: 'planks', skirt: 'redrock',
    flora: { cacti: 120, bushes: 70, rocks: 120, grass: 3500, mesas: 26 },
    grass: ['#8a6a2a', '#e8c870'], mountains: 'mesa', clouds: 10, stand: 0xe86a1a,
  },
  frost: {
    sky: ['#2c74c8', '#b9daf4'], fog: ['#bcd8ee', 170, 900],
    light: { dir: [0.6, 0.5, 0.4], sun: [0xfff2dc, 2.5], hemi: [0xd6e6ff, 0xb4c8e4, 0.8], env: 0.6, ground: '#a9c2dc', rim: [0xffffff, 0.45],
      panels: [[180, 50, 26, 10, 0xffffff, 0.9], [80, 35, 12, 16, 0xcfe6ff, 1.2]] },
    grade: { exposure: 1.3, bloom: 0.35, sat: 1.12, contrast: 1.02, shadow: 0xf6faff, light: 0xfffefa, vig: 0.14 },
    base: 'ground', ground: 'snow', road: { base: [92, 98, 108], line: '#ffffff', center: '#7fd0ff' },
    curb: ['#2a6fe0', '#ffffff'], wall: 'snowstone', skirt: 'snowrock',
    flora: { snowpines: 260, rocks: 80, grass: 1200 },
    grass: ['#6b7a62', '#c8d4b8'], mountains: 'snow', clouds: 14, weather: 'snow', stand: 0x2a6fe0,
  },
  lava: {
    sky: ['#141230', '#8a3424'], fog: ['#4a2028', 170, 900],
    light: { dir: [0.5, 0.62, 0.4], sun: [0xffdcc0, 3.4], hemi: [0xa0a8ff, 0xff8a40, 1.5], env: 0.8, ground: '#ff5a10', groundGlow: 0.8, rim: [0xff9a50, 0.8],
      panels: [[180, 50, 26, 10, 0xc8d4ff, 0.9], [80, 25, 12, 16, 0x8ea6ff, 1.4], [280, 25, 12, 16, 0xff8a40, 2.0]] },
    grade: { exposure: 1.15, bloom: 0.4, sat: 1.05, contrast: 1.02, shadow: 0xf0f0ff, light: 0xfffaf2, vig: 0.22 },
    base: 'lava', ground: 'lava', road: { base: [58, 54, 56], line: '#ff8a2a', center: '#ffd040' },
    curb: ['#202020', '#ffc400'], wall: 'hazard', skirt: 'basalt',
    flora: { spires: 70, rocks: 40 },
    mountains: 'volcano', clouds: 0, weather: 'embers', stand: 0x333333,
  },
  space: {
    sky: ['#05030f', '#2a1450'], fog: ['#120a2a', 300, 1300],
    light: { dir: [0.4, 0.75, 0.3], sun: [0xf0eeff, 3.4], hemi: [0xa8b4ff, 0xff6ae0, 1.3], env: 1.1, ground: '#1c0f48', rim: [0x7ae8ff, 0.9],
      panels: [[180, 50, 26, 10, 0xffffff, 0.8], [80, 25, 10, 22, 0x35d6ff, 3.2], [280, 25, 10, 22, 0xff4fd8, 3.2]] },
    grade: { exposure: 1.15, bloom: 0.5, sat: 1.05, contrast: 1.0, shadow: 0xf4f2ff, light: 0xffffff, vig: 0.3 },
    base: 'void', ground: null, road: { base: [30, 28, 44], line: '#3ff0ff', center: '#ff4fd8', neon: true },
    curb: ['#ff2fd0', '#2ff0ff'], wall: 'neon', skirt: 'metal',
    flora: { asteroids: 90, crystals: 40 },
    mountains: 'planets', clouds: 0, weather: 'stars', stand: 0x5a3aff,
  },
};

const rgb = (c, k = 0) => `rgb(${c[0] + k | 0},${c[1] + k | 0},${c[2] + k | 0})`;

// ---------- ground ----------
export function groundTex(theme) {
  const kind = theme.ground;
  const t = canvasTex(512, 512, (g, w, h) => {
    if (kind === 'grass') {
      g.fillStyle = '#5aa843'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) { // soft patches
        g.fillStyle = `hsla(${88 + Math.random() * 30},${40 + Math.random() * 25}%,${30 + Math.random() * 18}%,.25)`;
        g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 8 + Math.random() * 30, 0, 7); g.fill();
      }
      for (let i = 0; i < 16000; i++) {
        g.fillStyle = `hsl(${85 + Math.random() * 35},${40 + Math.random() * 25}%,${26 + Math.random() * 24}%)`;
        g.fillRect(Math.random() * w, Math.random() * h, 1.5, 3 + Math.random() * 3);
      }
    } else if (kind === 'sand') {
      g.fillStyle = '#d8a56a'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(160,100,50,${0.05 + 0.05 * Math.sin(y * 0.15 + Math.sin(y * 0.03) * 3)})`; g.fillRect(0, y, w, 2); }
      noise(g, w, h, 9000, 196, 20, [14, -32, -92]);
      for (let i = 0; i < 400; i++) { g.fillStyle = 'rgba(120,70,40,.18)'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    } else if (kind === 'snow') {
      g.fillStyle = '#eef3fa'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 200; i++) {
        g.fillStyle = `rgba(${170 + Math.random() * 40},${190 + Math.random() * 30},230,.18)`;
        g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 40, 4 + Math.random() * 10, Math.random() * 3, 0, 7); g.fill();
      }
      noise(g, w, h, 6000, 220, 35, [0, 4, 10]);
    } else if (kind === 'lava') {
      const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#ff5a00'); gr.addColorStop(0.5, '#ffb000'); gr.addColorStop(1, '#ff3a00');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) { // dark cooling crust plates
        g.fillStyle = `rgba(${40 + Math.random() * 30},${10 + Math.random() * 10},0,${0.55 + Math.random() * 0.3})`;
        g.beginPath();
        const cx = Math.random() * w, cy = Math.random() * h, r = 14 + Math.random() * 40;
        for (let k = 0; k < 7; k++) { const a = k / 7 * 6.28, rr = r * (0.6 + Math.random() * 0.5); g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
        g.closePath(); g.fill();
      }
    }
  });
  return t;
}

// ---------- road ----------
export function roadTex(theme) {
  const R = theme.road;
  return canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = rgb(R.base); g.fillRect(0, 0, w, h);
    noise(g, w, h, 9000, R.base[0] - 8, 16, [R.base[0] > 90 ? 6 : 0, 2, R.neon ? 14 : 4]);
    for (let i = 0; i < 18; i++) { // darker patches and repairs
      g.fillStyle = `rgba(0,0,0,${0.06 + Math.random() * 0.08})`;
      g.fillRect(Math.random() * w, Math.random() * h, 20 + Math.random() * 50, 10 + Math.random() * 40);
    }
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1;
    for (let i = 0; i < 10; i++) { // cracks
      g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += (Math.random() - 0.5) * 22; y += Math.random() * 14; g.lineTo(x, y); }
      g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,.16)'; // tyre wear lines
    for (const x of [w * 0.3, w * 0.36, w * 0.64, w * 0.7]) g.fillRect(x, 0, 6, h);
    if (R.neon) {
      g.fillStyle = 'rgba(63,240,255,.18)';
      for (let y = 0; y < h; y += 32) g.fillRect(0, y, w, 2);
      for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 2, h);
    }
    g.fillStyle = R.line; g.fillRect(6, 0, 7, h); g.fillRect(w - 13, 0, 7, h);
    g.fillStyle = R.center; g.fillRect(w / 2 - 4, 0, 8, h * 0.45);
  });
}
export function curbTex(theme) {
  const [a, b] = theme.curb;
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = a; g.fillRect(0, 0, w, h / 2);
    g.fillStyle = b; g.fillRect(0, h / 2, w, h / 2);
    g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 0, 6, h);
  });
}

// ---------- walls ----------
export function wallTex(theme) {
  const k = theme.wall;
  return canvasTex(128, 64, (g, w, h) => {
    if (k === 'barrier') {
      for (let x = 0; x < w; x += 32) { g.fillStyle = (x / 32) % 2 ? '#1f5fd6' : '#ffffff'; g.fillRect(x, 0, 32, h); }
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, h - 8, w, 8); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, 4, w, 4);
    } else if (k === 'planks') {
      g.fillStyle = '#8a5a32'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) { g.fillStyle = `hsl(25,${40 + Math.random() * 10}%,${28 + Math.random() * 10}%)`; g.fillRect(0, y + 1, w, 14); }
      g.fillStyle = '#3a2412'; for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 6, h);
    } else if (k === 'snowstone') {
      g.fillStyle = '#7d8590'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) for (let x = (y / 16 % 2) * 16; x < w; x += 32) { g.fillStyle = `hsl(215,8%,${40 + Math.random() * 18}%)`; g.fillRect(x + 1, y + 1, 30, 14); }
      g.fillStyle = '#f4f8ff'; g.fillRect(0, 0, w, 14);
      for (let x = 0; x < w; x += 6) g.fillRect(x, 14, 6, Math.random() * 8);
    } else if (k === 'hazard') {
      g.fillStyle = '#ffc400'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#151515';
      for (let x = -h; x < w; x += 32) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 16, h); g.lineTo(x + 16 + h, 0); g.lineTo(x + h, 0); g.fill(); }
      g.fillStyle = '#555'; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6);
    } else if (k === 'neon') {
      g.fillStyle = 'rgba(20,10,60,.6)'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2ff0ff'; g.fillRect(0, 0, w, 5); g.fillStyle = '#ff2fd0'; g.fillRect(0, h - 5, w, 5);
      g.fillStyle = 'rgba(47,240,255,.35)'; for (let x = 0; x < w; x += 16) g.fillRect(x, 5, 2, h - 10);
    }
  });
}

// ---------- embankments under elevated road ----------
export function skirtTex(theme) {
  const k = theme.skirt;
  const base = { dirt: [110, 82, 52], redrock: [168, 82, 48], snowrock: [120, 126, 138], basalt: [42, 36, 36], metal: [46, 44, 70] }[k];
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = rgb(base); g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) { g.fillStyle = `rgba(0,0,0,${0.04 + Math.random() * 0.08})`; g.fillRect(0, y, w, 2 + Math.random() * 3); } // strata
    noise(g, w, h, 6000, base[0] - 30, 60, [0, base[1] - base[0], base[2] - base[0]]);
    if (k === 'snowrock') { g.fillStyle = 'rgba(245,250,255,.85)'; for (let i = 0; i < 60; i++) g.fillRect(Math.random() * w, Math.random() * h, 10 + Math.random() * 30, 3 + Math.random() * 4); }
    if (k === 'basalt') { g.strokeStyle = 'rgba(255,120,20,.7)'; g.lineWidth = 2; for (let i = 0; i < 14; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let s = 0; s < 5; s++) { x += (Math.random() - 0.5) * 30; y += Math.random() * 20; g.lineTo(x, y); } g.stroke(); } }
    if (k === 'metal') { g.fillStyle = 'rgba(47,240,255,.5)'; for (let y = 0; y < h; y += 64) g.fillRect(0, y, w, 3); g.fillStyle = 'rgba(255,255,255,.08)'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 1, h); }
  });
}

// sky dome colours as a vertical gradient texture (top → horizon), plus a sun glow
export function skyTex(theme) {
  const t = canvasTex(8, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0.1, theme.sky[0]); gr.addColorStop(0.5, theme.sky[1]); gr.addColorStop(1, theme.sky[1]);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
