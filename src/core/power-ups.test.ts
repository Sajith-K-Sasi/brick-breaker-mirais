import { describe, expect, test } from "vitest";
import { createWorld, type Effect, type EffectKind, type World } from "./world";
import { step } from "./step";
import {
  BALL_BASE_SPEED,
  BALL_RADIUS,
  FIELD_WIDTH,
  PADDLE_BASELINE_Y,
  PADDLE_HEIGHT,
  PADDLE_WIDTH,
  POWERUP_CATCH_POINTS,
  POWERUP_DROP_CHANCE,
  POWERUP_GRAVITY,
  POWERUP_RADIUS,
  SLOW_BALL_FACTOR,
  SLOW_BALL_MS,
  WIDE_PADDLE_MS,
  WIDE_PADDLE_WIDTH,
} from "./layout";

// Ticket #6: Power-ups. Roughly 15% of shattering Bricks drop one, seeded and
// reproducible, falling under gravity toward the Paddle. Driven through the
// single seam (step) only.

const DT = 1000 / 60;

// A served world in the playing State.
function servedWorld(seed = 42): World {
  const started = step(createWorld(seed), [{ kind: "start" }], DT).world;
  return step(started, [{ kind: "serve" }], DT).world;
}

// Keep two Bricks: the front-most one can be shattered (the only thing that
// can drop a Power-up) while the Level stays in play — a cleared Level would
// freeze the Field in the Interstitial.
function keepTwoBricks(world: World): World {
  world.bricks = world.bricks.slice(0, 2);
  return world;
}

// Aim the Ball just under the front-most Brick, falling at base speed, so the
// next slice strikes it — and shatters it, since Level one's row zero is all
// Standard Bricks.
function shatterFrontBrick(world: World) {
  const brick = world.bricks[0];
  world.balls[0].x = brick.x + brick.width / 2;
  world.balls[0].y = brick.y - BALL_RADIUS + 1;
  world.balls[0].vx = 0;
  world.balls[0].vy = BALL_BASE_SPEED;
  return step(world, [], DT);
}

// The RNG states pinned for these tests: the first draw from state 7 lands
// under the 15% drop chance (a drop fires), from state 0 it does not.
const DROPPING_RNG_STATE = 7;
const NON_DROPPING_RNG_STATE = 0;

describe("Power-up drops", () => {
  test("a shattering Brick whose seeded roll drops pays out a Power-up and emits power-up-dropped", () => {
    const world = keepTwoBricks(servedWorld());
    world.rng = { state: DROPPING_RNG_STATE };
    const result = shatterFrontBrick(world);
    const dropped = result.events.find((e) => e.kind === "power-up-dropped");
    expect(dropped?.kind).toBe("power-up-dropped");
    expect(result.world.powerUps).toHaveLength(1);
    // The drop starts at the Brick's centre.
    const brick = world.bricks[0];
    expect(dropped!.x).toBe(brick.x + brick.width / 2);
    expect(dropped!.y).toBe(brick.y + brick.height / 2);
  });

  test("a shattering Brick whose seeded draw misses the drop chance drops nothing", () => {
    const world = keepTwoBricks(servedWorld());
    world.rng = { state: NON_DROPPING_RNG_STATE };
    const result = shatterFrontBrick(world);
    expect(result.events.find((e) => e.kind === "power-up-dropped")).toBeUndefined();
    expect(result.world.powerUps).toHaveLength(0);
  });

  test("roughly 15% of shattering Bricks drop a Power-up across seeds", () => {
    let drops = 0;
    const SHATTERS = 2000;
    for (let seed = 1; seed <= SHATTERS; seed++) {
      const world = keepTwoBricks(servedWorld(seed));
      const result = shatterFrontBrick(world);
      if (result.events.some((e) => e.kind === "power-up-dropped")) drops++;
    }
    const rate = drops / SHATTERS;
    expect(rate).toBeGreaterThanOrEqual(POWERUP_DROP_CHANCE - 0.03);
    expect(rate).toBeLessThanOrEqual(POWERUP_DROP_CHANCE + 0.03);
  });

  test("drops are seeded: the same seed and commands replay identically", () => {
    const play = () => {
      const world = keepTwoBricks(servedWorld(7));
      const result = shatterFrontBrick(world);
      return { world: result.world, events: result.events };
    };
    expect(play()).toEqual(play());
  });
});

