// The deterministic game core. World in, commands + time slice out world + events.
// No DOM, no clocks, no built-in randomness: every draw comes from the seeded RNG
// carried in the world, so step is a pure function of its inputs (spec #1, ADR-0001).

import {
  FIELD_WIDTH,
  PADDLE_BASELINE_Y,
  PADDLE_WIDTH,
  PADDLE_HEIGHT,
  BALL_RADIUS,
  LIVES_PER_RUN,
  WIDE_PADDLE_MS,
  SLOW_BALL_MS,
} from "./layout";
import { buildLevel } from "./levels";

export type State =
  | "title"
  | "serving"
  | "playing"
  | "paused"
  | "interstitial"
  | "game-over"
  | "victory";

export interface Rng {
  state: number;
}

export interface Paddle {
  x: number; // centre of the Paddle in Field coordinates
  width: number;
}

export interface Ball {
  x: number;
  y: number;
  vx: number; // px/s
  vy: number; // px/s
}

// A tile in a Level's grid. The renderer reads row and toughness; the
// physics runs against the same coordinates.
export interface Brick {
  row: number; // grid row, 0 from the top (drives the row colour)
  col: number; // grid column, 0 from the left
  x: number;
  y: number;
  width: number;
  height: number;
  toughness: number; // hits left before the Brick shatters
  maxToughness: number; // starting toughness (1 = Standard, >1 = Tough)
}

// The Effects a Power-up can carry. Wide paddle and slow ball are timed;
// Multi-ball (ticket #7) is instant and never joins the timed list.
export type EffectKind = "wide-paddle" | "slow-ball" | "multi-ball";

// The kinds that are timed Effects, counting down once active.
export type TimedEffectKind = Exclude<EffectKind, "multi-ball">;

// A Power-up in flight: a drop from a shattering Brick, falling under
// gravity toward the Paddle.
export interface PowerUp {
  kind: EffectKind;
  x: number;
  y: number;
  vy: number; // px/s downward, growing with gravity
}

// An active timed Effect, counting down in milliseconds.
export interface Effect {
  kind: TimedEffectKind;
  msLeft: number;
}

export interface World {
  state: State;
  // Where the Run returns to when a pause lifts (ticket #9). Only ever
  // "serving" or "playing"; null in every other State.
  pausedFrom: State | null;
  rng: Rng;
  paddle: Paddle;
  // Every Ball in play. A Serve carries exactly one; a Multi-ball makes it a
  // Fan of up to MAX_BALLS. A Life is lost only when the last one falls.
  balls: Ball[];
  bricks: Brick[];
  lives: number;
  score: number;
  level: number;
  interstitialMs: number; // time left in the Interstitial State
  powerUps: PowerUp[]; // drops in flight
  effects: Effect[]; // timed Effects currently active
}

// Mulberry32: a small, deterministic PRNG. drawRng advances the state without
// mutating it, so the core stays a pure function of its inputs.
export function createRng(seed: number): Rng {
  return { state: seed >>> 0 };
}

export function drawRng(rng: Rng): { value: number; state: number } {
  const a = (rng.state + 0x6d2b79f5) | 0;
  const t = Math.imul(a ^ (a >>> 15), a | 1);
  const t2 = t + Math.imul(t ^ (t >>> 7), t | 61) ^ t;
  const value = ((t2 ^ (t2 >>> 14)) >>> 0) / 4294967296;
  return { value, state: a };
}

// How long a timed Effect lasts, by kind (spec #1, ticket #6). One source of
// truth for the physics and the renderer alike.
export function effectDurationMs(kind: TimedEffectKind): number {
  return kind === "wide-paddle" ? WIDE_PADDLE_MS : SLOW_BALL_MS;
}

// A Ball in a Serve rides just above the Paddle, centred on it.
export function attachBallToPaddle(paddle: Paddle): Ball {
  return {
    x: paddle.x,
    y: PADDLE_BASELINE_Y - PADDLE_HEIGHT - BALL_RADIUS,
    vx: 0,
    vy: 0,
  };
}

export function createWorld(seed: number): World {
  const paddle: Paddle = { x: FIELD_WIDTH / 2, width: PADDLE_WIDTH };
  return {
    state: "title",
    pausedFrom: null,
    rng: createRng(seed),
    paddle,
    balls: [attachBallToPaddle(paddle)],
    bricks: buildLevel(1),
    lives: LIVES_PER_RUN,
    score: 0,
    level: 1,
    interstitialMs: 0,
    powerUps: [],
    effects: [],
  };
}
