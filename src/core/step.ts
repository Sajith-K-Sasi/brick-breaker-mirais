import type { State, World } from "./world";
import { drawRng } from "./world";

export type Command =
  | { kind: "start" }
  | { kind: "serve" };

export type GameEvent =
  | { kind: "state-changed"; from: State; to: State }
  | { kind: "serve-launched"; angle: number };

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
  _dtMs: number,
): StepResult {
  const next: World = { ...world };
  const events: GameEvent[] = [];

  const changeState = (to: State) => {
    events.push({ kind: "state-changed", from: next.state, to });
    next.state = to;
  };

  for (const command of commands) {
    if (command.kind === "start" && next.state === "title") {
      changeState("serving");
    }
    if (command.kind === "serve" && next.state === "serving") {
      // The seeded RNG decides the serve: 0 is straight up, positive is right;
      // the spec caps the angle at 45° above horizontal, so the range is [-π/4, π/4].
      const draw = drawRng(next.rng);
      next.rng = { state: draw.state };
      events.push({ kind: "serve-launched", angle: (draw.value - 0.5) * (Math.PI / 2) });
      changeState("playing");
    }
  }

  // The fixed time slice (_dtMs) will drive physics once the Ball exists;
  // today only the input commands advance the world.

  return { world: next, events };
}
