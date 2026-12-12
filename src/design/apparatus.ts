import { COLUMNS, ROWS, cellIndex } from '../engine';
import type { Cell, Coord, Player } from '../engine';
import { discDefs, useDisc } from './discs';
import {
  BASE,
  BELT,
  BOARD,
  BOARD_MARGIN,
  FLOOR_Y,
  HOLE_R,
  PITCH,
  RAIL,
  VIEWBOX,
  carriageRect,
  columnRect,
  columnX,
  plateRect,
  rowY,
  tubeRect,
} from './geometry';
import { n, s, uniqueId } from './svg';
import { colour } from './tokens';

export interface ApparatusState {
  /** Engine cells: index = row * COLUMNS + col. */
  readonly cells: readonly Cell[];
  /** Column the carriage sits over. Fractional while it travels. */
  readonly carriageColumn: number;
  /** Column outlined as the aim, or null for none. */
  readonly aimColumn: number | null;
  /** Row where a disc dropped in `aimColumn` would land, or null. */
  readonly landingRow: number | null;
  /** The disc showing in the dispenser's window: whose turn it is. Null when the game is over. */
  readonly nextPlayer: Player | null;
  readonly lastMove: Coord | null;
}

export const EMPTY_STATE: ApparatusState = {
  cells: new Array<Cell>(COLUMNS * ROWS).fill(0),
  carriageColumn: (COLUMNS - 1) / 2,
  aimColumn: null,
  landingRow: null,
  nextPlayer: 1,
  lastMove: null,
};

/**
 * The machine from Figure 1, drawn front-on as SVG: a perforated aluminium rail
 * (the linear actuator) with a belt, a carriage carrying the chip dispenser,
 * the board on its base, and the feet that stand on the table.
 *
 * The board is drawn in three layers so discs sit inside it, as on a real
 * board: the dark interior, then the discs, then the front face with its holes
 * cut out. The face hides each disc's edge.
 *
 * Phase 3 replaces this with a 3D scene laid out from the same geometry. This
 * drawing stays as the fallback when WebGL isn't available.
 */
export class Apparatus {
  readonly element: SVGSVGElement;
  readonly #prefix = uniqueId('apparatus');
  readonly #carriage: SVGGElement;
  readonly #window: SVGGElement;
  readonly #discs: SVGGElement;
  readonly #marks: SVGGElement;

  constructor(title = 'Connect Four machine') {
    this.#carriage = s('g', { class: 'apparatus__carriage' });
    this.#window = s('g', { class: 'apparatus__window' });
    this.#discs = s('g', { class: 'apparatus__discs' });
    this.#marks = s('g', { class: 'apparatus__marks' });

    this.element = s(
      'svg',
      {
        class: 'apparatus',
        viewBox: `${VIEWBOX.x} ${VIEWBOX.y} ${VIEWBOX.width} ${VIEWBOX.height}`,
        role: 'img',
        'aria-label': title,
      },
      this.#defs(),
      this.#shadow(),
      this.#frame(),
      this.#rail(),
      this.#carriage,
      s('rect', {
        x: BOARD_MARGIN - 4,
        y: BOARD_MARGIN - 4,
        width: COLUMNS * PITCH + 8,
        height: ROWS * PITCH + 8,
        fill: colour.hole,
      }),
      this.#discs,
      this.#face(),
      this.#base(),
      this.#marks,
    );
    this.render(EMPTY_STATE);
  }

  render(state: ApparatusState): void {
    this.#renderCarriage(state);
    this.#renderDiscs(state);
    this.#renderMarks(state);
  }

