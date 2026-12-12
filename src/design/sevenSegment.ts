import { points, s } from './svg';

/**
 * The control panel's single-digit display, like the one in Figure 1. It reads
 * like an LCD: dark segments on a pale face, with unlit segments faintly visible.
 *
 *    aaa
 *   f   b
 *    ggg
 *   e   c
 *    ddd
 */

export type Segment = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g';

const ALL: readonly Segment[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

const GLYPHS: Readonly<Record<string, string>> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abdeg',
  '3': 'abcdg',
  '4': 'bcfg',
  '5': 'acdfg',
  '6': 'acdefg',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  '-': 'g',
  ' ': '',
  A: 'abcefg',
  b: 'cdefg',
  C: 'adef',
  d: 'bcdeg',
  E: 'adefg',
  F: 'aefg',
  H: 'bcefg',
  L: 'def',
  P: 'abefg',
  U: 'bcdef',
  n: 'ceg',
  o: 'cdeg',
  r: 'eg',
};

/** The segments lit for `char`. Throws for characters a seven-segment display can't show. */
export function segmentsFor(char: string): ReadonlySet<Segment> {
  const glyph = GLYPHS[char];
  if (glyph === undefined) throw new RangeError(`A seven-segment display can't show "${char}".`);
  return new Set(Array.from(glyph, (letter) => letter as Segment));
}

export function canDisplay(char: string): boolean {
  return char in GLYPHS;
}

/** The outer ring, in order, for the "thinking" chase. */
export const CHASE_ORDER: readonly Segment[] = ['a', 'b', 'c', 'd', 'e', 'f'];

const WIDTH = 56;
const HEIGHT = 100;
const T = 11;
const GAP = 1.5;

function horizontal(y: number): { x: number; y: number }[] {
  const x1 = T / 2 + GAP;
  const x2 = WIDTH - T / 2 - GAP;
  const h = T / 2;
  return [
    { x: x1, y },
    { x: x1 + h, y: y - h },
    { x: x2 - h, y: y - h },
    { x: x2, y },
    { x: x2 - h, y: y + h },
    { x: x1 + h, y: y + h },
  ];
}

function vertical(x: number, top: number, bottom: number): { x: number; y: number }[] {
  const y1 = top + GAP;
  const y2 = bottom - GAP;
  const h = T / 2;
  return [
    { x, y: y1 },
    { x: x + h, y: y1 + h },
    { x: x + h, y: y2 - h },
    { x, y: y2 },
    { x: x - h, y: y2 - h },
    { x: x - h, y: y1 + h },
  ];
}

const SHAPES: Readonly<Record<Segment, { x: number; y: number }[]>> = {
  a: horizontal(T / 2),
  g: horizontal(HEIGHT / 2),
  d: horizontal(HEIGHT - T / 2),
  f: vertical(T / 2, T / 2, HEIGHT / 2),
  e: vertical(T / 2, HEIGHT / 2, HEIGHT - T / 2),
  b: vertical(WIDTH - T / 2, T / 2, HEIGHT / 2),
  c: vertical(WIDTH - T / 2, HEIGHT / 2, HEIGHT - T / 2),
};

export interface SevenSegmentOptions {
  /** Chase around the outer segments, for "the computer is thinking". */
  readonly chasing?: boolean;
  readonly label?: string;
}

/** Draws one digit. Style comes from CSS: `.seg` is unlit, `.seg.is-on` is lit. */
export function sevenSegment(char: string, options: SevenSegmentOptions = {}): SVGSVGElement {
  const lit = options.chasing ? new Set<Segment>() : segmentsFor(char);
  const pad = 4;
  const svg = s('svg', {
    class: `seven-segment${options.chasing ? ' is-chasing' : ''}`,
    viewBox: `${-pad} ${-pad} ${WIDTH + 2 * pad} ${HEIGHT + 2 * pad}`,
    role: options.label ? 'img' : undefined,
    'aria-label': options.label,
    'aria-hidden': options.label ? undefined : 'true',
  });
  // Italic, as on most real displays.
  const group = s('g', { transform: `skewX(-6) translate(${HEIGHT * 0.06} 0)` });
  for (const segment of ALL) {
    const chaseIndex = CHASE_ORDER.indexOf(segment);
    group.append(
      s('polygon', {
        class: `seg seg--${segment}${lit.has(segment) ? ' is-on' : ''}`,
        points: points(SHAPES[segment]),
        style:
          options.chasing && chaseIndex >= 0 ? `animation-delay: ${chaseIndex * 110}ms` : undefined,
      }),
    );
  }
  svg.append(group);
  return svg;
}
