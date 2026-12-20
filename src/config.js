// ================= CONFIG =================
export const N = 1600;        // track samples per lap (every track)
export const REF_SPACING = 1.38; // sample spacing the original tuning was made for; see track.k
export const ACC = 28, BRAKE = 45, DRAG = 10, TURN = 2.1;
export const GRAVITY = 25;    // used for hops, jumps and falling

// ---- input ----
export const STICK_DEADZONE = 0.15;   // radial deadzone on the left stick (fraction of full tilt)
export const STEER_CURVE = 1.6;       // response curve exponent: >1 = gentler steering near the centre
export const TRIGGER_DEADZONE = 0.05; // analog triggers below this count as released
export const NAV_THRESHOLD = 0.5;     // stick tilt that counts as a menu up/down/left/right press
// sensitivity 1..10 (default 5 = unchanged feel). Multiplies steering; full lock is never exceeded.
export const SENS_DEFAULT = 5;
export const sensGain = s => 0.5 + 0.1 * s;            // 1 → 0.6, 5 → 1.0, 10 → 1.5
export const keySteerRate = s => 4 + 2.4 * s;          // keyboard steer ramp speed (full lock per second)

// ---- rumble (dual-rumble magnitudes 0..1, duration in ms) ----
export const RUMBLE = {
  hit:    { strong: 1.0,  weak: 1.0,  ms: 350 },  // hit by a missile, mine or hazard
  scrape: { strong: 0.0,  weak: 0.22, ms: 120 },  // scraping a wall (repeated while scraping)
  turbo:  { strong: 0.35, weak: 0.7,  ms: 160 },  // drift turbo fires (doubled duration for a max turbo)
  nitro:  { strong: 0.55, weak: 0.55, ms: 380 },  // nitro item
  land:   { strong: 0.6,  weak: 0.3,  ms: 140 },  // hard landing after a jump
  warp:   { strong: 0.2,  weak: 0.6,  ms: 300 },  // through a portal
  slowed: { strong: 0.5,  weak: 0.1,  ms: 600 },  // another racer used the time clock
};

// AI difficulty for free races (arcade mode uses each track's own aiSpeed / aiShortcut instead).
// Benchmark: Easy is clearly faster than arcade track 2 (Sunset Canyon), which was too easy.
// speed: added to every AI kart's base top speed (40–41; the player's is 44)
// bend: how much the AI slows for bends (0.35 = up to 35 % slower) · wander: how far it drifts off
// the racing line (1 = whole road) · band: rubber-band range [behind the player, ahead of the player]
// in speed units · shortcut: chance to take a shortcut portal · items: delay before using an item (s)
export const AI_LEVELS = {
  easy:   { speed: 6.5,  bend: 0.24, wander: 0.55, band: [-2, 4],   shortcut: 0.25, items: [1, 3] },
  medium: { speed: 8.5,  bend: 0.19, wander: 0.4,  band: [-1.5, 5], shortcut: 0.5,  items: [0.7, 2] },
  hard:   { speed: 10.5, bend: 0.14, wander: 0.25, band: [-1, 6],   shortcut: 0.85, items: [0.4, 1.2] },
};
export const MODES = ['arcade', 'easy', 'medium', 'hard'];
export const MODE_NAME = { arcade: 'Arcade', easy: 'Easy', medium: 'Medium', hard: 'Hard' };