  #defs(): SVGDefsElement {
    const p = this.#prefix;
    const defs = discDefs(p);
    const holes = s('g', {});
    for (let col = 0; col < COLUMNS; col++) {
      for (let row = 0; row < ROWS; row++) {
        holes.append(s('circle', { cx: columnX(col), cy: rowY(row), r: HOLE_R, fill: 'black' }));
      }
    }
    // Perforations: a big bore every 60 units with small holes around it, like an
    // extruded aluminium channel.
    const perforation = s(
      'pattern',
      {
        id: `${p}-perforation`,
        width: 60,
        height: RAIL.height,
        patternUnits: 'userSpaceOnUse',
        x: RAIL.x + 2,
        y: RAIL.y,
      },
      s('rect', { width: 60, height: RAIL.height, fill: 'white' }),
      s('circle', { cx: 30, cy: RAIL.height / 2, r: 13, fill: 'black' }),
      s('circle', { cx: 30, cy: 11, r: 3.4, fill: 'black' }),
      s('circle', { cx: 30, cy: RAIL.height - 11, r: 3.4, fill: 'black' }),
      s('circle', { cx: 9, cy: RAIL.height / 2, r: 3.4, fill: 'black' }),
      s('circle', { cx: 51, cy: RAIL.height / 2, r: 3.4, fill: 'black' }),
      s('circle', { cx: 0, cy: 20, r: 2.6, fill: 'black' }),
      s('circle', { cx: 0, cy: RAIL.height - 20, r: 2.6, fill: 'black' }),
      s('circle', { cx: 60, cy: 20, r: 2.6, fill: 'black' }),
      s('circle', { cx: 60, cy: RAIL.height - 20, r: 2.6, fill: 'black' }),
    );
    defs.append(
      perforation,
      s(
        'mask',
        { id: `${p}-rail-mask`, maskUnits: 'userSpaceOnUse', ...VIEWBOX },
        s('rect', { ...RAIL, fill: `url(#${p}-perforation)` }),
      ),
      s(
        'mask',
        { id: `${p}-face-mask`, maskUnits: 'userSpaceOnUse', ...VIEWBOX },
        s('rect', { ...BOARD, fill: 'white' }),
        holes,
      ),
      s(
        'linearGradient',
        { id: `${p}-rail`, x1: 0, y1: 0, x2: 0, y2: 1 },
        s('stop', { offset: '0', 'stop-color': colour.railLight }),
        s('stop', { offset: '0.45', 'stop-color': colour.rail }),
        s('stop', { offset: '1', 'stop-color': colour.railDark }),
      ),
      s(
        'linearGradient',
        { id: `${p}-tube`, x1: 0, y1: 0, x2: 1, y2: 0 },
        s('stop', { offset: '0', 'stop-color': colour.tubeDark }),
        s('stop', { offset: '0.32', 'stop-color': colour.tubeLight }),
        s('stop', { offset: '0.7', 'stop-color': colour.tube }),
        s('stop', { offset: '1', 'stop-color': colour.tubeDark }),
      ),
      s(
        'pattern',
        { id: `${p}-layers`, width: 8, height: 4, patternUnits: 'userSpaceOnUse' },
        s('rect', { width: 8, height: 1.2, fill: 'black', opacity: 0.18 }),
      ),
      s(
        'pattern',
        {
          id: `${p}-teeth`,
          width: 10,
          height: BELT.height,
          patternUnits: 'userSpaceOnUse',
          x: BELT.x,
        },
        s('rect', { x: 2, width: 5, height: BELT.height, fill: '#3b3b38' }),
      ),
      s(
        'linearGradient',
        { id: `${p}-face`, x1: 0, y1: 0, x2: 0, y2: 1 },
        s('stop', { offset: '0', 'stop-color': '#272726' }),
        s('stop', { offset: '0.08', 'stop-color': colour.board }),
        s('stop', { offset: '1', 'stop-color': '#171716' }),
      ),
      s(
        'filter',
        { id: `${p}-soft`, x: '-20%', y: '-200%', width: '140%', height: '500%' },
        s('feGaussianBlur', { stdDeviation: 14 }),
      ),
    );
    return defs;
  }

  #shadow(): SVGGElement {
    return s(
      'g',
      { class: 'apparatus__shadow', filter: `url(#${this.#prefix}-soft)` },
      s('ellipse', {
        cx: BOARD.width / 2,
        cy: FLOOR_Y,
        rx: BOARD.width * 0.62,
        ry: 16,
        fill: 'black',
        opacity: 0.32,
      }),
    );
  }

  /** The two black uprights that hold the rail and board. */
  #frame(): SVGGElement {
    const postWidth = 26;
    const top = RAIL.y + RAIL.height - 6;
    const bottom = BASE.y + 8;
    const post = (x: number) =>
      s('rect', {
        x,
        y: top,
        width: postWidth,
        height: bottom - top,
        fill: colour.carriage,
        rx: 2,
      });
    const screw = (cx: number, cy: number) =>
      s('circle', { cx, cy, r: 4, fill: '#55554f', stroke: '#0c0c0b', 'stroke-width': 1.5 });
    return s(
      'g',
      { class: 'apparatus__frame' },
      post(-postWidth - 10),
      post(BOARD.width + 10),
      screw(-23, 120),
      screw(-23, 168),
      screw(-23, 520),
      screw(-23, 568),
      screw(BOARD.width + 23, 120),
      screw(BOARD.width + 23, 568),
    );
  }

  #rail(): SVGGElement {
    const p = this.#prefix;
    return s(
      'g',
      { class: 'apparatus__rail' },
      // The belt runs inside the channel and shows through the bores.
      s('rect', { ...BELT, fill: colour.belt }),
      s('rect', { ...BELT, y: BELT.y + 4, height: BELT.height - 8, fill: `url(#${p}-teeth)` }),
      s('rect', { ...RAIL, fill: `url(#${p}-rail)`, mask: `url(#${p}-rail-mask)`, rx: 2 }),
      s('rect', { x: RAIL.x, y: RAIL.y, width: RAIL.width, height: 2, fill: '#d8d8d5' }),
      s('rect', {
        x: RAIL.x,
        y: RAIL.y + RAIL.height - 2,
        width: RAIL.width,
        height: 2,
        fill: '#6a6a67',
      }),
    );
  }

  #face(): SVGGElement {
    const p = this.#prefix;
    const rims = s('g', { fill: 'none', stroke: colour.boardEdge, 'stroke-width': 2 });
    for (let col = 0; col < COLUMNS; col++) {
      for (let row = 0; row < ROWS; row++) {
        rims.append(s('circle', { cx: columnX(col), cy: rowY(row), r: HOLE_R + 1 }));
      }
    }
    return s(
      'g',
      { class: 'apparatus__face' },
      s('rect', { ...BOARD, rx: 5, fill: `url(#${p}-face)`, mask: `url(#${p}-face-mask)` }),
      rims,
      s('rect', {
        x: BOARD.x + 0.75,
        y: BOARD.y + 0.75,
        width: BOARD.width - 1.5,
        height: BOARD.height - 1.5,
        rx: 5,
        fill: 'none',
        stroke: '#333331',
        'stroke-width': 1.5,
      }),
    );
  }

  /** The tray under the board with its wavy release slider, and the feet. */
  #base(): SVGGElement {
    const waveTop = BASE.y + 14;
    let wave = `M ${BASE.x + 20} ${waveTop + 12}`;
    for (let col = 0; col < COLUMNS; col++) {
      const x = columnX(col);
      wave += ` Q ${x - 30} ${waveTop + 12} ${x - 24} ${waveTop + 4} T ${x} ${waveTop - 6} T ${x + 24} ${waveTop + 4}`;
      wave += ` Q ${x + 30} ${waveTop + 12} ${x + 50} ${waveTop + 12}`;
    }
    const foot = (x: number, flip: 1 | -1) => {
      const top = BASE.y + BASE.height - 4;
      return s('path', {
        d: `M ${x} ${top} l ${flip * 20} 0 l ${flip * 30} ${FLOOR_Y - top - 8} l ${flip * 14} 0 l 0 8 l ${-flip * 92} 0 l 0 -8 l ${flip * 14} 0 z`,
        fill: colour.carriage,
      });
    };
    return s(
      'g',
      { class: 'apparatus__base' },
      foot(BASE.x + 10, 1),
      foot(BASE.x + BASE.width - 10, -1),
      s('rect', { ...BASE, rx: 3, fill: '#181817' }),
      s('path', { d: wave, fill: 'none', stroke: '#3a3a38', 'stroke-width': 3 }),
      s('rect', {
        x: BASE.x,
        y: BASE.y,
        width: BASE.width,
        height: 2,
        fill: '#2b2b29',
      }),
    );
  }

  #renderCarriage(state: ApparatusState): void {
    const p = this.#prefix;
    const col = state.carriageColumn;
    const block = carriageRect(col);
    const plate = plateRect(col);
    const tube = tubeRect(col);
    const bolt = (cx: number, cy: number) =>
      s('circle', { cx: n(cx), cy, r: 3.5, fill: '#8d8d88', stroke: '#2a2a28', 'stroke-width': 1 });

    this.#window.replaceChildren();
    const windowRect = {
      x: tube.x + 16,
      y: tube.y + tube.height - 46,
      width: tube.width - 32,
      height: 30,
    };
    this.#window.append(s('rect', { ...windowRect, rx: 2, fill: '#0d0d0c' }));
    if (state.nextPlayer !== null) {
      // The next disc, seen edge-on through a slot in the tube: whose turn it is.
      const face = state.nextPlayer === 1 ? colour.discLight : colour.discDark;
      const edge = state.nextPlayer === 1 ? colour.discLightRim : colour.discDarkRim;
      for (const offset of [5, 17]) {
        this.#window.append(
          s('rect', {
            x: windowRect.x + 3,
            y: windowRect.y + offset,
            width: windowRect.width - 6,
            height: 9,
            rx: 4.5,
            fill: face,
            stroke: edge,
            'stroke-width': 1.5,
          }),
        );
      }
    }

    this.#carriage.replaceChildren(
      s('rect', { ...tube, rx: 4, fill: `url(#${p}-tube)` }),
      s('rect', { ...tube, rx: 4, fill: `url(#${p}-layers)` }),
      this.#window,
      s('rect', { ...plate, rx: 2, fill: '#6a6a67' }),
      s('rect', { ...block, rx: 3, fill: colour.carriage }),
      s('rect', {
        x: block.x + 1,
        y: block.y + 1,
        width: 3,
        height: block.height - 2,
        fill: '#2a2a27',
      }),
      bolt(plate.x + 12, plate.y + plate.height / 2),
      bolt(plate.x + plate.width - 12, plate.y + plate.height / 2),
      // The outlet a disc falls from.
      s('rect', {
        x: n(columnX(col) - HOLE_R - 4),
        y: block.y + block.height - 6,
        width: 2 * HOLE_R + 8,
        height: 6,
        fill: '#050505',
      }),
    );
  }

  #renderDiscs(state: ApparatusState): void {
    // Discs are never dimmed, even after a win: a dimmed light disc turns grey
    // and reads as a dark one. The yellow box marks the winners instead.
    const last = state.lastMove ? cellIndex(state.lastMove.col, state.lastMove.row) : -1;
    const discs: SVGElement[] = [];
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLUMNS; col++) {
        const index = cellIndex(col, row);
        const cell = state.cells[index] ?? 0;
        if (cell === 0) continue;
        const x = columnX(col);
        const y = rowY(row);
        const group = s('g', { class: 'apparatus__disc' });
        group.append(useDisc(this.#prefix, cell, x, y));
        if (index === last) {
          group.append(
            s('circle', {
              cx: x,
              cy: y,
              r: 5.5,
              fill: cell === 1 ? colour.ink : colour.discLight,
            }),
          );
        }
        discs.push(group);
      }
    }
    this.#discs.replaceChildren(...discs);
  }

  #renderMarks(state: ApparatusState): void {
    const marks: SVGElement[] = [];
    if (state.aimColumn !== null) {
      marks.push(
        s('rect', {
          ...columnRect(state.aimColumn),
          class: 'mark mark--aim',
          fill: 'none',
          stroke: colour.signal,
          'stroke-width': 2,
          'vector-effect': 'non-scaling-stroke',
        }),
      );
      if (state.landingRow !== null) {
        marks.push(
          s('circle', {
            class: 'mark mark--landing',
            cx: columnX(state.aimColumn),
            cy: rowY(state.landingRow),
            r: HOLE_R - 5,
            fill: 'none',
            stroke: colour.signal,
            'stroke-width': 2,
            'stroke-dasharray': '6 5',
            'vector-effect': 'non-scaling-stroke',
          }),
        );
      }
    }
    this.#marks.replaceChildren(...marks);
  }

  /** Maps a point in drawing units to client (CSS pixel) coordinates. */
  toClient(point: { x: number; y: number }): DOMPoint {
    const matrix = this.element.getScreenCTM();
    const p = new DOMPoint(point.x, point.y);
    return matrix ? p.matrixTransform(matrix) : p;
  }

  /** Drawing units per CSS pixel is 1 / this. */
  scale(): number {
    return this.element.getScreenCTM()?.a ?? 1;
  }
}
