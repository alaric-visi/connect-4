import { CELLS, COLUMN_ORDER, Position, columnHi, columnLo, out } from './position';
import { DECIDED, HeuristicSearch } from './search';
import type { RootScore } from './search';
import { SearchTimeout, Solver } from './solver';
import type { Level } from './level';

/** How the computer chooses its moves at each level (see `Level`). */

export interface MoveRequest {
  /** Columns played so far, 0-based, in order. */
  readonly moves: readonly number[];
  readonly level: Level;
  /** Seeds the random choices of Easy and Medium. */
  readonly seed?: number;
}

export interface MoveChoice {
  readonly column: number;
  /** Whether the move was chosen by exact play (the book or the solver). */
  readonly exact: boolean;
}

/** Looks up the opening book's move for a position, or null. */
export type BookLookup = (moves: readonly number[]) => number | null;

export interface BrainOptions {
  readonly book?: BookLookup;
  /** Slots in the solver's table (see `TranspositionTable`). */
  readonly solverTableSize?: number;
  /** Time limits in milliseconds. */
  readonly hardMs?: number;
  readonly perfectMs?: number;
}

/** Hard plays exactly from this many moves into the game. */
export const HARD_EXACT_FROM = 14;
/** From here Perfect solves exact scores, so it wins quickly and loses slowly. */
const STRONG_FROM = 20;
/** Easy's chance of blocking a win you could make next move. */
const EASY_BLOCK = 0.7;
/** Easy's chance of a loose move (centre-weighted, otherwise random). */
const EASY_LOOSE = 0.35;
/** In a lost position, look this many of the opponent's moves ahead for their win. */
const DEFENCE_HORIZON = 12;
/** Medium picks at random among moves scoring within this of the best. */
const MEDIUM_MARGIN = 3;

/** A small seeded random number generator (mulberry32). */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: readonly T[], weights: readonly number[], rng: () => number): T {
  const total = weights.reduce((sum, w) => sum + w, 0);
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i] ?? 0;
    if (r < 0) return items[i] as T;
  }
  return items[items.length - 1] as T;
}

function legal(p: Position): number[] {
  return COLUMN_ORDER.filter((col) => p.canPlay(col));
}

function winNow(p: Position): number | null {
  return legal(p).find((col) => p.isWinningMove(col)) ?? null;
}

/** Columns where the player to move must play to stop the opponent winning next move. */
function blocks(p: Position): number[] {
  const opponent = p.clone();
  // Pass the turn by swapping whose stones `current` holds.
  opponent.curLo ^= opponent.maskLo;
  opponent.curHi ^= opponent.maskHi;
  return legal(opponent).filter((col) => opponent.isWinningMove(col));
}

/** Non-losing moves, best guess first: most new threats, centre first among equals. */
function candidates(p: Position): number[] {
  p.nonLosingMoves();
  const lo = out.lo;
  const hi = out.hi;
  const scored = COLUMN_ORDER.flatMap((col) => {
    const mLo = lo & columnLo(col);
    const mHi = hi & columnHi(col);
    return (mLo | mHi) === 0 ? [] : [{ col, score: p.moveScore(mLo, mHi) }];
  });
  // Stable sort keeps centre-first order among equals.
  return scored.sort((a, b) => b.score - a.score).map((m) => m.col);
}

export class Brain {
  private readonly book: BookLookup | undefined;
  private readonly solverTableSize: number | undefined;
  private readonly hardMs: number;
  private readonly perfectMs: number;
  private solverInstance: Solver | null = null;
  private searchInstance: HeuristicSearch | null = null;

  constructor(options: BrainOptions = {}) {
    this.book = options.book;
    this.solverTableSize = options.solverTableSize;
    this.hardMs = options.hardMs ?? 900;
    this.perfectMs = options.perfectMs ?? 15_000;
  }

  private get solver(): Solver {
    this.solverInstance ??= new Solver({ tableSize: this.solverTableSize ?? 1 << 22 });
    return this.solverInstance;
  }

  private get search(): HeuristicSearch {
    this.searchInstance ??= new HeuristicSearch();
    return this.searchInstance;
  }

  choose(request: MoveRequest): MoveChoice {
    const p = Position.fromMoves(request.moves);
    const moves = legal(p);
    const only = moves[0];
    if (only === undefined) throw new Error('There are no legal moves.');
    if (moves.length === 1) return { column: only, exact: false };
    const rng = random(request.seed ?? Math.floor(Math.random() * 2 ** 32));
    switch (request.level) {
      case 'easy':
        return { column: this.easy(p, rng), exact: false };
      case 'medium':
        return { column: this.medium(p, rng), exact: false };
      case 'hard':
        return this.hard(p);
      case 'perfect':
        return this.perfect(p, request.moves);
    }
  }

