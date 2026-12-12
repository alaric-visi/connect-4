import { describe, expect, it } from 'vitest';
import { legalMoves, play } from '../engine';
import { Position, WIDTH, columnHi, columnLo, out, popcount32 } from './position';
import { randomGames } from './testing';

function nonLosing(position: Position): number[] {
  position.nonLosingMoves();
  const { lo, hi } = out;
  return Array.from({ length: WIDTH }, (_, col) => col).filter(
    (col) => ((lo & columnLo(col)) | (hi & columnHi(col))) !== 0,
  );
}

describe('Position', () => {
  it('agrees with the rules engine about every winning move', () => {
    for (const plies of [6, 14, 22, 30, 36]) {
      for (const game of randomGames(40, plies, plies)) {
        const position = Position.fromMoves(game.moves);
        for (const col of legalMoves(game)) {
          expect(position.isWinningMove(col)).toBe(play(game, col).outcome.kind === 'win');
        }
        expect(position.canWinNext()).toBe(
          legalMoves(game).some((col) => play(game, col).outcome.kind === 'win'),
        );
      }
    }
  });

  it('keeps exactly the moves after which the opponent can’t win at once', () => {
    let checked = 0;
    for (const plies of [10, 20, 30]) {
      for (const game of randomGames(60, plies, plies + 1)) {
        const position = Position.fromMoves(game.moves);
        if (position.canWinNext()) continue;
        const expected = legalMoves(game).filter((col) => {
          const next = play(game, col);
          return !legalMoves(next).some((reply) => play(next, reply).outcome.kind === 'win');
        });
        expect(nonLosing(position)).toEqual(expected.sort((a, b) => a - b));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(80);
  });

  it('knows when a column is full, including the one split across both words', () => {
    // Column 5 (index 4) is bits 28-34, across the 32-bit boundary.
    const position = Position.fromMoves([4, 4, 4, 4, 4]);
    expect(position.canPlay(4)).toBe(true);
    position.playColumn(4);
    expect(position.canPlay(4)).toBe(false);
    expect(position.moves).toBe(6);
  });

  it('gives each position one key, whatever the move order', () => {
    const a = Position.fromMoves([3, 2, 4, 5]);
    const b = Position.fromMoves([4, 5, 3, 2]);
    const c = Position.fromMoves([2, 3, 4, 5]);
    expect(a.key()).toBe(b.key());
    expect(a.key()).not.toBe(c.key());
    expect(a.key32()).toBe(a.key() % 2 ** 32);
  });

  it('plays and takes back a move exactly', () => {
    const position = Position.fromMoves([3, 3, 2, 4, 4, 4, 4]);
    const before = position.clone();
    position.possible();
    const lo = out.lo & columnLo(4);
    const hi = out.hi & columnHi(4);
    position.play(lo, hi);
    expect(position).not.toEqual(before);
    position.undo(lo, hi);
    expect(position).toEqual(before);
  });

  it('counts bits', () => {
    expect(popcount32(0)).toBe(0);
    expect(popcount32(-1)).toBe(32);
    expect(popcount32(0b1011)).toBe(3);
  });
});
