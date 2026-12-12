import { describe, expect, it } from 'vitest';
import { BOARD, PITCH } from '../design/geometry';
import { frameRegion } from './framing';
import { FRAME, SIZE, columnWorldX, rowWorldY, wx, wy } from './world';

describe('frameRegion', () => {
  const viewport = { width: 1440, height: 900 };

  it('fits the region’s height when the box is tall enough to be the limit', () => {
    const target = { x: 400, y: 50, width: 600, height: 600 };
    const framing = frameRegion(viewport, target, { width: 10, height: 10 }, 30);
    expect(framing.unitsPerPixel).toBeCloseTo(10 / 600);
    // The viewport's height at that distance spans 900 px of 10/600 units each.
    const visible = 2 * framing.distance * Math.tan((30 * Math.PI) / 360);
    expect(visible).toBeCloseTo(900 * (10 / 600));
  });

  it('fits the width when the box is too narrow', () => {
    const target = { x: 0, y: 0, width: 300, height: 600 };
    const framing = frameRegion(viewport, target, { width: 10, height: 10 }, 30);
    expect(framing.unitsPerPixel).toBeCloseTo(10 / 300);
  });

  it('shifts the picture so the region lands on the box’s centre', () => {
    const target = { x: 100, y: 200, width: 400, height: 400 };
    const framing = frameRegion(viewport, target, { width: 1, height: 1 }, 30);
    expect(framing.offsetX).toBe(720 - 300);
    expect(framing.offsetY).toBe(450 - 400);
  });

  it('is centred when the box is', () => {
    const framing = frameRegion(viewport, { x: 420, y: 150, width: 600, height: 600 }, FRAME, 24);
    expect(framing.offsetX).toBe(0);
    expect(framing.offsetY).toBe(0);
  });
});

describe('world layout', () => {
  it('centres the board on x = 0 with columns one unit apart', () => {
    expect(columnWorldX(3)).toBe(0);
    expect(columnWorldX(0)).toBe(-3);
    expect(SIZE.board.left).toBeCloseTo(-SIZE.board.right);
    expect(wx(BOARD.width / 2)).toBe(0);
  });

  it('puts row 0 at the bottom and stacks rows one unit apart', () => {
    expect(rowWorldY(1) - rowWorldY(0)).toBeCloseTo(1);
    expect(rowWorldY(0)).toBeGreaterThan(SIZE.board.bottom);
    expect(rowWorldY(5)).toBeLessThan(SIZE.board.top);
  });

  it('stands the feet on the table and keeps the tube on top', () => {
    expect(wy(BOARD.height + 46 + 58)).toBe(0);
    expect(SIZE.tube.top).toBeGreaterThan(SIZE.plate.top);
    expect(SIZE.carriage.bottom).toBeGreaterThan(SIZE.board.top);
    expect(SIZE.holeR).toBeCloseTo(39 / PITCH);
  });
});
