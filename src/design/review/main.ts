import '@fontsource-variable/inter';
import '../design.css';
import './review.css';
import { gameFromNotation } from '../../engine';
import { h } from '../../ui/dom';
import { Apparatus } from '../apparatus';
import { drawCallout } from '../callout';
import { ControlPanel } from '../controlPanel';
import { BOARD, corners, lineBox } from '../geometry';
import { resultsTable } from '../resultsTable';
import { Scene } from '../scene';
import { sevenSegment } from '../sevenSegment';
import { points, s } from '../svg';
import { colour, line, motion, type } from '../tokens';
import type { ColourName } from '../tokens';
import { SCREENS } from './screens';
import type { ScreenSpec } from './screens';

/**
 * The Phase 2 review page: the mockup screens, the parts they're built from,
 * the tokens and the rules. Open /design.html in the dev server.
 *
 * /design.html?screen=<id> shows one screen at its real size and nothing else,
 * for screenshots and for exporting artboards.
 */

const scenes: Scene[] = [];

function mountScene(spec: ScreenSpec): HTMLElement {
  const scene = new Scene();
  scene.render(spec.props);
  scenes.push(scene);
  return scene.element;
}

function artboard(spec: ScreenSpec): HTMLElement {
  const screen = h('div', {
    class: 'artboard__screen',
    style: `width: ${spec.width}px; height: ${spec.height}px`,
  });
  screen.append(mountScene(spec));
  const frame = h('div', { class: `artboard__frame artboard__frame--${spec.device}` }, screen);

  const fit = () => {
    // Not in the page yet (no width): leave it at full size rather than scale it to nothing.
    if (frame.clientWidth === 0) return;
    const scale = Math.min(1, frame.clientWidth / spec.width);
    screen.style.transform = `scale(${scale})`;
    frame.style.height = `${spec.height * scale}px`;
  };
  // Resizing the frame inside the observer's callback would notify it again; wait a frame.
  let pending = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(fit);
  }).observe(frame);
  fit();

  return h(
    'figure',
    { class: `artboard artboard--${spec.device}`, id: spec.id },
    frame,
    h(
      'figcaption',
      { class: 'artboard__caption' },
      h('span', { class: 'artboard__title' }, spec.title),
      h('span', { class: 'artboard__size' }, `${spec.width} × ${spec.height}`),
      h('span', { class: 'artboard__note' }, spec.note),
      h('a', { class: 'artboard__open', href: `?screen=${spec.id}` }, 'Open at full size'),
    ),
  );
}

function section(
  id: string,
  number: string,
  title: string,
  intro: string,
  ...body: Node[]
): HTMLElement {
  return h(
    'section',
    { class: 'review__section', id, 'aria-labelledby': `${id}-heading` },
    h('h2', { id: `${id}-heading` }, h('span', { class: 'review__number' }, number), title),
    h('p', { class: 'review__intro' }, intro),
    ...body,
  );
}

function specimen(
  title: string,
  surface: 'wall' | 'table' | 'paper' | 'board',
  ...content: Node[]
): HTMLElement {
  return h(
    'figure',
    { class: 'specimen' },
    h('div', { class: `specimen__stage specimen__stage--${surface}` }, ...content),
    h('figcaption', { class: 'specimen__caption' }, title),
  );
}

function boardCrop(notation: string, aim: number | null, landing: number | null): SVGSVGElement {
  const game = gameFromNotation(notation);
  const apparatus = new Apparatus('Board detail');
  const last = game.moves.at(-1);
  apparatus.render({
    cells: game.cells,
    carriageColumn: 3,
    aimColumn: aim,
    landingRow: landing,
    nextPlayer: 1,
    lastMove: last === undefined ? null : { col: last, row: (game.heights[last] ?? 1) - 1 },
  });
  const pad = 14;
  apparatus.element.setAttribute(
    'viewBox',
    `${BOARD.x - pad} ${BOARD.y - pad} ${BOARD.width + 2 * pad} ${BOARD.height + 2 * pad}`,
  );
  if (game.outcome.kind === 'win') {
    const box = lineBox(game.outcome.cells);
    if (box) {
      apparatus.element.append(
        s('polygon', {
          points: points(corners(box)),
          fill: 'none',
          stroke: colour.signal,
          'stroke-width': line.stroke,
          'vector-effect': 'non-scaling-stroke',
        }),
      );
    }
  }
  return apparatus.element;
}

