import type { Player } from '../engine';
import { DISC_R, HOLE_R } from './geometry';
import { s, uniqueId } from './svg';
import { colour } from './tokens';

/**
 * The two discs. They differ in brightness and in pattern, so they can be told
 * apart without colour vision or in poor light:
 *
 * - Light: a smooth, pale face with one fine moulded ring.
 * - Dark: a charcoal face with a pale rim and two raised ridges.
 *
 * Both draw centred on (0, 0) with radius `DISC_R`. Only the part inside
 * `HOLE_R` shows through the board, so the visible rings sit inside that.
 */

export function discDefs(prefix: string): SVGDefsElement {
  return s(
    'defs',
    {},
    s(
      'radialGradient',
      { id: `${prefix}-light-face`, cx: '38%', cy: '34%', r: '75%' },
      s('stop', { offset: '0%', 'stop-color': '#fbfaf7' }),
      s('stop', { offset: '100%', 'stop-color': colour.discLight }),
    ),
    s(
      'radialGradient',
      { id: `${prefix}-dark-face`, cx: '38%', cy: '34%', r: '75%' },
      s('stop', { offset: '0%', 'stop-color': '#62625c' }),
      s('stop', { offset: '100%', 'stop-color': colour.discDark }),
    ),
    s(
      'g',
      { id: `${prefix}-disc-1` },
      s('circle', { r: DISC_R, fill: `url(#${prefix}-light-face)` }),
      s('circle', {
        r: HOLE_R - 3.5,
        fill: 'none',
        stroke: colour.discLightRim,
        'stroke-width': 4,
      }),
      s('circle', { r: HOLE_R * 0.6, fill: 'none', stroke: '#dddcd6', 'stroke-width': 1.5 }),
    ),
    s(
      'g',
      { id: `${prefix}-disc-2` },
      s('circle', { r: DISC_R, fill: `url(#${prefix}-dark-face)` }),
      s('circle', {
        r: HOLE_R - 3.5,
        fill: 'none',
        stroke: colour.discDarkRim,
        'stroke-width': 4,
      }),
      s('circle', {
        r: HOLE_R * 0.7,
        fill: 'none',
        stroke: colour.discDarkRidge,
        'stroke-width': 3,
      }),
      s('circle', {
        r: HOLE_R * 0.42,
        fill: 'none',
        stroke: colour.discDarkRidge,
        'stroke-width': 3,
      }),
    ),
  );
}

export function useDisc(prefix: string, player: Player, x: number, y: number): SVGUseElement {
  return s('use', { href: `#${prefix}-disc-${player}`, x, y });
}

/** A standalone disc icon, for legends, the results table and the setup sheet. */
export function discIcon(player: Player, size = 20): SVGSVGElement {
  const prefix = uniqueId(`icon-${player}`);
  const r = HOLE_R + 6;
  return s(
    'svg',
    {
      class: 'disc-icon',
      width: size,
      height: size,
      viewBox: `${-r} ${-r} ${2 * r} ${2 * r}`,
      'aria-hidden': 'true',
      focusable: 'false',
    },
    discDefs(prefix),
    s('use', { href: `#${prefix}-disc-${player}` }),
    // A ring of board around the disc, so a light disc shows on a light page.
    s('circle', { r: HOLE_R + 3, fill: 'none', stroke: colour.board, 'stroke-width': 6 }),
  );
}
