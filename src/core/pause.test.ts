import { describe, expect, test } from "vitest";
import { createWorld, type World } from "./world";
import { step } from "./step";

const DT = 1000 / 60;

// A world one Slice in, already served: playing, Ball in flight.
const worldInPlay = () =>
  step(
    step(createWorld(42), [{ kind: "start" }], DT).world,
    [{ kind: "serve" }],
    DT,
  ).world;

describe("pause (ticket #9)", () => {
  test("pause moves playing to paused, emitting state-changed", () => {
    const result = step(worldInPlay(), [{ kind: "pause" }], DT);
    expect(result.world.state).toBe("paused");
    expect(result.events).toContainEqual({ kind: "state-changed", from: "playing", to: "paused" });
  });

  test("pause again resumes to playing, emitting state-changed", () => {
    const paused = step(worldInPlay(), [{ kind: "pause" }], DT).world;
    const result = step(paused, [{ kind: "pause" }], DT);
    expect(result.world.state).toBe("playing");
    expect(result.events).toContainEqual({ kind: "state-changed", from: "paused", to: "playing" });
  });

  test("the simulation is frozen while paused: Balls do not move and Effects do not tick", () => {
    const inPlay = worldInPlay();
    const withEffect: World = { ...inPlay, effects: [{ kind: "wide-paddle", msLeft: 5000 }] };
    const paused = step(withEffect, [{ kind: "pause" }], DT).world;

    // Several slices pass while paused — nothing in the world may move.
    let frozen = paused;
    for (let i = 0; i < 30; i++) {
      frozen = step(frozen, [], DT).world;
      expect(frozen.state).toBe("paused");
    }
    expect(frozen.balls[0].x).toBe(paused.balls[0].x);
    expect(frozen.balls[0].y).toBe(paused.balls[0].y);
    expect(frozen.balls[0].vx).toBe(paused.balls[0].vx);
    expect(frozen.balls[0].vy).toBe(paused.balls[0].vy);
    expect(frozen.effects[0]?.msLeft).toBe(5000);
    expect(frozen.score).toBe(paused.score);
  });

  test("pause from serving resumes to serving", () => {
    const serving = step(createWorld(42), [{ kind: "start" }], DT).world;
    const paused = step(serving, [{ kind: "pause" }], DT).world;
    expect(paused.state).toBe("paused");
    const resumed = step(paused, [{ kind: "pause" }], DT).world;
    expect(resumed.state).toBe("serving");
  });

  test("pause is ignored outside serving and playing", () => {
    const title = createWorld(42);
    const titleResult = step(title, [{ kind: "pause" }], DT);
    expect(titleResult.world.state).toBe("title");
    expect(titleResult.events).toEqual([]);
  });
});