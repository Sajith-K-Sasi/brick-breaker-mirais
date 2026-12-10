import type { Brick, EffectKind, PowerUp, State, World } from "./world";
import { attachBallToPaddle, drawRng, effectDurationMs } from "./world";
import {
  FIELD_WIDTH,
  FIELD_HEIGHT,
  PADDLE_WIDTH,
  PADDLE_BASELINE_Y,
  PADDLE_HEIGHT,
  BALL_RADIUS,
  baseBallSpeed,
  BALL_HIT_SPEEDUP,
  BALL_MAX_SPEED,
  BRICK_POINTS_PER_HIT,
  LEVEL_CLEAR_BONUS,
  INTERSTITIAL_MS,
  LIVES_PER_RUN,
  POWERUP_DROP_CHANCE,
  POWERUP_GRAVITY,
  POWERUP_RADIUS,
  POWERUP_CATCH_POINTS,
  WIDE_PADDLE_WIDTH,
  SLOW_BALL_FACTOR,
  BALL_FAN_SPREAD,
  MAX_BALLS,
  rotateVelocity,
} from "./layout";
import { buildLevel, LEVEL_COUNT } from "./levels";

export type Command =
  | { kind: "start" }
  | { kind: "serve" }
  | { kind: "paddle-move"; dx: number }
  | { kind: "pause" }
  | { kind: "new-run" };

export type GameEvent =
  | { kind: "state-changed"; from: State; to: State }
  | { kind: "serve-launched"; angle: number }
  | { kind: "paddle-hit" }
  | { kind: "brick-hit"; x: number; y: number; row: number }
  | { kind: "brick-shattered"; x: number; y: number; row: number; maxToughness: number }
  | { kind: "power-up-dropped"; x: number; y: number; powerUpKind: EffectKind }
  | { kind: "power-up-caught"; x: number; y: number; powerUpKind: EffectKind }
  | { kind: "level-cleared"; level: number }
  | { kind: "victory" }
  | { kind: "life-lost" }
  | { kind: "game-over" };