  private easy(p: Position, rng: () => number): number {
    const win = winNow(p);
    if (win !== null) return win;
    const threats = blocks(p);
    const block = threats[0];
    if (block !== undefined && rng() < EASY_BLOCK) return block;
    const moves = legal(p);
    if (rng() < EASY_LOOSE) {
      return pick(
        moves,
        moves.map((col) => 4 - Math.abs(col - 3)),
        rng,
      );
    }
    const { scores } = this.search.search(p, { maxDepth: 2, fullWidth: true });
    return this.closeTo(scores, 8, rng);
  }

  private medium(p: Position, rng: () => number): number {
    const { scores } = this.search.search(p, { maxDepth: 4, fullWidth: true });
    return this.closeTo(scores, MEDIUM_MARGIN, rng);
  }

  /** A random move among those scoring within `margin` of the best. */
  private closeTo(scores: readonly RootScore[], margin: number, rng: () => number): number {
    const best = Math.max(...scores.map((s) => s.score));
    const near =
      Math.abs(best) > DECIDED
        ? scores.filter((s) => s.score === best)
        : scores.filter((s) => s.score >= best - margin);
    const choice = near[Math.floor(rng() * near.length)] ?? scores[0];
    if (!choice) throw new Error('There are no moves to choose from.');
    return choice.column;
  }

  private hard(p: Position): MoveChoice {
    if (p.moves >= HARD_EXACT_FROM) {
      const exact = this.exactMove(p, performance.now() + this.hardMs);
      if (exact !== null) return { column: exact, exact: true };
    }
    return { column: this.heuristic(p, performance.now() + this.hardMs), exact: false };
  }

  private perfect(p: Position, moves: readonly number[]): MoveChoice {
    const win = winNow(p);
    if (win !== null) return { column: win, exact: true };
    const booked = this.book?.(moves) ?? null;
    if (booked !== null && p.canPlay(booked)) return { column: booked, exact: true };
    const deadline = performance.now() + this.perfectMs;
    const exact = this.exactMove(p, deadline);
    if (exact !== null) return { column: exact, exact: true };
    // Out of time (a very slow device): play the best move we can find quickly.
    return { column: this.heuristic(p, performance.now() + this.hardMs), exact: false };
  }

  private heuristic(p: Position, deadline: number): number {
    const { column } = this.search.search(p, { maxDepth: CELLS, deadline });
    return column >= 0 ? column : (legal(p)[0] ?? 3);
  }

  /**
   * The best move by exact play, or null if it can't be found by the deadline.
   * Wins if it can, otherwise draws if it can, otherwise puts the loss as far
   * away as it can, so only flawless play beats it. Early in the game, when
   * exact scores are expensive, any win will do and the defence looks a dozen
   * moves ahead; later, it wins as soon as it can and loses as late as it can.
   */
  private exactMove(p: Position, deadline: number): number | null {
    const win = winNow(p);
    if (win !== null) return win;
    const options = candidates(p);
    const first = options[0];
    if (first === undefined) return legal(p)[0] ?? null; // every move loses at once
    if (options.length === 1) return first;
    try {
      if (p.moves >= STRONG_FROM) {
        let best = first;
        let bestScore = -Infinity;
        for (const col of options) {
          const child = p.clone();
          child.playColumn(col);
          const score = -this.solver.solve(child, false, deadline);
          if (score > bestScore) {
            bestScore = score;
            best = col;
          }
        }
        return best;
      }
      // One quick test per move for a win before any test for a draw: each is a
      // single null-window search, cheaper than solving every move in turn.
      const children = options.map((col) => {
        const child = p.clone();
        child.playColumn(col);
        return { col, child };
      });
      for (const { col, child } of children) {
        if (this.solver.loses(child, deadline)) return col;
      }
      for (const { col, child } of children) {
        if (this.solver.cannotWin(child, deadline)) return col;
      }
      return this.defend(p, options, deadline);
    } catch (error) {
      if (error instanceof SearchTimeout) return null;
      throw error;
    }
  }

  /** In a lost position: the move after which the opponent needs longest to force a win. */
  private defend(p: Position, options: readonly number[], deadline: number): number {
    let best = options[0] ?? 3;
    let longest = -1;
    for (const col of options) {
      const child = p.clone();
      child.playColumn(col);
      const moves = this.solver.movesToWin(child, DEFENCE_HORIZON, deadline);
      if (moves > longest) {
        longest = moves;
        best = col;
      }
      if (moves > DEFENCE_HORIZON) break;
    }
    return best;
  }
}