describe("Power-up gravity", () => {
  test("a dropped Power-up accelerates downward on every slice", () => {
    const world = keepTwoBricks(servedWorld());
    world.rng = { state: DROPPING_RNG_STATE };
    const result = shatterFrontBrick(world);
    const dropped = result.world.powerUps[0];

    const k = DT / 1000;
    const after = step(result.world, [], DT).world.powerUps[0];
    // Each slice adds one gravity step of speed, and the distance follows the
    // new speed (the same integration the Ball uses).
    expect(dropped.vy).toBeCloseTo(POWERUP_GRAVITY * k, 6);
    expect(after.vy).toBeCloseTo(dropped.vy + POWERUP_GRAVITY * k, 6);
    expect(after.y).toBeCloseTo(dropped.y + after.vy * k, 6);
    // Nothing horizontal: the drop only falls.
    expect(after.x).toBe(dropped.x);
  });

  test("a Power-up that falls past the bottom of the Field is gone", () => {
    const world = servedWorld();
    world.powerUps = [{ kind: "slow-ball", x: 100, y: 599, vy: 600 }];
    // One slice carries it past the bottom edge, top first.
    const after = step(world, [], DT).world;
    expect(after.powerUps).toHaveLength(0);
  });
});
// Ticket #6 continued: the Paddle catches drops, and each kind grants its
// timed Effect — wide Paddle, or every Ball at 70% speed. Catching an active
// Effect refreshes its timer; Effects do not stack, persist across Level
// transitions, and reset only with a new Run.

const PADDLE_TOP = PADDLE_BASELINE_Y - PADDLE_HEIGHT;

// A drop resting right on the Paddle's top, about to be caught.
function dropOnPaddle(world: World, kind: EffectKind): World {
  world.powerUps = [{ kind, x: world.paddle.x, y: PADDLE_TOP - POWERUP_RADIUS, vy: 0 }];
  return world;
}

// Hold the Ball still in open space between the Bricks and the Paddle so
// effect timers can tick without the Ball interfering.
function stillBall(world: World): World {
  world.balls[0].x = FIELD_WIDTH / 2;
  world.balls[0].y = 450;
  world.balls[0].vx = 0;
  world.balls[0].vy = 0;
  return world;
}

function catchDrop(world: World) {
  return step(world, [], DT); // one slice: gravity carries the drop into the Paddle
}

describe("catching a Power-up", () => {
  test("the Paddle catching a drop pays +50, emits power-up-caught, and removes the drop", () => {
    const world = dropOnPaddle(stillBall(servedWorld()), "wide-paddle");
    const scoreBefore = world.score;
    const result = catchDrop(world);
    const caught = result.events.find((e) => e.kind === "power-up-caught");
    expect(caught?.kind).toBe("power-up-caught");
    expect(caught!.powerUpKind).toBe("wide-paddle");
    expect(result.world.score).toBe(scoreBefore + POWERUP_CATCH_POINTS);
    expect(result.world.powerUps).toHaveLength(0);
  });

  test("a drop missing the Paddle falls past it without paying", () => {
    const world = servedWorld();
    world.powerUps = [{ kind: "wide-paddle", x: 100, y: PADDLE_TOP - POWERUP_RADIUS, vy: 0 }];
    const result = step(world, [], DT);
    expect(result.events.find((e) => e.kind === "power-up-caught")).toBeUndefined();
    expect(result.world.score).toBe(0);
  });
});

describe("the wide-paddle Effect", () => {
  test("catching a wide-paddle Power-up widens the Paddle", () => {
    const world = dropOnPaddle(stillBall(servedWorld()), "wide-paddle");
    const result = catchDrop(world);
    expect(result.world.effects).toEqual([{ kind: "wide-paddle", msLeft: WIDE_PADDLE_MS }]);
    expect(result.world.paddle.width).toBe(WIDE_PADDLE_WIDTH);
  });

  test("the wide Paddle lasts about 10 seconds, then shrinks back to the base width", () => {
    const world = dropOnPaddle(stillBall(servedWorld()), "wide-paddle");
    let w = catchDrop(world).world;
    // Halfway through, the Paddle is still wide.
    for (let i = 0; i < 300; i++) w = step(w, [], DT).world;
    expect(w.effects).toHaveLength(1);
    expect(w.paddle.width).toBe(WIDE_PADDLE_WIDTH);
    // 10 seconds of play in total: the Effect expires and the width returns.
    for (let i = 0; i < 300; i++) w = step(w, [], DT).world;
    expect(w.effects).toHaveLength(0);
    expect(w.paddle.width).toBe(PADDLE_WIDTH);
  });
});

