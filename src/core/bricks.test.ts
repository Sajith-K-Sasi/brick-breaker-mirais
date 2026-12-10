import { describe, expect, test } from "vitest";
import { createWorld, type World } from "./world";
import { step, type GameEvent } from "./step";
import { buildLevel, LEVEL_COUNT } from "./levels";
import {
  BALL_RADIUS,
  BALL_BASE_SPEED,
  BRICK_POINTS_PER_HIT,
  BALL_HIT_SPEEDUP,
  BALL_MAX_SPEED,
  LEVEL_CLEAR_BONUS,
  INTERSTITIAL_MS,
  POWERUP_CATCH_POINTS,
} from "./layout";

const DT = 1000 / 60;

// A world one Slice in, already served: playing, Ball in flight.
const served = () =>
  step(step(createWorld(42), [{ kind: "start" }], DT).world, [{ kind: "serve" }], DT);
const worldInPlay = () => served().world;

// Ticket #4: Bricks & score. Every test drives the deterministic core through
// the single seam (step), or inspects pure layout data (buildLevel). No DOM,
// no renderer, no audio — observable outcomes only (spec #1).

describe("the Brick grid", () => {
  test("a fresh world shows First Contact: 8 full rows of 12 Standard Bricks", () => {
    const world = createWorld(42);
    expect(world.bricks.length).toBe(8 * 12);
    // Every Brick is Standard: one hit shatters it.
    expect(world.bricks.every((b) => b.toughness === 1)).toBe(true);
    // The 8 rows are full: 12 Bricks each.
    const perRow = new Map<number, number>();
    for (const b of world.bricks) perRow.set(b.row, (perRow.get(b.row) ?? 0) + 1);
    expect(perRow.size).toBe(8);
    for (const n of perRow.values()) expect(n).toBe(12);
  });

  test("The Wedge: a pyramid 4→12 wide; the 3 middle bricks of the bottom row are 2-hit Tough Bricks", () => {
    const bricks = buildLevel(2);
    expect(bricks.length).toBe(72); // 4 + 5 + ... + 12
    const perRow = new Map<number, number>();
    for (const b of bricks) perRow.set(b.row, (perRow.get(b.row) ?? 0) + 1);
    const widths = [...perRow.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
    expect(widths).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12]);
    const tough = bricks.filter((b) => b.maxToughness > 1);
    expect(tough.length).toBe(3);
    expect(tough.every((b) => b.row === 8 && b.toughness === 2)).toBe(true);
    // Every other Brick in The Wedge is Standard.
    expect(bricks.filter((b) => b.maxToughness === 1).length).toBe(69);
  });
});

