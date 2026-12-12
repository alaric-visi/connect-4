import { describe, expect, it } from 'vitest';
import { replay } from '../engine';
import {
  BOARD,
  HOLE_R,
  PITCH,
  RAIL,
  VIEWBOX,
  carriageRect,
  cellCentre,
  columnX,
  corners,
  edgePoint,
  lineBox,
  rowY,
  tubeRect,
  winningLines,
} from './geometry';

function winCells(moves: number[]) {
  const game = replay(moves);
  if (game.outcome.kind !== 'win') throw new Error('expected a win');
  return game.outcome.cells;
}

describe('layout', () => {
  it('spaces columns and rows one pitch apart, with row 0 at the bottom', () => {
    expect(columnX(1) - columnX(0)).toBe(PITCH);
    expect(rowY(0) - rowY(1)).toBe(PITCH);
    expect(rowY(0)).toBeGreaterThan(rowY(5));
  });

  it('keeps every hole inside the board', () => {
    expect(columnX(0) - HOLE_R).toBeGreaterThan(BOARD.x);
    expect(columnX(6) + HOLE_R).toBeLessThan(BOARD.x + BOARD.width);
    expect(rowY(5) - HOLE_R).toBeGreaterThan(BOARD.y);
    expect(rowY(0) + HOLE_R).toBeLessThan(BOARD.y + BOARD.height);
  });

  it('runs the rail wider than the board, as in the photo', () => {
    expect(RAIL.x).toBeLessThan(BOARD.x);
    expect(RAIL.x + RAIL.width).toBeGreaterThan(BOARD.x + BOARD.width);
  });

  it('centres the carriage and tube over a column', () => {
    const block = carriageRect(4);
    const tube = tubeRect(4);
    expect(block.x + block.width / 2).toBe(columnX(4));
    expect(tube.x + tube.width / 2).toBe(columnX(4));
  });

  it('fits the carriage at either end inside the drawing', () => {
    expect(tubeRect(0).y).toBeGreaterThanOrEqual(VIEWBOX.y);
    expect(carriageRect(0).x).toBeGreaterThanOrEqual(VIEWBOX.x);
    const right = carriageRect(6);
    expect(right.x + right.width).toBeLessThanOrEqual(VIEWBOX.x + VIEWBOX.width);
  });
});

describe('lineBox', () => {
  it('lies flat for a horizontal win', () => {
    const box = lineBox(winCells([0, 0, 1, 1, 2, 2, 3]));
    if (!box) throw new Error('expected a box');
    expect(box.angle).toBeCloseTo(0);
    expect(box.cy).toBe(rowY(0));
    expect(box.length).toBeCloseTo(3 * PITCH + box.thickness);
  });

  it('slants along a diagonal', () => {
    const box = lineBox(winCells([0, 1, 1, 2, 3, 2, 2, 3, 3, 5, 3]));
    // Rising to the right is upwards on screen: a negative angle.
    expect(box?.angle).toBeCloseTo(-Math.PI / 4);
  });

  it('needs at least four cells', () => {
    expect(lineBox([cellCentre({ col: 0, row: 0 }) as never])).toBeNull();
  });
});

describe('winningLines', () => {
  it('finds one line for a simple win', () => {
    expect(winningLines(winCells([0, 0, 1, 1, 2, 2, 3]))).toHaveLength(1);
  });

  it('splits a disc that completes two lines into two boxes', () => {
    const lines = winningLines(winCells([0, 6, 1, 6, 2, 6, 6, 4, 4, 5, 5, 0, 5, 1, 3]));
    expect(lines).toHaveLength(2);
    expect(lines.map((line) => line.length).sort()).toEqual([4, 4]);
  });

  it('keeps five in a row as one line', () => {
    const lines = winningLines(winCells([0, 0, 1, 1, 3, 3, 4, 4, 2]));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toHaveLength(5);
  });
});

describe('edgePoint', () => {
  const box = { cx: 100, cy: 50, length: 80, thickness: 40, angle: 0 };

  it('meets the side facing the point', () => {
    expect(edgePoint(box, { x: 300, y: 50 })).toEqual({ x: 140, y: 50 });
    expect(edgePoint(box, { x: 100, y: -100 })).toEqual({ x: 100, y: 30 });
  });

  it('works on a rotated box', () => {
    const rotated = { ...box, angle: Math.PI / 2 };
    const p = edgePoint(rotated, { x: 300, y: 50 });
    // Rotated a quarter turn, the box's short side faces right.
    expect(p.x).toBeCloseTo(120);
    expect(p.y).toBeCloseTo(50);
  });

  it('returns four corners that enclose the centre', () => {
    const points = corners(box);
    expect(points).toHaveLength(4);
    expect(Math.min(...points.map((p) => p.x))).toBe(60);
    expect(Math.max(...points.map((p) => p.y))).toBe(70);
  });
});
