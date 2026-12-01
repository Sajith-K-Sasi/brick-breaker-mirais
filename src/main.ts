// Host layer — hand-rolled per ADR 0001 (no frameworks).
// Everything the game *does* is decided above the seam in src/core.
// This file only: feeds commands into step() each frame, reads the World,
// and paints it. Verified by typecheck, build, and play.

import { createWorld, type World } from "./core/world";
import { step, type Command } from "./core/step";
import {
  FIELD_WIDTH,
  FIELD_HEIGHT,
  GRID_X,
  GRID_Y,
  GRID_COLS,
  GRID_ROWS,
  BRICK_WIDTH,
  BRICK_HEIGHT,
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

// The Best score is the only thing the host persists (spec #1): the core
// is pure, so the host reads and writes localStorage.
const BEST_KEY = "mirai-brick-breaker:best";
let best = 0;
try {
  best = Number(localStorage.getItem(BEST_KEY)) || 0;
} catch {
  best = 0;
}
// Idempotent: once the Best is recorded, the score can no longer beat it.
const recordBest = (score: number) => {
  if (score > best) {
    best = score;
    try {
      localStorage.setItem(BEST_KEY, String(best));
    } catch {
      // persistence is a nicety; play on without it
    }
  }
};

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
// The pointer's latest x in field coordinates. Consumed on the next slice,
// so the Paddle only reacts when the pointer actually moves and keyboard
// is never shadowed by a still mouse.
let pointerX: number | null = null;

// One input, three meanings: a start from the title, a serve while
// serving, a new Run from game over. The core still accepts or rejects
// whatever arrives.
function tap() {
  if (world.state === "title")
    world = step(world, [{ kind: "start" }], DT_MS).world;
  else if (world.state === "serving")
    world = step(world, [{ kind: "serve" }], DT_MS).world;
  else if (world.state === "game-over")
    world = step(world, [{ kind: "new-run" }], DT_MS).world;
}

window.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft") keys.left = true;
  if (e.key === "ArrowRight") keys.right = true;
  if (e.key === " ") tap();
  // the canvas owns the arrows and the space bar, not the page scroll
  if (e.key === " " || e.key === "ArrowLeft" || e.key === "ArrowRight") e.preventDefault();
});
window.addEventListener("keyup", (e) => {
  if (e.key === "ArrowLeft") keys.left = false;
  if (e.key === "ArrowRight") keys.right = false;
});

canvas.addEventListener("pointermove", (e) => {
  const rect = canvas.getBoundingClientRect();
  // map the pointer from CSS pixels into field coordinates
  pointerX = ((e.clientX - rect.left) / rect.width) * FIELD_WIDTH;
});
canvas.addEventListener("pointerdown", tap);

// -- rendering --
const LIGHT = "#e8ecf4";
const MUTED = "#7c8aa0";
const ACCENT = "#d94f30"; // the waiting Ball's dot