// Well under one time slice: a fraction of a slice is enough to call the
// Interstitial clock out, because repeated subtraction drifts.
const DT_EPSILON = 0.5;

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
  dtMs: number,
): StepResult {
  const next: World = {
    ...world,
    paddle: { ...world.paddle },
    // Every Ball in play is copied: physics moves them, and the previous
    // World must stay untouched (purity of the seam).
    balls: world.balls.map((b) => ({ ...b })),
    // Bricks are copied too: a hit lowers toughness, and the previous World
    // must stay untouched (purity of the seam).
    bricks: world.bricks.map((b) => ({ ...b })),
    powerUps: world.powerUps.map((p) => ({ ...p })),
    effects: world.effects.map((e) => ({ ...e })),
  };
  const events: GameEvent[] = [];

  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

  // Was the Interstitial running at the start of this slice? A Level cleared
  // within this slice enters the Interstitial now; its clock must not tick on
  // the same slice it started.
  const wasInterstitial = next.state === "interstitial";

  // The Paddle's width follows the active wide-paddle Effect (ticket #6):
  // a catch widens it in the same slice, an expiry narrows it back, and the
  // centre never leaves the Field whatever the width says.
  const syncPaddleToEffects = () => {
    const wide = next.effects.some((e) => e.kind === "wide-paddle");
    next.paddle.width = wide ? WIDE_PADDLE_WIDTH : PADDLE_WIDTH;
    next.paddle.x = clamp(next.paddle.x, next.paddle.width / 2, FIELD_WIDTH - next.paddle.width / 2);
  };

  // The Paddle's centre never leaves the Field, whatever the command says.
  const movePaddle = (dx: number) => {
    const halfW = next.paddle.width / 2;
    next.paddle.x = clamp(next.paddle.x + dx, halfW, FIELD_WIDTH - halfW);
  };

  const changeState = (to: State) => {
    events.push({ kind: "state-changed", from: next.state, to });
    next.state = to;
  };

  for (const command of commands) {
    if (command.kind === "start" && next.state === "title") {
      changeState("serving");
    }
    // Pause toggles (ticket #9): from playing or serving into the paused
    // State — which the sim already skips, so Balls freeze and Effects stop
    // ticking — and back to where the Run was. Ignored everywhere else.
    if (command.kind === "pause") {
      if (next.state === "playing" || next.state === "serving") {
        next.pausedFrom = next.state;
        changeState("paused");
      } else if (next.state === "paused") {
        const back = next.pausedFrom ?? "playing";
        next.pausedFrom = null;
        changeState(back);
      }
    }
    if (command.kind === "serve" && next.state === "serving") {
      // The seeded RNG decides the serve: a coin flip picks the direction, and a
      // second draw picks the magnitude — 15–45° above horizontal (ticket #3).
      // The reported angle is signed: the magnitude is the angle above
      // horizontal, the sign is the direction (positive = right, negative = left).
      const dir = drawRng(next.rng);
      next.rng = { state: dir.state };
      const mag = drawRng(next.rng);
      next.rng = { state: mag.state };
      const direction = dir.value < 0.5 ? -1 : 1;
      const angle = Math.PI / 12 + (Math.PI / 4 - Math.PI / 12) * mag.value;
      // The Serve's speed is the current Level's base speed: each Level flies
      // faster than the one before (spec #1, ticket #5).
      const speed = baseBallSpeed(next.level);
      next.balls = [
        {
          ...attachBallToPaddle(next.paddle),
          // Above horizontal: cos drives the flight, sin the climb.
          vx: Math.cos(angle) * speed * direction,
          vy: -Math.sin(angle) * speed,
        },
      ];
      events.push({ kind: "serve-launched", angle: direction * angle });
      changeState("playing");
    }
    if (
      command.kind === "paddle-move" &&
      (next.state === "serving" || next.state === "playing")
    ) {
      movePaddle(command.dx);
      if (next.state === "serving") {
        next.balls = [attachBallToPaddle(next.paddle)];
      }
    }
    // A finished Run is replayed: from game over or victory, a new Run
    // begins in the serving State with the Paddle re-centred, the First
    // Contact Bricks restored, and the score and Lives reset (tickets #3, #4).
    if (command.kind === "new-run" && (next.state === "game-over" || next.state === "victory")) {
      next.paddle = { x: FIELD_WIDTH / 2, width: PADDLE_WIDTH };
      next.balls = [attachBallToPaddle(next.paddle)];
      next.bricks = buildLevel(1);
      next.lives = LIVES_PER_RUN;
      next.score = 0;
      next.level = 1;
      next.interstitialMs = 0;
      next.powerUps = [];
      next.effects = [];
      next.pausedFrom = null;
      changeState("serving");
    }
  }

  // The fixed time slice advances the Ball while playing.
  if (next.state === "playing") {
    const k = dtMs / 1000;
    const paddleTop = PADDLE_BASELINE_Y - PADDLE_HEIGHT;
    // The slow-ball Effect moves every Ball in play at 70% of full speed
    // (ticket #6): the Factor rides the movement, so a Ball's own velocity —
    // per-hit speed-ups and the global cap — is never mutated.
    const slowFactor = next.effects.some((e) => e.kind === "slow-ball") ? SLOW_BALL_FACTOR : 1;
    const r = BALL_RADIUS;

    // Movement and walls, for every Ball in play: the slice is one physics
    // pass applied to the whole Fan at once (ticket #7).
    for (const ball of next.balls) {
      ball.x += ball.vx * slowFactor * k;
      ball.y += ball.vy * slowFactor * k;
      // The top wall: the Ball never escapes above it.
      if (ball.y - r < 0) {
        ball.y = r;
        ball.vy = -ball.vy;
      }
      // The side walls: the Ball never escapes through them.
      if (ball.x - r < 0) {
        ball.x = r;
        ball.vx = -ball.vx;
      } else if (ball.x + r > FIELD_WIDTH) {
        ball.x = FIELD_WIDTH - r;
        ball.vx = -ball.vx;
      }
    }

    // Ball–Brick collision, per Ball in play: of every Brick the Ball overlaps, the nearest
    // one (shallowest intrusion) is struck — one hit per slice. The Ball is
    // clamped out of the Brick, and its velocity is flipped only along the
    // axis it came in on, so a fast Ball never tunnels through (ticket #4).
    // of every Brick the Ball overlaps, the nearest one (shallowest
    // intrusion) is struck — one hit per Ball per slice. The Ball is clamped
    // out of the Brick, and its velocity is flipped only along the axis it
    // came in on, so a fast Ball never tunnels through (ticket #4). With a
    // Fan in play, every Ball collides in the same slice (ticket #7).
    for (const ball of next.balls) {
      let struck: Brick | undefined;
      let struckAxis: "x" | "y" = "y";
      let struckIntrusion = Infinity;
      for (const brick of next.bricks) {
        const left = brick.x;
        const top = brick.y;
        const right = brick.x + brick.width;
        const bottom = brick.y + brick.height;
        const overlapX = Math.min(right, ball.x + r) - Math.max(left, ball.x - r);
        const overlapY = Math.min(bottom, ball.y + r) - Math.max(top, ball.y - r);
        if (overlapX <= 0 || overlapY <= 0) continue;
        const intrusion = overlapX + overlapY;
        if (intrusion < struckIntrusion) {
          struckIntrusion = intrusion;
          struck = brick;
          // Resolve along the axis of shallowest intrusion. A dead tie (the
          // Ball's centre inside the Brick) goes with the moving axis.
          if (overlapX < overlapY) struckAxis = "x";
          else if (overlapY < overlapX) struckAxis = "y";
          else struckAxis = Math.abs(ball.vx) >= Math.abs(ball.vy) ? "x" : "y";
        }
      }
      if (!struck) continue;
      const left = struck.x;
      const top = struck.y;
      const right = struck.x + struck.width;
      const bottom = struck.y + struck.height;
      if (struckAxis === "y") {
        if (ball.y < top + struck.height / 2) {
          ball.y = top - r;
          if (ball.vy > 0) ball.vy = -ball.vy;
        } else {
          ball.y = bottom + r;
          if (ball.vy < 0) ball.vy = -ball.vy;
        }
      } else {
        if (ball.x < left + struck.width / 2) {
          ball.x = left - r;
          if (ball.vx > 0) ball.vx = -ball.vx;
        } else {
          ball.x = right + r;
          if (ball.vx < 0) ball.vx = -ball.vx;
        }
      }

      // A hit is a hit: 10 points, a small speed-up, one hit of toughness less.
      next.score += BRICK_POINTS_PER_HIT;
      events.push({ kind: "brick-hit", x: left + struck.width / 2, y: top + struck.height / 2, row: struck.row });
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed > 0) {
        const scale = (speed + BALL_HIT_SPEEDUP) / speed;
        ball.vx *= scale;
        ball.vy *= scale;
      }

      struck.toughness -= 1;
      if (struck.toughness === 0) {
        const centreX = left + struck.width / 2;
        const centreY = top + struck.height / 2;
        next.bricks = next.bricks.filter((b) => b !== struck);
        events.push({ kind: "brick-shattered", x: centreX, y: centreY, row: struck.row, maxToughness: struck.maxToughness });
        // The seeded roll decides the drop: first the chance that this Brick
        // drops at all (~15%), then the kind (ticket #6).
        const drop = drawRng(next.rng);
        next.rng = { state: drop.state };
        if (drop.value < POWERUP_DROP_CHANCE) {
          const kindDraw = drawRng(next.rng);
          next.rng = { state: kindDraw.state };
          // Three kinds share the pool in equal thirds (ticket #7).
          const kind: EffectKind =
            kindDraw.value < 1 / 3 ? "wide-paddle" : kindDraw.value < 2 / 3 ? "slow-ball" : "multi-ball";
          next.powerUps.push({ kind, x: centreX, y: centreY, vy: 0 });
          events.push({ kind: "power-up-dropped", x: centreX, y: centreY, powerUpKind: kind });
        }
      }
    }

    // The Paddle: each falling Ball bounces off the Paddle's top. The hit
    // offset from the Paddle's centre decides the rebound: dead centre is
    // straight up, the edges up to 45° from the vertical (spec #1).
    for (const ball of next.balls) {
      if (ball.vy > 0) {
        const halfW = next.paddle.width / 2;
        const overPaddle = Math.abs(ball.x - next.paddle.x) <= halfW + r;
        if (
          overPaddle &&
          ball.y + r >= paddleTop &&
          ball.y - r <= PADDLE_BASELINE_Y
        ) {
          const offset = clamp((ball.x - next.paddle.x) / halfW, -1, 1);
          const angle = offset * (Math.PI / 4);
          const speed = Math.hypot(ball.vx, ball.vy);
          ball.vx = Math.sin(angle) * speed;
          ball.vy = -Math.cos(angle) * speed;
          ball.y = paddleTop - r;
          events.push({ kind: "paddle-hit" });
        }
      }
    }

    // Power-ups in flight fall under gravity from rest (ticket #6).
    for (const powerUp of next.powerUps) {
      powerUp.vy += POWERUP_GRAVITY * k;
      powerUp.y += powerUp.vy * k;
    }

    // Timed Effects count down during play only. As with the Interstitial
    // clock, a fraction of a slice is enough to call an Effect out: repeated
    // subtraction drifts, and the duration is fixed in slices.
    for (const e of next.effects) e.msLeft -= dtMs;
    next.effects = next.effects.filter((e) => e.msLeft >= DT_EPSILON);

    // The Paddle catches a drop that reaches its band: +50 points, the drop
    // is gone, and its Effect activates — or, if already active, its timer is
    // refreshed rather than stacked. A drop that falls past the bottom of the
    // Field, top edge first, is missed and gone.
    const halfW = next.paddle.width / 2;
    const caught: PowerUp[] = [];
    next.powerUps = next.powerUps.filter((p) => {
      const overPaddle = Math.abs(p.x - next.paddle.x) <= halfW + POWERUP_RADIUS;
      const atPaddle = p.y + POWERUP_RADIUS >= paddleTop && p.y - POWERUP_RADIUS <= PADDLE_BASELINE_Y;
      if (overPaddle && atPaddle) {
        caught.push(p);
        return false;
      }
      return p.y - POWERUP_RADIUS <= FIELD_HEIGHT;
    });
    for (const p of caught) {
      next.score += POWERUP_CATCH_POINTS;
      events.push({ kind: "power-up-caught", x: p.x, y: p.y, powerUpKind: p.kind });
      if (p.kind === "multi-ball") {
        // Multi-ball is instant, never timed (ticket #7): the Ball in play
        // splits into a Fan of three right now, capped at three Balls total.
        const base = next.balls[0];
        if (base) {
          let room = MAX_BALLS - next.balls.length;
          for (const spread of [BALL_FAN_SPREAD, -BALL_FAN_SPREAD]) {
            if (room <= 0) break;
            next.balls.push({ ...base, ...rotateVelocity(base.vx, base.vy, spread) });
            room -= 1;
          }
        }
        continue;
      }
      const durationMs = effectDurationMs(p.kind);
      const active = next.effects.find((e) => e.kind === p.kind);
      if (active) active.msLeft = durationMs; // refresh, not stack
      else next.effects.push({ kind: p.kind, msLeft: durationMs });
    }
    syncPaddleToEffects();

    // The speed cap is global: whatever the per-hit speed-ups accumulated,
    // no Ball ever flies faster than this (spec #1, ticket #4).
    for (const ball of next.balls) {
      const ballSpeed = Math.hypot(ball.vx, ball.vy);
      if (ballSpeed > BALL_MAX_SPEED) {
        const scale = BALL_MAX_SPEED / ballSpeed;
        ball.vx *= scale;
        ball.vy *= scale;
      }
    }

    // The last Brick shattered: the Level is cleared. The bonus is paid, the
    // Paddle re-centres with the Ball waiting on it, and the Interstitial
    // State begins (spec #1, ticket #4).
    if (next.state === "playing" && next.bricks.length === 0) {
      next.score += LEVEL_CLEAR_BONUS;
      events.push({ kind: "level-cleared", level: next.level });
      next.paddle.x = FIELD_WIDTH / 2;
      next.balls = [attachBallToPaddle(next.paddle)];
      next.interstitialMs = INTERSTITIAL_MS;
      changeState("interstitial");
    }

    // Out the bottom: a fallen Ball leaves play. A Life is lost only when the
    // last Ball in play falls — a single dropped Ball costs nothing while its
    // Fan survives (spec #1, ticket #7). With the Paddle re-centred and the
    // Serve reset, the Run returns to the next Serve — or ends if no Lives
    // remain (ticket #3).
    next.balls = next.balls.filter((ball) => ball.y - r <= FIELD_HEIGHT);
    if (next.state === "playing" && next.balls.length === 0) {
      events.push({ kind: "life-lost" });
      next.lives -= 1;
      if (next.lives > 0) {
        next.paddle.x = FIELD_WIDTH / 2;
        next.balls = [attachBallToPaddle(next.paddle)];
        changeState("serving");
      } else {
        changeState("game-over");
        events.push({ kind: "game-over" });
      }
    }
  }

  // The Interstitial advances on its own after its fixed duration — no
  // command needed. When the clock runs out, the next Level's Bricks are
  // built and the Serve begins; with no Level left to advance into, the
  // Run ends in victory (spec #1, ticket #4).
  if (next.state === "interstitial" && wasInterstitial) {
    next.interstitialMs -= dtMs;
    // A fraction of a slice is enough to call the clock out: repeated
    // subtraction drifts, and the duration is fixed in slices.
    if (next.interstitialMs < DT_EPSILON) {
      if (next.level < LEVEL_COUNT) {
        next.level += 1;
        next.bricks = buildLevel(next.level);
        next.paddle.x = FIELD_WIDTH / 2;
        next.balls = [attachBallToPaddle(next.paddle)];
        next.interstitialMs = 0;
        changeState("serving");
      } else {
        next.interstitialMs = 0;
        changeState("victory");
        events.push({ kind: "victory" });
      }
    }
  }

  return { world: next, events };
}