function calloutDemo(tone: 'signal' | 'ink'): SVGSVGElement {
  const part = { x: 24, y: 70, width: 110, height: 64 };
  const pad = line.boxPadding;
  const box = {
    cx: part.x + part.width / 2,
    cy: part.y + part.height / 2,
    length: part.width + 2 * pad,
    thickness: part.height + 2 * pad,
    angle: 0,
  };
  const label = { x: 214, y: 76 };
  return s(
    'svg',
    {
      class: 'specimen__svg specimen__svg--callout',
      viewBox: '0 0 340 200',
      role: 'img',
      'aria-label': `${tone} callout example`,
    },
    s('rect', { ...part, rx: 3, fill: tone === 'signal' ? colour.carriage : colour.panel }),
    drawCallout({
      title: tone === 'signal' ? 'Chip Dispenser' : 'Control Panel',
      detail: tone === 'signal' ? 'Wall and board' : 'Table and paper',
      label,
      align: 'start',
      from: { x: label.x - line.labelGap, y: label.y - 6 },
      box,
      tone,
    }),
  );
}

function panelDemo(column: number | null, thinking: boolean, enabled: boolean): HTMLElement {
  const panel = new ControlPanel();
  panel.render({ column, thinking, enabled });
  return panel.element;
}

const SWATCH_GROUPS: readonly { title: string; names: ColourName[] }[] = [
  { title: 'Marks', names: ['signal', 'ink'] },
  {
    title: 'Scene',
    names: ['wallLight', 'wall', 'wallDark', 'table', 'tableShadow', 'tableEdge', 'paper'],
  },
  {
    title: 'Machine',
    names: [
      'board',
      'boardEdge',
      'hole',
      'rail',
      'railLight',
      'railDark',
      'belt',
      'carriage',
      'tube',
      'tubeLight',
      'tubeDark',
    ],
  },
  {
    title: 'Control panel',
    names: ['panel', 'panelEdge', 'screw', 'engraving', 'button', 'buttonRim', 'lcdFace', 'lcdOn'],
  },
  {
    title: 'Discs',
    names: ['discLight', 'discLightRim', 'discDark', 'discDarkRim', 'discDarkRidge'],
  },
  { title: 'Text', names: ['onWall', 'onWallMuted', 'ink', 'inkMuted'] },
];

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function swatches(): HTMLElement {
  return h(
    'div',
    { class: 'swatch-groups' },
    ...SWATCH_GROUPS.map((group) =>
      h(
        'div',
        { class: 'swatch-group' },
        h('h3', {}, group.title),
        h(
          'ul',
          { class: 'swatches' },
          ...group.names.map((name) =>
            h(
              'li',
              { class: 'swatch' },
              h('span', { class: 'swatch__chip', style: `background: ${colour[name]}` }),
              h('span', { class: 'swatch__name' }, name),
              h('code', { class: 'swatch__hex' }, colour[name]),
            ),
          ),
        ),
      ),
    ),
  );
}

