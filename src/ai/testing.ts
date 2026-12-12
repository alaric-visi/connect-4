import { createGame, legalMoves, play } from '../engine';
import type { GameState } from '../engine';
import { random } from './brain';

/**
 * Helpers for the AI's tests: an independent, slow but obviously correct exact
 * solver over the rules engine, and random positions.
 */

/** Exact score in the solver's convention, by plain alpha-beta over the engine. */
export function bruteForce(state: GameState, alpha = -Infinity, beta = Infinity): number {
  const moves = state.moves.length;
  const legal = legalMoves(state);
  if (legal.length === 0) return 0;
  for (const col of legal) {
    if (play(state, col).outcome.kind === 'win') return (42 + 1 - moves) >> 1;
  }
  let best = -Infinity;
  for (const col of legal) {
    const score = -bruteForce(play(state, col), -beta, -alpha);
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

/** A random game of `plies` moves that isn't over, or null if one ended early. */
export function randomGame(plies: number, rng: () => number): GameState | null {
  let game = createGame();
  for (let i = 0; i < plies; i++) {
    const legal = legalMoves(game);
    game = play(game, legal[Math.floor(rng() * legal.length)] ?? 0);
    if (game.outcome.kind !== 'in-progress') return null;
  }
  return game;
}

/** `count` random unfinished games of `plies` moves, the same every run. */
export function randomGames(count: number, plies: number, seed: number): GameState[] {
  const rng = random(seed);
  const games: GameState[] = [];
  while (games.length < count) {
    const game = randomGame(plies, rng);
    if (game) games.push(game);
  }
  return games;
}
