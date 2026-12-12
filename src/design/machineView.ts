import type { Cell, Coord, Player } from '../engine';
import { Apparatus } from './apparatus';
import {
  BOARD,
  RAIL,
  carriageRect,
  cellCentre,
  columnRect as drawingColumnRect,
  plateRect,
  tubeRect,
} from './geometry';
import type { Point, Rect } from './geometry';

/**
 * What the scene needs from a drawing of the machine, whether it's the 3D model
 * or the flat SVG. All rectangles and points are in client (CSS) pixels, as
 * getBoundingClientRect gives them, so labels can be placed over either.
 */

export interface MachineState {
  readonly cells: readonly Cell[];
  /** Whose disc shows in the dispenser's window; null when the game is over. */
  readonly nextPlayer: Player | null;
  readonly lastMove: Coord | null;
  /** Where the carriage should be. It travels there unless a drop is under way. */
  readonly carriageColumn: number;
}

export interface DropMove {
  readonly col: number;
  readonly row: number;
  readonly player: Player;
}

export type MachinePart = 'rail' | 'dispenser' | 'board' | 'carriage';

/** Something the machine did that can be heard. */
export type MachineSound =
  | { readonly kind: 'step' }
  | { readonly kind: 'release' }
  | { readonly kind: 'land'; readonly strength: number };

export interface MachineView {
  readonly kind: 'webgl' | 'svg';
  readonly element: Element;
  /** True if `element` covers the whole scene; false if it goes in the layout's machine box. */
  readonly fillsScene: boolean;
  render(state: MachineState): void;
  /** Shows `move` being played. The disc is already in `render`'s cells. Resolves when it has landed. */
  drop(move: DropMove): Promise<void>;
  /** Called after the layout changes. `box` is the machine box within the scene, in scene pixels. */
  layout(scene: { readonly width: number; readonly height: number }, box: Rect): void;
  partRect(part: MachinePart): Rect;
  columnRect(col: number): Rect;
  cellPoint(cell: Coord): Point;
  /** Client pixels for a length in drawing units, at the board. */
  unitsToClient(length: number): number;
  /** Called on every frame that moves something the labels point at. */
  onMotion: (() => void) | null;
  /** Called when the machine does something that can be heard. */
  onSound: ((sound: MachineSound) => void) | null;
  dispose(): void;
}

/** The flat drawing as a MachineView. Moves are instant: the disc simply appears. */
export class SvgMachine implements MachineView {
  readonly kind = 'svg';
  readonly fillsScene = false;
  readonly element: SVGSVGElement;
  onMotion: (() => void) | null = null;
  onSound: ((sound: MachineSound) => void) | null = null;
  readonly #apparatus = new Apparatus();
  #carriage = 3;

  constructor() {
    this.element = this.#apparatus.element;
  }

  render(state: MachineState): void {
    if (state.carriageColumn !== this.#carriage) this.onSound?.({ kind: 'step' });
    this.#carriage = state.carriageColumn;
    this.#apparatus.render({
      cells: state.cells,
      carriageColumn: state.carriageColumn,
      // The scene draws the aim box and landing ring over the machine.
      aimColumn: null,
      landingRow: null,
      nextPlayer: state.nextPlayer,
      lastMove: state.lastMove,
    });
  }

  /** The disc simply appears: one clack. */
  drop(): Promise<void> {
    this.onSound?.({ kind: 'land', strength: 0.9 });
    return Promise.resolve();
  }

  layout(): void {
    // The SVG scales with its box; nothing to do.
  }

  #rect(rect: Rect): Rect {
    const a = this.#apparatus.toClient({ x: rect.x, y: rect.y });
    const b = this.#apparatus.toClient({ x: rect.x + rect.width, y: rect.y + rect.height });
    return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
  }

  partRect(part: MachinePart): Rect {
    switch (part) {
      case 'rail':
        return this.#rect(RAIL);
      case 'board':
        return this.#rect(BOARD);
      case 'carriage':
        return this.#rect(carriageRect(this.#carriage));
      case 'dispenser': {
        const tube = tubeRect(this.#carriage);
        const plate = plateRect(this.#carriage);
        return this.#rect({
          x: plate.x,
          y: tube.y,
          width: plate.width,
          height: plate.y + plate.height - tube.y,
        });
      }
    }
  }

  columnRect(col: number): Rect {
    return this.#rect(drawingColumnRect(col));
  }

  cellPoint(cell: Coord): Point {
    const p = this.#apparatus.toClient(cellCentre(cell));
    return { x: p.x, y: p.y };
  }

  unitsToClient(length: number): number {
    return length * this.#apparatus.scale();
  }

  dispose(): void {
    this.element.remove();
  }
}
