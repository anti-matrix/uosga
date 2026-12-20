// ================= CONFIG =================
export const N = 1600;        // track samples per lap (every track)
export const REF_SPACING = 1.38; // sample spacing the original tuning was made for; see track.k
export const ACC = 28, BRAKE = 45, DRAG = 10, TURN = 2.1;
export const GRAVITY = 25;    // used for hops, jumps and falling
export const ICON = { missile: '🚀', nitro: '🔥', mine: '💣' };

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
};
