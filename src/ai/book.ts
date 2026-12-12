import data from './openingBook.json';
import { Position, WIDTH } from './position';

/**
 * The opening book: the Perfect level's move in every position it can face
 * before the solver is quick enough to work it out live. Built offline by
 * tools/book.c; see tools/pack-book.mjs for the format.
 */

export const BOOK_PLIES: number = data.plies;

let table: Map<number, number> | null = null;

function entries(): Map<number, number> {
  if (!table) {
    table = new Map();
    for (const word of data.entries.split(' ')) {
      if (!word) continue;
      const value = parseInt(word, 36);
      table.set(Math.floor(value / 8), value % 8);
    }
  }
  return table;
}

/** The book's column for the player to move after `moves`, or null if it has none. */
export function bookMove(moves: readonly number[]): number | null {
  if (moves.length >= BOOK_PLIES) return null;
  const key = Position.fromMoves(moves).key();
  const mirrored = Position.fromMoves(moves.map((col) => WIDTH - 1 - col)).key();
  const flipped = mirrored < key;
  const move = entries().get(flipped ? mirrored : key);
  if (move === undefined) return null;
  return flipped ? WIDTH - 1 - move : move;
}

export function bookSize(): number {
  return entries().size;
}
