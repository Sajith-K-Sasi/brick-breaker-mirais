import { describe, expect, test } from "vitest";
import { createWorld, type World } from "./world";
import { step } from "./step";
import {
  FIELD_WIDTH,
  FIELD_HEIGHT,
  PADDLE_BASELINE_Y,
  PADDLE_WIDTH,
  PADDLE_HEIGHT,
  BALL_RADIUS,
  BALL_BASE_SPEED,
} from "./layout";

const DT = 1000 / 60;

describe("the deterministic core seam", () => {
  test("a fresh world starts in the title State", () => {
    const world = createWorld(42);
    expect(world.state).toBe("title");
  });

  test("a fresh world has 3 Lives, score 0, Level 1, and the Ball riding the centred Paddle", () => {
    const world = createWorld(42);
    expect(world.lives).toBe(3);
    expect(world.score).toBe(0);
    expect(world.level).toBe(1);
    expect(world.paddle.x).toBe(FIELD_WIDTH / 2);
    expect(world.paddle.width).toBe(PADDLE_WIDTH);
    expect(world.ball.x).toBe(FIELD_WIDTH / 2);
    expect(world.ball.y).toBe(PADDLE_BASELINE_Y - PADDLE_HEIGHT - BALL_RADIUS);
  });

  test("a start command moves the world from title to serving, emitting state-changed", () => {
    const world = createWorld(42);
    const result = step(world, [{ kind: "start" }], DT);
    expect(result.world.state).toBe("serving");
    expect(result.events).toEqual([{ kind: "state-changed", from: "title", to: "serving" }]);
  });

  const maxServeAngle = Math.PI / 4; // spec #1: up to 45° above horizontal

  test("a serve from serving launches at a seeded angle and moves to playing", () => {
    const result = step(step(createWorld(42), [{ kind: "start" }], DT).world, [{ kind: "serve" }], DT);
    expect(result.world.state).toBe("playing");
    const launch = result.events.find((e) => e.kind === "serve-launched");
    expect(launch?.kind).toBe("serve-launched");
    expect(launch!.angle).toBeGreaterThanOrEqual(-maxServeAngle);
    expect(launch!.angle).toBeLessThanOrEqual(maxServeAngle);
    expect(result.events).toContainEqual({ kind: "state-changed", from: "serving", to: "playing" });
  });

  test("paddle-move follows the command in the serving State and the Ball rides the Paddle", () => {
    const world = step(createWorld(42), [{ kind: "start" }], DT).world;
    const result = step(world, [{ kind: "paddle-move", dx: 40 }], DT);
    expect(result.world.paddle.x).toBe(FIELD_WIDTH / 2 + 40);
    expect(result.world.ball.x).toBe(FIELD_WIDTH / 2 + 40);
  });

  test("the Paddle is clamped to the Field edges and the Ball keeps riding it", () => {
    const world = step(createWorld(42), [{ kind: "start" }], DT).world;
    const atRightEdge = step(world, [{ kind: "paddle-move", dx: FIELD_WIDTH }], DT).world;
    expect(atRightEdge.paddle.x).toBe(FIELD_WIDTH - PADDLE_WIDTH / 2);
    expect(atRightEdge.ball.x).toBe(FIELD_WIDTH - PADDLE_WIDTH / 2);

    const atLeftEdge = step(atRightEdge, [{ kind: "paddle-move", dx: -FIELD_WIDTH }], DT).world;
    expect(atLeftEdge.paddle.x).toBe(PADDLE_WIDTH / 2);
  });

  test("a paddle-move on the title screen is ignored", () => {
    const world = createWorld(42);
    const result = step(world, [{ kind: "paddle-move", dx: 40 }], DT);
    expect(result.world.paddle.x).toBe(FIELD_WIDTH / 2);
    expect(result.events).toEqual([]);
  });

  test("a serve before a start is ignored: no events, State stays title", () => {
    const world = createWorld(42);
    const result = step(world, [{ kind: "serve" }], DT);
    expect(result.world.state).toBe("title");
    expect(result.events).toEqual([]);
  });

  test("a Serve launches the Ball at base speed, 15–45° from vertical, and never straight up", () => {
    const world = step(createWorld(42), [{ kind: "start" }], DT).world;
    const result = step(world, [{ kind: "serve" }], DT);
    const launch = result.events.find((e) => e.kind === "serve-launched")!;
    expect(launch.kind).toBe("serve-launched");
    // 15° ≤ |angle| ≤ 45°: never straight up, never flatter than 45° (ticket #3).
    const magnitude = Math.abs(launch.angle);
    expect(magnitude).toBeGreaterThanOrEqual(Math.PI / 12);
    expect(magnitude).toBeLessThanOrEqual(Math.PI / 4);
    expect(result.world.ball.vy).toBeLessThan(0); // the Ball leaves the Paddle upward
    expect(Math.hypot(result.world.ball.vx, result.world.ball.vy)).toBeCloseTo(BALL_BASE_SPEED, 5);
    expect(Math.sign(result.world.ball.vx)).toBe(Math.sign(launch.angle)); // angle sign = direction
  });

  test("the Serve direction is a seeded coin flip: left and right both occur across seeds", () => {
    const signs = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const result = step(step(createWorld(seed), [{ kind: "start" }], DT).world, [{ kind: "serve" }], DT);
      signs.add(Math.sign(result.events.find((e) => e.kind === "serve-launched")!.angle));
    }
    expect(signs).toContain(1);
    expect(signs).toContain(-1);
  });

  test("a serve angle is determined by the seed, not by chance", () => {
    const a = step(step(createWorld(42), [{ kind: "start" }], DT).world, [{ kind: "serve" }], DT)
      .events.find((e) => e.kind === "serve-launched")!;
    const b = step(step(createWorld(42), [{ kind: "start" }], DT).world, [{ kind: "serve" }], DT)
      .events.find((e) => e.kind === "serve-launched")!;
    expect(a.kind).toBe("serve-launched");
    expect(b.kind).toBe("serve-launched");
    expect(a.angle).toBe(b.angle);
  });

  test("while playing, the Ball flies at constant velocity on every time slice", () => {
    const world = step(step(createWorld(42), [{ kind: "start" }], DT).world, [{ kind: "serve" }], DT).world;
    const { x: x0, y: y0, vx: vx0, vy: vy0 } = world.ball;
    const result = step(world, [], 5 * DT); // half a second, no walls in the way
    expect(result.world.ball.x).toBeCloseTo(x0 + vx0 * (5 * DT / 1000), 5);
    expect(result.world.ball.y).toBeCloseTo(y0 + vy0 * (5 * DT / 1000), 5);
  });

  test("the Ball bounces off the top wall: velocity flips and the Ball is clamped inside", () => {
    const world = step(step(createWorld(42), [{ kind: "start" }], DT).world, [{ kind: "serve" }], DT).world;
    world.ball.x = FIELD_WIDTH / 2;
    world.ball.y = BALL_RADIUS - 1; // one px into the top wall
    world.ball.vx = 0;
    world.ball.vy = -BALL_BASE_SPEED;
    const result = step(world, [], DT);
    expect(result.world.ball.vy).toBe(BALL_BASE_SPEED);
    expect(result.world.ball.y).toBeLessThanOrEqual(BALL_RADIUS);
  });

  test("the Ball bounces off the side walls: horizontal velocity flips, position clamped inside", () => {
    const world = step(step(createWorld(42), [{ kind: "start" }], DT).world, [{ kind: "serve" }], DT).world;
    world.ball.x = FIELD_WIDTH - BALL_RADIUS + 1; // one px into the right wall
    world.ball.y = FIELD_HEIGHT / 2;
    world.ball.vx = BALL_BASE_SPEED;
    world.ball.vy = 0;
    const rightBounce = step(world, [], DT);
    expect(rightBounce.world.ball.vx).toBe(-BALL_BASE_SPEED);
    expect(rightBounce.world.ball.x).toBeGreaterThanOrEqual(FIELD_WIDTH - BALL_RADIUS);

    const leftWorld = step(step(createWorld(42), [{ kind: "start" }], DT).world, [{ kind: "serve" }], DT).world;
    leftWorld.ball.x = BALL_RADIUS - 1; // one px into the left wall
    leftWorld.ball.y = FIELD_HEIGHT / 2;
    leftWorld.ball.vx = -BALL_BASE_SPEED;
    leftWorld.ball.vy = 0;
    const leftBounce = step(leftWorld, [], DT);
    expect(leftBounce.world.ball.vx).toBe(BALL_BASE_SPEED);
    expect(leftBounce.world.ball.x).toBeLessThanOrEqual(BALL_RADIUS);
  });

  const worldInPlay = () =>
    step(step(createWorld(42), [{ kind: "start" }], DT).world, [{ kind: "serve" }], DT).world;
  const PADDLE_TOP = PADDLE_BASELINE_Y - PADDLE_HEIGHT;

  test("a hit on the Paddle centre sends the Ball straight up at the same speed, emitting paddle-hit", () => {
    const world = worldInPlay();
    world.ball.x = FIELD_WIDTH / 2;
    world.ball.y = PADDLE_TOP - BALL_RADIUS; // just about to touch the Paddle
    world.ball.vx = 0;
    world.ball.vy = BALL_BASE_SPEED;
    const result = step(world, [], DT);
    expect(result.events).toContainEqual({ kind: "paddle-hit" });
    expect(result.world.ball.vx).toBeCloseTo(0, 5);
    expect(result.world.ball.vy).toBeCloseTo(-BALL_BASE_SPEED, 5);
    expect(result.world.ball.y).toBeLessThanOrEqual(PADDLE_TOP - BALL_RADIUS);
  });

  test("a hit at the Paddle edge sends the Ball up to 45° above horizontal", () => {
    const world = worldInPlay();
    world.ball.x = FIELD_WIDTH / 2 + PADDLE_WIDTH / 2; // dead centre of the right edge
    world.ball.y = PADDLE_TOP - BALL_RADIUS;
    world.ball.vx = 0;
    world.ball.vy = BALL_BASE_SPEED;
    const result = step(world, [], DT);
    expect(result.events).toContainEqual({ kind: "paddle-hit" });
    expect(result.world.ball.vx).toBeGreaterThan(0); // deflected right
    // 45° above horizontal: |vx| == |vy|, same total speed.
    expect(Math.abs(result.world.ball.vx)).toBeCloseTo(Math.abs(result.world.ball.vy), 5);
    expect(Math.hypot(result.world.ball.vx, result.world.ball.vy)).toBeCloseTo(BALL_BASE_SPEED, 5);
  });

  test("a Ball not over the Paddle does not bounce off it", () => {
    const world = worldInPlay();
    world.ball.x = FIELD_WIDTH / 2 + PADDLE_WIDTH / 2 + 40; // well past the Paddle
    world.ball.y = PADDLE_TOP - BALL_RADIUS;
    world.ball.vx = 0;
    world.ball.vy = BALL_BASE_SPEED;
    const result = step(world, [], DT);
    expect(result.events).not.toContainEqual({ kind: "paddle-hit" });
    expect(result.world.ball.vy).toBeGreaterThan(0); // still falling
  });

  test("a Ball lost out the bottom costs a Life, re-centres the Paddle, and returns to a Serve at base speed", () => {
    const world = worldInPlay();
    world.paddle.x = 150; // off-centre, so the re-centre is observable
    world.ball.x = FIELD_WIDTH / 4;
    world.ball.y = PADDLE_BASELINE_Y + 100; // past the Paddle, falling
    world.ball.vx = 0;
    world.ball.vy = BALL_BASE_SPEED;
    const result = step(world, [], DT);
    expect(result.events).toContainEqual({ kind: "life-lost" });
    expect(result.world.lives).toBe(2);
    expect(result.world.state).toBe("serving");
    expect(result.world.paddle.x).toBe(FIELD_WIDTH / 2);
    expect(result.world.ball.x).toBe(FIELD_WIDTH / 2);
    expect(result.world.ball.y).toBe(PADDLE_BASELINE_Y - PADDLE_HEIGHT - BALL_RADIUS);
    // the Ball is reset to base speed for the next Serve
    expect(result.world.ball.vx).toBe(0);
    expect(result.world.ball.vy).toBe(0);
  });

  const loseLife = (world: World) => {
    // Drop the Ball out the bottom below the Paddle, then step until it is gone.
    const moved = step(world, [{ kind: "paddle-move", dx: -300 }], DT).world;
    moved.ball.x = FIELD_WIDTH / 4;
    moved.ball.y = FIELD_HEIGHT + 10;
    moved.ball.vx = 0;
    moved.ball.vy = BALL_BASE_SPEED;
    return step(moved, [], DT);
  };

  test("losing all 3 Lives ends the Run in the game-over State", () => {
    let world = step(createWorld(42), [{ kind: "start" }], DT).world; // serving
    for (let life = 1; life <= 3; life++) {
      const served = step(world, [{ kind: "serve" }], DT); // playing
      const lost = loseLife(served.world);
      expect(lost.events).toContainEqual({ kind: "life-lost" });
      expect(lost.world.lives).toBe(3 - life);
      world = lost.world;
    }
    expect(world.state).toBe("game-over");
    expect(world.lives).toBe(0);
  });

  test("a new-run command from game over starts a fresh Run in serving", () => {
    let world = step(createWorld(42), [{ kind: "start" }], DT).world;
    for (let life = 1; life <= 3; life++) {
      const served = step(world, [{ kind: "serve" }], DT);
      world = loseLife(served.world).world;
    }
    expect(world.state).toBe("game-over");
    const result = step(world, [{ kind: "new-run" }], DT);
    expect(result.world.state).toBe("serving");
    expect(result.world.lives).toBe(3);
    expect(result.world.score).toBe(0);
    expect(result.world.level).toBe(1);
    expect(result.world.paddle.x).toBe(FIELD_WIDTH / 2);
    expect(result.events).toContainEqual({ kind: "state-changed", from: "game-over", to: "serving" });
  });

  test("a new-run command is ignored while playing", () => {
    const world = step(step(createWorld(42), [{ kind: "start" }], DT).world, [{ kind: "serve" }], DT).world;
    const result = step(world, [{ kind: "new-run" }], DT);
    expect(result.world.state).toBe("playing");
    expect(result.events).toEqual([]);
  });

  test("the same seed, commands, and time slices replay identically", () => {
    const run = () => {
      const start = step(createWorld(42), [{ kind: "start" }], DT);
      const serve = step(start.world, [{ kind: "serve" }], DT);
      return {
        world: serve.world,
        events: [...start.events, ...serve.events],
      };
    };
    expect(run()).toEqual(run());
  });
});
