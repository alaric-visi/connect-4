import { describe, expect, it } from 'vitest';
import { play } from '../engine';
import { Position } from './position';
import { SearchTimeout, Solver, nextPrime } from './solver';
import { bruteForce, randomGames } from './testing';

describe('Solver', () => {
  const solver = new Solver({ tableSize: 1 << 19 });

  it('scores positions exactly, matching a brute-force search', () => {
    for (const game of randomGames(25, 32, 1)) {
      const position = Position.fromMoves(game.moves);
      const expected = bruteForce(game);
      expect(solver.solve(position)).toBe(expected);
      expect(solver.solve(position, true)).toBe(Math.sign(expected));
    }
  });

  it('scores every column, matching a brute-force search', () => {
    for (const game of randomGames(10, 33, 2)) {
      const position = Position.fromMoves(game.moves);
      const scores = solver.analyze(position);
      for (let col = 0; col < 7; col++) {
        if ((game.heights[col] ?? 0) >= 6) {
          expect(scores[col]).toBeNull();
          continue;
        }
        const expected = position.isWinningMove(col)
          ? (43 - game.moves.length) >> 1
          : -bruteForce(play(game, col));
        expect(scores[col]).toBe(expected);
      }
    }
  });

  it('counts the moves a player needs to force a win', () => {
    for (const game of randomGames(20, 30, 4)) {
      const position = Position.fromMoves(game.moves);
      const score = bruteForce(game);
      const moves = solver.movesToWin(position, 6);
      // Winning on their k-th move from here scores `fastest - (k - 1)`.
      const fastest = (43 - game.moves.length) >> 1;
      if (score > 0 && fastest - score + 1 <= 6) expect(moves).toBe(fastest - score + 1);
      else expect(moves).toBe(7);
    }
  });

  it('stops at its deadline, and still works afterwards', () => {
    const early = Position.fromMoves([3, 3, 2]);
    expect(() => solver.solve(early, true, performance.now() - 1)).toThrow(SearchTimeout);
    const [game] = randomGames(1, 32, 3);
    if (!game) throw new Error('No game');
    expect(solver.solve(Position.fromMoves(game.moves))).toBe(bruteForce(game));
  });

  it('sizes its table to a prime', () => {
    expect(nextPrime(1 << 20)).toBe(1048583);
    expect(solver.table.size).toBeGreaterThan(1 << 19);
  });
});
