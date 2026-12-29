/** The eight ways a sprite can face, clockwise on the screen from the one that looks at the viewer. Sheets keep this order. */
export const DIRECTIONS = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'] as const;
export type Direction = (typeof DIRECTIONS)[number];

export const DIRECTION_LABELS: Record<Direction, string> = {
  S: 'Front', SW: 'Front left', W: 'Left', NW: 'Back left', N: 'Back', NE: 'Back right', E: 'Right', SE: 'Front right',
};

/** How far the character is turned from facing the viewer, in radians about the up axis (counterclockwise from above). */
export function directionAngle(direction: Direction): number {
  return (-DIRECTIONS.indexOf(direction) * Math.PI) / 4;
}

/**
 * The direction to show for a movement or aim on the screen: `x` to the right,
 * `y` down, as in canvas and most 2D engines. Null when it doesn't point anywhere.
 */
export function directionFrom(x: number, y: number): Direction | null {
  if (!Number.isFinite(x) || !Number.isFinite(y) || (!x && !y)) return null;
  // Clockwise from down: down is 0, left is a quarter turn.
  const turn = Math.atan2(-x, y) / (Math.PI / 4);
  return DIRECTIONS[(Math.round(turn) + 8) % 8]!;
}

/** The direction some eighths of a turn further, clockwise when positive. */
export function turnDirection(direction: Direction, eighths: number): Direction {
  return DIRECTIONS[(((DIRECTIONS.indexOf(direction) + eighths) % 8) + 8) % 8]!;
}
