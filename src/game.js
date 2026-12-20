// ================= SHARED RACE STATE =================
// Mutable state shared between modules. Modules change properties of this object;
// they never reassign imported bindings.
export const game = {
  state: 'countdown',   // 'countdown' | 'race'  (finished is per racer)
  raceTime: 0,
  countdown: 3.6,
  lastCount: 4,
  shake: 0,             // camera shake amount
  racers: [],           // all racers, filled by createRacers() in racer.js
  player: null,
  paused: false,        // pause menu open: simulation frozen
  net: null,
  aiMode: null,         // online: AI level chosen by the host (overrides settings.mode)
  bandRef: null,        // online: the kart AI rubber-banding follows (leading human); null = the player            // online race in progress: the host or client object from src/net (null offline)
};

// Tiny event bus so game logic can announce things (hit, turbo, nitro) without knowing
// who listens (rumble, later maybe sound or HUD effects).
const listeners = {};
export const events = {
  on(name, fn) { (listeners[name] ||= []).push(fn); },
  emit(name, ...args) { for (const fn of listeners[name] || []) fn(...args); },
};
