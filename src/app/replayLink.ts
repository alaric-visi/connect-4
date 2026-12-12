import { parseNotation, replay, toNotation } from '../engine';
import type { Player } from '../engine';

/**
 * Replay links: this page with `?replay=4453`, the columns played in order, and
 * `&first=dark` if Dark moved first. Anyone opening one watches the game play
 * back on the machine.
 */

export interface ReplayGame {
  readonly moves: readonly number[];
  readonly firstPlayer: Player;
}

/** The link that replays `game`, based on the current page's address. */
export function replayLink(game: ReplayGame, page: string): string {
  const url = new URL(page);
  url.search = '';
  url.hash = '';
  url.searchParams.set('replay', toNotation(game.moves));
  if (game.firstPlayer === 2) url.searchParams.set('first', 'dark');
  return url.toString();
}

/** The game in a page address's query, or null if there isn't one or it isn't a legal game. */
export function readReplayLink(search: string): ReplayGame | null {
  const params = new URLSearchParams(search);
  const text = params.get('replay');
  if (!text) return null;
  const firstPlayer: Player = params.get('first') === 'dark' ? 2 : 1;
  try {
    const moves = parseNotation(text);
    // Replaying checks every move is legal, including that none follow a win.
    replay(moves, firstPlayer);
    return moves.length > 0 ? { moves, firstPlayer } : null;
  } catch {
    return null;
  }
}

/** The page's address without the replay, to go back to after watching. */
export function withoutReplay(page: string): string {
  const url = new URL(page);
  url.searchParams.delete('replay');
  url.searchParams.delete('first');
  return url.toString();
}
