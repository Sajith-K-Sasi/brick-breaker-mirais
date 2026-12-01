// Thin host layer above the core seam: the DOM, the input mapping, the game
// loop, and the renderer. It maps input to commands, feeds them in, and
// consumes State and events out — every game decision is made by the core
// (ADR-0001).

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
} from "./core/layout";

const DT_MS = 1000 / 60;
const SEED = 42;

const canvas = document.getElementById("field") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;

let world: World = createWorld(SEED);
const pendingCommands: Command[] = [];

// Input mapping: click or space becomes the command for the current State —
// a start from the title, a serve while serving. The core still accepts or
// rejects whatever arrives.
const enqueueCommand = () => {
  if (world.state === "title") pendingCommands.push({ kind: "start" });
  else if (world.state === "serving") pendingCommands.push({ kind: "serve" });
};

window.addEventListener("keydown", (e) => {
  if (e.code === "Space") {
    e.preventDefault();
    enqueueCommand();
  }
});
canvas.addEventListener("mousedown", enqueueCommand);

// The 800x600 (4:3) Field scales uniformly to the window, letterboxed when
// the window is not 4:3. Computed in JS so it works in every modern browser.
const resize = () => {
  const scale = Math.min(window.innerWidth / FIELD_WIDTH, window.innerHeight / FIELD_HEIGHT);
  canvas.style.width = `${Math.floor(FIELD_WIDTH * scale)}px`;
  canvas.style.height = `${Math.floor(FIELD_HEIGHT * scale)}px`;
};
window.addEventListener("resize", resize);
resize();

const draw = () => {
  ctx.fillStyle = "#14161f";
  ctx.fillRect(0, 0, FIELD_WIDTH, FIELD_HEIGHT);

  // Field frame.
  ctx.strokeStyle = "#3a4356";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, FIELD_WIDTH - 2, FIELD_HEIGHT - 2);

  // Brick grid area.
  const gridW = GRID_COLS * BRICK_WIDTH;
  const gridH = GRID_ROWS * BRICK_HEIGHT;
  ctx.fillStyle = "#1d2230";
  ctx.fillRect(GRID_X, GRID_Y, gridW, gridH);
  ctx.strokeStyle = "#2b3245";
  ctx.lineWidth = 1;
  ctx.strokeRect(GRID_X, GRID_Y, gridW, gridH);
  const strokeLine = (x1: number, y1: number, x2: number, y2: number) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  for (let c = 1; c < GRID_COLS; c++) {
    strokeLine(GRID_X + c * BRICK_WIDTH, GRID_Y, GRID_X + c * BRICK_WIDTH, GRID_Y + gridH);
  }
  for (let r = 1; r < GRID_ROWS; r++) {
    strokeLine(GRID_X, GRID_Y + r * BRICK_HEIGHT, GRID_X + gridW, GRID_Y + r * BRICK_HEIGHT);
  }

  // Paddle baseline.
  ctx.strokeStyle = "#4c5a75";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, PADDLE_BASELINE_Y);
  ctx.lineTo(FIELD_WIDTH, PADDLE_BASELINE_Y);
  ctx.stroke();

  // State text.
  ctx.textAlign = "center";
  if (world.state === "title") {
    ctx.fillStyle = "#e8ecf4";
    ctx.font = "48px system-ui, sans-serif";
    ctx.fillText("MIRAI Brick Breaker", FIELD_WIDTH / 2, 260);
    ctx.fillStyle = "#7c8aa0";
    ctx.font = "20px system-ui, sans-serif";
    ctx.fillText("click or press space to start", FIELD_WIDTH / 2, 300);
  } else if (world.state === "serving") {
    ctx.fillStyle = "#7c8aa0";
    ctx.font = "20px system-ui, sans-serif";
    ctx.fillText("click or press space to serve", FIELD_WIDTH / 2, 540);
  }
};

const frame = () => {
  world = step(world, pendingCommands.splice(0), DT_MS).world;
  draw();
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
