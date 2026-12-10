import { describe, expect, test } from "vitest";
import { createWorld, type World } from "./world";
import { step } from "./step";
import {
  BALL_BASE_SPEED,
  PADDLE_BASELINE_Y,
  PADDLE_HEIGHT,
  POWERUP_RADIUS,
} from "./layout";

// Ticket #7: Multi-ball. The third Power-up: catching it instantly splits the
// Ball in play into a Fan of three Balls (capped at three total), with
// simultaneous multi-ball collision and the Life edge case — a Life is lost
// only when the last Ball in play falls. Driven through the single seam
// (step) only.

const DT = 1000 / 60;
const PADDLE_TOP = PADDLE_BASELINE_Y - PADDLE_HEIGHT;

// A served world in the playing State with the Ball flying straight up at
// base speed in open space, and a multi-ball Power-up resting on the
// Paddle's top, about to be caught.
function fanSetup(seed = 42): World {
  const started = step(createWorld(seed), [{ kind: "start" }], DT).world;
  const world = step(started, [{ kind: "serve" }], DT).world;
  world.balls = [{ x: 400, y: 450, vx: 0, vy: -BALL_BASE_SPEED }];
  world.powerUps = [{ kind: "multi-ball", x: world.paddle.x, y: PADDLE_TOP - POWERUP_RADIUS, vy: 0 }];
  return world;
}

describe("the Fan of three", () => {
  test("catching a multi-ball Power-up instantly splits the Ball in play into a Fan of three", () => {
    const result = step(fanSetup(), [], DT);
    const caught = result.events.find((e) => e.kind === "power-up-caught");
    expect(caught?.kind).toBe("power-up-caught");
    expect(caught!.powerUpKind).toBe("multi-ball");

    // One slice after the catch: three Balls in play, none of them waiting
    // anywhere — every Ball flies at the Ball's base speed.
    expect(result.world.balls).toHaveLength(3);
    for (const ball of result.world.balls) {
      expect(Math.hypot(ball.vx, ball.vy)).toBeCloseTo(BALL_BASE_SPEED, 5);
    }
    // The Ball in play keeps its flight: straight up, unchanged.
    expect(result.world.balls[0].vx).toBe(0);
    expect(result.world.balls[0].vy).toBeCloseTo(-BALL_BASE_SPEED, 5);
    // The siblings fan out at ±30° from the original flight, same speed.
    const siblings = result.world.balls.slice(1);
    expect(siblings).toHaveLength(2);
    const vx = siblings.map((b) => b.vx).sort((a, b) => a - b);
    expect(vx[0]).toBeCloseTo(-BALL_BASE_SPEED * 0.5, 5); // sin 30°
    expect(vx[1]).toBeCloseTo(BALL_BASE_SPEED * 0.5, 5);
    for (const s of siblings) {
      expect(s.vy).toBeCloseTo(-BALL_BASE_SPEED * (Math.sqrt(3) / 2), 5); // cos 30°, still climbing
    }
  });
});