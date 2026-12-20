# UOSGA

UOSGA (project name `uosga`) is a 3D kart racing prototype in the browser, built with Three.js. All graphics and sounds are generated in code, so the project has no asset files.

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

**Pause menu**: Resume, Restart, Controls, Rumble on/off, Sound on/off. Navigate with the arrow keys / W, S + Enter + Esc,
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
