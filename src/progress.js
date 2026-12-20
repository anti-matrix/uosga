// ================= PROGRESS =================
// Unlocked tracks and best times, saved in localStorage. A podium finish (top 3) unlocks the next track.
// Add ?unlockall to the URL to try every track without unlocking them.
import { TRACKS } from './tracks.js';

const KEY = 'uosga.progress';
export const progress = { unlocked: 1, best: {}, bestLap: {} };
try { Object.assign(progress, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* defaults */ }
const unlockAll = /[?&]unlockall\b/.test(location.search);
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(progress)); } catch (e) { /* ignore */ } };

export const isUnlocked = i => unlockAll || i < progress.unlocked;

// returns { newBest, newBestLap, unlockedNext }
export function recordResult(i, place, time, bestLap, canUnlock = true) {
  const id = TRACKS[i].id, out = { newBest: false, newBestLap: false, unlockedNext: false };
  if (!(progress.best[id] <= time)) { progress.best[id] = time; out.newBest = true; }
  if (bestLap && !(progress.bestLap[id] <= bestLap)) { progress.bestLap[id] = bestLap; out.newBestLap = true; }
  if (canUnlock && place <= 3 && i + 1 < TRACKS.length && progress.unlocked < i + 2) { progress.unlocked = i + 2; out.unlockedNext = true; }
  save();
  return out;
}
