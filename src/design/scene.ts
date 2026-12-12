import { COLUMNS, ROWS, heightOf, isOver } from '../engine';
import type { GameState, Player } from '../engine';
import { h } from '../ui/dom';
import { AnnotationLayer } from './callout';
import type { CalloutSpec, MarkSpec } from './callout';
import { ControlPanel } from './controlPanel';
import type { ControlPanelHandlers, ControlPanelState } from './controlPanel';
import { BOARD, FLOOR_Y, HOLE_R, VIEWBOX, winningLines } from './geometry';
import type { OrientedRect, Point, Rect } from './geometry';
import { SvgMachine } from './machineView';
import type { DropMove, MachineSound, MachineView } from './machineView';
import { resultsTable } from './resultsTable';
import type { ResultsRow } from './resultsTable';
import { setupSheet } from './setupSheet';
import type { SetupGroup } from './setupSheet';

/**
 * The game screen as a labelled figure: wall and table, the machine, the
 * control panel and results on the table, and a caption.
 *
 * The scene only draws. It takes props, and reports what people do through
 * handlers. The mockups give it fixed props and no handlers; the live game
 * (src/app/gameScreen.ts) feeds it controller snapshots.
 *
 * The machine is a MachineView: the 3D model when WebGL is available, the flat
 * drawing otherwise. Labels and marks are placed from where the machine's parts
 * actually appear, so they line up with either.
 */

/** A button in the row under the figure: Play again, Share replay, the replay controls. */
export interface SceneAction {
  readonly id: string;
  readonly label: string;
  readonly primary?: boolean;
}

const GAME_OVER_ACTIONS: readonly SceneAction[] = [
  { id: 'play-again', label: 'Play again', primary: true },
  { id: 'settings', label: 'Change settings' },
];

export interface SceneProps {
  readonly game: GameState;
  /** Where the carriage should be. */
  readonly carriageColumn: number;
  /** Column outlined as the aim, with its landing spot; null for none. */
  readonly aimColumn: number | null;
  /** Whose disc shows in the dispenser; null when the game is over. */
  readonly nextPlayer: Player | null;
  /** First-game labels on the machine's parts. */
  readonly partLabels: boolean;
  /** Under the title (e.g. "Medium difficulty"). Defaults to "Connect Four" on mockups. */
  readonly subtitle?: string;
  /** The caption after "Fig. 1 — ". */
  readonly caption: string;
  readonly panel: ControlPanelState;
  readonly results: { readonly rows: readonly ResultsRow[]; readonly draws: number };
  /** One-line score for narrow screens. */
  readonly scoreLine: string;
  /** Labels the winning line, e.g. "Four in a Row" / "You win". */
  readonly winLabel?: { readonly title: string; readonly detail?: string };
  /** Draw the winning line's box. Defaults to whenever the game has been won. */
  readonly showWin?: boolean;
  readonly showPlayAgain?: boolean;
  /** Buttons under the figure. Overrides `showPlayAgain`'s Play again and Change settings. */
  readonly actions?: readonly SceneAction[];
  /** A setup sheet drawn over the scene, for the mockups. The live game uses a dialog. */
  readonly sheet?: readonly SetupGroup[] | null;
  /** Accessible names for the column buttons, and which can't take a disc now. */
  readonly columns?: { readonly labels: readonly string[]; readonly disabled: readonly boolean[] };
  /** The person is using touch, so labels say "tap" rather than "click". */
  readonly touch?: boolean;
  /** Whether sound is on, for the toolbar's switch. Defaults to on. */
  readonly soundOn?: boolean;
}

/** How a column was used: a mouse, a finger or pen, or the keyboard. */
export type InputKind = 'mouse' | 'touch' | 'keyboard';

export interface SceneHandlers {
  /** A mouse is over a column, or has left the board (null). Touch doesn't hover. */
  readonly onColumnHover?: (col: number | null) => void;
  /** Keyboard focus moved to a column. */
  readonly onColumnFocus?: (col: number) => void;
  /** A column was clicked, tapped, or activated with Enter or Space. */
  readonly onColumnActivate?: (col: number, input: InputKind) => void;
  readonly onUndo?: () => void;
  readonly onNewGame?: () => void;
  readonly onSettings?: () => void;
  /** Shows the labels that explain the machine's parts again. */
  readonly onHelp?: () => void;
  readonly onStats?: () => void;
  readonly onToggleSound?: () => void;
  readonly onPlayAgain?: () => void;
  /** One of `SceneProps.actions` was pressed. Play again and Change settings also call their own handlers. */
  readonly onAction?: (id: string) => void;
  /** The machine did something that can be heard. */
  readonly onSound?: (sound: MachineSound) => void;
  readonly panel?: ControlPanelHandlers;
}

