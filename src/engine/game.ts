import { CELL_COUNT, COLUMNS, CONNECT, ROWS } from './constants';
import type { Cell, Coord, GameState, Outcome, Player } from './types';

const IN_PROGRESS: Outcome = Object.freeze({ kind: 'in-progress' });

/** Horizontal, vertical, rising diagonal, falling diagonal. */
const DIRECTIONS: readonly (readonly [dc: number, dr: number])[] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

export type IllegalMoveReason = 'game-over' | 'not-a-column' | 'column-full';

export class IllegalMoveError extends Error {
  override readonly name = 'IllegalMoveError';
  readonly column: number;
  readonly reason: IllegalMoveReason;

  constructor(column: number, reason: IllegalMoveReason) {
    super(describeIllegalMove(column, reason));
    this.column = column;
    this.reason = reason;
  }
}

function describeIllegalMove(column: number, reason: IllegalMoveReason): string {
  switch (reason) {
    case 'game-over':
      return 'The game is over.';
    case 'not-a-column':
      return `${String(column)} is not a column. Columns run from 0 to ${COLUMNS - 1}.`;
    case 'column-full':
      return `Column ${column} is full.`;
  }
}

export function otherPlayer(player: Player): Player {
  return player === 1 ? 2 : 1;
}

export function isColumn(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < COLUMNS;
}

export function cellIndex(col: number, row: number): number {
  return row * COLUMNS + col;
}

function inBounds(col: number, row: number): boolean {
  return col >= 0 && col < COLUMNS && row >= 0 && row < ROWS;
}

export function createGame(firstPlayer: Player = 1): GameState {
  return {
    firstPlayer,
    moves: [],
    cells: new Array<Cell>(CELL_COUNT).fill(0),
    heights: new Array<number>(COLUMNS).fill(0),
    turn: firstPlayer,
    outcome: IN_PROGRESS,
  };
}

export function cellAt(state: GameState, col: number, row: number): Cell {
  if (!Number.isInteger(col) || !Number.isInteger(row) || !inBounds(col, row)) return 0;
  return state.cells[cellIndex(col, row)] ?? 0;
}

/** Discs already in a column. */
export function heightOf(state: GameState, col: number): number {
  return state.heights[col] ?? 0;
}

export function isOver(state: GameState): boolean {
  return state.outcome.kind !== 'in-progress';
}

export function canPlay(state: GameState, col: number): boolean {
  return !isOver(state) && isColumn(col) && heightOf(state, col) < ROWS;
}

export function legalMoves(state: GameState): number[] {
  const moves: number[] = [];
  for (let col = 0; col < COLUMNS; col++) {
    if (canPlay(state, col)) moves.push(col);
  }
  return moves;
}

/** The player who made the move at `index` in `state.moves`. */
export function playerOfMove(state: GameState, index: number): Player {
  return index % 2 === 0 ? state.firstPlayer : otherPlayer(state.firstPlayer);
}

/** Drops the current player's disc into `col`. Throws `IllegalMoveError` if it can't. */
export function play(state: GameState, col: number): GameState {
  if (isOver(state)) throw new IllegalMoveError(col, 'game-over');
  if (!isColumn(col)) throw new IllegalMoveError(col, 'not-a-column');
  const row = heightOf(state, col);
  if (row >= ROWS) throw new IllegalMoveError(col, 'column-full');

  const player = state.turn;
  const cells = state.cells.slice();
  cells[cellIndex(col, row)] = player;
  const heights = state.heights.slice();
  heights[col] = row + 1;
  const moves = [...state.moves, col];

  const line = winningCells(cells, { col, row }, player);
  let outcome: Outcome = IN_PROGRESS;
  if (line.length > 0) outcome = { kind: 'win', winner: player, cells: line };
  else if (moves.length === CELL_COUNT) outcome = { kind: 'draw' };

  return {
    firstPlayer: state.firstPlayer,
    moves,
    cells,
    heights,
    turn: otherPlayer(player),
    outcome,
  };
}

/** Builds a position by playing `moves` from an empty board. */
export function replay(moves: readonly number[], firstPlayer: Player = 1): GameState {
  let state = createGame(firstPlayer);
  for (const col of moves) state = play(state, col);
  return state;
}

/** Takes back the last move. Returns the same state when there is nothing to undo. */
export function undo(state: GameState): GameState {
  if (state.moves.length === 0) return state;
  return replay(state.moves.slice(0, -1), state.firstPlayer);
}

export function lastMove(state: GameState): Coord | null {
  const col = state.moves.at(-1);
  if (col === undefined) return null;
  return { col, row: heightOf(state, col) - 1 };
}

/**
 * Every cell that is part of a line of `CONNECT` or more through `from`.
 * Covers five-in-a-row and two lines completed by the same disc.
 */
function winningCells(cells: readonly Cell[], from: Coord, player: Player): Coord[] {
  const found = new Map<number, Coord>();
  for (const [dc, dr] of DIRECTIONS) {
    const line: Coord[] = [from];
    for (const sign of [-1, 1]) {
      let col = from.col + dc * sign;
      let row = from.row + dr * sign;
      while (inBounds(col, row) && cells[cellIndex(col, row)] === player) {
        line.push({ col, row });
        col += dc * sign;
        row += dr * sign;
      }
    }
    if (line.length >= CONNECT) {
      for (const cell of line) found.set(cellIndex(cell.col, cell.row), cell);
    }
  }
  return [...found.values()].sort((a, b) => a.col - b.col || a.row - b.row);
}
