// Host layer — hand-rolled per ADR 0001 (no frameworks).
// Everything the game *does* is decided above the seam in src/core.
// This file only: feeds commands into step() each frame, reads the World,
// and paints it. Verified by typecheck, build, and play.

import { createWorld, effectDurationMs, type World, type EffectKind } from "./core/world";
import { step, type Command, type GameEvent } from "./core/step";
import { createAudioLayer } from "./audio";
import { LEVEL_COUNT } from "./core/levels";
import {
  FIELD_WIDTH,
  FIELD_HEIGHT,
  PADDLE_BASELINE_Y,
  PADDLE_HEIGHT,
  BALL_RADIUS,
  PADDLE_SPEED,
  POWERUP_RADIUS,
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
// Did the finished Run beat the Best score that stood before it? Drives the
// "new best" callout on the game-over screen (spec #1, ticket #8).
let newBest = false;
// Idempotent: once the Best is recorded, the score can no longer beat it.
const recordBest = (score: number) => {
  if (score > best) {
    best = score;
    newBest = true;
    try {
      localStorage.setItem(BEST_KEY, String(best));
    } catch {
      // persistence is a nicety; play on without it
    }
  }
};

// Audio: a thin event-consuming layer below the seam, muted-or-not per the
// persisted preference (spec #1, ticket #8).
const audio = createAudioLayer();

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
  audio.unlock();
  if (world.state === "title")
    world = step(world, [{ kind: "start" }], DT_MS).world;
  else if (world.state === "serving")
    world = step(world, [{ kind: "serve" }], DT_MS).world;
  else if (world.state === "game-over" || world.state === "victory") {
    newBest = false;
    world = step(world, [{ kind: "new-run" }], DT_MS).world;
  }
}

// Pause: P or Esc queues one toggle for the next slice; the core decides
// whether it lands (ticket #9).
let pauseQueued = false;

window.addEventListener("keydown", (e) => {
  if (e.key === "m" || e.key === "M") audio.toggleMute();
  if (e.key === "p" || e.key === "P" || e.key === "Escape") pauseQueued = true;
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

// One colour per grid row, so the Field reads at a glance (spec #1).
// Tough Bricks render as the same hue, visibly darker (spec #1).
const ROW_COLORS = [
  "#e5484d",
  "#e79a3c",
  "#f5d90a",
  "#46a758",
  "#3ad4c3",
  "#3e63dd",
  "#6e4d9e",
  "#d6409f",
  "#8f5b36",
  "#888f9e",
];
const shade = (hex: string, f: number) => {
  const n = parseInt(hex.slice(1), 16);
  const clamp = (v: number) => Math.min(255, Math.round(v));
  const r = clamp(((n >> 16) & 255) * f);
  const g = clamp(((n >> 8) & 255) * f);
  const b = clamp((n & 255) * f);
  return `rgb(${r},${g},${b})`;
};

// Shatter particles: host-side juice, spawned from brick-shattered events.
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number; // seconds remaining
  color: string;
}
let particles: Particle[] = [];
function spawnShatter(x: number, y: number, row: number) {
  const color = ROW_COLORS[row % ROW_COLORS.length];
  for (let i = 0; i < 12; i++) {
    const angle = (Math.PI * 2 * i) / 12 + Math.random() * 0.4;
    const speed = 60 + Math.random() * 140;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 40,
      life: 0.4 + Math.random() * 0.25,
      color,
    });
  }
}
function updateParticles(dtMs: number) {
  const dt = dtMs / 1000;
  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 500 * dt; // gravity
    p.life -= dt;
  }
  particles = particles.filter((p) => p.life > 0);
}
function drawParticles() {
  for (const p of particles) {
    ctx.globalAlpha = Math.min(1, p.life / 0.25);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
  }
  ctx.globalAlpha = 1;
}

// The composed screens — Title, Paused, Victory, Game over — each dim the
// Field so their text never fights the Brick grid (ticket #17). One shade,
// one place.
function dimField(alpha = 0.55) {
  ctx.fillStyle = `rgba(20,22,31,${alpha})`;
  ctx.fillRect(0, 0, FIELD_WIDTH, FIELD_HEIGHT);
}