export interface SceneOptions {
  /** Draws the machine. Defaults to the flat SVG drawing. */
  readonly machine?: MachineView;
  readonly handlers?: SceneHandlers;
  /** The live page makes "Connect Four" its main heading; the mockups don't. */
  readonly heading?: boolean;
}

/**
 * - wide: the approved desktop figure, with the machine in the middle.
 * - narrow: portrait phones and tablets; the board fills the width.
 * - short: landscape phones and short windows; the machine fills the height on
 *   the left and the controls stack on the right.
 */
export type Layout = 'wide' | 'narrow' | 'short';

/** Portrait screens below this width-to-height ratio use the narrow layout. */
const NARROW_BELOW = 0.8;
/** Screens less tall than this, unless portrait, use the short layout. */
const SHORT_BELOW = 560;

/**
 * How much to shrink the panel and results table so they fit on the table.
 * Full size at the heights the layouts were designed at; never below 72%.
 */
export function uiScale(layout: Layout, height: number): number {
  const designed = { wide: 900, narrow: 844, short: 440 }[layout];
  return Math.min(1, Math.max(0.72, height / designed));
}

export function chooseLayout(width: number, height: number): Layout {
  if (width / height < NARROW_BELOW) return 'narrow';
  if (height < SHORT_BELOW) return 'short';
  return 'wide';
}

/** Rough text width, for keeping labels on screen. Inter averages about 0.55 em per character. */
function textWidth(text: string, size: number): number {
  return text.length * size * 0.55;
}

function inflate(rect: Rect, by: number): Rect {
  return {
    x: rect.x - by,
    y: rect.y - by,
    width: rect.width + 2 * by,
    height: rect.height + 2 * by,
  };
}

function boxOf(rect: Rect): OrientedRect {
  return {
    cx: rect.x + rect.width / 2,
    cy: rect.y + rect.height / 2,
    length: rect.width,
    thickness: rect.height,
    angle: 0,
  };
}

let sceneCount = 0;

/** Read when a screen reader enters the board. */
const BOARD_HELP =
  'Drop discs to make four in a row: across, up and down, or diagonally. ' +
  'The arrow keys choose a column and Enter drops a disc; the keys 1 to 7 drop straight into a column.';

/** Text with " · " between parts, which screen readers hear as commas. */
function dotted(text: string): (string | Node)[] {
  return text
    .split(' · ')
    .flatMap((part, i) =>
      i === 0
        ? [part]
        : [
            h('span', { 'aria-hidden': 'true' }, ' · '),
            h('span', { class: 'sr-only' }, ', '),
            part,
          ],
    );
}

