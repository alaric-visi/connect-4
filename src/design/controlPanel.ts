import { h } from '../ui/dom';
import { s } from './svg';
import { sevenSegment } from './sevenSegment';

/**
 * The grey box from the bottom-left of Figure 1, with its round push buttons
 * and single-digit display. Left and Right move the carriage, Drop releases a
 * disc, and the display shows the column the carriage is over.
 *
 * It's a second way to play alongside clicking the board: handy one-handed on
 * a phone, and it mirrors the arrow keys and Enter.
 */

export interface ControlPanelState {
  /** Column shown on the display, 0-based. Null shows a dash. */
  readonly column: number | null;
  /** The computer is choosing: the display chases and the buttons are off. */
  readonly thinking: boolean;
  /** Whether a person can use the buttons now. */
  readonly enabled: boolean;
}

export interface ControlPanelHandlers {
  readonly onLeft?: () => void;
  readonly onRight?: () => void;
  readonly onDrop?: () => void;
}

function icon(direction: 'left' | 'right' | 'down'): SVGSVGElement {
  const paths = {
    left: 'M 14 5 L 7 12 L 14 19',
    right: 'M 10 5 L 17 12 L 10 19',
    down: 'M 12 4 L 12 18 M 6 12 L 12 18 L 18 12',
  };
  const d = paths[direction];
  return s(
    'svg',
    { class: 'push-button__icon', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
    s('path', {
      d,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 2.4,
      'stroke-linecap': 'square',
    }),
  );
}

export class ControlPanel {
  readonly element: HTMLElement;
  readonly #display: HTMLElement;
  readonly #buttons: HTMLButtonElement[];

  constructor(handlers: ControlPanelHandlers = {}) {
    const key = (label: string, engraving: string, content: Node, large = false) => {
      const button = h(
        'button',
        {
          type: 'button',
          class: `push-button${large ? ' push-button--large' : ''}`,
          'aria-label': label,
        },
        content,
      );
      const wrapper = h(
        'div',
        { class: 'control-panel__key' },
        button,
        h('span', { class: 'control-panel__engraving', 'aria-hidden': 'true' }, engraving),
      );
      return { button, wrapper };
    };

    const left = key('Move left', 'Left', icon('left'));
    const right = key('Move right', 'Right', icon('right'));
    const drop = key('Drop disc', 'Drop', icon('down'), true);
    this.#buttons = [left.button, right.button, drop.button];
    left.button.addEventListener('click', () => handlers.onLeft?.());
    right.button.addEventListener('click', () => handlers.onRight?.());
    drop.button.addEventListener('click', () => handlers.onDrop?.());

    this.#display = h('div', { class: 'control-panel__window' });

    this.element = h(
      'div',
      { class: 'control-panel', role: 'group', 'aria-label': 'Control panel' },
      ...['tl', 'tr', 'bl', 'br'].map((corner) =>
        h('span', { class: `control-panel__screw control-panel__screw--${corner}` }),
      ),
      left.wrapper,
      h(
        'div',
        { class: 'control-panel__display' },
        this.#display,
        h('span', { class: 'control-panel__engraving', 'aria-hidden': 'true' }, 'Column'),
      ),
      right.wrapper,
      drop.wrapper,
    );
  }

  render(state: ControlPanelState): void {
    const char = state.column === null ? '-' : String(state.column + 1);
    const label = state.thinking
      ? 'The computer is choosing'
      : state.column === null
        ? 'No column'
        : `Column ${state.column + 1}`;
    this.#display.replaceChildren(sevenSegment(char, { chasing: state.thinking, label }));
    this.element.classList.toggle('is-off', !state.enabled);
    for (const button of this.#buttons) {
      button.setAttribute('aria-disabled', String(!state.enabled));
    }
  }
}
