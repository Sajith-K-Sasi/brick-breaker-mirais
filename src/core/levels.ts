// The hand-crafted Levels (spec #1). Layouts are pure data: each Level is a
// deterministic function of its number — no randomness, no time, no DOM.
// This ticket ships First Contact and The Wedge; Checker, The Keep, and
// Gauntlet join in ticket #5.

import type { Brick } from "./world";
import { GRID_X, GRID_Y, BRICK_WIDTH, BRICK_HEIGHT, GRID_COLS } from "./layout";

// A Brick on the grid, at Field coordinates.
function brick(row: number, col: number, toughness: number): Brick {
  return {
    row,
    col,
    x: GRID_X + col * BRICK_WIDTH,
    y: GRID_Y + row * BRICK_HEIGHT,
    width: BRICK_WIDTH,
    height: BRICK_HEIGHT,
    toughness,
    maxToughness: toughness,
  };
}

// First Contact: eight full rows of Standard Bricks, one colour per row.
function firstContact(): Brick[] {
  const bricks: Brick[] = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < GRID_COLS; col++) bricks.push(brick(row, col, 1));
  }
  return bricks;
}

// The Wedge: a pyramid from 4 bricks wide (top) to 12 (bottom). The 3 middle
// bricks of the bottom row are 2-hit Tough Bricks.
function theWedge(): Brick[] {
  const bricks: Brick[] = [];
  for (let row = 0; row < 9; row++) {
    const width = row + 4; // 4 → 12
    const start = Math.floor((GRID_COLS - width) / 2); // centred on the grid
    for (let col = start; col < start + width; col++) {
      // The middle three of the 12-brick bottom row take two hits.
      const tough = row === 8 && col >= 4 && col <= 6;
      bricks.push(brick(row, col, tough ? 2 : 1));
    }
  }
  return bricks;
}

// Every available Level, in play order. Ticket #5 grows this list to five.
const LAYOUTS: Array<() => Brick[]> = [firstContact, theWedge];

export const LEVEL_COUNT = LAYOUTS.length;

// Build the Bricks of a Level. Pure: the same number gives the same Bricks.
export function buildLevel(level: number): Brick[] {
  const layout = LAYOUTS[level - 1];
  if (!layout) throw new RangeError(`unknown level ${level}`);
  return layout();
}
