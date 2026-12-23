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
// sensitivity 1..10. Geometric: every step changes the feel by the same ratio, and 10 is full lock.
// SENS_V: bump when the scale changes meaning; saved levels from an older scale go back to the default.
export const SENS_DEFAULT = 5, SENS_V = 2;
export const sensGain = s => 0.6 * (1 / 0.6) ** ((s - 5) / 5);    // share of full lock: 1 → 0.40, 5 → 0.6, 10 → 1.0
export const keySteerRate = s => 6.4 * 2.5 ** ((s - 5) / 5);      // keyboard steer ramp (full lock per second): 3.1, 6.4, 16
// touch (touch.js). dead: degrees of tilt ignored around level · curve: as STEER_CURVE · smooth: seconds
// the tilt reading is averaged over · seam: half width (px) of the strip between the pedals that presses both
export const TILT = { dead: 2, curve: 1.4, smooth: 0.06, seam: 14 };
export const tiltFull = s => 30 * 0.6 ** ((s - 5) / 5);           // degrees of tilt for full lock: 1 → 45, 5 → 30, 10 → 18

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

// ---- graphics setting ----
// ratio: cap on the device pixel ratio · shadow: shadow map size · post: HDR, bloom, grading (post.js)
// samples: antialiasing · density: share of the scenery (trees, grass, rocks)
export const GFX = {
  low:    { ratio: 1,    shadow: 1024, post: false, samples: 0, density: 0.5 },
  medium: { ratio: 1.25, shadow: 2048, post: true,  samples: 4, density: 1 },
  high:   { ratio: 2,    shadow: 4096, post: true,  samples: 4, density: 1.5 },
};
export const GFX_NAME = { low: 'Low', medium: 'Medium', high: 'High' };

// ---- karts: the eight looks. Single-player: index PLAYER_KART is yours, the rest are AI rivals in
// this grid order. Online: each player picks one (unique per room); max = AI base top speed.
export const KARTS = [
  { name: 'Blaze', color: 0xe8283a, suit: 0x222222, number: 3, max: 41 },
  { name: 'Viper', color: 0x8a2be2, suit: 0x111111, number: 2, max: 40.8 },
  { name: 'Moss',  color: 0x2fbf4f, suit: 0xffffff, number: 5, max: 40 },
  { name: 'Sunny', color: 0xffd400, suit: 0x222222, number: 4, max: 40.6 },
  { name: 'Bolt',  color: 0x2f7bff, suit: 0xffd400, number: 9, max: 40.5 },
  { name: 'Comet', color: 0xff7a00, suit: 0x2255ff, number: 7, max: 40.4, char: 'comet' },
  { name: 'Nova',  color: 0xff4fa0, suit: 0xffffff, number: 6, max: 40.2 },
  { name: 'Rook',  color: 0x8a8f99, suit: 0xe8283a, number: 8, max: 39.8 },
];
export const PLAYER_KART = 5, PLAYER_MAX = 44;   // human karts always use PLAYER_MAX

// ---- online (src/net) ----
// proto: bump when the network protocol changes; peers with another version are refused.
export const NET = { proto: 3, maxRacers: 8, sendHz: 20, interpMs: 100, peerPrefix: 'uosga-' };
// WebRTC ICE servers: Google's public STUN, plus an optional fixed TURN server from Vite env vars
// (VITE_TURN_URL may list several URLs separated by commas; these end up readable in the bundle).
// Without them the game asks TURN_API (the Vercel function api/turn.js) for short-lived TURN
// credentials. Some networks (symmetric NAT, strict firewalls) can only connect through TURN.
const ENV = import.meta.env || {};
export const TURN_API = ENV.VITE_TURN_API === 'off' ? '' : ENV.VITE_TURN_API || '/api/turn';
export const ICE_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ...(ENV.VITE_TURN_URL ? [{ urls: ENV.VITE_TURN_URL.split(',').map(s => s.trim()), username: ENV.VITE_TURN_USER || '', credential: ENV.VITE_TURN_PASS || '' }] : []),
];