describe("Ball–Brick collision", () => {
  test("a falling Ball bounces off a Brick, pays 10 points, and shatters a Standard Brick", () => {
    const world = worldInPlay();
    const brick = world.bricks[0];
    world.balls[0].x = brick.x + brick.width / 2;
    world.balls[0].y = brick.y - BALL_RADIUS - 1; // one px from contact, falling
    world.balls[0].vx = 0;
    world.balls[0].vy = BALL_BASE_SPEED;
    const result = step(world, [], DT);
    expect(result.events).toContainEqual({ kind: "brick-hit", x: brick.x + brick.width / 2, y: brick.y + brick.height / 2, row: 0 });
    expect(result.world.score).toBe(BRICK_POINTS_PER_HIT);
    // Bounced up, clamped out of the Brick.
    expect(result.world.balls[0].vy).toBeLessThan(0);
    expect(result.world.balls[0].y).toBeLessThanOrEqual(brick.y - BALL_RADIUS);
    // A Standard Brick shatters on the first hit.
    expect(result.events).toContainEqual({ kind: "brick-shattered", x: brick.x + brick.width / 2, y: brick.y + brick.height / 2, row: 0, maxToughness: 1 });
    expect(result.world.bricks.length).toBe(95);
  });

  test("a 2-hit Tough Brick survives the first hit and shatters on the second, paying 20 in total", () => {
    let world = worldInPlay();
    world.bricks = buildLevel(2); // The Wedge, for its 3 Tough Bricks
    const tough = world.bricks.find((b) => b.maxToughness === 2)!;
    world.balls[0].x = tough.x + tough.width / 2;
    world.balls[0].y = tough.y - BALL_RADIUS - 1;
    world.balls[0].vx = 0;
    world.balls[0].vy = BALL_BASE_SPEED;
    const first = step(world, [], DT);
    expect(first.world.bricks.length).toBe(72); // not shattered yet
    expect(first.world.bricks.find((b) => b.x === tough.x && b.y === tough.y)!.toughness).toBe(1);
    expect(first.world.score).toBe(BRICK_POINTS_PER_HIT);
    expect(first.events.some((e) => e.kind === "brick-shattered")).toBe(false);
    // Aim at the same Brick again for the second hit.
    first.world.balls[0].x = tough.x + tough.width / 2;
    first.world.balls[0].y = tough.y - BALL_RADIUS - 1;
    first.world.balls[0].vx = 0;
    first.world.balls[0].vy = BALL_BASE_SPEED;
    const second = step(first.world, [], DT);
    expect(second.world.bricks.length).toBe(71);
    expect(second.world.score).toBe(2 * BRICK_POINTS_PER_HIT);
    expect(second.events).toContainEqual({ kind: "brick-shattered", x: tough.x + tough.width / 2, y: tough.y + tough.height / 2, row: tough.row, maxToughness: tough.maxToughness });
  });

  test("a Brick hit gives the Ball a small speed-up at the same flight angle", () => {
    const world = worldInPlay();
    const brick = world.bricks[0];
    world.balls[0].x = brick.x + brick.width / 2;
    world.balls[0].y = brick.y - BALL_RADIUS - 1;
    world.balls[0].vx = 0;
    world.balls[0].vy = BALL_BASE_SPEED;
    const result = step(world, [], DT);
    const speed = Math.hypot(result.world.balls[0].vx, result.world.balls[0].vy);
    expect(speed).toBeCloseTo(BALL_BASE_SPEED + BALL_HIT_SPEEDUP, 5);
    // The rebound is still straight up: only the magnitude changed.
    expect(result.world.balls[0].vx).toBeCloseTo(0, 5);
  });

  test("a Ball at the global max speed still hits the Brick it aims at — no tunnelling", () => {
    const world = worldInPlay();
    const brick = world.bricks[0];
    world.balls[0].x = brick.x + brick.width / 2;
    world.balls[0].y = brick.y - BALL_RADIUS - 1; // one px from contact, falling
    world.balls[0].vx = 0;
    world.balls[0].vy = BALL_MAX_SPEED; // the fastest the game can fly: 3.33 px per slice
    const result = step(world, [], DT);
    expect(result.events).toContainEqual({ kind: "brick-hit", x: brick.x + brick.width / 2, y: brick.y + brick.height / 2, row: 0 });
    // It bounced back up, clamped out of the Brick — it never passed through.
    expect(result.world.balls[0].vy).toBeLessThan(0);
    expect(result.world.balls[0].y).toBeLessThanOrEqual(brick.y - BALL_RADIUS);
  });

  test("a Ball falling at the max speed from 16 px above always lands the hit — never ghosts past", () => {
    let world = worldInPlay();
    const brick = world.bricks[0];
    world.balls[0].x = brick.x + brick.width / 2;
    world.balls[0].y = brick.y - BALL_RADIUS - 16; // 16 px above, clear of the top wall
    world.balls[0].vx = 0;
    world.balls[0].vy = BALL_MAX_SPEED;
    let slices = 0;
    while (slices < 10 && world.bricks.length === 96) {
      world = step(world, [], DT).world;
      slices += 1;
    }
    expect(slices).toBeLessThan(10); // the collision lands well within 10 slices
    expect(world.bricks.length).toBe(95); // the aimed-at Brick shattered
    expect(world.balls[0].y).toBeLessThanOrEqual(brick.y - BALL_RADIUS); // clamped out, above the face
    expect(world.balls[0].vy).toBeLessThan(0); // rebounded up
  });

  test("the speed cap is global: a Ball faster than the cap is brought back to it", () => {
    const world = worldInPlay();
    const brick = world.bricks[0];
    world.balls[0].x = brick.x + brick.width / 2;
    world.balls[0].y = brick.y - BALL_RADIUS - 1;
    world.balls[0].vx = 0;
    world.balls[0].vy = BALL_MAX_SPEED * 5; // faster than the game ever flies
    const result = step(world, [], DT);
    expect(Math.hypot(result.world.balls[0].vx, result.world.balls[0].vy)).toBeCloseTo(BALL_MAX_SPEED, 5);
  });

  test("the per-hit speed-up accumulates but never exceeds the global cap", () => {
    let world = worldInPlay();
    for (let hit = 1; hit <= 30; hit++) {
      aimAtFrontBrick(world);
      const brick = world.bricks[0];
      const result = step(world, [], DT);
      expect(result.events).toContainEqual({ kind: "brick-hit", x: brick.x + brick.width / 2, y: brick.y + brick.height / 2, row: brick.row });
      const speed = Math.hypot(result.world.balls[0].vx, result.world.balls[0].vy);
      expect(speed).toBeLessThanOrEqual(BALL_MAX_SPEED);
      world = result.world;
    }
    // 8 px/s per hit: however the Ball started, 30 hits drive it into the
    // global cap, which then holds.
    expect(Math.hypot(world.balls[0].vx, world.balls[0].vy)).toBe(BALL_MAX_SPEED);
  });
});

// Aim the Ball dead-centre into the front-most remaining Brick, falling at
// its current speed. The centre sits one px inside the Brick's face, so a
// hit lands in exactly one slice whatever the speed — a Ball below the
// serve speed might otherwise crawl less than a px per slice and never reach
// the face. The aim is re-set before every slice, so clearLevel shatters the
// Level brick by brick through the seam alone.
function aimAtFrontBrick(world: World) {
  const brick = world.bricks[0];
  world.balls[0].x = brick.x + brick.width / 2;
  world.balls[0].y = brick.y - BALL_RADIUS + 1;
  world.balls[0].vx = 0;
  world.balls[0].vy = Math.abs(world.balls[0].vy); // falling at the current speed
}

