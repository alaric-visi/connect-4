import { LEVELS } from '../ai/level';
import type { Level } from '../ai/level';
import { toNotation } from '../engine';
import type { GameState } from '../engine';
import type { Snapshot } from './controller';

/**
 * Statistics: every finished game, kept in the browser. Totals, streaks and the
 * quickest win are worked out from the list, so taking back a winning move can
 * simply remove that game again.
 */

const KEY = 'connect-four:stats';
/** Enough for years of play; the oldest games drop off after this. */
const MAX_GAMES = 5000;

export type Result = 'won' | 'lost' | 'drawn';

export type FinishedGame =
  | {
      readonly mode: 'vs-computer';
      readonly level: Level;
      /** From the person's side. */
      readonly result: Result;
      readonly moves: number;
      readonly key: string;
    }
  | {
      readonly mode: 'two-players';
      readonly winner: 'light' | 'dark' | null;
      readonly moves: number;
      readonly key: string;
    };

export interface LevelRow {
  readonly level: Level;
  readonly played: number;
  readonly won: number;
  readonly lost: number;
  readonly drawn: number;
}

export interface Summary {
  readonly levels: readonly LevelRow[];
  readonly all: Omit<LevelRow, 'level'>;
  readonly twoPlayers: {
    readonly played: number;
    readonly light: number;
    readonly dark: number;
    readonly drawn: number;
  };
  /** Wins in a row against the computer, up to the last game against it. */
  readonly streak: number;
  readonly bestStreak: number;
  readonly quickestWin: { readonly moves: number; readonly level: Level } | null;
}

/** Identifies a finished game, so an undo removes the right one. */
function keyOf(game: GameState): string {
  return `${String(game.firstPlayer)}:${toNotation(game.moves)}`;
}

export function finishedGame(snapshot: Snapshot): FinishedGame | null {
  const { game, settings } = snapshot;
  const { outcome } = game;
  if (outcome.kind === 'in-progress') return null;
  const key = keyOf(game);
  const moves = game.moves.length;
  if (settings.mode === 'two-players') {
    const winner = outcome.kind === 'win' ? (outcome.winner === 1 ? 'light' : 'dark') : null;
    return { mode: 'two-players', winner, moves, key };
  }
  const result: Result =
    outcome.kind === 'draw' ? 'drawn' : outcome.winner === settings.humanPlays ? 'won' : 'lost';
  return { mode: 'vs-computer', level: settings.level, result, moves, key };
}

function isFinishedGame(value: unknown): value is FinishedGame {
  if (typeof value !== 'object' || value === null) return false;
  const g = value as Record<string, unknown>;
  if (typeof g.moves !== 'number' || typeof g.key !== 'string') return false;
  if (g.mode === 'two-players')
    return g.winner === 'light' || g.winner === 'dark' || g.winner === null;
  return (
    g.mode === 'vs-computer' &&
    LEVELS.includes(g.level as Level) &&
    (g.result === 'won' || g.result === 'lost' || g.result === 'drawn')
  );
}

export function loadGames(): FinishedGame[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(value) ? value.filter(isFinishedGame) : [];
  } catch {
    return [];
  }
}

function saveGames(games: readonly FinishedGame[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(games.slice(-MAX_GAMES)));
  } catch {
    // Not remembered this time.
  }
}

export function clearStats(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

export function summarize(games: readonly FinishedGame[]): Summary {
  const levels = LEVELS.map((level) => {
    const at = games.filter((g) => g.mode === 'vs-computer' && g.level === level);
    const count = (result: Result) =>
      at.filter((g) => g.mode === 'vs-computer' && g.result === result).length;
    return {
      level,
      played: at.length,
      won: count('won'),
      lost: count('lost'),
      drawn: count('drawn'),
    };
  });
  const sum = (field: 'played' | 'won' | 'lost' | 'drawn') =>
    levels.reduce((total, row) => total + row[field], 0);

  let streak = 0;
  let bestStreak = 0;
  let quickestWin: Summary['quickestWin'] = null;
  const twoPlayers = { played: 0, light: 0, dark: 0, drawn: 0 };
  for (const game of games) {
    if (game.mode === 'two-players') {
      twoPlayers.played++;
      if (game.winner === 'light') twoPlayers.light++;
      else if (game.winner === 'dark') twoPlayers.dark++;
      else twoPlayers.drawn++;
      continue;
    }
    if (game.result === 'won') {
      streak++;
      bestStreak = Math.max(bestStreak, streak);
      if (!quickestWin || game.moves < quickestWin.moves) {
        quickestWin = { moves: game.moves, level: game.level };
      }
    } else {
      streak = 0;
    }
  }
  return {
    levels,
    all: { played: sum('played'), won: sum('won'), lost: sum('lost'), drawn: sum('drawn') },
    twoPlayers,
    streak,
    bestStreak,
    quickestWin,
  };
}

/** Whether `after` is `before` with its last move or two taken back (not a new game). */
function isUndo(before: GameState, after: GameState): boolean {
  return (
    after.firstPlayer === before.firstPlayer &&
    after.moves.length > 0 &&
    after.moves.length < before.moves.length &&
    after.moves.every((col, i) => before.moves[i] === col)
  );
}

/**
 * Records games as they finish: listens to the controller, adds a game when one
 * ends, and removes it again if the last move is taken back.
 */
export class StatsRecorder {
  #previous: Snapshot | null = null;

  /** Call with every controller snapshot. */
  observe(snapshot: Snapshot): void {
    const previous = this.#previous;
    this.#previous = snapshot;
    if (!previous || snapshot.game === previous.game) return;
    const ended = snapshot.game.outcome.kind !== 'in-progress';
    const wasOver = previous.game.outcome.kind !== 'in-progress';
    if (ended && !wasOver && snapshot.game.moves.length === previous.game.moves.length + 1) {
      const finished = finishedGame(snapshot);
      if (finished) saveGames([...loadGames(), finished]);
    } else if (wasOver && isUndo(previous.game, snapshot.game)) {
      // The finishing move was taken back: forget the game.
      const games = loadGames();
      if (games.at(-1)?.key === keyOf(previous.game)) saveGames(games.slice(0, -1));
    }
  }
}
