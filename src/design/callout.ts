import { corners, edgePoint } from './geometry';
import type { OrientedRect, Point } from './geometry';
import { n, points, s } from './svg';
import { colour, line } from './tokens';

/**
 * A label in the style of Figure 1: a thin box around a part, a straight arrow
 * with a solid head pointing at the box, and the part's name in Title Case.
 *
 * - `signal` tone: yellow box and arrow, white text. For the wall and the board.
 * - `ink` tone: black box, arrow and text. For the table, where yellow can't be
 *   seen, as with the control panel in the photo.
 *
 * Coordinates are in the annotation layer's pixels.
 */

export type Tone = 'signal' | 'ink';

export interface CalloutSpec {
  /** Omit for a box on its own. */
  readonly title?: string;
  readonly detail?: string;
  /** Where the title's baseline starts, centres or ends, depending on `align`. */
  readonly label?: Point;
  readonly align?: 'start' | 'middle' | 'end';
  /** The arrow's tail. Omit for no arrow. */
  readonly from?: Point;
  /** Drawn around the part. Already padded. */
  readonly box?: OrientedRect;
  /** The arrow's tip. Defaults to where the arrow from `from` meets the box's edge. */
  readonly to?: Point;
  readonly tone: Tone;
  readonly size?: { readonly title: number; readonly detail: number };
}

const TONES = {
  signal: { mark: colour.signal, title: colour.onWall, detail: colour.onWallMuted },
  ink: { mark: colour.ink, title: colour.ink, detail: colour.inkMuted },
} as const;

/** The arrow's line and head, with the head's tip exactly at `to`. */
export function arrowGeometry(
  from: Point,
  to: Point,
  length: number = line.arrowLength,
  width: number = line.arrowWidth,
): { shaftEnd: Point; head: Point[] } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy) || 1;
  const ux = dx / distance;
  const uy = dy / distance;
  const headLength = Math.min(length, distance);
  const base = { x: to.x - ux * headLength, y: to.y - uy * headLength };
  return {
    // Stop the shaft inside the head so the joint is clean.
    shaftEnd: { x: base.x + ux * 1, y: base.y + uy * 1 },
    head: [
      to,
      { x: base.x - uy * (width / 2), y: base.y + ux * (width / 2) },
      { x: base.x + uy * (width / 2), y: base.y - ux * (width / 2) },
    ],
  };
}

export function drawCallout(spec: CalloutSpec): SVGGElement {
  const tone = TONES[spec.tone];
  const size = spec.size ?? { title: 20, detail: 14 };
  const group = s('g', { class: `callout callout--${spec.tone}` });

  if (spec.box) {
    group.append(
      s('polygon', {
        class: 'callout__box',
        points: points(corners(spec.box)),
        fill: 'none',
        stroke: tone.mark,
        'stroke-width': line.stroke,
        'stroke-linejoin': 'miter',
      }),
    );
  }

  const from = spec.from;
  const to = from ? (spec.to ?? (spec.box ? edgePoint(spec.box, from) : null)) : null;
  if (from && to) {
    const arrow = arrowGeometry(from, to);
    group.append(
      s('line', {
        class: 'callout__line',
        x1: n(from.x),
        y1: n(from.y),
        x2: n(arrow.shaftEnd.x),
        y2: n(arrow.shaftEnd.y),
        stroke: tone.mark,
        'stroke-width': line.stroke,
      }),
      s('polygon', { class: 'callout__head', points: points(arrow.head), fill: tone.mark }),
    );
  }

  const { label, title } = spec;
  if (!label || !title) return group;
  const anchor = spec.align ?? 'start';
  group.append(
    s(
      'text',
      {
        class: 'callout__title',
        x: n(label.x),
        y: n(label.y),
        'text-anchor': anchor,
        fill: tone.title,
        'font-size': size.title,
        'font-weight': 350,
      },
      title,
    ),
  );
  if (spec.detail) {
    group.append(
      s(
        'text',
        {
          class: 'callout__detail',
          x: n(label.x),
          y: n(label.y + size.detail * 1.55),
          'text-anchor': anchor,
          fill: tone.detail,
          'font-size': size.detail,
          'font-weight': 400,
        },
        spec.detail,
      ),
    );
  }
  return group;
}

/** A dashed circle: where a disc will land. */
export interface RingSpec {
  readonly ring: { readonly cx: number; readonly cy: number; readonly r: number };
  readonly tone: Tone;
}

export type MarkSpec = CalloutSpec | RingSpec;

function isRing(spec: MarkSpec): spec is RingSpec {
  return 'ring' in spec;
}

export function drawRing(spec: RingSpec): SVGCircleElement {
  return s('circle', {
    class: 'mark mark--landing',
    cx: n(spec.ring.cx),
    cy: n(spec.ring.cy),
    r: n(spec.ring.r),
    fill: 'none',
    stroke: TONES[spec.tone].mark,
    'stroke-width': line.stroke,
    'stroke-dasharray': '6 5',
  });
}

/**
 * An SVG layer over the scene that labels and marks are drawn on. Part labels
 * have their own group so they can fade out after the first move.
 */
export class AnnotationLayer {
  readonly element: SVGSVGElement;
  readonly #parts: SVGGElement;
  readonly #marks: SVGGElement;
  #fadeTimer = 0;

  constructor() {
    this.#parts = s('g', { class: 'annotations__parts' });
    this.#marks = s('g', { class: 'annotations__marks' });
    this.element = s(
      'svg',
      { class: 'annotations', 'aria-hidden': 'true' },
      this.#marks,
      this.#parts,
    );
  }

  /** Matches the layer's units to its layout size in CSS pixels. */
  resize(width: number, height: number): void {
    this.element.setAttribute('viewBox', `0 0 ${n(width)} ${n(height)}`);
  }

  /** Converts a point in client coordinates (from getBoundingClientRect) into layer units. */
  fromClient(point: { x: number; y: number }): Point {
    const matrix = this.element.getScreenCTM();
    // No matrix, or one that squashes everything flat (a container scaled to
    // nothing while it's being fitted): use client units until the next layout.
    if (!matrix || matrix.a * matrix.d - matrix.b * matrix.c === 0) return point;
    const p = new DOMPoint(point.x, point.y).matrixTransform(matrix.inverse());
    return { x: p.x, y: p.y };
  }

  /** Draws everything at once, with part labels shown. */
  render(specs: readonly CalloutSpec[]): void {
    this.renderMarks([]);
    this.renderParts(specs, true);
  }

  renderMarks(specs: readonly MarkSpec[]): void {
    this.#marks.replaceChildren(
      ...specs.map((spec) => (isRing(spec) ? drawRing(spec) : drawCallout(spec))),
    );
  }

  /**
   * Shows part labels, or fades out the ones showing. While fading, the old
   * labels stay where they were rather than following moving parts.
   */
  renderParts(specs: readonly CalloutSpec[], visible: boolean): void {
    if (visible) {
      clearTimeout(this.#fadeTimer);
      this.#parts.classList.remove('is-hidden');
      this.#parts.replaceChildren(...specs.map(drawCallout));
      return;
    }
    if (this.#parts.childElementCount === 0 || this.#parts.classList.contains('is-hidden')) return;
    this.#parts.classList.add('is-hidden');
    this.#fadeTimer = window.setTimeout(() => {
      this.#parts.replaceChildren();
    }, 700);
  }
}
