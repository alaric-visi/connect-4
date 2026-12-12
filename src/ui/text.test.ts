import { describe, expect, it } from 'vitest';
import { createGame, gameFromNotation, replay } from '../engine';
import type { GameState } from '../engine';
import { DEFAULT_SETTINGS } from '../app/controller';
import type { Phase, Settings, Snapshot } from '../app/controller';
import {
  announcement,
  captionText,
  columnLabel,
  lineName,
  refusalText,
  scoreText,
  statusText,
  winnerText,
} from './text';

const TWO_PLAYERS: Settings = { ...DEFAULT_SETTINGS, mode: 'two-players' };
const VS_COMPUTER: Settings = { ...DEFAULT_SETTINGS, mode: 'vs-computer', humanPlays: 1 };

function snapshot(
  game: GameState,
  settings: Settings,
  phase: Phase = 'human-turn',
  extra: Partial<Snapshot> = {},
): Snapshot {
  return {
    game,
    settings,
    phase,
    score: { wins: { 1: 0, 2: 0 }, draws: 0 },
    lastMove: null,
    ...extra,
  };
}

describe('statusText', () => {
  it('says whose turn it is', () => {
    expect(statusText(snapshot(createGame(), TWO_PLAYERS))).toBe('Light’s turn.');
    expect(statusText(snapshot(replay([3]), TWO_PLAYERS))).toBe('Dark’s turn.');
    expect(statusText(snapshot(createGame(), VS_COMPUTER))).toBe('Your turn.');
    expect(statusText(snapshot(replay([3]), VS_COMPUTER, 'computer-turn'))).toBe(
      'The computer is choosing…',
    );
  });

  it('shows the computer choosing while the human’s disc is still landing', () => {
    expect(statusText(snapshot(replay([3]), VS_COMPUTER, 'animating'))).toBe(
      'The computer is choosing…',
    );
  });

  it('names the winner and the kind of line', () => {
    const column = replay([0, 1, 0, 1, 0, 1, 0]);
    expect(statusText(snapshot(column, TWO_PLAYERS, 'over'))).toBe('Light wins with a column.');
    expect(statusText(snapshot(column, VS_COMPUTER, 'over'))).toBe('You win with a column.');
    expect(statusText(snapshot(column, { ...VS_COMPUTER, humanPlays: 2 }, 'over'))).toBe(
      'The computer wins with a column.',
    );
  });

  it('calls a full board a draw', () => {
    const draw = gameFromNotation('544444433333355555222222666666111117777771');
    expect(statusText(snapshot(draw, TWO_PLAYERS, 'over'))).toBe('Draw. The board is full.');
  });
});

describe('lineName', () => {
  it.each([
    [[0, 0, 1, 1, 2, 2, 3], 'a row'],
    [[0, 1, 0, 1, 0, 1, 0], 'a column'],
    [[0, 1, 1, 2, 3, 2, 2, 3, 3, 5, 3], 'a diagonal'],
  ])('%j is %s', (moves, name) => {
    expect(lineName(replay(moves))).toBe(name);
  });
});

describe('captionText', () => {
  it('numbers the move about to be made', () => {
    expect(captionText(snapshot(createGame(), VS_COMPUTER))).toBe('Move 1. Your turn.');
    expect(captionText(snapshot(replay([3, 3]), VS_COMPUTER))).toBe('Move 3. Your turn.');
  });

  it('numbers the last move once the game is over', () => {
    const won = replay([0, 1, 0, 1, 0, 1, 0]);
    expect(captionText(snapshot(won, VS_COMPUTER, 'over'))).toBe('Move 7. You win with a column.');
  });
});

describe('winnerText', () => {
  it('is empty until someone wins', () => {
    expect(winnerText(snapshot(createGame(), VS_COMPUTER))).toBe('');
  });

  it('uses disc names with two players', () => {
    const won = replay([6, 0, 6, 0, 6, 0, 5, 0]);
    expect(winnerText(snapshot(won, TWO_PLAYERS, 'over'))).toBe('Dark wins');
  });
});

describe('announcement', () => {
  it('says which column was just played', () => {
    const text = announcement(
      snapshot(replay([3]), TWO_PLAYERS, 'human-turn', {
        lastMove: { player: 1, at: { col: 3, row: 0 }, by: 'human', moveNumber: 1 },
      }),
    );
    expect(text).toBe('Light played column 4. Dark’s turn.');
  });
});

describe('refusalText', () => {
  it('says why a disc wasn’t dropped', () => {
    const full = replay([0, 0, 0, 0, 0, 0]);
    expect(refusalText(snapshot(full, TWO_PLAYERS), 0)).toBe('Column 1 is full.');
    expect(refusalText(snapshot(replay([3]), VS_COMPUTER, 'computer-turn'), 2)).toBe(
      'Wait for the computer’s move.',
    );
    // The human's disc is still falling, and the computer moves next.
    expect(refusalText(snapshot(replay([3]), VS_COMPUTER, 'animating'), 2)).toBe(
      'Wait for the computer’s move.',
    );
    expect(refusalText(snapshot(gameFromNotation('1212121'), TWO_PLAYERS, 'over'), 2)).toBe(
      'The game is over. Press N for a new game.',
    );
  });
});

describe('columnLabel', () => {
  it('describes an empty column', () => {
    expect(columnLabel(createGame(), 0, TWO_PLAYERS)).toBe('Column 1, empty.');
  });

  it('lists discs from the bottom', () => {
    expect(columnLabel(replay([3, 3, 3]), 3, VS_COMPUTER)).toBe(
      'Column 4, 3 spaces left. Bottom to top: You, Computer, You.',
    );
    expect(columnLabel(replay([3, 3, 3, 3, 3]), 3, TWO_PLAYERS)).toMatch(/^Column 4, 1 space left/);
  });

  it('says when a column is full', () => {
    expect(columnLabel(replay([6, 6, 6, 6, 6, 6]), 6, TWO_PLAYERS)).toMatch(/^Column 7, full\./);
  });
});

describe('scoreText', () => {
  it('uses names that fit the mode', () => {
    const score = { wins: { 1: 2, 2: 1 }, draws: 1 } as const;
    expect(scoreText({ score, settings: TWO_PLAYERS })).toBe('Light 2 · Dark 1 · Draws 1');
    expect(scoreText({ score, settings: { ...VS_COMPUTER, humanPlays: 2 } })).toBe(
      'You 1 · Computer 2 · Draws 1',
    );
  });
});
