import { describe, expect, test } from "vitest";
import { createWorld, type World } from "./world";
import { step } from "./step";
import { buildLevel, LEVEL_COUNT } from "./levels";
import {
  BALL_BASE_SPEED,
  BALL_MAX_SPEED,
  BALL_RADIUS,
  LEVEL_CLEAR_BONUS,
  BRICK_POINTS_PER_HIT,
  POWERUP_CATCH_POINTS,
} from "./layout";

const DT = 1000 / 60;

// Ticket #5: the Run as a whole — the speed ramp across Levels, and the
// victory that ends it. Driven through the single seam (step) only.

// Start a Run and serve, landing in the playing State.
function serveRun(world: World) {
  const started = step(world, [{ kind: "start" }], DT).world;
  return step(started, [{ kind: "serve" }], DT).world;
}

// Aim the Ball dead-centre into the front-most remaining Brick, falling at
// its current speed, so a Level clears brick by brick through the seam alone.
function aimAtFrontBrick(world: World) {
  const brick = world.bricks[0];
  world.balls[0].x = brick.x + brick.width / 2;
  world.balls[0].y = brick.y - BALL_RADIUS + 1;
  world.balls[0].vx = 0;
  world.balls[0].vy = Math.abs(world.balls[0].vy) || BALL_BASE_SPEED;
}

function serveIfWaiting(world: World): World {
  return world.state === "serving"
    ? step(world, [{ kind: "serve" }], DT).world
    : world;
}

// Clears a Level brick by brick, counting the Power-up catches paid on the
// way (ticket #6 drops are seeded, so the count is fixed per seed).
function clearLevel(world: World): { world: World; caught: number } {
  let w = serveIfWaiting(world);
  let caught = 0;
  let guard = 0;
  while (w.state === "playing" && guard++ < 2000) {
    aimAtFrontBrick(w);
    const result = step(w, [], DT);
    caught += result.events.filter((e) => e.kind === "power-up-caught").length;
    w = result.world;
  }
  return { world: w, caught };
}

function pastInterstitial(world: World): World {
  let w = world;
  let guard = 0;
  while (w.state === "interstitial" && guard++ < 2000) w = step(w, [], DT).world;
  return w;
}

describe("the per-Level speed ramp", () => {
  test("each Level serves the Ball faster than the one before", () => {
    const speeds: number[] = [];
    for (let level = 1; level <= LEVEL_COUNT; level++) {
      const world = createWorld(42);
      world.level = level;
      world.bricks = buildLevel(level);
      speeds.push(Math.hypot(serveRun(world).balls[0].vx, serveRun(world).balls[0].vy));
    }
    // Level one serves at the base speed the Field is tuned around.
    expect(speeds[0]).toBeCloseTo(BALL_BASE_SPEED, 6);
    for (let i = 1; i < speeds.length; i++) {
      expect(speeds[i]).toBeGreaterThan(speeds[i - 1]);
    }
    // Even the fastest Level stays inside the global cap the Ball obeys.
    expect(speeds[speeds.length - 1]).toBeLessThanOrEqual(BALL_MAX_SPEED);
  });

  test("a Serve after a lost Life still uses the current Level's speed", () => {
    const fastWorld = createWorld(42);
    fastWorld.level = 3;
    fastWorld.bricks = buildLevel(3);
    const level3Serve = Math.hypot(serveRun(fastWorld).balls[0].vx, serveRun(fastWorld).balls[0].vy);

    const slowWorld = createWorld(42); // still Level 1
    const level1Serve = Math.hypot(serveRun(slowWorld).balls[0].vx, serveRun(slowWorld).balls[0].vy);
    expect(level3Serve).toBeGreaterThan(level1Serve);

    // Drop the Level-3 Ball out the bottom: the Run serves again, faster
    // than Level 1 ever served.
    const playing = serveRun(fastWorld);
    playing.balls[0].x = 40;
    playing.balls[0].y = 1000;
    playing.balls[0].vy = BALL_MAX_SPEED;
    const afterLoss = step(playing, [], DT).world;
    expect(afterLoss.state).toBe("serving");
    const reserved = step(afterLoss, [{ kind: "serve" }], DT).world;
    expect(Math.hypot(reserved.balls[0].vx, reserved.balls[0].vy)).toBeCloseTo(level3Serve, 6);
  });
});

describe("a full Run of five Levels", () => {
  test("clearing all five Levels ends the Run in victory", () => {
    let world = serveRun(createWorld(42));
    const seenLevels: number[] = [];
    for (let level = 1; level <= LEVEL_COUNT; level++) {
      seenLevels.push(world.level);
      expect(world.level).toBe(level);
      // Level one is already in flight; Levels 2-5 arrive from the Interstitial
      // waiting on their Serve.
      expect(["playing", "serving"]).toContain(world.state);
      world = pastInterstitial(clearLevel(world).world);
    }
    expect(seenLevels).toEqual([1, 2, 3, 4, 5]);
    expect(world.state).toBe("victory");
  });

  test("a five-Level Run pays every Brick hit plus a +500 bonus per Level", () => {
    // Every Brick of every Level, hit until it shatters (spec #1 scoring):
    //   First Contact  8 rows x 12 Standard           =  96 hits
    //   The Wedge      69 Standard + 3 two-hit        =  75 hits
    //   Checker        48 Standard + 48 two-hit       = 144 hits
    //   The Keep       51 Standard + 36 two + 9 three = 150 hits
    //   Gauntlet       48 Standard + 48 two + 24 three = 216 hits
    //                                              total = 681 hits
    expect(681 * BRICK_POINTS_PER_HIT + 5 * LEVEL_CLEAR_BONUS).toBe(9310);
    let world = serveRun(createWorld(42));
    let caught = 0;
    for (let level = 1; level <= LEVEL_COUNT; level++) {
      const cleared = clearLevel(world);
      caught += cleared.caught;
      world = pastInterstitial(cleared.world);
    }
    expect(world.state).toBe("victory");
    // Every hit, every bonus, and every Power-up caught on the way (ticket #6).
    expect(world.score).toBe(
      681 * BRICK_POINTS_PER_HIT + LEVEL_CLEAR_BONUS * LEVEL_COUNT + caught * POWERUP_CATCH_POINTS,
    );
  });
});