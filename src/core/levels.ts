// The hand-crafted Levels (spec #1). Layouts are pure data: each Level is a
// deterministic function of its number — no randomness, no time, no DOM.
// All five ship: First Contact, The Wedge, Checker, The Keep, Gauntlet.

import type { Brick } from "./world";
import {
  GRID_X,
  GRID_Y,
  BRICK_WIDTH,
  BRICK_HEIGHT,
  GRID_COLS,
  GRID_ROWS,
} from "./layout";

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

// Checker: eight full rows in a checkerboard of Standard and 2-hit Tough
// Bricks — the Brick at (row, col) is Tough when row + col is even.
function checker(): Brick[] {
  const bricks: Brick[] = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      bricks.push(brick(row, col, (row + col) % 2 === 0 ? 2 : 1));
    }
  }
  return bricks;
}

// The Keep: eight full rows. A 2-hit Tough Brick border frames the grid, a
// 3x3 block of 3-hit Tough Bricks sits at its centre, Standard Bricks fill
// what is left.
//
// An even grid has no exact centre: 12 columns straddle the line between
// columns 5 and 6, and 8 rows straddle rows 3 and 4. The core is placed by
// the same rule for both axes — the largest start that keeps three cells
// inside the grid, i.e. floor((size - 3) / 2) — giving rows 2-4, columns 4-6.
function theKeep(): Brick[] {
  const CORE_ROWS = 2;
  const CORE_COLS = 4;
  const bricks: Brick[] = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const border = row === 0 || row === 7 || col === 0 || col === GRID_COLS - 1;
      const core =
        row >= CORE_ROWS &&
        row < CORE_ROWS + 3 &&
        col >= CORE_COLS &&
        col < CORE_COLS + 3;
      bricks.push(brick(row, col, core ? 3 : border ? 2 : 1));
    }
  }
  return bricks;
}

// Gauntlet: ten full rows — the top two rows take three hits, the next four
// take two, the bottom four are Standard.
function gauntlet(): Brick[] {
  const bricks: Brick[] = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    const toughness = row < 2 ? 3 : row < 6 ? 2 : 1;
    for (let col = 0; col < GRID_COLS; col++) bricks.push(brick(row, col, toughness));
  }
  return bricks;
}

// Every available Level, in play order.
const LAYOUTS: Array<() => Brick[]> = [
  firstContact,
  theWedge,
  checker,
  theKeep,
  gauntlet,
];

export const LEVEL_COUNT = LAYOUTS.length;

// Build the Bricks of a Level. Pure: the same number gives the same Bricks.
export function buildLevel(level: number): Brick[] {
  const layout = LAYOUTS[level - 1];
  if (!layout) throw new RangeError(`unknown level ${level}`);
  return layout();
}