function clearLevel(world: World): { world: World; events: GameEvent[] } {
  const events: GameEvent[] = [];
  let w = world;
  while (w.state === "playing") {
    aimAtFrontBrick(w);
    const result = step(w, [], DT);
    events.push(...result.events);
    w = result.world;
  }
  return { world: w, events };
}

describe("Level clear & the Interstitial", () => {
  test("shattering the last Brick clears the Level: +500, level-cleared event, Interstitial State", () => {
    const { world, events } = clearLevel(worldInPlay());
    expect(world.state).toBe("interstitial");
    expect(world.bricks.length).toBe(0);
    // 96 hits at 10 points, plus the Level-clear bonus.
    expect(world.score).toBe(96 * BRICK_POINTS_PER_HIT + LEVEL_CLEAR_BONUS);
    expect(events).toContainEqual({ kind: "level-cleared", level: 1 });
    expect(events).toContainEqual({ kind: "state-changed", from: "playing", to: "interstitial" });
    // The Ball waits on the Paddle for the next Serve.
    expect(world.balls[0].x).toBe(world.paddle.x);
    expect(world.balls[0].vy).toBe(0);
  });

  test("the Interstitial auto-advances to the next Level: The Wedge begins in the serving State", () => {
    const { world: cleared } = clearLevel(worldInPlay());
    expect(cleared.state).toBe("interstitial");
    // No command is sent: the Interstitial advances on its own, after exactly
    // its fixed duration.
    let w = cleared;
    const events: GameEvent[] = [];
    let slices = 0;
    while (w.state === "interstitial") {
      const result = step(w, [], DT);
      events.push(...result.events);
      w = result.world;
      slices += 1;
    }
    expect(slices).toBe(Math.round(INTERSTITIAL_MS / DT));
    expect(w.state).toBe("serving");
    expect(w.level).toBe(2);
    expect(w.bricks.length).toBe(72); // The Wedge
    expect(events).toContainEqual({ kind: "state-changed", from: "interstitial", to: "serving" });
    expect(w.balls[0].x).toBe(w.paddle.x);
    expect(w.balls[0].vy).toBe(0);
  });

  test(`clearing the last available Level (of ${LEVEL_COUNT}) ends the Run in victory after the Interstitial`, () => {
    const world = worldInPlay();
    world.level = LEVEL_COUNT; // the last Level in play order
    world.bricks = buildLevel(LEVEL_COUNT); // The Gauntlet
    const { world: cleared, events: clearedEvents } = clearLevel(world);
    expect(cleared.state).toBe("interstitial");
    expect(clearedEvents).toContainEqual({ kind: "level-cleared", level: LEVEL_COUNT });
    // The Interstitial runs out with no next Level to advance into.
    let w = cleared;
    const events: GameEvent[] = [];
    while (w.state === "interstitial") {
      const result = step(w, [], DT);
      events.push(...result.events);
      w = result.world;
    }
    expect(w.state).toBe("victory");
    expect(events).toContainEqual({ kind: "victory" });
    // The Gauntlet: 24 three-hit Bricks (72 hits) + 48 two-hit (96) + 48
    // Standard (48) = 216 hits, plus the Level-clear bonus, plus every
    // Power-up the Paddle caught on the way down (ticket #6).
    const caught = clearedEvents.filter((e) => e.kind === "power-up-caught").length;
    expect(w.score).toBe(
      216 * BRICK_POINTS_PER_HIT + LEVEL_CLEAR_BONUS + caught * POWERUP_CATCH_POINTS,
    );
  });

  test("a new-run from victory starts a fresh Run: title's First Contact, Lives, score reset", () => {
    const world = worldInPlay();
    world.level = LEVEL_COUNT;
    world.bricks = buildLevel(LEVEL_COUNT);
    const { world: cleared } = clearLevel(world);
    let w = cleared;
    while (w.state === "interstitial") w = step(w, [], DT).world;
    expect(w.state).toBe("victory");
    const result = step(w, [{ kind: "new-run" }], DT);
    expect(result.world.state).toBe("serving");
    expect(result.world.level).toBe(1);
    expect(result.world.bricks.length).toBe(8 * 12); // First Contact again
    expect(result.world.lives).toBe(3);
    expect(result.world.score).toBe(0);
    expect(result.events).toContainEqual({ kind: "state-changed", from: "victory", to: "serving" });
  });

  test("a run with Brick hits and a Level clear replays identically for the same seed and slices", () => {
    const run = () => {
      let world = step(createWorld(42), [{ kind: "start" }], DT).world;
      world = step(world, [{ kind: "serve" }], DT).world;
      const { world: cleared, events } = clearLevel(world);
      const advEvents: GameEvent[] = [];
      let w = cleared;
      while (w.state === "interstitial") {
        const result = step(w, [], DT);
        advEvents.push(...result.events);
        w = result.world;
      }
      return { world: w, events: [...events, ...advEvents] };
    };
    expect(run()).toEqual(run());
  });
});
