import { describe, expect, it } from 'vitest';
import { Brain, random } from './brain';
import { LEVELS } from './level';
import { Position } from './position';
import { Solver } from './solver';
import { randomGames } from './testing';

/** Columns as people count them, 1-7, to 0-based moves. */
function moves(notation: string): number[] {
  return Array.from(notation, (c) => Number(c) - 1);
}

describe('Brain', () => {
  const brain = new Brain({ solverTableSize: 1 << 20 });
  const solver = new Solver({ tableSize: 1 << 20 });

  it('takes a win at every level', () => {
    for (const level of LEVELS) {
      for (let seed = 0; seed < 5; seed++) {
        expect(brain.choose({ moves: moves('162737'), level, seed }).column).toBe(3);
      }
    }
  });

  it('blocks a win from Medium up', () => {
    for (const level of ['medium', 'hard', 'perfect'] as const) {
      expect(brain.choose({ moves: moves('16273'), level, seed: 1 }).column).toBe(3);
    }
  });

  it('sometimes misses a block on Easy', () => {
    const choices = Array.from(
      { length: 40 },
      (_, seed) => brain.choose({ moves: moves('16273'), level: 'easy', seed }).column,
    );
    expect(choices.filter((col) => col === 3).length).toBeGreaterThan(20);
    expect(choices.some((col) => col !== 3)).toBe(true);
  });

  it('varies its play on Medium', () => {
    const choices = new Set(
      Array.from(
        { length: 20 },
        (_, seed) => brain.choose({ moves: moves('4'), level: 'medium', seed }).column,
      ),
    );
    expect(choices.size).toBeGreaterThan(1);
  });

  it('never gives away a win or a draw on Perfect', () => {
    let wins = 0;
    for (const game of randomGames(12, 18, 7)) {
      const position = Position.fromMoves(game.moves);
      if (position.canWinNext()) continue;
      const value = solver.solve(position, true);
      const { column, exact } = brain.choose({ moves: game.moves, level: 'perfect' });
      expect(exact).toBe(true);
      if (position.isWinningMove(column)) {
        expect(value).toBe(1);
        continue;
      }
      const child = position.clone();
      child.playColumn(column);
      expect(-solver.solve(child, true) + 0).toBe(value);
      if (value > 0) wins++;
    }
    expect(wins).toBeGreaterThan(0);
  });

  it('puts a loss as far away as it can on Perfect', () => {
    let lost = 0;
    for (const game of randomGames(40, 16, 9)) {
      const position = Position.fromMoves(game.moves);
      if (position.canWinNext() || solver.solve(position, true) >= 0) continue;
      const { column } = brain.choose({ moves: game.moves, level: 'perfect' });
      const holdOut = (col: number) => {
        const child = position.clone();
        child.playColumn(col);
        return solver.movesToWin(child, 12);
      };
      const longest = Math.max(
        ...[0, 1, 2, 3, 4, 5, 6].filter((col) => position.canPlay(col)).map(holdOut),
      );
      expect(holdOut(column)).toBe(longest);
      lost++;
    }
    expect(lost).toBeGreaterThan(2);
  });

  it('opens from the book on Perfect', () => {
    const booked = new Brain({ book: (played) => (played.length === 0 ? 5 : null) });
    expect(booked.choose({ moves: [], level: 'perfect' })).toEqual({ column: 5, exact: true });
  });

  it('falls back to its heuristic on Hard when exact play runs out of time', () => {
    const rushed = new Brain({ hardMs: 0, solverTableSize: 1 << 19 });
    // A balanced position 14 moves in: solving it takes a few hundred thousand nodes.
    const played = moves('65446646643351');
    const choice = rushed.choose({ moves: played, level: 'hard' });
    expect(choice.exact).toBe(false);
    expect(Position.fromMoves(played).canPlay(choice.column)).toBe(true);
  });

  it('makes the same choices from the same seed', () => {
    const a = random(42);
    const b = random(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});
