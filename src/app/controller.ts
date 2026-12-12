import {
  canPlay,
  createGame,
  isOver,
  legalMoves,
  otherPlayer,
  play,
  playerOfMove,
  undo as undoMove,
} from '../engine';
import type { Coord, GameState, Player } from '../engine';
import { DEFAULT_LEVEL } from '../ai/level';
import type { Level } from '../ai/level';
import type { Opponent } from '../ai/opponent';

export type Mode = 'two-players' | 'vs-computer';

export interface Settings {
  readonly mode: Mode;
  /** Who makes the first move of the next game. */
  readonly firstPlayer: Player;
  /** The human's colour when playing the computer. */
  readonly humanPlays: Player;
  /** Take turns to start: in a rematch the loser starts (after a draw, the other player). Otherwise the same player starts every game. */
  readonly alternate: boolean;
  /** How strongly the computer plays. */
  readonly level: Level;
}

export const DEFAULT_SETTINGS: Settings = {
  mode: 'vs-computer',
  firstPlayer: 1,
  humanPlays: 1,
  alternate: true,
  level: DEFAULT_LEVEL,
};

/**
 * - `human-turn`: waiting for a person to drop a disc.
 * - `computer-turn`: the computer is choosing a move.
 * - `animating`: a disc has been played and the view is showing it land.
 * - `over`: someone won or the board is full.
 */
export type Phase = 'human-turn' | 'computer-turn' | 'animating' | 'over';

export interface Score {
  readonly wins: Readonly<Record<Player, number>>;
  readonly draws: number;
}

export interface MoveEvent {
  readonly player: Player;
  readonly at: Coord;
  readonly by: 'human' | 'computer';
  /** 1 for the first move of the game. */
  readonly moveNumber: number;
}

export interface Snapshot {
  readonly game: GameState;
  readonly settings: Settings;
  readonly phase: Phase;
  readonly score: Score;
  /** The move that produced `game`. Null after a new game or an undo. */
  readonly lastMove: MoveEvent | null;
}

/** Shows a move landing. The controller waits for it before the next turn starts. */
export type Animator = (move: MoveEvent) => Promise<void>;

export type Listener = (snapshot: Snapshot) => void;

export interface ControllerOptions {
  readonly opponent: Opponent;
  readonly settings?: Partial<Settings>;
  /** A game to carry on with (from the last visit), instead of a new one. */
  readonly game?: GameState;
  readonly score?: Score;
  /** Don't start play (a computer move, say) until `start()`: a replay is showing first. */
  readonly waitToStart?: boolean;
  readonly animate?: Animator;
  readonly onError?: (error: unknown) => void;
}

const EMPTY_SCORE: Score = { wins: { 1: 0, 2: 0 }, draws: 0 };

function addResult(score: Score, game: GameState, delta: 1 | -1): Score {
  const { outcome } = game;
  if (outcome.kind === 'win') {
    const wins = { ...score.wins };
    wins[outcome.winner] += delta;
    return { ...score, wins };
  }
  if (outcome.kind === 'draw') return { ...score, draws: score.draws + delta };
  return score;
}

/**
 * Owns the game: whose turn it is, the computer's moves, undo and the score.
 * Views render snapshots and call `drop`, `undo`, `newGame` and `rematch`.
 *
 * Every computer request and animation carries the "generation" it started in.
 * Starting a new game, undoing or changing settings bumps the generation, aborts
 * any pending request, and makes late answers harmless.
 */
export class GameController {
  readonly #opponent: Opponent;
  readonly #onError: (error: unknown) => void;
  readonly #listeners = new Set<Listener>();
  #animate: Animator;
  #snapshot: Snapshot;
  #generation = 0;
  #pending: AbortController | null = null;
  #queuedColumn: number | null = null;
  #started = false;

