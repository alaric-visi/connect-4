import {
  BASE,
  BELT,
  BOARD,
  BOARD_MARGIN,
  CARRIAGE,
  DISC_R,
  FLOOR_Y,
  HOLE_R,
  PITCH,
  PLATE,
  RAIL,
  TUBE,
  VIEWBOX,
} from '../design/geometry';

/**
 * The 3D world is laid out from the same drawing as the 2D machine
 * (src/design/geometry.ts), converted so that:
 *
 * - one column is one unit,
 * - x = 0 is the board's centre and y = 0 is the table,
 * - y points up and z points at the viewer, with the board's front face at z = 0.
 *
 * Depths aren't in the drawing; they're set here.
 */

/** Drawing x → world x. */
export function wx(x: number): number {
  return (x - BOARD.width / 2) / PITCH;
}

/** Drawing y → world y (flipped: up is positive). */
export function wy(y: number): number {
  return (FLOOR_Y - y) / PITCH;
}

/** Drawing length → world length. */
export function ws(length: number): number {
  return length / PITCH;
}

/** World x of a column's centre. Column 3 is at 0. */
export function columnWorldX(col: number): number {
  return col - 3;
}

/** World y of a row's centre. Row 0 is the bottom. */
export function rowWorldY(row: number): number {
  return wy(BOARD_MARGIN + PITCH / 2 + (5 - row) * PITCH);
}

export const DEPTH = {
  /** The board's front plate, with the holes. */
  front: { back: -0.08, front: 0 },
  /** Discs sit between the plates. */
  disc: { centre: -0.18, thickness: 0.14 },
  /** The dark back plate that the holes look onto. */
  back: { back: -0.36, front: -0.28 },
  /** The aluminium channel and the carriage that rides on it. */
  rail: { back: -0.4, front: 0.04 },
  carriage: { back: -0.52, front: 0.16 },
  plate: { back: -0.58, front: 0.22 },
  /** The black uprights at the sides. */
  post: { back: -0.36, front: -0.1 },
  base: { back: -0.6, front: 0.28 },
} as const;

export const SIZE = {
  holeR: ws(HOLE_R),
  discR: ws(DISC_R),
  board: {
    left: wx(BOARD.x),
    right: wx(BOARD.x + BOARD.width),
    top: wy(BOARD.y),
    bottom: wy(BOARD.y + BOARD.height),
  },
  rail: {
    left: wx(RAIL.x),
    right: wx(RAIL.x + RAIL.width),
    top: wy(RAIL.y),
    bottom: wy(RAIL.y + RAIL.height),
  },
  belt: { top: wy(BELT.y), bottom: wy(BELT.y + BELT.height), width: ws(BELT.width) },
  carriage: { width: ws(CARRIAGE.width), top: wy(CARRIAGE.top), bottom: wy(CARRIAGE.bottom) },
  plate: { width: ws(PLATE.width), top: wy(CARRIAGE.top - PLATE.height), bottom: wy(CARRIAGE.top) },
  tube: {
    radius: ws(TUBE.width) / 2,
    bottom: wy(CARRIAGE.top - PLATE.height),
    top: wy(CARRIAGE.top - PLATE.height - TUBE.height),
  },
  base: {
    left: wx(BASE.x),
    right: wx(BASE.x + BASE.width),
    top: wy(BASE.y),
    bottom: wy(BASE.y + BASE.height),
  },
} as const;

/**
 * The region the 2D drawing's viewBox covers, in world units. The camera frames
 * this so the 3D machine fills the same box the layout gives the drawing.
 */
export const FRAME = {
  width: ws(VIEWBOX.width),
  height: ws(VIEWBOX.height),
  centre: {
    x: wx(VIEWBOX.x + VIEWBOX.width / 2),
    y: wy(VIEWBOX.y + VIEWBOX.height / 2),
    z: DEPTH.disc.centre,
  },
} as const;
