// ================= SETTINGS =================
// Player preferences saved in localStorage (wrapped in try/catch: storage can be blocked).
import { SENS_DEFAULT } from './config.js';

const KEY = 'uosga.settings';
export const settings = { rumble: true, padSens: SENS_DEFAULT, keySens: SENS_DEFAULT };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* defaults */ }
export function saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ } }
