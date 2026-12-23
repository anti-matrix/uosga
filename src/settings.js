// ================= SETTINGS =================
// Player preferences saved in localStorage (wrapped in try/catch: storage can be blocked).
import { SENS_DEFAULT, SENS_V, MODES, GFX } from './config.js';

const KEY = 'uosga.settings';
// mode: 'arcade' (level progression) or a free-race AI difficulty: 'easy' | 'medium' | 'hard'
// steer: phones, 'tilt' or 'buttons' (tilt falls back to buttons without a sensor)
// gfx: graphics 'low' | 'medium' | 'high' (GFX in config.js)
// name: shown to other players online
export const settings = { rumble: true, padSens: SENS_DEFAULT, keySens: SENS_DEFAULT, touchSens: SENS_DEFAULT, steer: 'tilt', mode: 'arcade', gfx: 'medium', name: '' };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* defaults */ }
if (settings.sensV !== SENS_V) Object.assign(settings, { padSens: SENS_DEFAULT, keySens: SENS_DEFAULT, sensV: SENS_V });
if (!MODES.includes(settings.mode)) settings.mode = 'arcade';
if (!Object.hasOwn(GFX, settings.gfx)) settings.gfx = 'medium';
if (settings.steer !== 'buttons') settings.steer = 'tilt';
if (typeof settings.name !== 'string') settings.name = '';
settings.name = settings.name.replace(/[^A-Za-z0-9 _.-]/g, '').slice(0, 12);
export function saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ } }
