import { COLUMNS, ROWS } from '../engine/constants';

/**
 * A Connect Four position as bitboards, for fast search.
 *
 * The layout follows Pascal Pons's solver: each column takes 7 bits, its 6 rows
 * from the bottom up plus an always-empty bit on top, so row r of column c is
 * bit 7c + r. That's 49 bits, more than JavaScript's 32-bit integer operations
 * handle, so every bitboard here is a pair: `lo` holds bits 0–31 and `hi` bits
 * 32–48. Results that are bitboards are written to `out` to avoid allocating in
 * the search's inner loop.
 *
 * `current` is the stones of the player to move, `mask` all stones. Playing a
 * move swaps `current` to the other player, so the search never needs to know
 * which colour is which.
 */

export const WIDTH = COLUMNS;
export const HEIGHT = ROWS;
const H1 = HEIGHT + 1;
export const CELLS = WIDTH * HEIGHT;

/** Scores are from the point of view of the player to move. See `Solver`. */
export const MIN_SCORE = -(CELLS / 2) + 3;
export const MAX_SCORE = (CELLS + 1) / 2 - 3;

/** A bitboard result: written by the functions below, read straight after. */
export const out = { lo: 0, hi: 0 };

function bitLo(index: number): number {
  return index < 32 ? 1 << index : 0;
}

function bitHi(index: number): number {
  return index >= 32 ? 1 << (index - 32) : 0;
}

const COLUMN_LO = new Int32Array(WIDTH);
const COLUMN_HI = new Int32Array(WIDTH);
const TOP_LO = new Int32Array(WIDTH);
const TOP_HI = new Int32Array(WIDTH);
let bottomLo = 0;
let bottomHi = 0;
for (let col = 0; col < WIDTH; col++) {
  for (let row = 0; row < HEIGHT; row++) {
    COLUMN_LO[col] = (COLUMN_LO[col] ?? 0) | bitLo(col * H1 + row);
    COLUMN_HI[col] = (COLUMN_HI[col] ?? 0) | bitHi(col * H1 + row);
  }
  TOP_LO[col] = bitLo(col * H1 + HEIGHT - 1);
  TOP_HI[col] = bitHi(col * H1 + HEIGHT - 1);
  bottomLo |= bitLo(col * H1);
  bottomHi |= bitHi(col * H1);
}
const BOTTOM_LO = bottomLo;
const BOTTOM_HI = bottomHi;
const BOARD_LO = COLUMN_LO.reduce((a, b) => a | b, 0);
const BOARD_HI = COLUMN_HI.reduce((a, b) => a | b, 0);

/** Centre columns first: they take part in the most lines. */
export const COLUMN_ORDER: readonly number[] = [3, 2, 4, 1, 5, 0, 6];

export function columnLo(col: number): number {
  return COLUMN_LO[col] ?? 0;
}

export function columnHi(col: number): number {
  return COLUMN_HI[col] ?? 0;
}

export function popcount32(x: number): number {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

let rLo = 0;
let rHi = 0;

/** Adds the empty-or-not cells that complete a line of four along a direction. */
function addLines(pLo: number, pHi: number, s: number): void {
  const s2 = s * 2;
  const s3 = s * 3;
  const aL = pLo << s;
  const aH = (pHi << s) | (pLo >>> (32 - s));
  const bL = pLo << s2;
  const bH = (pHi << s2) | (pLo >>> (32 - s2));
  const cL = pLo << s3;
  const cH = (pHi << s3) | (pLo >>> (32 - s3));
  const dL = (pLo >>> s) | (pHi << (32 - s));
  const dH = pHi >>> s;
  const eL = (pLo >>> s2) | (pHi << (32 - s2));
  const eH = pHi >>> s2;
  const fL = (pLo >>> s3) | (pHi << (32 - s3));
  const fH = pHi >>> s3;
  let qL = aL & bL;
  let qH = aH & bH;
  rLo |= qL & (cL | dL);
  rHi |= qH & (cH | dH);
  qL = dL & eL;
  qH = dH & eH;
  rLo |= qL & (aL | fL);
  rHi |= qH & (aH | fH);
}

/**
 * The empty cells where `p` would complete four in a row, ignoring whether they
 * can be played yet. Written to `out`.
 */
export function winningCells(pLo: number, pHi: number, mLo: number, mHi: number): void {
  // Vertical: only upwards, above three of your own.
  rLo = (pLo << 1) & (pLo << 2) & (pLo << 3);
  rHi = ((pHi << 1) | (pLo >>> 31)) & ((pHi << 2) | (pLo >>> 30)) & ((pHi << 3) | (pLo >>> 29));
  addLines(pLo, pHi, H1); // horizontal
  addLines(pLo, pHi, H1 - 1); // diagonal, going down to the right
  addLines(pLo, pHi, H1 + 1); // diagonal, going up to the right
  out.lo = rLo & BOARD_LO & ~mLo;
  out.hi = rHi & BOARD_HI & ~mHi;
}

export class Position {
  curLo = 0;
  curHi = 0;
  maskLo = 0;
  maskHi = 0;
  moves = 0;

  /** From columns as played, 0-based. Stops early if a move is illegal. */
  static fromMoves(moves: readonly number[]): Position {
    const position = new Position();
    for (const col of moves) {
      if (!position.canPlay(col)) throw new Error(`Column ${String(col + 1)} is full.`);
      position.playColumn(col);
    }
    return position;
  }

  clone(): Position {
    const copy = new Position();
    copy.curLo = this.curLo;
    copy.curHi = this.curHi;
    copy.maskLo = this.maskLo;
    copy.maskHi = this.maskHi;
    copy.moves = this.moves;
    return copy;
  }

  canPlay(col: number): boolean {
    return ((this.maskLo & (TOP_LO[col] ?? 0)) | (this.maskHi & (TOP_HI[col] ?? 0))) === 0;
  }

  /** Plays the move whose single bit is (lo, hi). */
  play(lo: number, hi: number): void {
    this.curLo ^= this.maskLo;
    this.curHi ^= this.maskHi;
    this.maskLo |= lo;
    this.maskHi |= hi;
    this.moves++;
  }

  /** Takes back the move (lo, hi), which must be the last one played. */
  undo(lo: number, hi: number): void {
    this.maskLo ^= lo;
    this.maskHi ^= hi;
    this.curLo ^= this.maskLo;
    this.curHi ^= this.maskHi;
    this.moves--;
  }

  playColumn(col: number): void {
    this.possible();
    this.play(out.lo & (COLUMN_LO[col] ?? 0), out.hi & (COLUMN_HI[col] ?? 0));
  }

  /** The playable cell at the top of every column that isn't full. */
  possible(): void {
    const sum = (this.maskLo >>> 0) + BOTTOM_LO;
    const carry = sum > 0xffffffff ? 1 : 0;
    out.lo = (sum | 0) & BOARD_LO;
    out.hi = (this.maskHi + BOTTOM_HI + carry) & BOARD_HI;
  }

  /** Whether the player to move would win by playing `col`. */
  isWinningMove(col: number): boolean {
    this.possible();
    const pLo = out.lo & (COLUMN_LO[col] ?? 0);
    const pHi = out.hi & (COLUMN_HI[col] ?? 0);
    winningCells(this.curLo, this.curHi, this.maskLo, this.maskHi);
    return ((out.lo & pLo) | (out.hi & pHi)) !== 0;
  }

  canWinNext(): boolean {
    this.possible();
    const pLo = out.lo;
    const pHi = out.hi;
    winningCells(this.curLo, this.curHi, this.maskLo, this.maskHi);
    return ((out.lo & pLo) | (out.hi & pHi)) !== 0;
  }

  /**
   * Moves that don't hand the opponent an immediate win: the forced block if
   * there is one, and never the cell just below one of the opponent's winning
   * cells. Empty when every move loses. Written to `out`. Assumes the player to
   * move can't win straight away.
   */
  nonLosingMoves(): void {
    this.possible();
    let pLo = out.lo;
    let pHi = out.hi;
    winningCells(this.curLo ^ this.maskLo, this.curHi ^ this.maskHi, this.maskLo, this.maskHi);
    const wLo = out.lo;
    const wHi = out.hi;
    const forcedLo = pLo & wLo;
    const forcedHi = pHi & wHi;
    if ((forcedLo | forcedHi) !== 0) {
      if (popcount32(forcedLo) + popcount32(forcedHi) > 1) {
        out.lo = 0;
        out.hi = 0;
        return;
      }
      pLo = forcedLo;
      pHi = forcedHi;
    }
    // Not below an opponent's winning cell: shift their cells down one row.
    out.lo = pLo & ~((wLo >>> 1) | (wHi << 31));
    out.hi = pHi & ~(wHi >>> 1);
  }

  /** How many winning cells the player to move would have after playing (lo, hi). */
  moveScore(lo: number, hi: number): number {
    winningCells(this.curLo | lo, this.curHi | hi, this.maskLo, this.maskHi);
    return popcount32(out.lo) + popcount32(out.hi);
  }

  /** Unique for every position: `current + mask`, as a number below 2^50. */
  key(): number {
    return (this.curHi + this.maskHi) * 4294967296 + (this.curLo >>> 0) + (this.maskLo >>> 0);
  }

  /** The low 32 bits of `key()`. */
  key32(): number {
    return (this.curLo + this.maskLo) >>> 0;
  }
}