function contrastTable(): HTMLElement {
  const pairs: [string, ColourName, ColourName, number][] = [
    ['Text on the wall', 'onWall', 'wallLight', 4.5],
    ['Muted text on the wall', 'onWallMuted', 'wallLight', 4.5],
    ['Text on the table', 'ink', 'table', 4.5],
    ['Muted text on the table', 'inkMuted', 'tableShadow', 4.5],
    ['Text on paper', 'ink', 'paper', 4.5],
    ['Engraving on the panel', 'engraving', 'panel', 4.5],
    ['Display segments', 'lcdOn', 'lcdFace', 4.5],
    ['Yellow marks on the wall', 'signal', 'wallLight', 3],
    ['Yellow marks on the board', 'signal', 'board', 3],
    ['Dark disc’s rim on the board', 'discDarkRim', 'board', 3],
    ['Dark disc against light disc', 'discDark', 'discLight', 3],
  ];
  return h(
    'table',
    { class: 'review-table' },
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        h('th', { scope: 'col' }, 'Pair'),
        h('th', { scope: 'col' }, 'Ratio'),
        h('th', { scope: 'col' }, 'Needs'),
      ),
    ),
    h(
      'tbody',
      {},
      ...pairs.map(([label, fg, bg, needs]) =>
        h(
          'tr',
          {},
          h(
            'th',
            { scope: 'row' },
            h(
              'span',
              {
                class: 'pair-chip',
                style: `background: ${colour[bg]}; color: ${colour[fg]}; border-color: ${colour[fg]}`,
              },
              'Aa',
            ),
            label,
          ),
          h('td', {}, `${contrast(colour[fg], colour[bg]).toFixed(1)}:1`),
          h('td', {}, `${needs}:1`),
        ),
      ),
    ),
  );
}

function typeSpecimens(): HTMLElement {
  const rows: [string, string, number, number, string][] = [
    ['Figure', 'Figure 1', type.figure, 300, 'Top-left of the scene'],
    ['Label', 'Chip Dispenser', type.label, 350, 'A part’s name in a callout, in Title Case'],
    ['Label detail', 'Shows whose disc is next', type.labelDetail, 400, 'The line under a label'],
    ['Caption', 'Fig. 1 — Move 9. Your turn.', type.caption, 350, 'The status line'],
    ['Body', 'Choices, buttons and table rows', type.body, 400, 'Everything else'],
    ['Small', 'Table headings and hints', type.small, 400, 'Never smaller than this'],
  ];
  return h(
    'div',
    { class: 'type-specimens' },
    ...rows.map(([name, sample, size, weight, use]) =>
      h(
        'div',
        { class: 'type-row' },
        h(
          'p',
          { class: 'type-row__meta' },
          h('strong', {}, name),
          ` ${size}px · weight ${weight}`,
          h('br'),
          use,
        ),
        h(
          'p',
          { class: 'type-row__sample', style: `font-size: ${size}px; font-weight: ${weight}` },
          sample,
        ),
      ),
    ),
  );
}

function lineSpecimen(): SVGSVGElement {
  const box = { cx: 120, cy: 90, length: 140, thickness: 80, angle: 0 };
  return s(
    'svg',
    {
      class: 'specimen__svg',
      viewBox: '0 0 440 180',
      role: 'img',
      'aria-label': 'Line and arrow spec',
    },
    s('rect', {
      x: 50 + line.boxPadding + 2,
      y: 50 + line.boxPadding + 2,
      width: 140 - 2 * line.boxPadding - 4,
      height: 80 - 2 * line.boxPadding - 4,
      fill: colour.tableShadow,
    }),
    drawCallout({ box, from: { x: 330, y: 90 }, tone: 'ink' }),
    s(
      'text',
      { x: 300, y: 70, 'font-size': 13, fill: colour.inkMuted, 'text-anchor': 'end' },
      `Arrow ${line.arrowLength} × ${line.arrowWidth}`,
    ),
    s(
      'text',
      { x: 120, y: 30, 'font-size': 13, fill: colour.inkMuted, 'text-anchor': 'middle' },
      `${line.stroke}px lines, ${line.boxPadding}px clear of the part`,
    ),
  );
}