// -- title-screen typography (ticket #18) --

// Letter-spaced text, centred on cx. The canvas's own letterSpacing is
// unevenly supported, so the line is measured and drawn glyph by glyph
// instead. Returns the laid-out width, so callers can hang accents (the
// title's underline) off the exact span.
function drawSpacedText(text: string, cx: number, y: number, spacing: number): number {
  const glyphs = Array.from(text);
  const widths = glyphs.map((glyph) => ctx.measureText(glyph).width);
  const total = widths.reduce((sum, width) => sum + width, 0) + spacing * (widths.length - 1);
  let x = cx - total / 2;
  const align = ctx.textAlign;
  ctx.textAlign = "left";
  glyphs.forEach((glyph, i) => {
    ctx.fillText(glyph, x, y);
    x += widths[i] + spacing;
  });
  ctx.textAlign = align;
  return total;
}

// A control row is a centred run of segments — keycaps and prose. Keycaps
// get a filled, bordered rounded key, so the keys read distinctly from the
// prose beside them (ticket #18).
type ControlSegment = { cap: string } | { text: string };

const CAP_HEIGHT = 26;
const CAP_PAD_X = 9;
const CAP_FONT = "600 14px ui-monospace, SFMono-Regular, Menlo, monospace";
const PROSE_FONT = "400 17px system-ui, sans-serif";
const SEG_GAP = 10;

function measureControlSegment(seg: ControlSegment): number {
  const isCap = "cap" in seg;
  ctx.save();
  ctx.font = isCap ? CAP_FONT : PROSE_FONT;
  const width = ctx.measureText(isCap ? seg.cap : seg.text).width;
  ctx.restore();
  return width + (isCap ? CAP_PAD_X * 2 : 0);
}

function drawControlLine(cx: number, y: number, segments: ControlSegment[]) {
  const widths = segments.map(measureControlSegment);
  const total = widths.reduce((sum, width) => sum + width, 0) + SEG_GAP * (segments.length - 1);
  let x = cx - total / 2;
  const align = ctx.textAlign;
  ctx.textAlign = "center";
  segments.forEach((seg, i) => {
    if ("cap" in seg) {
      ctx.fillStyle = "rgba(232,236,244,0.07)";
      ctx.strokeStyle = "#55617a";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x, y - CAP_HEIGHT / 2, widths[i], CAP_HEIGHT, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = LIGHT;
      ctx.font = CAP_FONT;
      ctx.fillText(seg.cap, x + widths[i] / 2, y + 0.5);
    } else {
      ctx.fillStyle = MUTED;
      ctx.font = PROSE_FONT;
      ctx.fillText(seg.text, x + widths[i] / 2, y);
    }
    x += widths[i] + SEG_GAP;
  });
  ctx.textAlign = align;
}

