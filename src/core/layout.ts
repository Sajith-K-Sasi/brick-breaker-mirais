// Field layout constants. The renderer reads these; the physics (later
// tickets) will run against the same numbers, so nothing is duplicated below
// the seam.

export const FIELD_WIDTH = 800;
export const FIELD_HEIGHT = 600;

export const GRID_COLS = 12;
export const GRID_ROWS = 10;
export const BRICK_WIDTH = 60;
export const BRICK_HEIGHT = 36;

// The brick grid is centred on the Field, 40px from the top so the HUD strip
// has room above it.
export const GRID_X = (FIELD_WIDTH - GRID_COLS * BRICK_WIDTH) / 2;
export const GRID_Y = 40;

// The Paddle's resting line, near the bottom of the Field.
export const PADDLE_BASELINE_Y = FIELD_HEIGHT - 40;

// Paddle and Ball dimensions and speeds (px/s). The host maps input to
// paddle-move commands with PADDLE_SPEED; the physics runs against these
// same numbers.
export const PADDLE_WIDTH = 80;
export const PADDLE_HEIGHT = 12;
export const PADDLE_SPEED = 500;

export const BALL_RADIUS = 8;
// Level one's base speed; later Levels get higher base speeds (spec #1).
// Tuned up after playtest: at 120 px/s a Level-1 round trip took ~8 s, which
// felt floaty. This puts it at ~4 s, with a paddle that still runs the Field.
export const BALL_BASE_SPEED = 240;
// How much faster each Level serves than the one before (spec #1, ticket #5).
// Five Levels: 240, 265, 290, 315, 340 px/s — all inside BALL_MAX_SPEED.
export const BALL_SPEED_PER_LEVEL = 25;
// A Brick hit nudges the Ball faster; the speed-up is small, and the speed
// never exceeds the global cap (spec #1, ticket #4).
export const BALL_HIT_SPEEDUP = 12;
export const BALL_MAX_SPEED = 420;

// Multi-ball (spec #1, ticket #7): the Fan of three, capped at three Balls
// in play, siblings fanned ±30° from the Ball in play's flight.
export const MAX_BALLS = 3;
export const BALL_FAN_SPREAD = Math.PI / 6; // 30°, either side of the flight

// Scoring (spec #1): 10 points per hit on any Brick — a 2-hit Tough Brick
// pays 20, a 3-hit one 30 — plus a bonus for clearing a Level.
export const BRICK_POINTS_PER_HIT = 10;
export const LEVEL_CLEAR_BONUS = 500;

// The Interstitial: a brief pause between Levels before auto-advancing.
export const INTERSTITIAL_MS = 2000;

export const LIVES_PER_RUN = 3;

// Power-ups (spec #1, ticket #6): roughly 15% of shattering Bricks drop one,
// seeded and reproducible. Drops fall under gravity, are caught by the
// Paddle, and pay a bonus on the catch.
export const POWERUP_DROP_CHANCE = 0.15;
export const POWERUP_GRAVITY = 300; // px/s² downward acceleration
export const POWERUP_RADIUS = 8; // half-size; the same extent the catch tests
export const POWERUP_CATCH_POINTS = 50;

// Timed Effects last about ten seconds each (spec #1).
export const WIDE_PADDLE_MS = 10_000;
export const WIDE_PADDLE_WIDTH = 120; // 1.5x the base Paddle
export const SLOW_BALL_MS = 10_000;
export const SLOW_BALL_FACTOR = 0.7; // 70% of full speed while active

// The Ball's base speed on a Level: the Level one base plus the ramp for each
// Level before it. Pure, so the Serve and the tests read the same number.
export function baseBallSpeed(level: number): number {
  return BALL_BASE_SPEED + (level - 1) * BALL_SPEED_PER_LEVEL;
}

// Rotate a velocity by an angle (radians), same speed — one leg of the Fan.
export function rotateVelocity(vx: number, vy: number, angle: number): { vx: number; vy: number } {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { vx: vx * cos - vy * sin, vy: vx * sin + vy * cos };
}
