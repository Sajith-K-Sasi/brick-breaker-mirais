// Audio: a thin, event-consuming layer below the seam (spec #1, ticket #8).
// No DOM beyond WebAudio, no music loop — short synthesized beeps, one pitch
// shape per game event. Like the renderer, this layer is verified by playing,
// not by unit tests; the core stays pure and silent.

import type { GameEvent } from "./core/step";

const MUTE_KEY = "mirai-brick-breaker:muted";

export interface AudioLayer {
  // Consume one event from the core and play its beep, if unmuted.
  handleEvent(event: GameEvent): void;
  // M: toggle mute, persist the preference, return the new muted state.
  toggleMute(): boolean;
  // The Browsers block AudioContext until a user gesture: call from input.
  unlock(): void;
}

// One square-wave beep: `delayIn` seconds from now, `freq` Hz for `duration`
// seconds. Gain is kept low and the note fades to zero, so beeps never click.
function beep(
  ctx: AudioContext,
  freq: number,
  duration: number,
  delayIn = 0,
  volume = 0.06,
) {
  const start = ctx.currentTime + delayIn;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "square";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.01);
}

// Brick hit pitch rises by row height: the higher the Brick sits on the
// Field, the higher the beep (spec #1). Top row (row 0) is the tallest note.
const TOP_ROW = 9; // the Brick grid tops out at 10 rows
const brickFreq = (row: number) => 260 * Math.pow(2, (TOP_ROW - row) / TOP_ROW);

// Descending tone: a glide from high to low, for the lost Life.
function descendingTone(ctx: AudioContext) {
  const start = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "square";
  osc.frequency.setValueAtTime(440, start);
  osc.frequency.exponentialRampToValueAtTime(110, start + 0.45);
  gain.gain.setValueAtTime(0.06, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + 0.46);
}

export function createAudioLayer(): AudioLayer {
  let ctx: AudioContext | null = null;
  let muted = false;
  try {
    muted = localStorage.getItem(MUTE_KEY) === "true";
  } catch {
    muted = false;
  }

  const ensureCtx = (): AudioContext | null => {
    if (ctx === null) {
      try {
        ctx = new AudioContext();
      } catch {
        // No WebAudio: play silently rather than crash.
        return null;
      }
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  };

  return {
    unlock() {
      if (!muted) ensureCtx();
    },
    toggleMute() {
      muted = !muted;
      try {
        localStorage.setItem(MUTE_KEY, String(muted));
      } catch {
        // persistence is a nicety; play on with this visit's preference
      }
      if (!muted) ensureCtx();
      return muted;
    },
    handleEvent(event: GameEvent) {
      if (muted) return;
      const audio = ensureCtx();
      if (audio === null) return;
      switch (event.kind) {
        case "paddle-hit":
          // A thump: a short, low square note.
          beep(audio, 110, 0.08);
          break;
        case "brick-hit":
          // Pitch rises by row height (ticket #8).
          beep(audio, brickFreq(event.row), 0.07);
          break;
        case "power-up-caught":
          // A three-note rising arpeggio.
          beep(audio, 523.25, 0.09, 0);
          beep(audio, 659.25, 0.09, 0.09);
          beep(audio, 783.99, 0.12, 0.18);
          break;
        case "life-lost":
          // A descending tone.
          descendingTone(audio);
          break;
        case "level-cleared":
          // A four-note rising arpeggio.
          beep(audio, 392, 0.1, 0);
          beep(audio, 523.25, 0.1, 0.1);
          beep(audio, 659.25, 0.1, 0.2);
          beep(audio, 783.99, 0.2, 0.3);
          break;
        case "victory":
          // A six-note fanfare rising, longer than the level clear.
          beep(audio, 523.25, 0.12, 0);
          beep(audio, 659.25, 0.12, 0.12);
          beep(audio, 783.99, 0.12, 0.24);
          beep(audio, 1046.5, 0.12, 0.36);
          beep(audio, 783.99, 0.12, 0.52);
          beep(audio, 1046.5, 0.3, 0.64);
          break;
        case "game-over":
          // The two-note dirge: a slow fall to the tonic.
          beep(audio, 220, 0.35, 0);
          beep(audio, 164.81, 0.6, 0.4);
          break;
        case "state-changed":
          // Quiet UI click when the player starts a Run: title -> serving
          // (start) and game over / victory -> serving (new Run). A lost
          // Life also re-serves, but that is not a click the player asked for.
          if (
            event.to === "serving" &&
            (event.from === "title" || event.from === "game-over" || event.from === "victory")
          ) {
            beep(audio, 880, 0.03, 0, 0.025);
          }
          break;
        default:
          // All other events are silent: shatters and drops ride on the
          // brick hit that caused them.
          break;
      }
    },
  };
}