  constructor(options: ControllerOptions) {
    this.#opponent = options.opponent;
    this.#animate = options.animate ?? (() => Promise.resolve());
    this.#onError =
      options.onError ??
      ((error) => {
        console.error(error);
      });
    const settings = { ...DEFAULT_SETTINGS, ...options.settings };
    this.#snapshot = {
      game: options.game ?? createGame(settings.firstPlayer),
      settings,
      phase: 'human-turn',
      score: options.score ?? EMPTY_SCORE,
      lastMove: null,
    };
    if (!options.waitToStart) this.#settle();
  }

  /** Starts play after `waitToStart`. Does nothing if play has already started. */
  start(): void {
    if (this.#started) return;
    this.#settle();
  }

  get snapshot(): Snapshot {
    return this.#snapshot;
  }

  /** Calls `listener` now and after every change. Returns an unsubscribe function. */
  subscribe(listener: Listener): () => void {
    this.#listeners.add(listener);
    listener(this.#snapshot);
    return () => this.#listeners.delete(listener);
  }

  setAnimator(animate: Animator): void {
    this.#animate = animate;
  }

  /** Whether a person may drop into `col` now (or queue it while a disc lands). */
  canDrop(col: number): boolean {
    const { phase, game } = this.#snapshot;
    if (phase === 'human-turn') return canPlay(game, col);
    if (phase === 'animating') return this.#isHumanToMove(game) && canPlay(game, col);
    return false;
  }

  /**
   * A person drops a disc. During an animation, a drop for the next human turn
   * is queued and played when the disc lands; a later drop replaces it.
   * Returns whether the drop was accepted.
   */
  drop(col: number): boolean {
    if (!this.canDrop(col)) return false;
    if (this.#snapshot.phase === 'animating') {
      this.#queuedColumn = col;
      return true;
    }
    void this.#apply(col, 'human');
    return true;
  }

  /** Starts a new game. Changing opponent, colour or difficulty also resets the score. */
  newGame(changes: Partial<Settings> = {}): void {
    const previous = this.#snapshot.settings;
    const settings = { ...previous, ...changes };
    const keepScore =
      settings.mode === previous.mode &&
      (settings.mode === 'two-players' ||
        (settings.humanPlays === previous.humanPlays && settings.level === previous.level));
    this.#invalidate();
    this.#snapshot = {
      game: createGame(settings.firstPlayer),
      settings,
      phase: 'human-turn',
      score: keepScore ? this.#snapshot.score : EMPTY_SCORE,
      lastMove: null,
    };
    this.#settle();
  }

  /**
   * Plays again with the same settings. When taking turns, the loser starts
   * (after a draw, the other player); otherwise the same player starts again.
   */
  rematch(): void {
    const { settings, game } = this.#snapshot;
    if (!settings.alternate) {
      this.newGame();
      return;
    }
    const { outcome, firstPlayer } = game;
    const next = outcome.kind === 'win' ? otherPlayer(outcome.winner) : otherPlayer(firstPlayer);
    this.newGame({ firstPlayer: next });
  }

  /**
   * Against the computer, undo goes back to the human's previous turn, so there
   * must be a human move to take back. With two players it's any move.
   */
  canUndo(): boolean {
    const { game, settings } = this.#snapshot;
    if (settings.mode === 'two-players') return game.moves.length > 0;
    return game.moves.some((_, index) => playerOfMove(game, index) === settings.humanPlays);
  }

  undo(): boolean {
    if (!this.canUndo()) return false;
    const { game, settings, score } = this.#snapshot;
    this.#invalidate();
    let previous = undoMove(game);
    if (settings.mode === 'vs-computer') {
      while (previous.moves.length > 0 && previous.turn !== settings.humanPlays) {
        previous = undoMove(previous);
      }
    }
    this.#snapshot = {
      ...this.#snapshot,
      game: previous,
      score: isOver(game) ? addResult(score, game, -1) : score,
      lastMove: null,
    };
    this.#settle();
    return true;
  }

  /** Stops any pending work and drops all listeners. */
  dispose(): void {
    this.#invalidate();
    this.#listeners.clear();
  }

  #isHumanToMove(game: GameState): boolean {
    const { settings } = this.#snapshot;
    return settings.mode === 'two-players' || game.turn === settings.humanPlays;
  }

  #invalidate(): void {
    this.#generation++;
    this.#pending?.abort();
    this.#pending = null;
    this.#queuedColumn = null;
  }

  #emit(): void {
    for (const listener of this.#listeners) listener(this.#snapshot);
  }

  /** Works out the phase for the current game and starts the next turn. */
  #settle(): void {
    this.#started = true;
    const { game } = this.#snapshot;
    let phase: Phase = 'computer-turn';
    if (isOver(game)) phase = 'over';
    else if (this.#isHumanToMove(game)) phase = 'human-turn';
    this.#snapshot = { ...this.#snapshot, phase };
    this.#emit();

    if (phase === 'computer-turn') {
      this.#requestComputerMove();
    } else if (phase === 'human-turn' && this.#queuedColumn !== null) {
      const col = this.#queuedColumn;
      this.#queuedColumn = null;
      this.drop(col);
    }
  }

  #requestComputerMove(): void {
    const generation = this.#generation;
    const request = new AbortController();
    this.#pending = request;
    const { game } = this.#snapshot;
    const isCurrent = () => generation === this.#generation && !request.signal.aborted;

    this.#opponent.chooseMove(game, request.signal, this.#snapshot.settings.level).then(
      (col) => {
        if (!isCurrent()) return;
        this.#pending = null;
        if (canPlay(game, col)) {
          void this.#apply(col, 'computer');
        } else {
          this.#onError(new Error(`The computer chose column ${col}, which isn't playable.`));
          this.#playFallback(game);
        }
      },
      (error: unknown) => {
        if (!isCurrent()) return;
        this.#pending = null;
        this.#onError(error);
        this.#playFallback(game);
      },
    );
  }

  /** Keeps the game moving if the opponent fails: play the most central legal column. */
  #playFallback(game: GameState): void {
    const centre = [3, 2, 4, 1, 5, 0, 6];
    const legal = legalMoves(game);
    const col = centre.find((c) => legal.includes(c));
    if (col !== undefined) void this.#apply(col, 'computer');
  }

  async #apply(col: number, by: MoveEvent['by']): Promise<void> {
    const generation = this.#generation;
    const { game, score } = this.#snapshot;
    const next = play(game, col);
    const move: MoveEvent = {
      player: game.turn,
      at: { col, row: (next.heights[col] ?? 1) - 1 },
      by,
      moveNumber: next.moves.length,
    };
    this.#snapshot = {
      ...this.#snapshot,
      game: next,
      phase: 'animating',
      score: isOver(next) ? addResult(score, next, 1) : score,
      lastMove: move,
    };
    this.#emit();

    try {
      await this.#animate(move);
    } catch (error) {
      this.#onError(error);
    }
    if (generation !== this.#generation) return;
    this.#settle();
  }
}
