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

| Action | Keyboard | Gamepad |
|---|---|---|
| Accelerate | W / ↑ | A or RT |
| Brake / reverse | S / ↓ | B or LT |
| Steer | A, D / ←, → | Left stick or D-pad |
| Drift (hold, release for turbo) | Space / Shift | RB or LB |
| Use item | E | X or Y |
| Back to track | R | — |
| Mute | M | — |
| Restart after the race | Enter | Start |

See `CLAUDE.md` for how the code is organised.
