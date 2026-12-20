// ================= SETTINGS =================
// Player preferences saved in localStorage (wrapped in try/catch: storage can be blocked).
import { SENS_DEFAULT, MODES } from './config.js';

const KEY = 'uosga.settings';
// mode: 'arcade' (level progression) or a free-race AI difficulty: 'easy' | 'medium' | 'hard'
// name: shown to other players online
export const settings = { rumble: true, padSens: SENS_DEFAULT, keySens: SENS_DEFAULT, mode: 'arcade', name: '' };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* defaults */ }
if (!MODES.includes(settings.mode)) settings.mode = 'arcade';
if (typeof settings.name !== 'string') settings.name = '';
settings.name = settings.name.replace(/[^A-Za-z0-9 _.-]/g, '').slice(0, 12);
export function saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ } }
