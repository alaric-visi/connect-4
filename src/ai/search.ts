import {
  CELLS,
  COLUMN_ORDER,
  HEIGHT,
  Position,
  WIDTH,
  columnHi,
  columnLo,
  out,
  popcount32,
  winningCells,
} from './position';
import { SearchTimeout, nextPrime } from './solver';

/**
 * A depth-limited search for the levels below Perfect: negamax with alpha-beta
 * pruning, a table of remembered positions, and iterative deepening until a
 * deadline. Leaves are scored by a heuristic built on threats: empty cells that
 * would complete four in a row.
 *
 * Scores are from the point of view of the player to move. A win scores
 * `WIN_SCORE` minus the moves played by then, so sooner wins score higher.
 */

export const WIN_SCORE = 10_000;
/** Scores beyond this are wins or losses, not heuristic guesses. */
export const DECIDED = WIN_SCORE - CELLS - 1;

function rowsMask(rows: readonly number[]): { lo: number; hi: number } {
  let lo = 0;
  let hi = 0;
  for (let col = 0; col < WIDTH; col++) {
    for (const row of rows) {
      const bit = col * (HEIGHT + 1) + row;
      if (bit < 32) lo |= 1 << bit;
      else hi |= 1 << (bit - 32);
    }
  }
  return { lo, hi };
}

// The first player's threats are strongest on odd rows (counting the bottom row
// as 1), the second player's on even rows: when the rest of the board fills up,
// those are the cells each of them gets to play.
const ODD_ROWS = rowsMask([0, 2, 4]);
const EVEN_ROWS = rowsMask([1, 3, 5]);
const CENTRE_LO = columnLo(3);
const CENTRE_HI = columnHi(3);

/** Heuristic score of a quiet position for the player to move. */
export function evaluate(p: Position): number {
  const meLo = p.curLo;
  const meHi = p.curHi;
  const themLo = p.curLo ^ p.maskLo;
  const themHi = p.curHi ^ p.maskHi;
  const firstToMove = p.moves % 2 === 0;
  const mine = firstToMove ? ODD_ROWS : EVEN_ROWS;
  const theirs = firstToMove ? EVEN_ROWS : ODD_ROWS;

  winningCells(meLo, meHi, p.maskLo, p.maskHi);
  const myLo = out.lo;
  const myHi = out.hi;
  winningCells(themLo, themHi, p.maskLo, p.maskHi);
  const theirLo = out.lo;
  const theirHi = out.hi;

  const myThreats = popcount32(myLo) + popcount32(myHi);
  const myGood = popcount32(myLo & mine.lo) + popcount32(myHi & mine.hi);
  const theirThreats = popcount32(theirLo) + popcount32(theirHi);
  const theirGood = popcount32(theirLo & theirs.lo) + popcount32(theirHi & theirs.hi);
  const centre =
    popcount32(meLo & CENTRE_LO) +
    popcount32(meHi & CENTRE_HI) -
    popcount32(themLo & CENTRE_LO) -
    popcount32(themHi & CENTRE_HI);

  return 4 * (myThreats - theirThreats) + 6 * (myGood - theirGood) + 3 * centre;
}

const EXACT = 1;
const LOWER = 2;
const UPPER = 3;

export interface RootScore {
  readonly column: number;
  readonly score: number;
}

export interface SearchOutcome {
  /** The best column found, or -1 if the board is full. */
  readonly column: number;
  readonly score: number;
  /** The deepest search that finished. */
  readonly depth: number;
  /**
   * Root moves with their scores from that search. With `fullWidth` every score
   * is exact; otherwise only the best one is, and the rest are upper bounds.
   */
  readonly scores: readonly RootScore[];
}

export interface SearchOptions {
  readonly maxDepth: number;
  /** A `performance.now()` time to stop by; the last finished depth is used. */
  readonly deadline?: number;
  /** Score every root move exactly (slower), for picking deliberate mistakes. */
  readonly fullWidth?: boolean;
}

export class HeuristicSearch {
  nodes = 0;
  private readonly size: number;
  private readonly keys: Uint32Array;
  private readonly depths: Int8Array;
  private readonly flags: Uint8Array;
  private readonly values: Int16Array;
  private readonly bestMoves: Int8Array;
  private position = new Position();
  private deadline = Infinity;
  private readonly orderCols = new Int8Array((CELLS + 1) * WIDTH);
  private readonly orderScores = new Int32Array((CELLS + 1) * WIDTH);

  constructor(tableSize = 1 << 20) {
    this.size = nextPrime(Math.max(tableSize, (1 << 18) + 1));
    this.keys = new Uint32Array(this.size);
    this.depths = new Int8Array(this.size);
    this.flags = new Uint8Array(this.size);
    this.values = new Int16Array(this.size);
    this.bestMoves = new Int8Array(this.size).fill(-1);
  }

  search(position: Position, options: SearchOptions): SearchOutcome {
    const { maxDepth, deadline = Infinity, fullWidth = false } = options;
    this.deadline = deadline;
    let result: SearchOutcome | null = null;
    const limit = Math.min(maxDepth, CELLS - position.moves);
    for (let depth = 1; depth <= limit; depth++) {
      this.position = position.clone();
      try {
        result = this.root(depth, fullWidth);
      } catch (error) {
        if (error instanceof SearchTimeout && result) break;
        throw error;
      }
      if (Math.abs(result.score) > DECIDED) break;
    }
    return result ?? { column: -1, score: 0, depth: 0, scores: [] };
  }

  private root(depth: number, fullWidth: boolean): SearchOutcome {
    const p = this.position;
    for (const col of COLUMN_ORDER) {
      if (p.canPlay(col) && p.isWinningMove(col)) {
        const score = WIN_SCORE - p.moves - 1;
        return { column: col, score, depth, scores: [{ column: col, score }] };
      }
    }
    // At the root every legal move is scored, even ones that lose at once, so a
    // deliberate mistake can be chosen from them.
    const count = this.orderMoves(true);
    const row = p.moves * WIDTH;
    const scores: RootScore[] = [];
    let alpha = -Infinity;
    let best = -1;
    for (let i = 0; i < count; i++) {
      const col = this.orderCols[row + i] ?? 0;
      p.possible();
      const lo = out.lo & columnLo(col);
      const hi = out.hi & columnHi(col);
      p.play(lo, hi);
      const score = -this.negamax(depth - 1, -Infinity, fullWidth ? Infinity : -alpha);
      p.undo(lo, hi);
      scores.push({ column: col, score });
      if (score > alpha) {
        alpha = score;
        best = col;
      }
    }
    if (best >= 0) this.store(depth, alpha, EXACT, best);
    return { column: best, score: alpha, depth, scores };
  }

  /**
   * Fills this depth's row of `orderCols` with moves, best guess first: the
   * remembered best move, then the moves making the most threats, centre first
   * among equals. Without `all`, only moves that don't lose at once.
   */
  private orderMoves(all: boolean): number {
    const p = this.position;
    const row = p.moves * WIDTH;
    p.possible();
    let nextLo = out.lo;
    let nextHi = out.hi;
    if (!all) {
      p.nonLosingMoves();
      nextLo = out.lo;
      nextHi = out.hi;
    }
    const remembered = this.rememberedMove();
    let count = 0;
    for (const col of COLUMN_ORDER) {
      const lo = nextLo & columnLo(col);
      const hi = nextHi & columnHi(col);
      if ((lo | hi) === 0) continue;
      const score = col === remembered ? 1000 : p.moveScore(lo, hi);
      let at = count++;
      while (at > 0 && (this.orderScores[row + at - 1] ?? 0) < score) {
        this.orderCols[row + at] = this.orderCols[row + at - 1] ?? 0;
        this.orderScores[row + at] = this.orderScores[row + at - 1] ?? 0;
        at--;
      }
      this.orderCols[row + at] = col;
      this.orderScores[row + at] = score;
    }
    return count;
  }

  private rememberedMove(): number {
    const p = this.position;
    const slot = p.key() % this.size;
    return this.keys[slot] === p.key32() ? (this.bestMoves[slot] ?? -1) : -1;
  }

  private store(depth: number, score: number, flag: number, move: number): void {
    const p = this.position;
    const slot = p.key() % this.size;
    this.keys[slot] = p.key32();
    this.depths[slot] = depth;
    this.flags[slot] = flag;
    this.values[slot] = score;
    this.bestMoves[slot] = move;
  }

  private negamax(depth: number, alpha: number, beta: number): number {
    const p = this.position;
    this.nodes++;
    if ((this.nodes & 0x3ff) === 0 && performance.now() > this.deadline) {
      throw new SearchTimeout();
    }

    if (p.canWinNext()) return WIN_SCORE - p.moves - 1;
    p.nonLosingMoves();
    if ((out.lo | out.hi) === 0) return -(WIN_SCORE - p.moves - 2);
    if (p.moves >= CELLS - 2) return 0;
    if (depth <= 0) return evaluate(p);

    const slot = p.key() % this.size;
    if (this.keys[slot] === p.key32() && (this.depths[slot] ?? 0) >= depth) {
      const value = this.values[slot] ?? 0;
      const flag = this.flags[slot];
      if (flag === EXACT) return value;
      if (flag === LOWER && value >= beta) return value;
      if (flag === UPPER && value <= alpha) return value;
    }

    const count = this.orderMoves(false);
    const row = p.moves * WIDTH;
    const original = alpha;
    let best = -Infinity;
    let bestCol = -1;
    for (let i = 0; i < count; i++) {
      const col = this.orderCols[row + i] ?? 0;
      p.possible();
      const lo = out.lo & columnLo(col);
      const hi = out.hi & columnHi(col);
      p.play(lo, hi);
      const score = -this.negamax(depth - 1, -beta, -alpha);
      p.undo(lo, hi);
      if (score > best) {
        best = score;
        bestCol = col;
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }

    const flag = best <= original ? UPPER : best >= beta ? LOWER : EXACT;
    this.store(depth, best, flag, bestCol);
    return best;
  }
}
