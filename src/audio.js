// ================= AUDIO (synthesized, no sound files) =================
import { game } from './game.js';

let actx = null, engOsc, engGain, muted = false;
export const isMuted = () => muted;
export function toggleMute() { muted = !muted; }
export function setMuted(m) { muted = m; }

// Browsers start an AudioContext suspended unless it is created or resumed inside a real user
// gesture (click, tap, key). Gamepad buttons don't count in Chromium. So retry on every gesture.
export function audioInit() {
  if (actx) { if (actx.state !== 'running') actx.resume().catch(() => {}); return; }
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    engOsc = actx.createOscillator(); engOsc.type = 'sawtooth';
    const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
    engGain = actx.createGain(); engGain.gain.value = 0;
    engOsc.connect(f).connect(engGain).connect(actx.destination); engOsc.start();
  } catch (e) { actx = null; }
}
for (const ev of ['pointerdown', 'pointerup', 'click', 'touchend', 'keydown', 'keyup'])
  addEventListener(ev, audioInit, { capture: true, passive: true });
export const audioRunning = () => !!actx && actx.state === 'running';

export function blip(freq, dur) {
  if (!actx || muted) return;
  const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
  o.type = 'square'; o.frequency.value = freq;
  g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur);
}
function noiseBurst(dur, vol, freq) {
  if (!actx || muted) return;
  const len = actx.sampleRate * dur | 0, buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
  src.buffer = buf; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
  src.connect(f).connect(g).connect(actx.destination); src.start();
}
export const boom = v => noiseBurst(0.8, 0.5 * v, 500);
export const whoosh = () => noiseBurst(0.5, 0.15, 2500);

export function updateAudio() {
  const hint = document.getElementById('soundHint');
  if (hint) hint.classList.toggle('show', !muted && !audioRunning());
  if (!actx) return;
  const t = actx.currentTime, player = game.player;
  engOsc.frequency.setTargetAtTime(50 + Math.abs(player.speed) * 3 + (player.boost > 0 ? 35 : 0), t, 0.05);
  engGain.gain.setTargetAtTime(muted || game.paused || game.state === 'menu' ? 0 : 0.035, t, 0.1);
}

// ---------- music stings and effects (all synthesized) ----------
const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);   // MIDI note number -> Hz
function tone(freq, start, dur, type = 'square', vol = 0.05, slideTo = 0) {
  const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + start;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur + 0.05);
}
// crowd: band-passed noise with a slow swell and a fast flutter
export function cheer(dur = 3, vol = 0.18) {
  if (!actx || muted) return;
  const len = actx.sampleRate * dur | 0, buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) { const t = i / actx.sampleRate; d[i] = (Math.random() * 2 - 1) * Math.min(1, t * 3) * Math.max(0, 1 - t / dur) * (0.7 + 0.3 * Math.sin(t * 37) * Math.sin(t * 11)); }
  const src = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
  src.buffer = buf; f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.6; g.gain.value = vol;
  src.connect(f).connect(g).connect(actx.destination); src.start();
}
// 1st place: rising arpeggio and a held major chord
export function fanfare() {
  if (!actx || muted) return;
  const mel = [[72, 0, 0.14], [76, 0.14, 0.14], [79, 0.28, 0.14], [84, 0.42, 0.32], [79, 0.78, 0.14], [84, 0.92, 0.9]];
  for (const [n, s, d] of mel) { tone(NOTE(n), s, d, 'square', 0.05); tone(NOTE(n - 12), s, d, 'triangle', 0.06); }
  for (const n of [60, 64, 67]) tone(NOTE(n), 0.92, 1.0, 'triangle', 0.04);
  for (let k = 0; k < 4; k++) tone(NOTE(36 + [0, 7, 5, 0][k]), k * 0.23, 0.2, 'sawtooth', 0.03);
  cheer(3.2, 0.2);
}
// 2nd/3rd: shorter, happy
export function podiumJingle() {
  if (!actx || muted) return;
  for (const [n, s, d] of [[67, 0, 0.15], [72, 0.15, 0.15], [76, 0.3, 0.5]]) { tone(NOTE(n), s, d, 'square', 0.045); tone(NOTE(n - 12), s, d, 'triangle', 0.05); }
  cheer(2, 0.1);
}
// 4th: sad descending trombone
export function loseJingle() {
  if (!actx || muted) return;
  [[67, 0], [66, 0.32], [65, 0.64]].forEach(([n, s]) => tone(NOTE(n), s, 0.3, 'sawtooth', 0.035));
  tone(NOTE(64), 0.96, 0.9, 'sawtooth', 0.035, NOTE(60));
}
export function warpSound() { if (!actx || muted) return; tone(300, 0, 0.35, 'sine', 0.08, 1800); tone(600, 0.05, 0.3, 'triangle', 0.03, 2400); }
export function landSound(v) { if (!actx || muted) return; noiseBurst(0.25, Math.min(0.35, v * 0.02), 300); }
export function bumpSound() { if (!actx || muted) return; noiseBurst(0.15, 0.25, 400); tone(90, 0, 0.12, 'sine', 0.08); }
export function slipSound() { if (!actx || muted) return; tone(700, 0, 0.4, 'sine', 0.05, 200); }
export function fallSound() { if (!actx || muted) return; tone(900, 0, 0.9, 'sine', 0.05, 150); }
export function jumpSound() { if (!actx || muted) return; tone(220, 0, 0.3, 'square', 0.04, 660); }
export function cannonSound(v = 1) { if (!actx || muted || v <= 0) return; noiseBurst(0.5, 0.45 * v, 350); tone(70, 0, 0.3, 'sine', 0.12 * v, 40); }
// the clock: ticking that slows down
export function clockSound() {
  if (!actx || muted) return;
  let t = 0; for (let k = 0; k < 8; k++) { tone(1400 - k * 90, t, 0.05, 'square', 0.04); t += 0.12 + k * 0.05; }
  tone(600, 0, 1.2, 'sine', 0.05, 150);
}
export function shieldSound() { if (!actx || muted) return; tone(400, 0, 0.35, 'triangle', 0.05, 1200); tone(800, 0.08, 0.3, 'sine', 0.03, 1600); }
export function shockSound(v = 1) { if (!actx || muted || v <= 0) return; tone(180, 0, 0.5, 'sine', 0.14 * v, 35); tone(900, 0, 0.35, 'triangle', 0.05 * v, 120); noiseBurst(0.35, 0.3 * v, 900); }
export function shieldPop() { if (!actx || muted) return; tone(1500, 0, 0.25, 'sine', 0.06, 300); noiseBurst(0.2, 0.15, 3000); }
export function seekerSound() { if (!actx || muted) return; tone(300, 0, 0.6, 'sawtooth', 0.04, 900); tone(310, 0, 0.6, 'sawtooth', 0.03, 920); }