function motionTable(): HTMLElement {
  const rows: [string, string][] = [
    ['Carriage', `${motion.carriagePerColumn} ms per column, ${motion.carriage}`],
    ['Disc falling', `About 180 ms plus 45 ms per row, ${motion.gravity}, with a small settle`],
    ['Labels fading after the first move', `${motion.labelFade} ms`],
    ['Buttons and hovers', `${motion.fast} ms`],
    [
      'Reduced motion',
      'No travel, falling or chasing: the disc appears and the display shows a dash',
    ],
  ];
  return h(
    'table',
    { class: 'review-table' },
    h(
      'tbody',
      {},
      ...rows.map(([what, how]) => h('tr', {}, h('th', { scope: 'row' }, what), h('td', {}, how))),
    ),
  );
}

const RULES = [
  'Yellow only marks things: a label’s box and arrow, the aimed column, where a disc will land, the winning line. It’s never decoration and never a player’s colour.',
  'On light surfaces (the table and paper) marks switch to ink, as the photo does for the control panel.',
  'Parts are named in Title Case, as in Figure 1: “Chip Dispenser”. Everything else is sentence case.',
  'The two discs differ in brightness and in pattern, so they never rely on colour alone.',
  'The status line is a figure caption: “Fig. 1 — Move 9. Your turn.”',
  'No glow and no neon. Gradients only where light falls on a real material: the rail, the tube, the buttons.',
  'Text meets WCAG AA: 4.5:1 for text and 3:1 for marks. The contrast table above is checked by unit tests.',
];

