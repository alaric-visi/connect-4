import { COLUMNS } from './constants';
import { replay } from './game';
import type { GameState, Player } from './types';

/**
 * Games are written as the columns played, numbered 1–7 from the left: "4453" means
 * column 4, then 4, then 5, then 3. This is the usual notation for Connect Four solvers
 * and test positions, and it's short enough to put in a URL.
 */

export class NotationError extends Error {
  override readonly name = 'NotationError';
  /** Zero-based index of the offending character. */
  readonly position: number;

  constructor(message: string, position: number) {
    super(message);
    this.position = position;
  }
}

export function toNotation(moves: readonly number[]): string {
  return moves.map((col) => String(col + 1)).join('');
}

/** Parses notation into zero-based columns. Doesn't check that the moves are legal. */
export function parseNotation(text: string): number[] {
  const moves: number[] = [];
  const trimmed = text.trim();
  for (let index = 0; index < trimmed.length; index++) {
    const char = trimmed.charAt(index);
    const column = char.charCodeAt(0) - 48;
    if (column < 1 || column > COLUMNS) {
      throw new NotationError(
        `Unexpected "${char}" at position ${index + 1}. Use the digits 1 to ${COLUMNS}.`,
        index,
      );
    }
    moves.push(column - 1);
  }
  return moves;
}

/** Parses and replays a game. Throws `NotationError` or `IllegalMoveError`. */
export function gameFromNotation(text: string, firstPlayer: Player = 1): GameState {
  return replay(parseNotation(text), firstPlayer);
}
