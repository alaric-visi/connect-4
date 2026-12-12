import { CONNECT, COLUMNS, ROWS } from '../engine';
import type { Coord } from '../engine';

/**
 * The machine's layout in drawing units: one column is 100 units wide. Both the
 * 2D drawing and (from Phase 3) the 3D scene use these numbers, so labels can
 * point at the same parts in either.
 *
 * x grows to the right and y grows downwards, as in SVG. The board's top-left
 * corner is the origin. Row 0 is the bottom row.
 */

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A rectangle rotated about its centre; `angle` in radians, along its length. */
export interface OrientedRect {
  readonly cx: number;
  readonly cy: number;
  readonly length: number;
  readonly thickness: number;
  readonly angle: number;
}

export const PITCH = 100;
export const HOLE_R = 39;
/** A disc is a little larger than its hole; the board's face hides the edge. */
export const DISC_R = HOLE_R + 3;
export const BOARD_MARGIN = 22;

export const BOARD: Rect = {
  x: 0,
  y: 0,
  width: COLUMNS * PITCH + 2 * BOARD_MARGIN,
  height: ROWS * PITCH + 2 * BOARD_MARGIN,
};

/** The linear actuator: an aluminium channel wider than the board, as in the photo. */
export const RAIL: Rect = { x: -170, y: -120, width: BOARD.width + 340, height: 74 };
export const BELT: Rect = { x: RAIL.x + 6, y: RAIL.y + 24, width: RAIL.width - 12, height: 26 };

export const CARRIAGE = { width: 124, top: -170, bottom: -16 } as const;
export const PLATE = { width: 158, height: 14 } as const;
export const TUBE = { width: 78, height: 190 } as const;

export const BASE: Rect = { x: -12, y: BOARD.height, width: BOARD.width + 24, height: 46 };
/** Where the feet meet the table. */
export const FLOOR_Y = BASE.y + BASE.height + 58;

/** Everything drawn, with room for the shadow. */
export const VIEWBOX: Rect = {
  x: RAIL.x - 30,
  y: CARRIAGE.top - PLATE.height - TUBE.height - 20,
  width: RAIL.width + 60,
  height: FLOOR_Y + 24 - (CARRIAGE.top - PLATE.height - TUBE.height - 20),
};

export function columnX(col: number): number {
  return BOARD_MARGIN + PITCH / 2 + col * PITCH;
}

export function rowY(row: number): number {
  return BOARD_MARGIN + PITCH / 2 + (ROWS - 1 - row) * PITCH;
}

export function cellCentre({ col, row }: Coord): Point {
  return { x: columnX(col), y: rowY(row) };
}

/** The strip a column occupies on the board's face, used for the aim box. */
export function columnRect(col: number): Rect {
  const inset = 3;
  return {
    x: columnX(col) - PITCH / 2 + inset,
    y: BOARD_MARGIN - 9,
    width: PITCH - 2 * inset,
    height: ROWS * PITCH + 18,
  };
}

/** The carriage block when it sits over `col` (fractional while moving). */
export function carriageRect(col: number): Rect {
  return {
    x: columnX(col) - CARRIAGE.width / 2,
    y: CARRIAGE.top,
    width: CARRIAGE.width,
    height: CARRIAGE.bottom - CARRIAGE.top,
  };
}

export function plateRect(col: number): Rect {
  return {
    x: columnX(col) - PLATE.width / 2,
    y: CARRIAGE.top - PLATE.height,
    width: PLATE.width,
    height: PLATE.height,
  };
}

export function tubeRect(col: number): Rect {
  return {
    x: columnX(col) - TUBE.width / 2,
    y: CARRIAGE.top - PLATE.height - TUBE.height,
    width: TUBE.width,
    height: TUBE.height,
  };
}

/**
 * A box around a line of winning cells, drawn along the line so diagonals get
 * a slanted box. Cells must be in a straight line; the first and last set its ends.
 */
export function lineBox(cells: readonly Coord[], padding = 8): OrientedRect | null {
  const first = cells[0];
  const last = cells.at(-1);
  if (!first || !last || cells.length < CONNECT) return null;
  const a = cellCentre(first);
  const b = cellCentre(last);
  const span = Math.hypot(b.x - a.x, b.y - a.y);
  const thickness = 2 * (HOLE_R + padding);
  return {
    cx: (a.x + b.x) / 2,
    cy: (a.y + b.y) / 2,
    length: span + thickness,
    thickness,
    angle: Math.atan2(b.y - a.y, b.x - a.x),
  };
}

/**
 * Splits winning cells into straight lines. A single disc can complete two lines
 * at once; each gets its own box.
 */
export function winningLines(cells: readonly Coord[]): Coord[][] {
  const key = (c: Coord) => `${c.col},${c.row}`;
  const set = new Set(cells.map(key));
  const lines: Coord[][] = [];
  const seen = new Set<string>();
  const directions = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ] as const;
  for (const start of cells) {
    for (const [dc, dr] of directions) {
      // Only start from the first cell of a run.
      if (set.has(key({ col: start.col - dc, row: start.row - dr }))) continue;
      const run: Coord[] = [];
      let cell = start;
      while (set.has(key(cell))) {
        run.push(cell);
        cell = { col: cell.col + dc, row: cell.row + dr };
      }
      const id = `${key(start)}:${dc},${dr}`;
      if (run.length >= CONNECT && !seen.has(id)) {
        seen.add(id);
        lines.push(run);
      }
    }
  }
  return lines;
}

/** The four corners of an oriented rectangle, clockwise from the top-left. */
export function corners(box: OrientedRect): Point[] {
  const ux = Math.cos(box.angle);
  const uy = Math.sin(box.angle);
  const hl = box.length / 2;
  const ht = box.thickness / 2;
  return [
    { x: box.cx - ux * hl + uy * ht, y: box.cy - uy * hl - ux * ht },
    { x: box.cx + ux * hl + uy * ht, y: box.cy + uy * hl - ux * ht },
    { x: box.cx + ux * hl - uy * ht, y: box.cy + uy * hl + ux * ht },
    { x: box.cx - ux * hl - uy * ht, y: box.cy - uy * hl + ux * ht },
  ];
}

export function rectToOriented(rect: Rect): OrientedRect {
  return {
    cx: rect.x + rect.width / 2,
    cy: rect.y + rect.height / 2,
    length: rect.width,
    thickness: rect.height,
    angle: 0,
  };
}

/**
 * Where a line from the box's centre towards `toward` crosses the box's edge:
 * the point an arrow coming from `toward` should touch.
 */
export function edgePoint(box: OrientedRect, toward: Point): Point {
  const dx = toward.x - box.cx;
  const dy = toward.y - box.cy;
  // Into the box's own axes.
  const cos = Math.cos(-box.angle);
  const sin = Math.sin(-box.angle);
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  const hl = box.length / 2;
  const ht = box.thickness / 2;
  if (lx === 0 && ly === 0) return { x: box.cx, y: box.cy };
  const scale = Math.min(
    lx === 0 ? Infinity : hl / Math.abs(lx),
    ly === 0 ? Infinity : ht / Math.abs(ly),
  );
  const ex = lx * scale;
  const ey = ly * scale;
  // Back to world axes.
  return {
    x: box.cx + ex * Math.cos(box.angle) - ey * Math.sin(box.angle),
    y: box.cy + ex * Math.sin(box.angle) + ey * Math.cos(box.angle),
  };
}
