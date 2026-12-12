/**
 * How strongly the computer plays.
 *
 * - Easy always takes a win, usually blocks yours, and otherwise often plays a
 *   loose move. A beginner can beat it.
 * - Medium looks 4 moves ahead, like the original game's computer, choosing at
 *   random between moves it rates about the same.
 * - Hard searches as deep as it can in about a second, and plays exactly once
 *   a third of the board is full.
 * - Perfect plays exactly from the first move: an opening book for the first
 *   few moves, then the solver. It never loses a game it can win or draw.
 */
export type Level = 'easy' | 'medium' | 'hard' | 'perfect';

export const LEVELS: readonly Level[] = ['easy', 'medium', 'hard', 'perfect'];

export const DEFAULT_LEVEL: Level = 'medium';

export function isLevel(value: unknown): value is Level {
  return LEVELS.includes(value as Level);
}
