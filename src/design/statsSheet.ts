import type { Level } from '../ai/level';
import { h } from '../ui/dom';

/**
 * The statistics sheet: two tables set like the results table, numbered on from
 * it, and a line about streaks.
 */

export interface StatsRow {
  readonly level: Level;
  readonly played: number;
  readonly won: number;
  readonly lost: number;
  readonly drawn: number;
}

export interface StatsSheetData {
  readonly levels: readonly StatsRow[];
  readonly all: Omit<StatsRow, 'level'>;
  readonly twoPlayers: {
    readonly played: number;
    readonly light: number;
    readonly dark: number;
    readonly drawn: number;
  };
  readonly streak: number;
  readonly bestStreak: number;
  readonly quickestWin: { readonly moves: number; readonly level: Level } | null;
}

const LEVEL_NAMES: Readonly<Record<Level, string>> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  perfect: 'Perfect',
};

let sheetCount = 0;

function table(number: number, title: string, head: string[], rows: string[][]): HTMLTableElement {
  const row = (cells: string[], header = false) =>
    h(
      'tr',
      {},
      ...cells.map((text, i) =>
        h(
          header || i === 0 ? 'th' : 'td',
          {
            ...(header ? { scope: 'col' } : i === 0 ? { scope: 'row' } : {}),
            ...(i > 0 ? { class: 'results__count' } : {}),
          },
          text,
        ),
      ),
    );
  return h(
    'table',
    { class: 'results stats__table' },
    h(
      'caption',
      { class: 'results__caption' },
      h('span', { class: 'results__number' }, `Table ${number}.`),
      ` ${title}`,
    ),
    h('thead', {}, row(head, true)),
    h('tbody', {}, ...rows.map((cells) => row(cells))),
  );
}

function streakText(data: StatsSheetData): string {
  if (data.all.played === 0) return 'No games against the computer yet.';
  const parts = [`Wins in a row: ${data.streak} (best ${data.bestStreak}).`];
  if (data.quickestWin) {
    const { moves, level } = data.quickestWin;
    parts.push(`Quickest win: ${moves} moves, on ${LEVEL_NAMES[level]}.`);
  }
  return parts.join(' ');
}

/** The sheet's body. The dialog adds the buttons. */
export function statsSheet(data: StatsSheetData): HTMLElement {
  sheetCount += 1;
  const titleId = `stats-${sheetCount}-title`;
  const n = String;
  const computer = table(
    2,
    'Against the computer',
    ['Difficulty', 'Played', 'Won', 'Lost', 'Drawn'],
    [
      ...data.levels.map((r) => [
        LEVEL_NAMES[r.level],
        n(r.played),
        n(r.won),
        n(r.lost),
        n(r.drawn),
      ]),
      ['All', n(data.all.played), n(data.all.won), n(data.all.lost), n(data.all.drawn)],
    ],
  );
  const people = table(
    3,
    'Two players',
    ['Games', 'Light won', 'Dark won', 'Drawn'],
    [
      [
        n(data.twoPlayers.played),
        n(data.twoPlayers.light),
        n(data.twoPlayers.dark),
        n(data.twoPlayers.drawn),
      ],
    ],
  );
  return h(
    'div',
    { class: 'sheet stats', 'data-title': titleId },
    h('p', { class: 'sheet__figure' }, 'Tables 2 and 3'),
    h('h2', { class: 'sheet__title', id: titleId }, 'Statistics'),
    computer,
    h('p', { class: 'stats__note' }, streakText(data)),
    people,
    h('div', { class: 'sheet__actions stats__actions' }),
  );
}
