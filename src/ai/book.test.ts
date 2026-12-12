import { describe, expect, it } from 'vitest';
import { BOOK_PLIES, bookMove, bookSize } from './book';
import { Position } from './position';
import { Solver } from './solver';

/**
 * Every position the Perfect computer can face before the book runs out, when
 * it plays first (`side` 0) or second (`side` 1) and follows the book.
 */
function reachable(side: 0 | 1): number[][] {
  const found: number[][] = [];
  const walk = (moves: number[]) => {
    if (moves.length >= BOOK_PLIES) return;
    const position = Position.fromMoves(moves);
    if (moves.length % 2 === side) {
      found.push(moves);
      const move = bookMove(moves);
      if (move === null || position.isWinningMove(move)) return;
      walk([...moves, move]);
    } else {
      for (let col = 0; col < 7; col++) {
        if (position.canPlay(col) && !position.isWinningMove(col)) walk([...moves, col]);
      }
    }
  };
  walk([]);
  return found;
}

describe('opening book', () => {
  it('has a move for every position the Perfect computer can face early on', () => {
    for (const side of [0, 1] as const) {
      const positions = reachable(side);
      expect(positions.length).toBeGreaterThan(2000);
      for (const moves of positions) {
        const move = bookMove(moves);
        expect(move, `no book move after ${moves.map((m) => m + 1).join('')}`).not.toBeNull();
        expect(Position.fromMoves(moves).canPlay(move ?? -1)).toBe(true);
      }
    }
    expect(bookSize()).toBeGreaterThan(5000);
  });

  it('opens in the centre, and answers mirror-image positions with mirror-image moves', () => {
    expect(bookMove([])).toBe(3);
    expect(bookMove([3])).toBe(3);
    for (const moves of reachable(1).slice(0, 200)) {
      const mirrored = moves.map((col) => 6 - col);
      expect(bookMove(mirrored)).toBe(6 - (bookMove(moves) ?? 0));
    }
  });

  it('agrees with the solver on its deepest moves', () => {
    const solver = new Solver({ tableSize: 1 << 20 });
    // The last book move when the computer plays first: the human has played badly here.
    const deep = reachable(0).filter((moves) => moves.length === BOOK_PLIES - 1);
    for (const moves of deep.filter((_, i) => i % 97 === 0).slice(0, 3)) {
      const position = Position.fromMoves(moves);
      const move = bookMove(moves) ?? -1;
      if (position.isWinningMove(move)) continue;
      const value = solver.solve(position, true);
      const child = position.clone();
      child.playColumn(move);
      expect(-solver.solve(child, true) + 0).toBe(value);
    }
  });

  it('has nothing past its last ply', () => {
    expect(BOOK_PLIES).toBe(11);
    expect(bookMove([3, 3, 3, 3, 3, 2, 2, 2, 2, 4, 4])).toBeNull();
  });
});
