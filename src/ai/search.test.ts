import { describe, expect, it } from 'vitest';
import { Position } from './position';
import { DECIDED, HeuristicSearch, evaluate } from './search';
import { randomGames } from './testing';

/** Columns as people count them, 1-7, to 0-based moves. */
function moves(notation: string): number[] {
  return Array.from(notation, (c) => Number(c) - 1);
}

describe('HeuristicSearch', () => {
  const search = new HeuristicSearch(1 << 19);

  it('takes a win', () => {
    // Light has 1, 2 and 3 on the bottom row, and Dark didn't block; 4 wins.
    const win = search.search(Position.fromMoves(moves('162737')), { maxDepth: 4 });
    expect(win.column).toBe(3);
    expect(win.score).toBeGreaterThan(DECIDED);
  });

  it('blocks a win', () => {
    // Light threatens 4 on the bottom row; Dark must block.
    const block = search.search(Position.fromMoves(moves('16273')), { maxDepth: 4 });
    expect(block.column).toBe(3);
  });

  it('sees a double threat coming and plays it', () => {
    // Light: 3 and 4 on the bottom row with 2 and 5 open on both sides; a third
    // disc at 5 makes two threats (2 and 6) that can't both be blocked.
    const result = search.search(Position.fromMoves(moves('3141')), { maxDepth: 6 });
    expect([1, 4]).toContain(result.column);
    expect(result.score).toBeGreaterThan(DECIDED);
  });

  it('scores every root move with fullWidth', () => {
    const { scores } = search.search(Position.fromMoves(moves('44')), {
      maxDepth: 3,
      fullWidth: true,
    });
    expect(scores.map((s) => s.column).sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('stops at its deadline with the deepest finished answer', () => {
    const result = search.search(new Position(), {
      maxDepth: 42,
      deadline: performance.now() + 30,
    });
    expect(result.column).toBeGreaterThanOrEqual(0);
    expect(result.depth).toBeGreaterThan(0);
    expect(result.depth).toBeLessThan(42);
  });

  it('rates mirror-image positions the same', () => {
    for (const game of randomGames(30, 12, 5)) {
      const a = Position.fromMoves(game.moves);
      const b = Position.fromMoves(game.moves.map((col) => 6 - col));
      expect(evaluate(a)).toBe(evaluate(b));
    }
  });
});