export class Scene {
  readonly element: HTMLElement;
  readonly #handlers: SceneHandlers;
  readonly #machineBox = h('div', { class: 'scene__apparatus' });
  readonly #layer = new AnnotationLayer();
  readonly #panel: ControlPanel;
  readonly #columnLayer = h('div', {
    class: 'scene__columns',
    role: 'group',
    'aria-label': 'Board',
  });
  readonly #boardHelp = h(
    'p',
    { class: 'sr-only', id: `board-help-${String(++sceneCount)}` },
    BOARD_HELP,
  );
  readonly #columns: HTMLButtonElement[] = [];
  readonly #results = h('div', { class: 'scene__results' });
  readonly #scoreLine = h('p', { class: 'scene__score-line' });
  readonly #subtitle: HTMLElement;
  readonly #separator: HTMLElement | null;
  readonly #heading: boolean;
  readonly #caption = h('p', { class: 'caption scene__caption' });
  readonly #actions = h('div', { class: 'scene__actions' });
  readonly #sheet = h('div', { class: 'scene__sheet' });
  #machine: MachineView;
  #props: SceneProps | null = null;
  #observer: ResizeObserver | null = null;
  #motionFrame = 0;
  #focusColumn = 3;
  #lastPointer: InputKind = 'mouse';

  constructor(options: SceneOptions = {}) {
    this.#handlers = options.handlers ?? {};
    this.#machine = options.machine ?? new SvgMachine();
    this.#panel = new ControlPanel(this.#handlers.panel ?? {});

    const floorRatio = (FLOOR_Y - VIEWBOX.y) / VIEWBOX.height;
    const aspect = VIEWBOX.width / VIEWBOX.height;
    const boardShare = BOARD.width / VIEWBOX.width;
    const { onUndo, onNewGame, onSettings, onHelp, onStats, onToggleSound } = this.#handlers;
    const menuId = `scene-menu-${Math.random().toString(36).slice(2, 8)}`;
    const toolButton = (label: string, className: string, handler?: () => void) => {
      const button = h('button', { type: 'button', class: `text-button ${className}` }, label);
      if (handler) button.addEventListener('click', handler);
      return button;
    };
    const menu = h(
      'div',
      { class: 'toolbar__menu', id: menuId, popover: 'auto' },
      toolButton('Undo', 'toolbar__menu-item', onUndo),
      toolButton('New game', 'toolbar__menu-item', onNewGame),
      toolButton('Settings', 'toolbar__menu-item', onSettings),
      toolButton('Stats', 'toolbar__menu-item', onStats),
      toolButton('Help', 'toolbar__menu-item', onHelp),
      toolButton('Sound: on', 'toolbar__menu-item toolbar__sound', onToggleSound),
    );
    for (const item of menu.querySelectorAll('button')) {
      item.addEventListener('click', () => {
        menu.hidePopover();
      });
    }
    const menuButton = toolButton('Menu', 'toolbar__narrow');
    menuButton.setAttribute('popovertarget', menuId);

    // The live page's heading reads "Connect Four: Medium difficulty".
    // The mockups are labelled regions with plain text titles.
    this.#heading = Boolean(options.heading);
    this.#subtitle = h(
      this.#heading ? 'span' : 'p',
      { class: 'figure-subtitle' },
      this.#heading ? '' : 'Connect Four',
    );
    const separator = this.#heading ? h('span', { class: 'sr-only' }) : null;
    this.#separator = separator;
    const title = separator
      ? h(
          'h1',
          { class: 'scene__heading' },
          h('span', { class: 'figure-title' }, 'Connect Four'),
          separator,
          this.#subtitle,
        )
      : h('div', {}, h('p', { class: 'figure-title' }, 'Figure 1'), this.#subtitle);

    this.element = h(
      'section',
      {
        class: 'scene',
        ...(options.heading ? {} : { 'aria-label': 'Connect Four' }),
        style: `--floor-ratio: ${floorRatio}; --apparatus-aspect: ${aspect}; --board-share: ${boardShare}`,
      },
      h('div', { class: 'scene__wall' }),
      h('div', { class: 'scene__table' }),
      h('header', { class: 'scene__title' }, title),
      h(
        'nav',
        { class: 'toolbar', 'aria-label': 'Game' },
        toolButton('Undo', 'toolbar__wide', onUndo),
        toolButton('New game', 'toolbar__wide', onNewGame),
        toolButton('Settings', 'toolbar__wide', onSettings),
        toolButton('Stats', 'toolbar__wide', onStats),
        toolButton('Help', 'toolbar__wide', onHelp),
        toolButton('Sound: on', 'toolbar__wide toolbar__sound', onToggleSound),
        menuButton,
        menu,
      ),
      this.#machineBox,
      this.#columnLayer,
      this.#boardHelp,
      this.#layer.element,
      h('div', { class: 'scene__panel' }, this.#panel.element),
      this.#results,
      this.#scoreLine,
      this.#actions,
      this.#caption,
      this.#sheet,
    );
    this.#mountMachine(this.#machine);
    this.#buildColumns();
  }

  get machine(): MachineView {
    return this.#machine;
  }

  /** Swaps the machine view, e.g. to the drawing if WebGL fails. */
  replaceMachine(machine: MachineView): void {
    this.#machine.dispose();
    this.#machine = machine;
    this.#mountMachine(machine);
    if (this.#props) this.render(this.#props);
  }

  #mountMachine(machine: MachineView): void {
    machine.onMotion = () => {
      this.#scheduleMotionLayout();
    };
    machine.onSound = this.#handlers.onSound ?? null;
    this.#machineBox.replaceChildren();
    if (machine.fillsScene) this.#machineBox.before(machine.element);
    else this.#machineBox.append(machine.element);
    this.element.dataset.renderer = machine.kind;
  }

  #buildColumns(): void {
    const interactive = Boolean(this.#handlers.onColumnActivate);
    this.#columnLayer.hidden = !interactive;
    if (!interactive) return;
    for (let col = 0; col < COLUMNS; col++) {
      const button = h('button', {
        type: 'button',
        class: 'scene__column',
        'data-col': col,
        tabindex: col === this.#focusColumn ? 0 : -1,
      });
      button.addEventListener('click', (event) => {
        // A click with no pointer behind it (detail 0) came from Enter or Space.
        const input: InputKind = event.detail === 0 ? 'keyboard' : this.#lastPointer;
        this.#handlers.onColumnActivate?.(col, input);
      });
      button.addEventListener('pointerdown', (event) => {
        this.#lastPointer = event.pointerType === 'mouse' ? 'mouse' : 'touch';
      });
      button.addEventListener('pointerenter', (event) => {
        if (event.pointerType === 'mouse') this.#handlers.onColumnHover?.(col);
      });
      button.addEventListener('focus', () => {
        this.#setFocusColumn(col);
        this.#handlers.onColumnFocus?.(col);
      });
      this.#columns.push(button);
      this.#columnLayer.append(button);
    }
    this.#columnLayer.setAttribute('aria-describedby', this.#boardHelp.id);
    this.#columnLayer.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'mouse') this.#handlers.onColumnHover?.(null);
    });
    this.#columnLayer.addEventListener('keydown', (event) => {
      let target: number | null = null;
      if (event.key === 'ArrowLeft') target = Math.max(0, this.#focusColumn - 1);
      else if (event.key === 'ArrowRight') target = Math.min(COLUMNS - 1, this.#focusColumn + 1);
      else if (event.key === 'Home') target = 0;
      else if (event.key === 'End') target = COLUMNS - 1;
      if (target === null) return;
      event.preventDefault();
      event.stopPropagation();
      this.#columns[target]?.focus();
    });
  }

  #setFocusColumn(col: number): void {
    this.#focusColumn = col;
    this.#columns.forEach((button, index) => {
      button.tabIndex = index === col ? 0 : -1;
    });
  }

  /** Whether keyboard focus is on one of the board's columns. */
  get boardHasFocus(): boolean {
    return this.#columnLayer.contains(document.activeElement);
  }

  /** Moves keyboard focus to a column if focus is already on the board. */
  focusColumn(col: number): void {
    if (this.#columnLayer.contains(document.activeElement)) this.#columns[col]?.focus();
    else this.#setFocusColumn(col);
  }

  /** Puts keyboard focus on the board, at a column. */
  focusBoard(col: number): void {
    this.#setFocusColumn(col);
    this.#columns[col]?.focus({ preventScroll: true });
  }

  /** Shakes the aim marks when a column refuses a disc. */
  refuse(): void {
    const marks = this.#layer.element.querySelector('.annotations__marks');
    if (!marks) return;
    marks.classList.remove('is-refused');
    marks.getBoundingClientRect();
    marks.classList.add('is-refused');
    window.setTimeout(() => {
      marks.classList.remove('is-refused');
    }, 300);
  }

  /** Starts re-laying-out whenever the scene changes size. */
  observe(): void {
    // Lay out on the next frame, outside the observer's callback, so moving the
    // column buttons and labels can't trigger another round of notifications.
    let frame = 0;
    this.#observer ??= new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        this.layout();
      });
    });
    this.#observer.observe(this.element);
  }

  render(props: SceneProps): void {
    this.#props = props;
    const { game } = props;
    const lastCol = game.moves.at(-1);
    this.#machine.render({
      cells: game.cells,
      nextPlayer: props.nextPlayer,
      lastMove: lastCol === undefined ? null : { col: lastCol, row: heightOf(game, lastCol) - 1 },
      carriageColumn: props.carriageColumn,
    });
    this.#panel.render(props.panel);
    const subtitle = props.subtitle ?? (this.#heading ? '' : 'Connect Four');
    if (this.#separator) this.#separator.textContent = subtitle ? ': ' : '';
    this.#subtitle.replaceChildren(...(subtitle ? dotted(subtitle) : []));
    this.#results.replaceChildren(resultsTable(props.results.rows, props.results.draws));
    this.#scoreLine.replaceChildren(...dotted(props.scoreLine));
    this.#caption.replaceChildren(
      h('span', { class: 'caption__figure' }, 'Fig. 1'),
      ` — ${props.caption}`,
    );
    this.#renderActions(props.actions ?? (props.showPlayAgain ? GAME_OVER_ACTIONS : []));
    this.#sheet.replaceChildren(...(props.sheet ? [setupSheet(props.sheet)] : []));
    this.element.classList.toggle('has-sheet', Boolean(props.sheet));
    for (const button of this.element.querySelectorAll('.toolbar button')) {
      if (button.textContent === 'Help') {
        button.setAttribute('aria-pressed', String(props.partLabels));
      }
      // The label says the state, so the spoken name always matches what's shown.
      if (button.classList.contains('toolbar__sound')) {
        button.textContent = props.soundOn === false ? 'Sound: off' : 'Sound: on';
      }
    }
    if (props.columns) {
      this.#columns.forEach((button, col) => {
        button.setAttribute('aria-label', props.columns?.labels[col] ?? `Column ${col + 1}`);
        button.setAttribute('aria-disabled', String(props.columns?.disabled[col] ?? false));
      });
    }
    this.layout();
  }

  /**
   * Shows the action buttons. Buttons are kept by id and only relabelled, so
   * focus stays put when, say, Play becomes Pause.
   */
  #renderActions(actions: readonly SceneAction[]): void {
    const existing = new Map(
      [...this.#actions.querySelectorAll<HTMLButtonElement>('button')].map((b) => [
        b.dataset.action ?? '',
        b,
      ]),
    );
    const buttons = actions.map((action) => {
      const button =
        existing.get(action.id) ??
        h('button', { type: 'button', class: 'button', 'data-action': action.id });
      if (!existing.has(action.id)) {
        button.addEventListener('click', () => {
          this.#onAction(action.id);
        });
      }
      button.classList.toggle('button--primary', Boolean(action.primary));
      if (button.textContent !== action.label) button.textContent = action.label;
      return button;
    });
    const same =
      buttons.length === this.#actions.children.length &&
      buttons.every((button, i) => this.#actions.children[i] === button);
    if (!same) this.#actions.replaceChildren(...buttons);
  }

  #onAction(id: string): void {
    if (id === 'play-again') this.#handlers.onPlayAgain?.();
    else if (id === 'settings') this.#handlers.onSettings?.();
    this.#handlers.onAction?.(id);
  }

  /** Shows a move landing. Resolves when the disc has settled. */
  drop(move: DropMove): Promise<void> {
    return this.#machine.drop(move);
  }

  /** Recomputes the layout mode, frames the machine and redraws the labels and marks. */
  layout(): void {
    const width = this.element.offsetWidth;
    const height = this.element.offsetHeight;
    if (!this.#props || width === 0 || height === 0) return;
    const layout = chooseLayout(width, height);
    this.element.dataset.layout = layout;
    this.element.style.setProperty('--ui-scale', String(uiScale(layout, height)));
    this.#layer.resize(width, height);
    this.#machine.layout(
      { width, height },
      this.#toLayer(this.#machineBox.getBoundingClientRect()),
    );
    if (layout === 'wide') this.#fitToolbar();
    else delete this.element.dataset.toolbar;
    this.#placeColumns();
    this.#drawAnnotations(this.#props, layout);
  }

  /**
   * Uses the Menu instead of the full toolbar when the toolbar would run into
   * the dispenser (on smaller laptop windows, say). Measured, not guessed, so it
   * holds whatever the font, language or zoom.
   */
  #fitToolbar(): void {
    const toolbar = this.element.querySelector('.toolbar');
    if (!toolbar) return;
    delete this.element.dataset.toolbar;
    const bar = toolbar.getBoundingClientRect();
    const dispenser = this.#machine.partRect('dispenser');
    const margin = 16;
    const overlaps =
      bar.left - margin < dispenser.x + dispenser.width &&
      bar.right + margin > dispenser.x &&
      bar.top - margin < dispenser.y + dispenser.height &&
      bar.bottom + margin > dispenser.y;
    if (overlaps) this.element.dataset.toolbar = 'compact';
  }

  #scheduleMotionLayout(): void {
    if (this.#motionFrame || !this.#props?.partLabels) return;
    this.#motionFrame = requestAnimationFrame(() => {
      this.#motionFrame = 0;
      const props = this.#props;
      if (props)
        this.#drawAnnotations(props, (this.element.dataset.layout as Layout | undefined) ?? 'wide');
    });
  }

  #toLayer(rect: { x: number; y: number; width: number; height: number }): Rect {
    const a = this.#layer.fromClient({ x: rect.x, y: rect.y });
    const b = this.#layer.fromClient({ x: rect.x + rect.width, y: rect.y + rect.height });
    return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
  }

  #layerScale(): number {
    return this.#layer.element.getScreenCTM()?.a ?? 1;
  }

  #placeColumns(): void {
    for (const [col, button] of this.#columns.entries()) {
      const rect = this.#toLayer(this.#machine.columnRect(col));
      button.style.left = `${rect.x}px`;
      button.style.top = `${rect.y}px`;
      button.style.width = `${rect.width}px`;
      button.style.height = `${rect.height}px`;
    }
  }

  #drawAnnotations(props: SceneProps, layout: Layout): void {
    this.#layer.renderMarks(this.#marks(props));
    const showParts = props.partLabels;
    const parts = !showParts
      ? []
      : layout === 'wide'
        ? this.#partCallouts(Boolean(props.touch))
        : this.#narrowPartCallouts(layout);
    this.#layer.renderParts(parts, showParts);
  }

  #marks(props: SceneProps): MarkSpec[] {
    const marks: MarkSpec[] = [];
    const { game } = props;
    const scale = this.#layerScale();

    if (props.aimColumn !== null && !isOver(game)) {
      marks.push({
        box: boxOf(this.#toLayer(this.#machine.columnRect(props.aimColumn))),
        tone: 'signal',
      });
      const row = heightOf(game, props.aimColumn);
      if (row < ROWS) {
        const centre = this.#layer.fromClient(
          this.#machine.cellPoint({ col: props.aimColumn, row }),
        );
        marks.push({
          ring: { cx: centre.x, cy: centre.y, r: this.#machine.unitsToClient(HOLE_R - 5) / scale },
          tone: 'signal',
        });
      }
    }

    const { outcome } = game;
    if (outcome.kind === 'win' && (props.showWin ?? true)) {
      const layout = (this.element.dataset.layout as Layout | undefined) ?? 'wide';
      const board = inflate(this.#toLayer(this.#machine.partRect('board')), 10);
      for (const [index, line] of winningLines(outcome.cells).entries()) {
        const first = line[0];
        const last = line.at(-1);
        if (!first || !last) continue;
        const a = this.#layer.fromClient(this.#machine.cellPoint(first));
        const b = this.#layer.fromClient(this.#machine.cellPoint(last));
        const thickness = this.#machine.unitsToClient(2 * (HOLE_R + 8)) / scale;
        const box: OrientedRect = {
          cx: (a.x + b.x) / 2,
          cy: (a.y + b.y) / 2,
          length: Math.hypot(b.x - a.x, b.y - a.y) + thickness,
          thickness,
          angle: Math.atan2(b.y - a.y, b.x - a.x),
        };
        const label = index === 0 && layout === 'wide' ? props.winLabel : undefined;
        if (!label) {
          marks.push({ box, tone: 'signal' });
          continue;
        }
        const leftSide = box.cx < board.x + board.width / 2;
        const labelPoint: Point = {
          x: leftSide ? board.x - 56 : board.x + board.width + 56,
          y: box.cy,
        };
        marks.push({
          title: label.title,
          ...(label.detail ? { detail: label.detail } : {}),
          label: labelPoint,
          align: leftSide ? 'end' : 'start',
          from: { x: labelPoint.x + (leftSide ? 12 : -12), y: labelPoint.y - 6 },
          box,
          tone: 'signal',
        });
      }
    }
    return marks;
  }

  /**
   * Phones have room for two labels, on the wall either side of the dispenser;
   * the caption explains tapping. Each label flips sides if it would run off
   * the screen.
   */
  #narrowPartCallouts(layout: Layout): CalloutSpec[] {
    const size = { title: 15, detail: 13 };
    const width = this.element.offsetWidth;
    const margin = 12;
    const rail = inflate(this.#toLayer(this.#machine.partRect('rail')), 6);
    const dispenser = inflate(this.#toLayer(this.#machine.partRect('dispenser')), 6);
    const specs: CalloutSpec[] = [];

    /**
     * `side`: the arrow leaves from beside the label and meets the box's edge.
     * `down`: it drops straight from under the label to the top of the box.
     */
    const place = (
      title: string,
      detail: string,
      side: 'left' | 'right',
      y: number,
      box: Rect,
      arrow: 'side' | 'down',
    ) => {
      const needed = Math.max(textWidth(title, size.title), textWidth(detail, size.detail));
      let onRight = side === 'right';
      if (onRight && dispenser.x + dispenser.width + 18 + needed > width - margin) onRight = false;
      if (!onRight && dispenser.x - 18 - needed < margin) onRight = true;
      const label = onRight
        ? { x: dispenser.x + dispenser.width + 18, y }
        : { x: dispenser.x - 18, y };
      const underX = label.x + (onRight ? 24 : -24);
      specs.push({
        title,
        detail,
        label,
        align: onRight ? 'start' : 'end',
        ...(arrow === 'side'
          ? { from: { x: label.x + (onRight ? -8 : 8), y: label.y - 5 } }
          : {
              from: { x: underX, y: label.y + size.detail * 1.55 + 8 },
              to: { x: underX, y: box.y },
            }),
        box: boxOf(box),
        tone: 'signal',
        size,
      });
    };

    place('Chip Dispenser', 'Shows who’s next', 'right', dispenser.y + 26, dispenser, 'side');
    // In the short layout the title sits where this label would go.
    if (layout === 'short') return specs;
    place('Linear Actuator', 'Follows your aim', 'left', rail.y - 64, rail, 'down');
    return specs;
  }

  #partCallouts(touch: boolean): CalloutSpec[] {
    const specs: CalloutSpec[] = [];
    const size = { title: 20, detail: 14 };
    const rawRail = this.#toLayer(this.#machine.partRect('rail'));
    const rail = inflate(rawRail, 8);
    const railLabel = { x: rail.x + rail.width * 0.17, y: rail.y - 60 };
    specs.push({
      title: 'Linear Actuator',
      detail: touch ? 'Tap a column to aim' : 'Hover, or use ← and →, to aim',
      label: railLabel,
      align: 'middle',
      from: { x: railLabel.x, y: railLabel.y + 34 },
      to: { x: railLabel.x, y: rail.y },
      box: boxOf(rail),
      tone: 'signal',
      size,
    });

    const dispenser = inflate(this.#toLayer(this.#machine.partRect('dispenser')), 8);
    // Move down out of the toolbar's way, but only if the label would run into it.
    const dispenserLabel = { x: dispenser.x + dispenser.width + 72, y: dispenser.y + 40 };
    const toolbar = this.element.querySelector('.toolbar');
    if (toolbar) {
      const bar = this.#toLayer(toolbar.getBoundingClientRect());
      const right = dispenserLabel.x + textWidth('Shows whose disc is next', size.detail);
      if (right > bar.x && dispenserLabel.y - size.title < bar.y + bar.height) {
        dispenserLabel.y = bar.y + bar.height + 30;
      }
    }
    specs.push({
      title: 'Chip Dispenser',
      detail: 'Shows whose disc is next',
      label: dispenserLabel,
      align: 'start',
      from: { x: dispenserLabel.x - 12, y: dispenserLabel.y - 6 },
      box: boxOf(dispenser),
      tone: 'signal',
      size,
    });

    const board = inflate(this.#toLayer(this.#machine.partRect('board')), 10);
    const boardLabel = {
      x: Math.max(board.x + board.width, rawRail.x + rawRail.width) + 24,
      y: board.y + board.height * 0.4,
    };
    specs.push({
      title: 'Connect Four Board',
      detail: touch ? 'Tap the aimed column again to drop' : 'Click a column, or press 1–7',
      label: boardLabel,
      align: 'start',
      from: { x: boardLabel.x - 12, y: boardLabel.y - 6 },
      box: boxOf(board),
      tone: 'signal',
      size,
    });

    const panel = inflate(this.#toLayer(this.#panel.element.getBoundingClientRect()), 8);
    const panelLabel = { x: panel.x + panel.width + 76, y: panel.y + panel.height / 2 + 2 };
    specs.push({
      title: 'Control Panel',
      detail: 'Left, Right and Drop',
      label: panelLabel,
      align: 'start',
      from: { x: panelLabel.x - 12, y: panelLabel.y - 6 },
      box: boxOf(panel),
      tone: 'ink',
      size,
    });
    return specs;
  }

  dispose(): void {
    this.#observer?.disconnect();
    cancelAnimationFrame(this.#motionFrame);
    this.#machine.dispose();
  }
}