describe("the slow-ball Effect", () => {
  const flightDistance = (effects: Effect[]) => {
    const world = servedWorld();
    world.effects = effects;
    world.balls[0].x = 200;
    world.balls[0].y = 400;
    world.balls[0].vx = 100;
    world.balls[0].vy = 100;
    let w = world;
    for (let i = 0; i < 10; i++) w = step(w, [], DT).world;
    return Math.hypot(w.balls[0].x - 200, w.balls[0].y - 400);
  };

  test("while slow-ball is active the Ball flies at 70% of its normal speed", () => {
    const normal = flightDistance([]);
    const slow = flightDistance([{ kind: "slow-ball", msLeft: SLOW_BALL_MS }]);
    expect(slow).toBeCloseTo(normal * SLOW_BALL_FACTOR, 6);
  });

  test("the slow-ball Effect expires after about 10 seconds of play", () => {
    const world = dropOnPaddle(stillBall(servedWorld()), "slow-ball");
    let w = catchDrop(world).world;
    expect(w.effects).toEqual([{ kind: "slow-ball", msLeft: SLOW_BALL_MS }]);
    for (let i = 0; i < 600; i++) w = step(w, [], DT).world;
    expect(w.effects).toHaveLength(0);
  });
});

describe("timed Effect rules", () => {
  test("catching an active Effect refreshes its timer instead of stacking", () => {
    const world = stillBall(servedWorld());
    world.effects = [{ kind: "wide-paddle", msLeft: 5_000 }];
    world.paddle.width = WIDE_PADDLE_WIDTH;
    const result = catchDrop(dropOnPaddle(world, "wide-paddle"));
    expect(result.world.effects).toHaveLength(1); // refreshed, not stacked
    expect(result.world.effects[0].msLeft).toBe(WIDE_PADDLE_MS);
  });

  test("active Effects persist across a Level transition and keep ticking in the next Level", () => {
    const world = dropOnPaddle(stillBall(servedWorld()), "wide-paddle");
    let w = catchDrop(world).world;
    expect(w.effects).toHaveLength(1);

    // Clear the Level: the Effect survives the Interstitial and arrives in
    // the next Level, exactly as it was.
    w.bricks = [];
    const levelCleared = step(w, [], DT).world;
    expect(levelCleared.state).toBe("interstitial");
    const msAtClear = levelCleared.effects[0].msLeft;
    let through = levelCleared;
    while (through.state === "interstitial") through = step(through, [], DT).world;
    expect(through.state).toBe("serving");
    expect(through.level).toBe(2);
    expect(through.effects).toHaveLength(1);
    expect(through.effects[0].kind).toBe("wide-paddle");
    expect(through.effects[0].msLeft).toBeCloseTo(msAtClear, 6);
    expect(through.paddle.width).toBe(WIDE_PADDLE_WIDTH);

    // Once play resumes in the new Level, the timer ticks again. The serve
    // launches and flies in the same slice, so two slices pass in all.
    const served = step(through, [{ kind: "serve" }], DT).world;
    const nextSlice = step(served, [], DT).world;
    expect(nextSlice.effects[0].msLeft).toBeCloseTo(msAtClear - 2 * DT, 6);
  });

  test("a new Run clears Effects and drops in flight", () => {
    const world = servedWorld();
    world.state = "game-over";
    world.effects = [{ kind: "wide-paddle", msLeft: 5_000 }];
    world.powerUps = [{ kind: "slow-ball", x: 100, y: 300, vy: 0 }];
    const result = step(world, [{ kind: "new-run" }], DT);
    expect(result.world.effects).toEqual([]);
    expect(result.world.powerUps).toEqual([]);
    expect(result.world.paddle.width).toBe(PADDLE_WIDTH);
  });
});
