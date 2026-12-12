import {
  CELLS,
  COLUMN_ORDER,
  MAX_SCORE,
  MIN_SCORE,
  Position,
  WIDTH,
  columnHi,
  columnLo,
  out,
} from './position';

/**
 * An exact Connect Four solver, after Pascal Pons's ("Solving Connect 4: how to
 * build a perfect AI", http://blog.gamesolver.org).
 *
 * Negamax with alpha-beta pruning, searched with null windows and a binary
 * search on the score; centre columns first, then moves that make the most new
 * threats; never a move that gives the opponent an immediate win; and a table
 * that remembers a bound on the score of every position it has seen.
 *
 * A score is from the point of view of the player to move. Positive: they win,
 * and the bigger, the sooner (the number of their own stones left unplayed when
 * they connect four). Negative: they lose. Zero: a draw with best play.
 */

/** Thrown when a search runs past its deadline. The position is restored first. */
export class SearchTimeout extends Error {
  constructor() {
    super('The search ran out of time.');
    this.name = 'SearchTimeout';
  }
}

function isPrime(n: number): boolean {
  if (n < 2) return false;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return true;
}

export function nextPrime(n: number): number {
  while (!isPrime(n)) n++;
  return n;
}

const UPPER = 1 - MIN_SCORE;
const LOWER = MAX_SCORE - 2 * MIN_SCORE + 2;

/**
 * Remembers a bound on each position's score, keyed by `Position.key()`.
 *
 * The slot is the key modulo a prime, and the slot stores the key's low 32 bits.
 * Keys are below 2^50 and the prime is above 2^18, so by the Chinese remainder
 * theorem a matching slot and stored part mean a matching key.
 */
export class TranspositionTable {
  readonly size: number;
  private readonly keys: Uint32Array;
  private readonly values: Uint8Array;

  constructor(sizeAtLeast = 1 << 23) {
    this.size = nextPrime(Math.max(sizeAtLeast, (1 << 18) + 1));
    this.keys = new Uint32Array(this.size);
    this.values = new Uint8Array(this.size);
  }

  put(position: Position, value: number): void {
    const slot = position.key() % this.size;
    this.keys[slot] = position.key32();
    this.values[slot] = value;
  }

  /** The stored value, or 0 if this position isn't remembered. */
  get(position: Position): number {
    const slot = position.key() % this.size;
    return this.keys[slot] === position.key32() ? (this.values[slot] ?? 0) : 0;
  }

  clear(): void {
    this.keys.fill(0);
    this.values.fill(0);
  }
}

/** The score of a position whose player to move can win straight away. */
export function immediateWinScore(position: Position): number {
  return (CELLS + 1 - position.moves) >> 1;
}

export interface SolverOptions {
  /** Slots in the table of remembered positions. 2^23 uses about 42 MB. */
  readonly tableSize?: number;
  /** Known scores, consulted before searching (an opening book). */
  readonly book?: (position: Position) => number | null;
}

export class Solver {
  /** Positions searched since the solver was made. */
  nodes = 0;
  readonly table: TranspositionTable;
  private readonly book: ((position: Position) => number | null) | undefined;
  private position = new Position();
  private deadline = Infinity;
  // Moves and their ordering scores, one row per depth (the number of moves played).
  private readonly sortLo = new Int32Array((CELLS + 1) * WIDTH);
  private readonly sortHi = new Int32Array((CELLS + 1) * WIDTH);
  private readonly sortScore = new Int32Array((CELLS + 1) * WIDTH);

  constructor(options: SolverOptions = {}) {
    this.table = new TranspositionTable(options.tableSize);
    this.book = options.book;
  }

  /**
   * The exact score of `position` (weak: just its sign, -1, 0 or 1). Throws
   * `SearchTimeout` after `deadline` (a `performance.now()` time).
   */
  solve(position: Position, weak = false, deadline = Infinity): number {
    if (position.canWinNext()) return weak ? 1 : immediateWinScore(position);
    let min = -((CELLS - position.moves) >> 1);
    let max = (CELLS + 1 - position.moves) >> 1;
    if (weak) {
      min = -1;
      max = 1;
    }
    this.position = position.clone();
    this.deadline = deadline;
    while (min < max) {
      let med = min + ((max - min) >> 1);
      if (med <= 0 && Math.trunc(min / 2) < med) med = Math.trunc(min / 2);
      else if (med >= 0 && Math.trunc(max / 2) > med) med = Math.trunc(max / 2);
      const score = this.search(med, med + 1);
      if (score <= med) max = score;
      else min = score;
    }
    return weak ? Math.sign(min) : min;
  }

  /** Whether the player to move loses with best play (one null-window search). */
  loses(position: Position, deadline = Infinity): boolean {
    if (position.canWinNext()) return false;
    this.position = position.clone();
    this.deadline = deadline;
    return this.search(-1, 0) <= -1;
  }

