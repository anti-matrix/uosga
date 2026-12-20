// ================= CONFIG =================
export const W = 18;          // road width
export const N = 1200;        // track samples
export const LAPS = 3;
export const ACC = 28, BRAKE = 45, DRAG = 10, TURN = 2.1;
export const ICON = { missile: '🚀', nitro: '🔥', mine: '💣' };

// ---- input ----
export const STICK_DEADZONE = 0.15;   // radial deadzone on the left stick (fraction of full tilt)
export const STEER_CURVE = 1.6;       // response curve exponent: >1 = gentler steering near the centre
export const TRIGGER_DEADZONE = 0.05; // analog triggers below this count as released
export const NAV_THRESHOLD = 0.5;     // stick tilt that counts as a menu up/down/left/right press

// ---- rumble (dual-rumble magnitudes 0..1, duration in ms) ----
export const RUMBLE = {
  hit:    { strong: 1.0,  weak: 1.0,  ms: 350 },  // hit by a missile or mine
  scrape: { strong: 0.0,  weak: 0.22, ms: 120 },  // scraping a wall (repeated while scraping)
  turbo:  { strong: 0.35, weak: 0.7,  ms: 160 },  // drift turbo fires (doubled duration for a max turbo)
  nitro:  { strong: 0.55, weak: 0.55, ms: 380 },  // nitro item
};