function draw(w: World) {
  // Field background.
  ctx.fillStyle = "#14161f";
  ctx.fillRect(0, 0, FIELD_WIDTH, FIELD_HEIGHT);

  // Field frame.
  ctx.strokeStyle = "#3a4356";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, FIELD_WIDTH - 2, FIELD_HEIGHT - 2);

  // Brick grid area — the Bricks of the coming Levels will fill it
  // (ticket #5); for now it is a quiet placeholder.
  const gridW = GRID_COLS * BRICK_WIDTH;
  const gridH = GRID_ROWS * BRICK_HEIGHT;
  ctx.fillStyle = "#1d2230";
  ctx.fillRect(GRID_X, GRID_Y, gridW, gridH);
  ctx.strokeStyle = "#2b3245";
  ctx.lineWidth = 1;
  ctx.strokeRect(GRID_X, GRID_Y, gridW, gridH);
  for (let c = 1; c < GRID_COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(GRID_X + c * BRICK_WIDTH, GRID_Y);
    ctx.lineTo(GRID_X + c * BRICK_WIDTH, GRID_Y + gridH);
    ctx.stroke();
  }
  for (let r = 1; r < GRID_ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(GRID_X, GRID_Y + r * BRICK_HEIGHT);
    ctx.lineTo(GRID_X + gridW, GRID_Y + r * BRICK_HEIGHT);
    ctx.stroke();
  }

  // Paddle baseline.
  ctx.strokeStyle = "#4c5a75";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, PADDLE_BASELINE_Y);
  ctx.lineTo(FIELD_WIDTH, PADDLE_BASELINE_Y);
  ctx.stroke();

  // HUD top strip — score left, level centre, lives right (spec #1).
  ctx.fillStyle = LIGHT;
  ctx.font = "600 18px system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(`score ${w.score}`, 24, 20);
  ctx.textAlign = "center";
  ctx.fillText(`level ${w.level}`, FIELD_WIDTH / 2, 20);
  // Lives as small ball icons.
  for (let i = 0; i < w.lives; i++) {
    ctx.beginPath();
    ctx.arc(FIELD_WIDTH - 24 - i * 18, 20, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.textAlign = "left";

  // Paddle — a short bar resting on the baseline.
  ctx.fillStyle = LIGHT;
  ctx.fillRect(
    w.paddle.x - w.paddle.width / 2,
    PADDLE_BASELINE_Y - PADDLE_HEIGHT,
    w.paddle.width,
    PADDLE_HEIGHT
  );

  // Ball — a dot. While serving it waits on the Paddle in accent.
  ctx.fillStyle = w.state === "serving" ? ACCENT : LIGHT;
  ctx.beginPath();
  ctx.arc(w.ball.x, w.ball.y, BALL_RADIUS, 0, Math.PI * 2);
  ctx.fill();

  // State overlays — the Title, the Serve hint, and the Game Over lines
  // are painted host-side; the core only knows the state.
  ctx.textAlign = "center";
  if (w.state === "title") {
    ctx.fillStyle = LIGHT;
    ctx.font = "700 48px system-ui, sans-serif";
    ctx.fillText("MIRAI Brick Breaker", FIELD_WIDTH / 2, 220);
    ctx.fillStyle = MUTED;
    ctx.font = "400 20px system-ui, sans-serif";
    ctx.fillText(`best ${best}`, FIELD_WIDTH / 2, 265);
    ctx.fillText("mouse or ← → — move the paddle", FIELD_WIDTH / 2, 305);
    ctx.fillText("click or space — serve the ball", FIELD_WIDTH / 2, 330);
    ctx.fillStyle = LIGHT;
    ctx.font = "400 24px system-ui, sans-serif";
    ctx.fillText("click or press space to start", FIELD_WIDTH / 2, 390);
  } else if (w.state === "serving") {
    ctx.fillStyle = MUTED;
    ctx.font = "400 20px system-ui, sans-serif";
    ctx.fillText("click or press space to serve", FIELD_WIDTH / 2, 540);
  } else if (w.state === "game-over") {
    ctx.fillStyle = LIGHT;
    ctx.font = "700 56px system-ui, sans-serif";
    ctx.fillText("game over", FIELD_WIDTH / 2, 250);
    ctx.font = "400 24px system-ui, sans-serif";
    ctx.fillText(`final score ${w.score}`, FIELD_WIDTH / 2, 300);
    ctx.fillStyle = MUTED;
    ctx.font = "400 20px system-ui, sans-serif";
    ctx.fillText(`best ${best}`, FIELD_WIDTH / 2, 335);
    ctx.fillText("click or press space for a new run", FIELD_WIDTH / 2, 380);
  }
  ctx.textAlign = "left";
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
      if (pointerX !== null) {
        commands.push({ kind: "paddle-move", dx: pointerX - world.paddle.x });
        pointerX = null;
      }
    }
    const result = step(world, commands, DT_MS);
    world = result.world;
    accumulatorMs -= DT_MS;
  }

  if (world.state === "game-over") recordBest(world.score);
  draw(world);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
