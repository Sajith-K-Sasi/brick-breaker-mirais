import { describe, expect, test } from "vitest";
import { createWorld, type EffectKind, type World } from "./world";
import { step } from "./step";
import {
  BALL_BASE_SPEED,
  BALL_RADIUS,
  FIELD_HEIGHT,
  PADDLE_BASELINE_Y,
  PADDLE_HEIGHT,
  POWERUP_DROP_CHANCE,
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
// base speed in open space.
function playingWorld(seed = 42): World {
  const started = step(createWorld(seed), [{ kind: "start" }], DT).world;
  const world = step(started, [{ kind: "serve" }], DT).world;
  world.balls = [{ x: 400, y: 450, vx: 0, vy: -BALL_BASE_SPEED }];
  return world;
}

// The playing world plus a multi-ball Power-up resting on the Paddle's top,
// about to be caught.
function fanSetup(seed = 42): World {
  const world = playingWorld(seed);
  world.powerUps = [{ kind: "multi-ball", x: world.paddle.x, y: PADDLE_TOP - POWERUP_RADIUS, vy: 0 }];
  return world;
}

describe("the Life edge case", () => {
  test("one of three Balls dropped costs nothing — the run keeps playing", () => {
    const world = playingWorld();
    world.lives = 3;
    world.balls = [
      { x: 200, y: FIELD_HEIGHT + 20, vx: 0, vy: BALL_BASE_SPEED }, // out the bottom
      { x: 400, y: 450, vx: 0, vy: -BALL_BASE_SPEED },
      { x: 600, y: 350, vx: 60, vy: 0 }, // open space, clear of the grid
    ];
    const scoreBefore = world.score;
    const result = step(world, [], DT);
    expect(result.events.find((e) => e.kind === "life-lost")).toBeUndefined();
    expect(result.world.lives).toBe(3);
    expect(result.world.state).toBe("playing");
    expect(result.world.score).toBe(scoreBefore);
    // The fallen Ball is gone; its siblings carry on.
    expect(result.world.balls).toHaveLength(2);
    expect(result.world.balls[0].x).toBe(400);
    expect(result.world.balls[1].x).toBeCloseTo(600 + 60 * (DT / 1000), 6); // carried on
  });

  test("the last Ball dropped loses a Life and returns the Run to the Serve", () => {
    const world = playingWorld();
    world.lives = 2;
    world.balls = [{ x: 400, y: FIELD_HEIGHT + 20, vx: 0, vy: BALL_BASE_SPEED }];
    const result = step(world, [], DT);
    expect(result.events.find((e) => e.kind === "life-lost")?.kind).toBe("life-lost");
    expect(result.world.lives).toBe(1);
    expect(result.world.state).toBe("serving");
    // The Serve is fresh: the Paddle re-centred, the Ball waiting on it.
    expect(result.world.paddle.x).toBe(400);
    const ball = result.world.balls[0];
    expect(ball.vx).toBe(0);
    expect(ball.vy).toBe(0);
    expect(ball.x).toBe(world.paddle.x);
  });

  test("losing the last Life ends the Run in game over", () => {
    const world = playingWorld();
    world.lives = 1;
    world.balls = [{ x: 400, y: FIELD_HEIGHT + 20, vx: 0, vy: BALL_BASE_SPEED }];
    const result = step(world, [], DT);
    expect(result.world.lives).toBe(0);
    expect(result.world.state).toBe("game-over");
    expect(result.events.some((e) => e.kind === "game-over")).toBe(true);
  });
});

describe("simultaneous multi-ball collision", () => {
  test("two Balls strike two Bricks in the same slice — both hits land and both pay", () => {
    const world = playingWorld();
    const [a, b] = world.bricks; // front row, different columns
    world.balls = [
      { x: a.x + a.width / 2, y: a.y - BALL_RADIUS - 1, vx: 0, vy: BALL_BASE_SPEED },
      { x: b.x + b.width / 2, y: b.y - BALL_RADIUS - 1, vx: 0, vy: BALL_BASE_SPEED },
    ];
    const result = step(world, [], DT);
    expect(result.events.filter((e) => e.kind === "brick-hit")).toHaveLength(2);
    expect(result.events.filter((e) => e.kind === "brick-shattered")).toHaveLength(2);
    expect(result.world.score).toBe(20);
    expect(result.world.bricks).toHaveLength(world.bricks.length - 2);
    // Both Balls rebounded: rising again off their Bricks.
    for (const ball of result.world.balls) expect(ball.vy).toBeLessThan(0);
  });

  test("a Ball bouncing off the side wall in the same slice leaves its sibling untouched", () => {
    const world = playingWorld();
    world.balls = [
      { x: BALL_RADIUS + 1, y: 450, vx: -BALL_BASE_SPEED, vy: 0 }, // 2px from the left wall
      { x: 400, y: 450, vx: 0, vy: -BALL_BASE_SPEED },
    ];
    const result = step(world, [], DT);
    // The wall-bound Ball flipped, clamped inside the Field.
    expect(result.world.balls[0].x).toBe(BALL_RADIUS);
    expect(result.world.balls[0].vx).toBeGreaterThan(0);
    expect(result.world.balls[0].vy).toBe(0);
    // The sibling flew on untouched.
    expect(result.world.balls[1].x).toBe(400);
    expect(result.world.balls[1].y).toBeCloseTo(450 - BALL_BASE_SPEED * (DT / 1000), 6);
    expect(result.world.balls[1].vy).toBe(-BALL_BASE_SPEED);
  });
});

describe("multi-ball and timed Effects", () => {
  test("slow-ball slows every Ball in the Fan, not just one", () => {
    const world = playingWorld();
    world.effects = [{ kind: "slow-ball", msLeft: 10_000 }];
    world.balls = [
      { x: 200, y: 450, vx: 100, vy: 0 },
      { x: 400, y: 450, vx: 0, vy: -100 },
    ];
    const k = DT / 1000;
    const after = step(world, [], DT).world.balls;
    expect(after[0].x).toBeCloseTo(200 + 100 * 0.7 * k, 6);
    expect(after[1].y).toBeCloseTo(450 - 100 * 0.7 * k, 6);
  });
});

describe("the multi-ball drop", () => {
  // Two Bricks keep the Level in play while the front one shatters.
  function droppingBrick(seed: number): { world: World; result: ReturnType<typeof step> } {
    const started = step(createWorld(seed), [{ kind: "start" }], DT).world;
    const served = step(started, [{ kind: "serve" }], DT).world;
    served.bricks = served.bricks.slice(0, 2);
    const world = served;
    const brick = world.bricks[0];
    world.balls = [{ x: brick.x + brick.width / 2, y: brick.y - 8 + 1, vx: 0, vy: BALL_BASE_SPEED }];
    return { world, result: step(world, [], DT) };
  }

  test("all three Power-up kinds drop across seeds — multi-ball is the third", () => {
    const seen = new Set<EffectKind>();
    const SHATTERS = 3000;
    for (let seed = 1; seed <= SHATTERS; seed++) {
      const { result } = droppingBrick(seed);
      for (const e of result.events) {
        if (e.kind === "power-up-dropped") seen.add(e.powerUpKind);
      }
    }
    expect(seen.has("multi-ball")).toBe(true);
    expect(seen.size).toBe(3);
  });

  test("the drop chance still holds roughly 15% with three kinds in the pool", () => {
    let drops = 0;
    const SHATTERS = 2000;
    for (let seed = 1; seed <= SHATTERS; seed++) {
      if (droppingBrick(seed).result.events.some((e) => e.kind === "power-up-dropped")) drops++;
    }
    const rate = drops / SHATTERS;
    expect(rate).toBeGreaterThanOrEqual(POWERUP_DROP_CHANCE - 0.03);
    expect(rate).toBeLessThanOrEqual(POWERUP_DROP_CHANCE + 0.03);
  });
});

describe("the Ball cap", () => {
  test("multi-ball with two Balls in play fills the Fan to three, never beyond", () => {
    const world = fanSetup();
    world.balls = [
      { x: 300, y: 450, vx: 0, vy: -BALL_BASE_SPEED },
      { x: 500, y: 450, vx: 0, vy: -BALL_BASE_SPEED },
    ];
    const result = step(world, [], DT);
    expect(result.world.balls).toHaveLength(3); // capped at three total
  });

  test("multi-ball caught with three Balls in play adds nothing", () => {
    const world = fanSetup();
    world.balls = [
      { x: 300, y: 450, vx: 0, vy: -BALL_BASE_SPEED },
      { x: 400, y: 450, vx: 0, vy: -BALL_BASE_SPEED },
      { x: 500, y: 450, vx: 0, vy: -BALL_BASE_SPEED },
    ];
    const result = step(world, [], DT);
    expect(result.world.balls).toHaveLength(3);
    // The catch still pays: the Power-up is gone and the score is up.
    expect(result.world.powerUps).toHaveLength(0);
  });
});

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