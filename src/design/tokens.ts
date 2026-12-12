/**
 * Design tokens, taken from "Figure 1": a labelled black-and-white photograph of a
 * Connect Four machine, with yellow boxes and arrows pointing at its parts.
 *
 * Colours were measured from the photo, then nudged where text needed to pass
 * WCAG AA contrast. `tokens.css` holds the same values as CSS custom properties;
 * `tokens.test.ts` fails if the two drift apart. Use these from TypeScript (SVG,
 * canvas, Three.js materials) and the CSS properties from stylesheets.
 *
 * The one rule that matters most: yellow (`signal`) only ever marks something,
 * like a label's box and arrow, the column being aimed at or the winning line.
 * It is never decoration and never a player's colour. On light surfaces, where
 * yellow can't be seen, marks switch to `ink`, as the photo does for the control
 * panel.
 */
export const colour = {
  /** Annotation yellow, measured from Figure 1 (#EBDB49). */
  signal: '#ebdb49',

  /** Concrete wall behind the machine: lit upper-left to shadowed lower-right. */
  wallLight: '#696865',
  wall: '#5a5957',
  wallDark: '#4c4b49',
  /** The table the machine stands on. */
  table: '#e2e1dc',
  tableShadow: '#d3d2cc',
  tableEdge: '#bdbcb6',
  /** Sheets laid over the scene, such as setup. */
  paper: '#f5f4f0',

  board: '#1d1d1c',
  boardEdge: '#2e2e2c',
  hole: '#060606',
  rail: '#a3a3a0',
  railLight: '#c2c2bf',
  railDark: '#7c7c79',
  belt: '#232321',
  carriage: '#141412',
  tube: '#5a5a58',
  tubeLight: '#7d7d7a',
  tubeDark: '#3c3c3a',

  panel: '#575754',
  panelEdge: '#444441',
  screw: '#a9a8a3',
  engraving: '#dddcd6',
  button: '#2c2c2a',
  buttonRim: '#1a1a19',
  lcdFace: '#c8c8c1',
  lcdOn: '#1a1a19',

  discLight: '#eeede8',
  discLightRim: '#cfcec7',
  discDark: '#55554f',
  discDarkRim: '#8e8e88',
  discDarkRidge: '#6a6a64',

  /** Text on the wall: 5.6:1 or better on `wallLight`. */
  onWall: '#ffffff',
  onWallMuted: '#ecebe6',
  /** Text on the table and paper: 12:1 or better. */
  ink: '#151515',
  inkMuted: '#4e4d49',
} as const;

export type ColourName = keyof typeof colour;

export const font = {
  family: "'Inter Variable', 'Helvetica Neue', Helvetica, Arial, sans-serif",
  weight: { light: 300, book: 350, regular: 400, medium: 500 },
} as const;

/** Type sizes in px. Labels on parts are Title Case, as in the photo; everything else is sentence case. */
export const type = {
  /** "Figure 1". */
  figure: 72,
  /** A part's name in a callout: "Linear Actuator". */
  label: 20,
  /** The line under a label: "Arrow keys or hover to aim". */
  labelDetail: 14,
  /** The status line: "Fig. 1 — Move 9. Your turn." */
  caption: 17,
  body: 16,
  small: 13,
} as const;

/** Annotation drawing, in px at 1x. */
export const line = {
  /** Boxes and arrows. */
  stroke: 2,
  /** Gap between a box and the thing it marks. */
  boxPadding: 8,
  /** Arrowhead: a filled triangle. */
  arrowLength: 13,
  arrowWidth: 11,
  /** Space between label text and the start of its arrow. */
  labelGap: 10,
  /** Rules in tables. */
  hairline: 1,
  rule: 1.5,
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radius = { machined: 2, panel: 4 } as const;

/** Durations in ms and CSS easing curves. */
export const motion = {
  fast: 120,
  base: 220,
  slow: 420,
  /** Labels fading out after the first move. */
  labelFade: 600,
  /** Carriage travel per column. */
  carriagePerColumn: 90,
  /** Accelerating, like a falling disc. */
  gravity: 'cubic-bezier(0.55, 0, 1, 0.45)',
  /** The carriage starting and stopping on its belt. */
  carriage: 'cubic-bezier(0.4, 0, 0.2, 1)',
  out: 'cubic-bezier(0.2, 0, 0, 1)',
} as const;

/** "wallLight" → "--c-wall-light" */
export function cssVar(name: ColourName): string {
  return `--c-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}
