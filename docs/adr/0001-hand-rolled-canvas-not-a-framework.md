# Hand-rolled canvas rendering and game loop, no game framework

We build MIRAI Brick Breaker on TypeScript + HTML5 Canvas 2D + Vite with no game framework: the game loop, physics, and collision are hand-rolled in small pure modules. The game is small (one paddle, at most three balls, a brick grid) and a framework would add dependencies, a learning surface, and abstraction we don't need, while hand-rolled modules keep physics deterministic and unit-testable headlessly (vitest, no DOM).

## Considered Options

- **Phaser / Pixi** — scene management and sprite batching that this game doesn't need, plus a locked-in API shape.
- **Pygame** — desktop-only; the game must be shareable as a link in the browser.
- **Tauri / Electron** — packaging overhead for a target that is the browser game itself.