function reviewPage(): HTMLElement {
  const desktop = SCREENS.filter((spec) => spec.device === 'desktop');
  const phone = SCREENS.filter((spec) => spec.device === 'phone');
  const midGame = '44533624';

  return h(
    'main',
    { class: 'review' },
    h(
      'header',
      { class: 'review__header' },
      h('p', { class: 'review__kicker' }, 'Phase 2 · For review'),
      h('h1', {}, 'Figure 1: a design system for Connect Four'),
      h(
        'p',
        { class: 'review__lede' },
        'The game as a labelled photograph of a real machine: a perforated rail with a sliding carriage, a chip dispenser, the board and a control panel. Everything is grey except one yellow, used only to mark things. These mockups are drawn by the project’s own components, so what you approve here is what Phase 3 builds on.',
      ),
      h(
        'nav',
        { class: 'review__nav', 'aria-label': 'Sections' },
        h('a', { href: '#screens' }, '1 Screens'),
        h('a', { href: '#parts' }, '2 Parts'),
        h('a', { href: '#tokens' }, '3 Tokens'),
        h('a', { href: '#rules' }, '4 Rules'),
      ),
    ),
    section(
      'screens',
      '1',
      'Screens',
      'Seven states at desktop and phone sizes. You play light against the computer. Phase 3 replaces the flat drawing of the machine with a 3D model laid out from the same geometry.',
      h('div', { class: 'artboards artboards--desktop' }, ...desktop.map(artboard)),
      h('div', { class: 'artboards artboards--phone' }, ...phone.map(artboard)),
    ),
    section(
      'parts',
      '2',
      'Parts',
      'The components the screens are made from. Each is a TypeScript module in src/design.',
      h(
        'div',
        { class: 'specimens' },
        specimen(
          'Discs and marks. Light: smooth with one fine ring. Dark: pale rim and two ridges. A dot marks the last move; the yellow box is the aimed column and the dashed ring is where the disc will land.',
          'wall',
          boardCrop(midGame, 2, 2),
        ),
        specimen(
          'A win. The box follows the line, so diagonals get a slanted box. Other discs stay as they are: dimming a light disc makes it look dark.',
          'wall',
          boardCrop('12234334464', null, null),
        ),
        specimen(
          'Callout on the wall or board: yellow box and arrow, white text.',
          'wall',
          calloutDemo('signal'),
        ),
        specimen('Callout on the table or paper: everything in ink.', 'table', calloutDemo('ink')),
        specimen(
          'Control panel: your turn, with the carriage over column 4.',
          'table',
          panelDemo(3, false, true),
        ),
        specimen(
          'Control panel: the computer is choosing. The display chases and the buttons are off.',
          'table',
          panelDemo(null, true, false),
        ),
        specimen(
          'The display’s glyphs: columns 1 to 7, and a dash for none.',
          'table',
          h(
            'div',
            { class: 'glyphs' },
            ...['1', '2', '3', '4', '5', '6', '7', '-'].map((char) =>
              h('span', { class: 'control-panel__window' }, sevenSegment(char)),
            ),
          ),
        ),
        specimen(
          'Results, set like a table in a paper.',
          'table',
          resultsTable(
            [
              { name: 'You', player: 1, wins: 2 },
              { name: 'Computer', player: 2, wins: 1 },
            ],
            0,
          ),
        ),
        specimen(
          'Toolbar on the wall: text buttons, underlined on hover.',
          'wall',
          h(
            'div',
            { class: 'toolbar toolbar--static' },
            h('button', { type: 'button', class: 'text-button' }, 'Undo'),
            h('button', { type: 'button', class: 'text-button' }, 'New game'),
            h('button', { type: 'button', class: 'text-button' }, 'Settings'),
          ),
        ),
        specimen(
          'On the table: the caption, and buttons for the end of a game.',
          'table',
          h(
            'div',
            { class: 'stack' },
            h(
              'p',
              { class: 'caption' },
              h('span', { class: 'caption__figure' }, 'Fig. 1'),
              ' — Move 11. You win with a diagonal.',
            ),
            h(
              'div',
              { class: 'scene__actions scene__actions--static' },
              h('button', { type: 'button', class: 'button button--primary' }, 'Play again'),
              h('button', { type: 'button', class: 'button' }, 'Change settings'),
              h('button', { type: 'button', class: 'button button--text' }, 'Cancel'),
            ),
          ),
        ),
      ),
    ),
    section(
      'tokens',
      '3',
      'Tokens',
      'Colours were measured from the Figure 1 photo, including the annotation yellow, #EBDB49. They live in src/design/tokens.ts and tokens.css, and a test keeps the two in step.',
      swatches(),
      h('h3', { class: 'review__subhead' }, 'Contrast'),
      contrastTable(),
      h('h3', { class: 'review__subhead' }, 'Type'),
      h(
        'p',
        { class: 'review__intro' },
        'Inter, bundled with the app, standing in for the photo’s Helvetica. Light weights for large text; never below 13px.',
      ),
      typeSpecimens(),
      h('h3', { class: 'review__subhead' }, 'Lines and arrows'),
      specimen(
        'Boxes and arrows share one weight. The arrowhead is a solid triangle that touches the box.',
        'paper',
        lineSpecimen(),
      ),
      h('h3', { class: 'review__subhead' }, 'Motion'),
      motionTable(),
    ),
    section(
      'rules',
      '4',
      'Rules',
      'What keeps the look consistent as the game grows.',
      h('ol', { class: 'rules' }, ...RULES.map((rule) => h('li', {}, rule))),
    ),
  );
}

function singleScreen(spec: ScreenSpec): HTMLElement {
  document.documentElement.classList.add('single-screen');
  const holder = h('div', {
    class: 'single-screen__holder',
    style: `width: ${spec.width}px; height: ${spec.height}px`,
  });
  holder.append(mountScene(spec));
  return holder;
}

const root = document.querySelector<HTMLElement>('#design');
if (!root) throw new Error('Missing #design element in design.html');

const requested = new URLSearchParams(location.search).get('screen');
const spec = SCREENS.find((screen) => screen.id === requested);
root.replaceChildren(spec ? singleScreen(spec) : reviewPage());

for (const scene of scenes) scene.observe();
// Panel sizes depend on the font; lay the labels out again once it's in.
void document.fonts.ready.then(() => {
  for (const scene of scenes) scene.layout();
  document.documentElement.dataset.ready = 'true';
});
