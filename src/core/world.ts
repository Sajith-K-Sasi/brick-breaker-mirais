// The deterministic game core. World in, commands + time slice out world + events.
// No DOM, no clocks, no built-in randomness: every draw comes from the seeded RNG
// carried in the world, so step is a pure function of its inputs (spec #1, ADR-0001).

export type State =
  | "title"
  | "serving"
  | "playing"
  | "paused"
  | "interstitial"
  | "game-over"
  | "victory";

export interface Rng {
  state: number;
}

export interface World {
  state: State;
  rng: Rng;
}

export function createWorld(seed: number): World {
  return {
    state: "title",
    rng: createRng(seed),
  };
}

// Mulberry32: a small, deterministic PRNG. drawRng advances the state without
// mutating it, so the core stays a pure function of its inputs.
export function createRng(seed: number): Rng {
  return { state: seed >>> 0 };
}

export function drawRng(rng: Rng): { value: number; state: number } {
  const a = (rng.state + 0x6d2b79f5) | 0;
  const t = Math.imul(a ^ (a >>> 15), a | 1);
  const t2 = t + Math.imul(t ^ (t >>> 7), t | 61) ^ t;
  const value = ((t2 ^ (t2 >>> 14)) >>> 0) / 4294967296;
  return { value, state: a };
}
