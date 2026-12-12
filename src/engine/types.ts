export type Player = 1 | 2;

/** 0 is an empty cell. */
export type Cell = 0 | Player;

/** A cell position. Row 0 is the bottom row, column 0 the leftmost column. */
export interface Coord {
  readonly col: number;
  readonly row: number;
}

export type Outcome =
  | { readonly kind: 'in-progress' }
  | { readonly kind: 'win'; readonly winner: Player; readonly cells: readonly Coord[] }
  | { readonly kind: 'draw' };

/**
 * A complete, immutable game position.
 *
 * `cells` is indexed by `row * COLUMNS + col`. `turn` is the player to move next,
 * and keeps alternating after the game ends so it always follows `moves`.
 */
export interface GameState {
  readonly firstPlayer: Player;
  readonly moves: readonly number[];
  readonly cells: readonly Cell[];
  readonly heights: readonly number[];
  readonly turn: Player;
  readonly outcome: Outcome;
}