  /** Whether the player to move can't win with best play (one null-window search). */
  cannotWin(position: Position, deadline = Infinity): boolean {
    if (position.canWinNext()) return false;
    this.position = position.clone();
    this.deadline = deadline;
    return this.search(0, 1) <= 0;
  }

  /**
   * How many moves the player to move needs to force a win: 1 if they can win
   * now, or `cap + 1` if it takes more than `cap`. Tests the fastest wins first
   * with null windows; far-off wins are pruned early, so small caps are cheap.
   */
  movesToWin(position: Position, cap: number, deadline = Infinity): number {
    if (position.canWinNext()) return 1;
    const fastest = immediateWinScore(position);
    this.position = position.clone();
    this.deadline = deadline;
    for (let k = 2; k <= cap; k++) {
      const score = fastest - (k - 1);
      if (score <= 0) break;
      if (this.search(score - 1, score) >= score) return k;
    }
    return cap + 1;
  }

  /**
   * The score of playing each column (null when it's full), from the point of
   * view of the player to move in `position`.
   */
  analyze(position: Position, weak = false, deadline = Infinity): (number | null)[] {
    const scores: (number | null)[] = [];
    for (let col = 0; col < WIDTH; col++) {
      if (!position.canPlay(col)) scores.push(null);
      else if (position.isWinningMove(col)) scores.push(weak ? 1 : immediateWinScore(position));
      else {
        const child = position.clone();
        child.playColumn(col);
        scores.push(-this.solve(child, weak, deadline));
      }
    }
    return scores;
  }

  /** Runs one null-window search, putting the position back if it times out. */
  private search(alpha: number, beta: number): number {
    const p = this.position;
    const saved = [p.curLo, p.curHi, p.maskLo, p.maskHi, p.moves] as const;
    try {
      return this.negamax(alpha, beta);
    } catch (error) {
      [p.curLo, p.curHi, p.maskLo, p.maskHi, p.moves] = saved;
      throw error;
    }
  }

  private negamax(alpha: number, beta: number): number {
    const p = this.position;
    this.nodes++;
    if ((this.nodes & 0xfff) === 0 && performance.now() > this.deadline) {
      throw new SearchTimeout();
    }

    p.nonLosingMoves();
    const nextLo = out.lo;
    const nextHi = out.hi;
    if ((nextLo | nextHi) === 0) return -((CELLS - p.moves) >> 1);
    if (p.moves >= CELLS - 2) return 0;

    let min = -((CELLS - 2 - p.moves) >> 1);
    if (alpha < min) {
      alpha = min;
      if (alpha >= beta) return alpha;
    }
    let max = (CELLS - 1 - p.moves) >> 1;
    if (beta > max) {
      beta = max;
      if (alpha >= beta) return beta;
    }

    const stored = this.table.get(p);
    if (stored > MAX_SCORE - MIN_SCORE + 1) {
      min = stored + 2 * MIN_SCORE - MAX_SCORE - 2;
      if (alpha < min) {
        alpha = min;
        if (alpha >= beta) return alpha;
      }
    } else if (stored !== 0) {
      max = stored + MIN_SCORE - 1;
      if (beta > max) {
        beta = max;
        if (alpha >= beta) return beta;
      }
    }

    if (this.book) {
      const known = this.book(p);
      if (known !== null) return known;
    }

    // Sort the moves: most new threats first, centre first among equals.
    const row = p.moves * WIDTH;
    let count = 0;
    for (let i = WIDTH - 1; i >= 0; i--) {
      const col = COLUMN_ORDER[i] ?? 0;
      const lo = nextLo & columnLo(col);
      const hi = nextHi & columnHi(col);
      if ((lo | hi) === 0) continue;
      const score = p.moveScore(lo, hi);
      let at = count++;
      while (at > 0 && (this.sortScore[row + at - 1] ?? 0) > score) {
        this.sortLo[row + at] = this.sortLo[row + at - 1] ?? 0;
        this.sortHi[row + at] = this.sortHi[row + at - 1] ?? 0;
        this.sortScore[row + at] = this.sortScore[row + at - 1] ?? 0;
        at--;
      }
      this.sortLo[row + at] = lo;
      this.sortHi[row + at] = hi;
      this.sortScore[row + at] = score;
    }

    for (let i = count - 1; i >= 0; i--) {
      const lo = this.sortLo[row + i] ?? 0;
      const hi = this.sortHi[row + i] ?? 0;
      p.play(lo, hi);
      const score = -this.negamax(-beta, -alpha);
      p.undo(lo, hi);
      if (score >= beta) {
        this.table.put(p, score + LOWER);
        return score;
      }
      if (score > alpha) alpha = score;
    }

    this.table.put(p, alpha + UPPER);
    return alpha;
  }
}
