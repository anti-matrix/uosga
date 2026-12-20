// ================= SHARED RACE STATE =================
// Mutable state shared between modules. Modules change properties of this object;
// they never reassign imported bindings.
export const game = {
  state: 'countdown',   // 'countdown' | 'race'
  raceTime: 0,
  countdown: 3.6,
  lastCount: 4,
  shake: 0,             // camera shake amount
  racers: [],           // all racers, filled by createRacers() in racer.js
  player: null,
};
