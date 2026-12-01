import type { State, World } from "./world";
import { attachBallToPaddle, drawRng } from "./world";
import {
  FIELD_WIDTH,
  FIELD_HEIGHT,
  PADDLE_WIDTH,
  PADDLE_BASELINE_Y,
  PADDLE_HEIGHT,
  BALL_RADIUS,
  BALL_BASE_SPEED,
  LIVES_PER_RUN,
} from "./layout";

export type Command =
  | { kind: "start" }
  | { kind: "serve" }
  | { kind: "paddle-move"; dx: number }
  | { kind: "new-run" };

export type GameEvent =
  | { kind: "state-changed"; from: State; to: State }
  | { kind: "serve-launched"; angle: number }
  | { kind: "paddle-hit" }
  | { kind: "life-lost" }
  | { kind: "game-over" };

export interface StepResult {
  world: World;
  events: GameEvent[];
}

// The single seam every later ticket plugs into: pure advance of the world by a
// fixed time slice under a set of input commands. No DOM, no clocks, no
// built-in randomness.
export function step(
  world: World,
  commands: readonly Command[],
  dtMs: number,
): StepResult {
  const next: World = {
    ...world,
    paddle: { ...world.paddle },
    ball: { ...world.ball },
  };
  const events: GameEvent[] = [];

  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

  // The Paddle's centre never leaves the Field, whatever the command says.
  const movePaddle = (dx: number) => {
    const halfW = next.paddle.width / 2;
    next.paddle.x = clamp(next.paddle.x + dx, halfW, FIELD_WIDTH - halfW);
  };

  const changeState = (to: State) => {
    events.push({ kind: "state-changed", from: next.state, to });
    next.state = to;
  };

  for (const command of commands) {
    if (command.kind === "start" && next.state === "title") {
      changeState("serving");
    }
    if (command.kind === "serve" && next.state === "serving") {
      // The seeded RNG decides the serve: a coin flip picks the direction, and a
      // second draw picks the magnitude — 15–45° above horizontal (ticket #3).
      // The reported angle is signed: the magnitude is the angle above
      // horizontal, the sign is the direction (positive = right, negative = left).
      const dir = drawRng(next.rng);
      next.rng = { state: dir.state };
      const mag = drawRng(next.rng);
      next.rng = { state: mag.state };
      const direction = dir.value < 0.5 ? -1 : 1;
      const angle = Math.PI / 12 + (Math.PI / 4 - Math.PI / 12) * mag.value;
      next.ball = {
        ...attachBallToPaddle(next.paddle),
        // Above horizontal: cos drives the flight, sin the climb.
        vx: Math.cos(angle) * BALL_BASE_SPEED * direction,
        vy: -Math.sin(angle) * BALL_BASE_SPEED,
      };
      events.push({ kind: "serve-launched", angle: direction * angle });
      changeState("playing");
    }
    if (
      command.kind === "paddle-move" &&
      (next.state === "serving" || next.state === "playing")
    ) {
      movePaddle(command.dx);
      if (next.state === "serving") {
        next.ball = attachBallToPaddle(next.paddle);
      }
    }
    // A finished Run is replayed: from game over, a new Run begins in the
    // serving State with the Paddle re-centred and the score and Lives
    // reset (ticket #3).
    if (command.kind === "new-run" && next.state === "game-over") {
      next.paddle = { x: FIELD_WIDTH / 2, width: PADDLE_WIDTH };
      next.ball = attachBallToPaddle(next.paddle);
      next.lives = LIVES_PER_RUN;
      next.score = 0;
      next.level = 1;
      changeState("serving");
    }
  }

  // The fixed time slice advances the Ball while playing.
  if (next.state === "playing") {
    const k = dtMs / 1000;
    next.ball.x += next.ball.vx * k;
    next.ball.y += next.ball.vy * k;

    const r = BALL_RADIUS;
    // The top wall: the Ball never escapes above it.
    if (next.ball.y - r < 0) {
      next.ball.y = r;
      next.ball.vy = -next.ball.vy;
    }
    // The side walls: the Ball never escapes through them.
    if (next.ball.x - r < 0) {
      next.ball.x = r;
      next.ball.vx = -next.ball.vx;
    } else if (next.ball.x + r > FIELD_WIDTH) {
      next.ball.x = FIELD_WIDTH - r;
      next.ball.vx = -next.ball.vx;
    }

    // The Paddle: a falling Ball bounces off the Paddle's top. The hit
    // offset from the Paddle's centre decides the rebound: dead centre is
    // straight up, the edges up to 45° from the vertical (spec #1).
    if (next.ball.vy > 0) {
      const paddleTop = PADDLE_BASELINE_Y - PADDLE_HEIGHT;
      const halfW = next.paddle.width / 2;
      const overPaddle = Math.abs(next.ball.x - next.paddle.x) <= halfW + r;
      if (
        overPaddle &&
        next.ball.y + r >= paddleTop &&
        next.ball.y - r <= PADDLE_BASELINE_Y
      ) {
        const offset = clamp((next.ball.x - next.paddle.x) / halfW, -1, 1);
        const angle = offset * (Math.PI / 4);
        const speed = Math.hypot(next.ball.vx, next.ball.vy);
        next.ball.vx = Math.sin(angle) * speed;
        next.ball.vy = -Math.cos(angle) * speed;
        next.ball.y = paddleTop - r;
        events.push({ kind: "paddle-hit" });
      }
    }

    // Out the bottom: the last Ball in play has fallen, and a Life is lost.
    // With the Paddle re-centred and the Ball reset to base speed, the Run
    // returns to the next Serve — or ends if no Lives remain (ticket #3).
    if (next.ball.y - r > FIELD_HEIGHT) {
      events.push({ kind: "life-lost" });
      next.lives -= 1;
      if (next.lives > 0) {
        next.paddle.x = FIELD_WIDTH / 2;
        next.ball = attachBallToPaddle(next.paddle);
        changeState("serving");
      } else {
        changeState("game-over");
        events.push({ kind: "game-over" });
      }
    }
  }

  return { world: next, events };
}
