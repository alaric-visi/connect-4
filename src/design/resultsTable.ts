import type { Player } from '../engine';
import { h } from '../ui/dom';
import { discIcon } from './discs';

/**
 * The score, set like a table in a paper: "Table 1. Results", with heavier
 * rules above and below and a hairline under the header.
 */

export interface ResultsRow {
  readonly name: string;
  /** Shows that player's disc beside the name. */
  readonly player?: Player;
  readonly wins: number;
}

export function resultsTable(rows: readonly ResultsRow[], draws: number): HTMLTableElement {
  const row = (cells: Node[]) => h('tr', {}, ...cells);
  return h(
    'table',
    { class: 'results' },
    h(
      'caption',
      { class: 'results__caption' },
      h('span', { class: 'results__number' }, 'Table 1.'),
      ' Results',
    ),
    h(
      'thead',
      {},
      row([
        h('th', { scope: 'col' }, 'Player'),
        h('th', { scope: 'col', class: 'results__count' }, 'Wins'),
      ]),
    ),
    h(
      'tbody',
      {},
      ...rows.map((r) =>
        row([
          h('th', { scope: 'row' }, ...(r.player ? [discIcon(r.player, 16), ' '] : []), r.name),
          h('td', { class: 'results__count' }, String(r.wins)),
        ]),
      ),
      row([
        h('th', { scope: 'row', class: 'results__draws' }, 'Draws'),
        h('td', { class: 'results__count' }, String(draws)),
      ]),
    ),
  );
}
