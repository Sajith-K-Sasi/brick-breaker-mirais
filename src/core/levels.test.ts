import { describe, expect, test } from "vitest";
import { buildLevel, LEVEL_COUNT } from "./levels";

// Ticket #5: all five Levels. Layouts are pure data, so these tests read the
// layouts directly — no DOM, no renderer (spec #1).

describe("the five Levels", () => {
  test("there are five Levels in play order", () => {
    expect(LEVEL_COUNT).toBe(5);
    for (const level of [1, 2, 3, 4, 5]) expect(buildLevel(level).length).toBeGreaterThan(0);
  });

  test("Checker: eight full rows in a checkerboard of Standard and 2-hit Tough Bricks", () => {
    const bricks = buildLevel(3);
    expect(bricks.length).toBe(8 * 12);
    // Half the grid is Tough: 6 per row, 48 in total.
    expect(bricks.filter((b) => b.maxToughness === 2).length).toBe(48);
    expect(bricks.filter((b) => b.maxToughness === 1).length).toBe(48);
    // No Checker Brick takes three hits.
    expect(bricks.some((b) => b.maxToughness > 2)).toBe(false);
    // The alternation: neighbouring Bricks in a row differ, top-left is Tough.
    for (const row of [0, 3, 7]) {
      for (const col of [0, 5, 10]) {
        const here = bricks.find((b) => b.row === row && b.col === col)!;
        const right = bricks.find((b) => b.row === row && b.col === col + 1)!;
        expect(here.maxToughness).not.toBe(right.maxToughness);
        expect(here.maxToughness).toBe((row + col) % 2 === 0 ? 2 : 1);
      }
    }
  });

  test("The Keep: a 2-hit Tough border framing Standard Bricks, with a 3x3 core of 3-hit Tough Bricks", () => {
    const bricks = buildLevel(4);
    expect(bricks.length).toBe(8 * 12);

    const at = (row: number, col: number) =>
      bricks.find((b) => b.row === row && b.col === col)!;

    // The border: every Brick on the outer edge of the grid takes two hits.
    // 12 + 12 across the top and bottom, 6 + 6 down the sides.
    expect(bricks.filter((b) => b.maxToughness === 2).length).toBe(36);
    for (const col of [0, 3, 11]) expect(at(0, col).maxToughness).toBe(2);
    for (const col of [0, 7, 11]) expect(at(7, col).maxToughness).toBe(2);
    for (const row of [0, 4, 7]) expect(at(row, 0).maxToughness).toBe(2);
    for (const row of [2, 5, 7]) expect(at(row, 11).maxToughness).toBe(2);

    // The core: exactly 9 Bricks take three hits, in one solid 3x3 block.
    expect(bricks.filter((b) => b.maxToughness === 3).length).toBe(9);
    const coreRows = [...new Set(bricks.filter((b) => b.maxToughness === 3).map((b) => b.row))];
    const coreCols = [...new Set(bricks.filter((b) => b.maxToughness === 3).map((b) => b.col))];
    expect(coreRows).toEqual([...coreRows].sort((a, b) => a - b));
    expect(coreRows.length).toBe(3);
    expect(coreCols.length).toBe(3);
    expect(coreRows).toEqual([coreRows[0], coreRows[0] + 1, coreRows[0] + 2]);
    expect(coreCols).toEqual([coreCols[0], coreCols[0] + 1, coreCols[0] + 2]);
    // The documented placement rule: floor((size - 3) / 2) on both axes, so
    // rows 2-4 and columns 4-6 of the 8x12 grid.
    expect(coreRows).toEqual([2, 3, 4]);
    expect(coreCols).toEqual([4, 5, 6]);
    // The block is solid and never breaks into the border.
    for (let r = coreRows[0]; r <= coreRows[0] + 2; r++)
      for (let c = coreCols[0]; c <= coreCols[0] + 2; c++)
        expect(at(r, c).maxToughness).toBe(3);

    // Everything left inside the border is Standard: 96 - 36 border - 9 core.
    expect(bricks.filter((b) => b.maxToughness === 1).length).toBe(51);
    expect(at(3, 3).maxToughness).toBe(1);
  });

  test("Gauntlet: ten full rows — top two 3-hit, next four 2-hit, bottom four Standard", () => {
    const bricks = buildLevel(5);
    expect(bricks.length).toBe(10 * 12);
    expect(bricks.filter((b) => b.maxToughness === 3).length).toBe(24);
    expect(bricks.filter((b) => b.maxToughness === 2).length).toBe(48);
    expect(bricks.filter((b) => b.maxToughness === 1).length).toBe(48);
    // Every Brick of a row shares that row's toughness.
    for (const row of [0, 1, 2, 5, 6, 9]) {
      const toughness = row < 2 ? 3 : row < 6 ? 2 : 1;
      for (const col of [0, 6, 11]) {
        const b = bricks.find((x) => x.row === row && x.col === col)!;
        expect(b.maxToughness).toBe(toughness);
      }
    }
  });
});