function draw(w: World) {
  // Field background.
  ctx.fillStyle = "#14161f";
  ctx.fillRect(0, 0, FIELD_WIDTH, FIELD_HEIGHT);

  // Field frame.
  ctx.strokeStyle = "#3a4356";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, FIELD_WIDTH - 2, FIELD_HEIGHT - 2);

  // Bricks — every live Brick in the World, coloured by row and rendered as
  // crafted tiles: rounded corners and a soft vertical gradient (ticket
  // #20). Tough Bricks keep the same hue, visibly darker, so multi-hit
  // Bricks stay readable at a glance.
  for (const b of w.bricks) {
    const base = ROW_COLORS[b.row % ROW_COLORS.length];
    const tile = ctx.createLinearGradient(0, b.y, 0, b.y + b.height);
    if (b.maxToughness > 1) {
      tile.addColorStop(0, shade(base, 0.55));
      tile.addColorStop(1, shade(base, 0.38));
    } else {
      tile.addColorStop(0, shade(base, 1.18));
      tile.addColorStop(1, shade(base, 0.78));
    }
    ctx.fillStyle = tile;
    ctx.beginPath();
    ctx.roundRect(b.x + 1, b.y + 1, b.width - 2, b.height - 2, 6);
    ctx.fill();
    if (b.maxToughness > 1) {
      // Remaining hits as a chevron of dots along the Brick's bottom edge.
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      for (let i = 0; i < b.toughness - 1; i++) {
        ctx.fillRect(b.x + b.width / 2 - 2, b.y + b.height - 8 - i * 6, 4, 4);
      }
    }
  }
  drawParticles();

  // Paddle baseline.
  ctx.strokeStyle = "#4c5a75";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, PADDLE_BASELINE_Y);
  ctx.lineTo(FIELD_WIDTH, PADDLE_BASELINE_Y);
  ctx.stroke();

  // HUD top strip — score left, level centre, lives right (spec #1). The
  // strip sits on its own subtle panel, so it reads clearly over whatever
  // row colour lies behind it (ticket #19).
  ctx.fillStyle = "rgba(20,22,31,0.66)";
  ctx.strokeStyle = "#3a4356";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(10, 5, FIELD_WIDTH - 20, 30, 8);
  ctx.fill();
  ctx.stroke();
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
  // The Best score rides the HUD with the rest of the Run state — the
  // glossary places it on the title screen, the HUD, and the end screens
  // (ticket #19).
  ctx.fillStyle = MUTED;
  ctx.font = "400 15px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(`best ${best}`, FIELD_WIDTH - 92, 20);
  ctx.textAlign = "left";

  // Paddle — a rounded bar in an accent-leaning tone, resting on the
  // baseline (ticket #21).
  const paddleTop = PADDLE_BASELINE_Y - PADDLE_HEIGHT;
  const paddleFill = ctx.createLinearGradient(0, paddleTop, 0, paddleTop + PADDLE_HEIGHT);
  paddleFill.addColorStop(0, shade(ACCENT, 1.25));
  paddleFill.addColorStop(1, shade(ACCENT, 0.85));
  ctx.fillStyle = paddleFill;
  ctx.beginPath();
  ctx.roundRect(
    w.paddle.x - w.paddle.width / 2,
    paddleTop,
    w.paddle.width,
    PADDLE_HEIGHT,
    PADDLE_HEIGHT / 2
  );
  ctx.fill();

  // Balls — a dot each, with a faint glow so flight stays trackable at the
  // raised ball speeds (ticket #21). Every Ball in play stays visible
  // (ticket #7); the waiting Ball keeps its accent treatment while serving.
  ctx.save();
  ctx.shadowColor =
    w.state === "serving" ? "rgba(217,79,48,0.9)" : "rgba(232,236,244,0.55)";
  ctx.shadowBlur = 12;
  ctx.fillStyle = w.state === "serving" ? ACCENT : LIGHT;
  for (const ball of w.balls) {
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Power-ups in flight — the coloured drop falling under gravity.
  for (const p of w.powerUps) {
    ctx.fillStyle = EFFECT_VISUALS[p.kind].color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, POWERUP_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#14161f";
    ctx.font = "700 10px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(EFFECT_VISUALS[p.kind].letter, p.x, p.y + 0.5);
  }

  // HUD Effect badges: icon plus a shrinking timer bar per active Effect
  // (spec #1, ticket #6). They live in the HUD strip between the score and
  // the level, above the Brick grid.
  {
    let ex = 150;
    for (const e of w.effects) {
      const v = EFFECT_VISUALS[e.kind];
      ctx.fillStyle = v.color;
      ctx.beginPath();
      ctx.arc(ex + 9, 20, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#14161f";
      ctx.font = "700 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(v.letter, ex + 9, 20.5);
      // The shrinking bar: the Effect's remaining time over its full duration.
      const fraction = Math.max(0, Math.min(1, e.msLeft / effectDurationMs(e.kind)));
      ctx.fillStyle = "#3a4356";
      ctx.fillRect(ex + 23, 16, 44, 8);
      ctx.fillStyle = v.color;
      ctx.fillRect(ex + 23, 16, 44 * fraction, 8);
      ex += 80;
    }
  }

  // State overlays — the Title, the Serve hint, and the Game Over lines
  // are painted host-side; the core only knows the state. Every composed
  // screen dims the Field first, through one shared helper (ticket #17).
  ctx.textAlign = "center";
  if (w.state === "title") {
    dimField();
    // The title sets the hierarchy: larger and letter-spaced, with an accent
    // underline anchoring it above the rest of the screen (ticket #18).
    ctx.fillStyle = LIGHT;
    ctx.font = "700 52px system-ui, sans-serif";
    const titleWidth = drawSpacedText("MIRAI Brick Breaker", FIELD_WIDTH / 2, 195, 6);
    ctx.fillStyle = ACCENT;
    ctx.beginPath();
    ctx.roundRect(FIELD_WIDTH / 2 - titleWidth / 2, 222, titleWidth, 4, 2);
    ctx.fill();
    ctx.fillStyle = MUTED;
    ctx.font = "400 18px system-ui, sans-serif";
    ctx.fillText(`best ${best}`, FIELD_WIDTH / 2, 264);
    // Controls as neat keycap rows: the keys read as keys, the prose as prose
    // (ticket #18).
    drawControlLine(FIELD_WIDTH / 2, 320, [
      { cap: "←" },
      { cap: "→" },
      { text: "move the paddle" },
    ]);
    drawControlLine(FIELD_WIDTH / 2, 364, [
      { cap: "click" },
      { text: "or" },
      { cap: "space" },
      { text: "serve the ball" },
    ]);
    // The call to action pulses: a gentle opacity cycle between 0.62 and 1,
    // never a blink (ticket #18).
    ctx.globalAlpha =
      0.62 + 0.38 * (0.5 + 0.5 * Math.sin((performance.now() / 1800) * Math.PI * 2));
    ctx.fillStyle = LIGHT;
    ctx.font = "600 22px system-ui, sans-serif";
    ctx.fillText("click or press space to start", FIELD_WIDTH / 2, 436);
    ctx.globalAlpha = 1;
  } else if (w.state === "serving") {
    ctx.fillStyle = MUTED;
    ctx.font = "400 20px system-ui, sans-serif";
    ctx.fillText("click or press space to serve", FIELD_WIDTH / 2, 540);
  } else if (w.state === "interstitial") {
    // The Interstitial gets the same composed treatment as the other
    // screens: the shared dim backdrop, then the heading over the hint
    // (ticket #22).
    dimField();
    ctx.fillStyle = LIGHT;
    ctx.font = "700 48px system-ui, sans-serif";
    ctx.fillText(`Level ${w.level} cleared!`, FIELD_WIDTH / 2, 250);
    ctx.fillStyle = MUTED;
    ctx.font = "400 24px system-ui, sans-serif";
    ctx.fillText(
      w.level < LEVEL_COUNT ? "next level coming up…" : "final results coming up…",
      FIELD_WIDTH / 2,
      300
    );
  } else if (w.state === "paused") {
    // The frozen Field under the shade, and the one line the player needs
    // (ticket #9, spec story 32).
    dimField(0.72);
    ctx.fillStyle = LIGHT;
    ctx.font = "700 36px system-ui, sans-serif";
    ctx.fillText("Paused — press P to resume", FIELD_WIDTH / 2, 300);
  } else if (w.state === "victory") {
    dimField();
    ctx.fillStyle = LIGHT;
    ctx.font = "700 56px system-ui, sans-serif";
    ctx.fillText("victory!", FIELD_WIDTH / 2, 240);
    ctx.font = "400 24px system-ui, sans-serif";
    ctx.fillText(`final score ${w.score}`, FIELD_WIDTH / 2, 295);
    ctx.fillStyle = MUTED;
    ctx.font = "400 20px system-ui, sans-serif";
    ctx.fillText(`best ${best}`, FIELD_WIDTH / 2, 330);
    ctx.fillStyle = LIGHT;
    ctx.fillText("click or press space for a new run", FIELD_WIDTH / 2, 380);
  } else if (w.state === "game-over") {
    dimField();
    ctx.fillStyle = LIGHT;
    ctx.font = "700 56px system-ui, sans-serif";
    ctx.fillText("game over", FIELD_WIDTH / 2, 250);
    ctx.font = "400 24px system-ui, sans-serif";
    ctx.fillText(`final score ${w.score}`, FIELD_WIDTH / 2, 300);
    if (newBest) {
      // A Run that beat the previous Best gets its own callout (ticket #8).
      ctx.fillStyle = ACCENT;
      ctx.font = "700 26px system-ui, sans-serif";
      ctx.fillText("new best!", FIELD_WIDTH / 2, 330);
    }
    ctx.fillStyle = MUTED;
    ctx.font = "400 20px system-ui, sans-serif";
    ctx.fillText(`best ${best}`, FIELD_WIDTH / 2, 360);
    ctx.fillText("click or press space for a new run", FIELD_WIDTH / 2, 395);
  }
  ctx.textAlign = "left";
}

// Power-ups and Effects share a visual language: one hue and one letter per
// kind, carried by the drop in flight and by the HUD badge (spec #1, ticket #6).
const EFFECT_VISUALS: Record<EffectKind, { color: string; letter: string }> = {
  "wide-paddle": { color: "#3e63dd", letter: "W" },
  "slow-ball": { color: "#3ad4c3", letter: "S" },
  "multi-ball": { color: "#f5d90a", letter: "M" },
};

// Juice is host-side: shatters burst particles where the Brick stood, and a
// big hit shakes the screen (ticket #9, spec story 14).
const SHAKE_MS = 180; // the shake decays to rest over this long
const SHAKE_AMP = 4; // px — subtle, never disorienting
let shakeMs = 0;
function shakeImpulse() {
  shakeMs = SHAKE_MS;
}
function spawnFromEvents(event: GameEvent) {
  if (event.kind === "brick-shattered") {
    spawnShatter(event.x, event.y, event.row);
    if (event.maxToughness === 3) shakeImpulse(); // a 3-hit Brick is a big hit
  }
}

// Dev-only debug hook for scripted UI play: lets a test harness read the
// live World and inject one. Guarded so production builds ship without it.
if ((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) {
  (window as unknown as { __mirai?: { get(): World; set(w: World): void } }).__mirai = {
    get: () => world,
    set: (w: World) => {
      world = w;
    },
  };
}

// -- the loop: fixed-timestep core, 60 Hz, on any display rate --
function frame(now: number) {
  const frameMs = now - lastFrame;
  accumulatorMs += frameMs;
  lastFrame = now;
  // A backgrounded tab can accumulate minutes of wall time; catch up at most
  // five slices, no burst.
  accumulatorMs = Math.min(accumulatorMs, 5 * DT_MS);

  while (accumulatorMs >= DT_MS) {
    const commands: Command[] = [];
    if (pauseQueued) {
      commands.push({ kind: "pause" });
      pauseQueued = false;
    }
    if (world.state === "serving" || world.state === "playing") {
      if (keys.left) commands.push({ kind: "paddle-move", dx: -PADDLE_SPEED * (DT_MS / 1000) });
      if (keys.right) commands.push({ kind: "paddle-move", dx: PADDLE_SPEED * (DT_MS / 1000) });
      if (pointerX !== null) {
        commands.push({ kind: "paddle-move", dx: pointerX - world.paddle.x });
        pointerX = null;
      }
    }
    const result = step(world, commands, DT_MS);
    for (const event of result.events) {
      spawnFromEvents(event);
      audio.handleEvent(event);
    }
    world = result.world;
    accumulatorMs -= DT_MS;
  }

  if (world.state === "game-over" || world.state === "victory") recordBest(world.score);
  // Particles drift at one fixed slice per frame — juice, not physics.
  updateParticles(DT_MS);

  // Screen shake: an impulse decays over SHAKE_MS; a Fan in play adds a
  // constant, subtle jitter (ticket #9). Host-side juice: the Field and the
  // core never see it.
  let sx = 0;
  let sy = 0;
  if (shakeMs > 0) {
    const falloff = shakeMs / SHAKE_MS;
    sx = (Math.random() * 2 - 1) * SHAKE_AMP * falloff;
    sy = (Math.random() * 2 - 1) * SHAKE_AMP * falloff;
    shakeMs = Math.max(0, shakeMs - frameMs);
  }
  if (world.state === "playing" && world.balls.length >= 2) {
    sx += (Math.random() * 2 - 1) * 1.2;
    sy += (Math.random() * 2 - 1) * 1.2;
  }
  ctx.save();
  ctx.translate(sx, sy);
  draw(world);
  ctx.restore();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
