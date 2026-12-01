// Host layer — hand-rolled per ADR 0001 (no frameworks).
// Everything the game *does* is decided above the seam in src/core.
// This file only: feeds commands into step() each frame, reads the World,
// and paints it. Verified by typecheck, build, and play.

import { createWorld, type World } from "./core/world";
import { step, type Command } from "./core/step";
import {
  FIELD_WIDTH,
  FIELD_HEIGHT,
  PADDLE_BASELINE_Y,
  PADDLE_HEIGHT,
  BALL_RADIUS,
  PADDLE_SPEED,
} from "./core/layout";

const canvas = document.querySelector<HTMLCanvasElement>("#field")!;
const ctx = canvas.getContext("2d")!;

// The core advances at fixed 60 Hz time slices; the rAF loop accumulates
// elapsed wall time and calls step() once per slice, so the game plays at
// the same speed on any display refresh rate.
const DT_MS = 1000 / 60;
const SEED = 20260101;

let world = createWorld(SEED);
let accumulatorMs = 0;
let lastFrame = performance.now();

// -- letterboxing: fit the 4:3 field into the window, centred --
function fitToWindow() {
  const dpr = window.devicePixelRatio || 1;
  const scale = Math.min(
    window.innerWidth / FIELD_WIDTH,
    window.innerHeight / FIELD_HEIGHT
  );
  canvas.width = Math.floor(FIELD_WIDTH * scale * dpr);
  canvas.height = Math.floor(FIELD_HEIGHT * scale * dpr);
  canvas.style.width = `${Math.floor(FIELD_WIDTH * scale)}px`;
  canvas.style.height = `${Math.floor(FIELD_HEIGHT * scale)}px`;
  ctx.setTransform(canvas.width / FIELD_WIDTH, 0, 0, canvas.height / FIELD_HEIGHT, 0, 0);
}
window.addEventListener("resize", fitToWindow);
fitToWindow();

// -- input: keyboard + pointer below the seam, both mapped to commands --
const keys = { left: false, right: false };
// The pointer's latest x in field coordinates. It only drives the Paddle
// while it has been moving recently, so keyboard is not shadowed by a
// mouse that went still.
let pointerX: number | null = null;
let pointerMovedAt = 0;
const POINTER_WINDOW_MS = 150;

window.addEventListener("keydown", (e) => {
  const pressed = (k: string) => e.key === k;
  if (pressed("ArrowLeft") || pressed("a")) keys.left = true;
  if (pressed("ArrowRight") || pressed("d")) keys.right = true;
  const tapped =
    pressed(" ") || pressed("ArrowUp") || pressed("w") || pressed("Enter");
  if (tapped) {
    if (world.state === "title")
      world = step(world, [{ kind: "start" }], DT_MS).world;
    else if (world.state === "serving")
      world = step(world, [{ kind: "serve" }], DT_MS).world;
    else if (world.state === "game-over")
      world = step(world, [{ kind: "new-run" }], DT_MS).world;
    e.preventDefault();
  }
  if (pressed("ArrowLeft") || pressed("ArrowRight")) e.preventDefault();
});
window.addEventListener("keyup", (e) => {
  if (e.key === "ArrowLeft" || e.key === "a") keys.left = false;
  if (e.key === "ArrowRight" || e.key === "d") keys.right = false;
});

canvas.addEventListener("pointermove", (e) => {
  const rect = canvas.getBoundingClientRect();
  // map the pointer from CSS pixels into field coordinates
  pointerX = ((e.clientX - rect.left) / rect.width) * FIELD_WIDTH;
  pointerMovedAt = performance.now();
});

canvas.addEventListener("pointerdown", () => {
  if (world.state === "title")
    world = step(world, [{ kind: "start" }], DT_MS).world;
  else if (world.state === "serving")
    world = step(world, [{ kind: "serve" }], DT_MS).world;
  else if (world.state === "game-over")
    world = step(world, [{ kind: "new-run" }], DT_MS).world;
});



