# MIRAI Brick Breaker

A polished classic brick breaker for the modern browser: a Paddle, a Ball, a grid of Bricks, power-ups, lives, and a score — hand-rolled on TypeScript + HTML5 Canvas with no game framework (see ADR-0001).

This repo is under active development; this ticket boots the deterministic core seam and a runnable skeleton.

## Running

Requires Node.js.

```sh
npm install
npm run dev
```

`npm run dev` opens the game on <http://localhost:5173> — a letterboxed 4:3 (800×600) Field.

Other scripts:

```sh
npm run build    # typecheck (strict) and compile to dist/
npm run test     # headless vitest suite against the core
npm run preview  # serve the production build
```

## Controls

- **Click or press Space** — start a Run from the title screen.
- **Click or press Space** — launch the Ball (Serve) while serving.

Further controls (paddle movement, pause, mute) arrive with the physics and flow tickets.

## Summary of decisions

- **Stack**: TypeScript in strict mode, Vite, HTML5 Canvas 2D. No game framework — the loop, physics, and collision are hand-rolled in small pure modules (ADR-0001).
- **One deterministic core** owns all decidable state. It advances via a pure `step` function: `(world, commands, fixed time slice) → (world, events)`. The seeded RNG is part of the world (a mulberry32 state), so `step` is a pure function of its inputs. No DOM, no clocks, no `Math.random` anywhere in `src/core/` — every later ticket plugs into the same seam.
- **Field**: 800×600 internal resolution (4:3), scaled uniformly to the window by the host and letterboxed when the window is not 4:3. Layout constants live in `src/core/layout.ts` so the renderer and the upcoming physics share one source of truth.
- **Rendering, audio, and input are thin layers** below the seam: the host maps input to commands, feeds them in, and consumes the State and event list — every game decision is made by the core.
- **Testing**: headless vitest unit tests drive the core with a fixed time slice and a fixed seed, asserting only on observable behaviour (State, emitted events). No canvas mocking, no e2e — rendering is verified by playing.

## Repository layout

```
index.html          entry page with the 800×600 canvas
src/main.ts         host layer: DOM, input mapping, loop, renderer
src/core/world.ts   World, State, seeded RNG
src/core/step.ts    the pure step function: commands in, world + events out
src/core/layout.ts  Field and brick-grid layout constants
src/core/step.test.ts  headless seam tests
docs/adr/           architecture decision records
GLOSSARY.md         domain language
```
