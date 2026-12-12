import { gameFromNotation, heightOf } from '../../engine';
import type { GameState } from '../../engine';
import type { SceneProps } from '../scene';
import { DEFAULT_SETUP } from '../setupSheet';

/**
 * The mockup screens, as fixed scene props. Each is a real game position in
 * column notation, so the boards are legal and the win boxes are computed.
 * The human plays light (player 1) against the computer throughout.
 */

export interface ScreenSpec {
  readonly id: string;
  readonly title: string;
  readonly note: string;
  readonly device: 'desktop' | 'phone';
  readonly width: number;
  readonly height: number;
  readonly props: SceneProps;
}

const DESKTOP = { device: 'desktop', width: 1440, height: 900 } as const;
const PHONE = { device: 'phone', width: 390, height: 844 } as const;

function results(you: number, computer: number, draws = 0) {
  return {
    results: {
      rows: [
        { name: 'You', player: 1 as const, wins: you },
        { name: 'Computer', player: 2 as const, wins: computer },
      ],
      draws,
    },
    scoreLine: `You ${you} · Computer ${computer} · Draws ${draws}`,
  };
}

function yourTurn(
  game: GameState,
  aim: number,
  caption: string,
): Omit<SceneProps, 'results' | 'scoreLine'> {
  return {
    game,
    carriageColumn: aim,
    aimColumn: aim,
    nextPlayer: 1,
    partLabels: false,
    caption,
    panel: { column: aim, thinking: false, enabled: true },
  };
}

const empty = gameFromNotation('');
const midGame = gameFromNotation('44533624');
const thinking = gameFromNotation('4453362');
const diagonalWin = gameFromNotation('12234334464');
const computerWin = gameFromNotation('16261676');

function moveNumber(game: GameState): number {
  return game.moves.length + 1;
}

function lastColumn(game: GameState): number {
  return game.moves.at(-1) ?? 3;
}

export const SCREENS: readonly ScreenSpec[] = [
  {
    id: 'first-game',
    title: 'First game, with labels',
    note: 'Figure 1’s labels name each part and say how to use it. They fade after your first move, and Help brings them back.',
    ...DESKTOP,
    props: {
      ...yourTurn(empty, 3, 'Move 1. Your turn: choose a column, then drop.'),
      partLabels: true,
      ...results(0, 0),
    },
  },
  {
    id: 'your-turn',
    title: 'Your turn',
    note: 'The normal view. The yellow box marks the aimed column and the dashed ring shows where the disc will land. The dispenser’s window shows a light disc: it’s your turn.',
    ...DESKTOP,
    props: {
      ...yourTurn(midGame, 2, `Move ${moveNumber(midGame)}. Your turn.`),
      ...results(1, 1),
    },
  },
  {
    id: 'thinking',
    title: 'The computer’s turn',
    note: 'The carriage travels while the computer chooses. The display chases round its segments, and the buttons are off until it’s your turn.',
    ...DESKTOP,
    props: {
      game: thinking,
      carriageColumn: 4.45,
      aimColumn: null,
      nextPlayer: 2,
      partLabels: false,
      caption: `Move ${moveNumber(thinking)}. The computer is choosing…`,
      panel: { column: null, thinking: true, enabled: false },
      ...results(1, 1),
    },
  },
  {
    id: 'win',
    title: 'You win',
    note: 'The winning four get a box drawn along the line, labelled like a part. Play again lets the loser start.',
    ...DESKTOP,
    props: {
      game: diagonalWin,
      carriageColumn: lastColumn(diagonalWin),
      aimColumn: null,
      nextPlayer: null,
      partLabels: false,
      caption: `Move ${diagonalWin.moves.length}. You win with a diagonal.`,
      panel: { column: null, thinking: false, enabled: false },
      winLabel: { title: 'Four in a Row', detail: 'You win' },
      showPlayAgain: true,
      ...results(2, 1),
    },
  },
  {
    id: 'setup',
    title: 'Setup',
    note: 'A spec sheet over the scene. Chosen options get a heavier ink box, because yellow can’t be seen on paper.',
    ...DESKTOP,
    props: {
      ...yourTurn(empty, 3, 'Set up a game to start.'),
      aimColumn: null,
      ...results(0, 0),
      sheet: DEFAULT_SETUP,
    },
  },
  {
    id: 'phone-turn',
    title: 'Phone: your turn',
    note: 'The board fills the width; the rail runs off both edges. The control panel sits on the table for one-handed play.',
    ...PHONE,
    props: {
      ...yourTurn(midGame, 2, `Move ${moveNumber(midGame)}. Your turn.`),
      ...results(1, 1),
    },
  },
  {
    id: 'phone-win',
    title: 'Phone: the computer wins',
    note: 'On narrow screens the winning box has no label; the caption says who won. Play again replaces the control panel.',
    ...PHONE,
    props: {
      game: computerWin,
      carriageColumn: lastColumn(computerWin),
      aimColumn: null,
      nextPlayer: null,
      partLabels: false,
      caption: `Move ${computerWin.moves.length}. The computer wins.`,
      panel: { column: null, thinking: false, enabled: false },
      showPlayAgain: true,
      ...results(1, 2),
    },
  },
];

/** Sanity check used by tests: the aimed column in each screen has room. */
export function aimIsPlayable(spec: ScreenSpec): boolean {
  const { aimColumn, game } = spec.props;
  return aimColumn === null || heightOf(game, aimColumn) < 6;
}