// -- rendering --
const INK = "#e8e6e3"; // Mirai white-ink on paper
const ACCENT = "#d94f30"; // Mirai accent red (serve dot, title underline)

function draw(w: World) {
  ctx.clearRect(0, 0, FIELD_WIDTH, FIELD_HEIGHT);

  // Paddle — a short ink bar resting on the baseline.
  ctx.fillStyle = INK;
  ctx.fillRect(
    w.paddle.x - w.paddle.width / 2,
    PADDLE_BASELINE_Y - PADDLE_HEIGHT,
    w.paddle.width,
    PADDLE_HEIGHT
  );

  // Ball — the ink dot.
  ctx.beginPath();
  ctx.arc(w.ball.x, w.ball.y, BALL_RADIUS, 0, Math.PI * 2);
  ctx.fill();

  // HUD — score left, lives right (spec #1).
  ctx.font = "600 28px system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = INK;
  ctx.fillText(`score ${w.score}`, 24, 36);
  ctx.textAlign = "right";
  ctx.fillText("lives " + "●".repeat(w.lives), FIELD_WIDTH - 24, 36);
  ctx.textAlign = "left";

  // State overlays — the Title, the Serve hint, and the Game Over line
  // are all painted host-side; the core only knows the state.
  ctx.textAlign = "center";
  if (w.state === "title") {
    ctx.font = "700 72px system-ui, sans-serif";
    ctx.fillText("brick breaker", FIELD_WIDTH / 2, FIELD_HEIGHT / 2 - 60);
    ctx.font = "400 30px system-ui, sans-serif";
    ctx.fillText("— mirais —", FIELD_WIDTH / 2, FIELD_HEIGHT / 2);
    ctx.font = "400 24px system-ui, sans-serif";
    ctx.fillText("tap or press space to start", FIELD_WIDTH / 2, FIELD_HEIGHT / 2 + 64);
  } else if (w.state === "serving") {
    ctx.font = "400 24px system-ui, sans-serif";
    ctx.fillText("tap or press space to serve", FIELD_WIDTH / 2, FIELD_HEIGHT / 2);
    // the accent dot waits on the paddle's tip
    ctx.fillStyle = ACCENT;
    ctx.beginPath();
    ctx.arc(w.ball.x, w.ball.y, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fill();
  } else if (w.state === "game-over") {
    ctx.font = "700 56px system-ui, sans-serif";
    ctx.fillText("game over", FIELD_WIDTH / 2, FIELD_HEIGHT / 2 - 30);
    ctx.font = "400 26px system-ui, sans-serif";
    ctx.fillText(
      `final score ${w.score}`,
      FIELD_WIDTH / 2,
      FIELD_HEIGHT / 2 + 22
    );
    ctx.fillText("tap or press space for a new run", FIELD_WIDTH / 2, FIELD_HEIGHT / 2 + 64);
  }
  ctx.textAlign = "left";
  ctx.fillStyle = INK;
}

// -- the loop: fixed-timestep core, 60 Hz, on any display rate --
function frame(now: number) {
  accumulatorMs += now - lastFrame;
  lastFrame = now;
  // A backgrounded tab can accumulate minutes of wall time; catch up at most
  // five slices, no burst.
  accumulatorMs = Math.min(accumulatorMs, 5 * DT_MS);

  while (accumulatorMs >= DT_MS) {
    const commands: Command[] = [];
    if (world.state === "serving" || world.state === "playing") {
      if (keys.left) commands.push({ kind: "paddle-move", dx: -PADDLE_SPEED * (DT_MS / 1000) });
      if (keys.right) commands.push({ kind: "paddle-move", dx: PADDLE_SPEED * (DT_MS / 1000) });
      if (
        pointerX !== null &&
        now - pointerMovedAt < POINTER_WINDOW_MS
      ) {
        commands.push({ kind: "paddle-move", dx: pointerX - world.paddle.x });
      }
    }
    const result = step(world, commands, DT_MS);
    world = result.world;
    accumulatorMs -= DT_MS;
  }

  draw(world);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
