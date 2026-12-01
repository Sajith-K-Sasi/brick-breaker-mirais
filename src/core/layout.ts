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

// Paddle and Ball dimensions and speeds (px/s). The host maps input to
// paddle-move commands with PADDLE_SPEED; the physics runs against these
// same numbers.
export const PADDLE_WIDTH = 80;
export const PADDLE_HEIGHT = 12;
export const PADDLE_SPEED = 400;

export const BALL_RADIUS = 8;
// Level one's base speed; later Levels get higher base speeds (spec #1).
export const BALL_BASE_SPEED = 120;

export const LIVES_PER_RUN = 3;
