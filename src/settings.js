// ================= SETTINGS =================
// Player preferences saved in localStorage (wrapped in try/catch: storage can be blocked).
import { SENS_DEFAULT, MODES } from './config.js';

const KEY = 'uosga.settings';
// mode: 'arcade' (level progression) or a free-race AI difficulty: 'easy' | 'medium' | 'hard'
export const settings = { rumble: true, padSens: SENS_DEFAULT, keySens: SENS_DEFAULT, mode: 'arcade' };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* defaults */ }
if (!MODES.includes(settings.mode)) settings.mode = 'arcade';
export function saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ } }
