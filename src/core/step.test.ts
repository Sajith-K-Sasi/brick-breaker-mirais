import { describe, expect, test } from "vitest";
import { createWorld } from "./world";
import { step } from "./step";

const DT = 1000 / 60;

describe("the deterministic core seam", () => {
  test("a fresh world starts in the title State", () => {
    const world = createWorld(42);
    expect(world.state).toBe("title");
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

  test("a serve before a start is ignored: no events, State stays title", () => {
    const world = createWorld(42);
    const result = step(world, [{ kind: "serve" }], DT);
    expect(result.world.state).toBe("title");
    expect(result.events).toEqual([]);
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
