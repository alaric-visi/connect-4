import { describe, expect, it } from 'vitest';
import { CELL_COUNT, COLUMNS, ROWS } from './constants';
import {
  IllegalMoveError,
  canPlay,
  cellAt,
  createGame,
  isOver,
  lastMove,
  legalMoves,
  play,
  playerOfMove,
  replay,
  undo,
} from './game';
import { gameFromNotation } from './notation';
import type { Coord, GameState } from './types';

/** A full board that ends with no line of four for either player. */
const DRAWN_GAME = '544444433333355555222222666666111117777771';

function winCells(state: GameState): readonly Coord[] {
  if (state.outcome.kind !== 'win') throw new Error(`Expected a win, got ${state.outcome.kind}`);
  return state.outcome.cells;
}

function illegalReason(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof IllegalMoveError) return error.reason;
    throw error;
  }
  throw new Error('Expected an IllegalMoveError');
}

describe('createGame', () => {
  it('starts empty with the chosen player to move', () => {
    const game = createGame(2);
    expect(game.turn).toBe(2);
    expect(game.moves).toEqual([]);
    expect(game.cells).toHaveLength(CELL_COUNT);
    expect(game.cells.every((cell) => cell === 0)).toBe(true);
    expect(game.outcome.kind).toBe('in-progress');
    expect(legalMoves(game)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('defaults to player 1 starting', () => {
    expect(createGame().turn).toBe(1);
  });
});

describe('play', () => {
  it('stacks discs from the bottom and alternates players', () => {
    const game = replay([3, 3, 3]);
    expect(cellAt(game, 3, 0)).toBe(1);
    expect(cellAt(game, 3, 1)).toBe(2);
    expect(cellAt(game, 3, 2)).toBe(1);
    expect(cellAt(game, 3, 3)).toBe(0);
    expect(game.turn).toBe(2);
    expect(lastMove(game)).toEqual({ col: 3, row: 2 });
  });

  it('never changes the state it was given', () => {
    const before = createGame();
    const snapshot = structuredClone(before);
    play(before, 0);
    expect(before).toEqual(snapshot);
  });

  it('rejects a full column', () => {
    const game = replay([0, 0, 0, 0, 0, 0]);
    expect(canPlay(game, 0)).toBe(false);
    expect(legalMoves(game)).not.toContain(0);
    expect(illegalReason(() => play(game, 0))).toBe('column-full');
  });

  it.each([-1, COLUMNS, 1.5, Number.NaN])('rejects %s as a column', (col) => {
    expect(canPlay(createGame(), col)).toBe(false);
    expect(illegalReason(() => play(createGame(), col))).toBe('not-a-column');
  });

  it('rejects moves after the game is over', () => {
    const game = replay([0, 1, 0, 1, 0, 1, 0]);
    expect(isOver(game)).toBe(true);
    expect(legalMoves(game)).toEqual([]);
    expect(illegalReason(() => play(game, 6))).toBe('game-over');
  });
});

describe('wins', () => {
  it('detects a horizontal line', () => {
    const game = replay([0, 0, 1, 1, 2, 2, 3]);
    expect(game.outcome).toMatchObject({ kind: 'win', winner: 1 });
    expect(winCells(game)).toEqual([
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 2, row: 0 },
      { col: 3, row: 0 },
    ]);
  });

  it('detects a vertical line', () => {
    const game = replay([6, 0, 6, 0, 6, 0, 5, 0]);
    expect(game.outcome).toMatchObject({ kind: 'win', winner: 2 });
    expect(winCells(game)).toEqual([
      { col: 0, row: 0 },
      { col: 0, row: 1 },
      { col: 0, row: 2 },
      { col: 0, row: 3 },
    ]);
  });

  it('detects a rising diagonal', () => {
    const game = gameFromNotation('12234334464');
    expect(game.outcome).toMatchObject({ kind: 'win', winner: 1 });
    expect(winCells(game)).toEqual([
      { col: 0, row: 0 },
      { col: 1, row: 1 },
      { col: 2, row: 2 },
      { col: 3, row: 3 },
    ]);
  });

  it('detects a falling diagonal', () => {
    // The rising-diagonal game mirrored left to right.
    const game = replay([6, 5, 5, 4, 3, 4, 4, 3, 3, 1, 3]);
    expect(game.outcome).toMatchObject({ kind: 'win', winner: 1 });
    expect(winCells(game)).toEqual([
      { col: 3, row: 3 },
      { col: 4, row: 2 },
      { col: 5, row: 1 },
      { col: 6, row: 0 },
    ]);
  });

  it('returns all five cells of a five-in-a-row', () => {
    const game = replay([0, 0, 1, 1, 3, 3, 4, 4, 2]);
    expect(winCells(game)).toHaveLength(5);
    expect(winCells(game).every(({ row }) => row === 0)).toBe(true);
  });

  it('returns both lines when one disc completes two', () => {
    // Player 1's last disc at the bottom of column 3 completes the bottom row
    // and the rising diagonal (3,0) (4,1) (5,2) (6,3).
    const before = [0, 6, 1, 6, 2, 6, 6, 4, 4, 5, 5, 0, 5, 1];
    expect(isOver(replay(before))).toBe(false);
    const game = replay([...before, 3]);
    expect(game.outcome).toMatchObject({ kind: 'win', winner: 1 });
    expect(winCells(game)).toEqual([
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 2, row: 0 },
      { col: 3, row: 0 },
      { col: 4, row: 1 },
      { col: 5, row: 2 },
      { col: 6, row: 3 },
    ]);
  });

  it('finds a line that reaches the top-right corner', () => {
    const game = replay([5, 6, 4, 6, 6, 0, 6, 0, 6, 1, 6]);
    expect(cellAt(game, 6, ROWS - 1)).toBe(1);
    expect(winCells(game)).toEqual([
      { col: 6, row: 2 },
      { col: 6, row: 3 },
      { col: 6, row: 4 },
      { col: 6, row: 5 },
    ]);
  });
});

describe('draws', () => {
  it('is a draw when the board fills with no line of four', () => {
    const game = gameFromNotation(DRAWN_GAME);
    expect(game.moves).toHaveLength(CELL_COUNT);
    expect(game.outcome.kind).toBe('draw');
    expect(legalMoves(game)).toEqual([]);
  });
});

describe('undo', () => {
  it('takes back the last move', () => {
    const game = replay([3, 4, 2]);
    expect(undo(game)).toEqual(replay([3, 4]));
  });

  it('does nothing on an empty board', () => {
    const game = createGame();
    expect(undo(game)).toBe(game);
  });

  it('reopens a finished game', () => {
    const won = replay([0, 1, 0, 1, 0, 1, 0]);
    const reopened = undo(won);
    expect(reopened.outcome.kind).toBe('in-progress');
    expect(reopened.turn).toBe(1);
  });

  it('keeps who started', () => {
    expect(undo(replay([2, 3], 2)).firstPlayer).toBe(2);
  });
});

describe('playerOfMove', () => {
  it('alternates from the first player', () => {
    const game = replay([0, 1, 2], 2);
    expect([0, 1, 2].map((i) => playerOfMove(game, i))).toEqual([2, 1, 2]);
  });
});
