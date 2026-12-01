// Field layout constants. The renderer reads these; the physics (later
// tickets) will run against the same numbers, so nothing is duplicated below
// the seam.

export const FIELD_WIDTH = 800;
export const FIELD_HEIGHT = 600;

export const GRID_COLS = 12;
export const GRID_ROWS = 10;
export const BRICK_WIDTH = 60;
export const BRICK_HEIGHT = 36;

// The brick grid is centred on the Field, 40px from the top so the HUD strip
// has room above it.
export const GRID_X = (FIELD_WIDTH - GRID_COLS * BRICK_WIDTH) / 2;
export const GRID_Y = 40;

// The Paddle's resting line, near the bottom of the Field.
export const PADDLE_BASELINE_Y = FIELD_HEIGHT - 40;
