# UOSGA

UOSGA (project name `uosga`) is a 3D kart racing prototype in the browser, built with Three.js. All graphics and sounds are generated in code, so the project has no asset files.

## Tracks

Pick a mode after **Race**:
- **Arcade**: the five tracks are levels, each with faster rivals. Finish in the top 3 to unlock the next one.
- **Free race · Easy / Medium / Hard**: any track, with the rivals at the difficulty you pick. Even Easy is tougher than the second Arcade level.

Best times are saved in the browser.

## Items

Eight karts race. Drive through the **?** boxes for an item, then use it with **E** (X/Y on a controller). The further back you are, the better the catch-up items you get.

| Item | What it does |
|---|---|
| Missile | Flies along the track and homes in on the next kart ahead, from up to 60% of a lap away |
| Nitro tank | Big boost with blue nitrous flames |
| Mine | Dropped behind you |
| Cannonball | Fires straight where your kart points and bounces off walls twice. Careful: it can hit you on the way back |
| Time clock | Everyone else runs at half speed for 4.5 s |
| Shield | Bubble that blocks the next hit for 10 s |
| Seeker | Back of the pack only: flies over everyone to the leader and blasts the karts around them |

| # | Track | Difficulty | What's there |
|---|---|---|---|
| 1 | Green Valley | ★☆☆☆☆ | Flat meadow circuit, the original layout with a wider road |
| 2 | Sunset Canyon | ★★☆☆☆ | Desert hills, kicker-ramp jumps, rock and barrel bumpers, tar slicks |
| 3 | Frost Peak | ★★★☆☆ | A climb to 50 m, slippery ice, swinging pendulums, a portal off the summit |
| 4 | Lava Forge | ★★★★☆ | Road over a lava sea, gap jumps, sliding pistons, spinning bars, a portal and a shortcut portal |
| 5 | Star Circuit | ★★★★★ | Floating neon road in space, three gap jumps, jump pads, every hazard, two portals and two shortcuts |

Tips: hold drift through corners for a turbo, hit the boost strip before a gap at full speed, and look for the small orange portals: they are shortcuts.
Add `?unlockall` to the address to open every Arcade track without unlocking them.

## Run

```bash
npm install
npm run dev
```

Then open the address Vite prints (usually http://localhost:5173).

`npm run build` creates a static version in `dist/`.

## Controls

| Action | Keyboard | Gamepad (standard / Xbox-style) |
|---|---|---|
| Accelerate | W / ↑ | A, or RT (analog: partial throttle) |
| Brake / reverse | S / ↓ | B, or LT (analog) |
| Steer | A, D / ←, → | Left stick (with deadzone and response curve) or D-pad |
| Drift (hold, release for turbo) | Space / Shift | RB or LB |
| Use item | E | X or Y |
| Back to track | R | Back / Select |
| Pause menu | Esc / P | Start |
| Restart after the race | Enter | Start |
| Mute | M | (pause menu) |

**Pause menu**: Resume, Restart, Change track, Controls & sensitivity, Rumble on/off, Sound on/off.
**Sensitivity**: Controls screen → Controller / Keyboard sensitivity (1–10, default 5). Lower = gentler steering, higher = sharper. Saved in the browser. Navigate with the arrow keys / W, S + Enter + Esc,
or with the D-pad or stick + A + B. The mouse works too.

**Controllers**
- Browsers only expose a gamepad to the page after you press a button on it while the page is open.
- Controllers with the standard mapping (Xbox / XInput pads, most modern pads in Chrome, Edge and Firefox) work out of the box.
- Other controllers open a short setup screen the first time they connect ("Press the button for Accelerate…").
  The layout is saved per controller in the browser (localStorage) and loaded automatically next time.
  You can redo it any time from Pause → Controls → Remap controller. "Reset controller to default" removes a saved layout.
- Plugging in or unplugging a controller shows a message. Unplugging the controller in use pauses the race.
- Rumble works in Chrome and Edge (dual-rumble): a strong buzz when a missile or mine hits you, a light buzz while you scrape a wall,
  a pulse when a drift turbo fires and a medium one on nitro. Turn it off in the pause menu.

See `CLAUDE.md` for how the code is organised.
