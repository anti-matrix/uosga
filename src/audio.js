// ================= AUDIO (synthesized, no sound files) =================
import { game } from './game.js';

let actx = null, engOsc, engGain, muted = false;
export const isMuted = () => muted;
export function toggleMute() { muted = !muted; }
export function setMuted(m) { muted = m; }

export function audioInit() {
  if (actx) return;
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    engOsc = actx.createOscillator(); engOsc.type = 'sawtooth';
    const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
    engGain = actx.createGain(); engGain.gain.value = 0;
    engOsc.connect(f).connect(engGain).connect(actx.destination); engOsc.start();
  } catch (e) { actx = null; }
}
addEventListener('pointerdown', audioInit);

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
  if (!actx) return;
  const t = actx.currentTime, player = game.player;
  engOsc.frequency.setTargetAtTime(50 + Math.abs(player.speed) * 3 + (player.boost > 0 ? 35 : 0), t, 0.05);
  engGain.gain.setTargetAtTime(muted || game.paused ? 0 : 0.035, t, 0.1);
}
