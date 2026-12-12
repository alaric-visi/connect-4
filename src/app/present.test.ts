// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createGame, replay } from '../engine';
import type { GameState } from '../engine';
import { DEFAULT_SETTINGS } from './controller';
import type { Phase, Settings, Snapshot } from './controller';
import { replayProps, sceneProps } from './present';
import type { UiState } from './present';
import { readSettings } from './settingsDialog';
import { setupSheet } from '../design/setupSheet';

const UI = { aim: 2, carriage: 2, partLabels: false, touch: false, armed: null };
const all = () => true;

function snapshot(game: GameState, phase: Phase, settings: Partial<Settings> = {}): Snapshot {
  return {
    game,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    phase,
    score: { wins: { 1: 2, 2: 1 }, draws: 3 },
    lastMove: null,
  };
}

describe('sceneProps', () => {
  it('shows the aim and a working panel on a person’s turn', () => {
    const props = sceneProps(snapshot(createGame(), 'human-turn'), UI, all);
    expect(props.aimColumn).toBe(2);
    expect(props.panel).toEqual({ column: 2, thinking: false, enabled: true });
    expect(props.nextPlayer).toBe(1);
    expect(props.caption).toBe('Move 1. Your turn.');
  });

  it('hides the aim and turns the panel off while the computer chooses', () => {
    const props = sceneProps(snapshot(replay([3]), 'computer-turn'), { ...UI, carriage: 5 }, all);
    expect(props.aimColumn).toBeNull();
    expect(props.carriageColumn).toBe(5);
    expect(props.panel).toEqual({ column: null, thinking: true, enabled: false });
  });

  it('marks the win and offers Play again only once the disc has landed', () => {
    const won = replay([0, 1, 0, 1, 0, 1, 0]);
    const landing = sceneProps(snapshot(won, 'animating'), UI, all);
    expect(landing.showWin).toBe(false);
    expect(landing.showPlayAgain).toBe(false);

    const over = sceneProps(snapshot(won, 'over'), UI, all);
    expect(over.showWin).toBe(true);
    expect(over.showPlayAgain).toBe(true);
    expect(over.nextPlayer).toBeNull();
    expect(over.winLabel).toEqual({ title: 'Four in a Row', detail: 'You win' });
  });

  it('lists the human first in the results, whichever colour they play', () => {
    const props = sceneProps(snapshot(createGame(), 'human-turn', { humanPlays: 2 }), UI, all);
    expect(props.results.rows.map((row) => [row.name, row.player, row.wins])).toEqual([
      ['You', 2, 1],
      ['Computer', 1, 2],
    ]);
    expect(props.results.draws).toBe(3);
  });

  it('names players by disc with two players', () => {
    const props = sceneProps(
      snapshot(createGame(), 'human-turn', { mode: 'two-players' }),
      UI,
      all,
    );
    expect(props.results.rows.map((row) => row.name)).toEqual(['Light', 'Dark']);
    expect(props.scoreLine).toBe('Light 2 · Dark 1 · Draws 3');
  });

  it('tells touch users to tap again once a column is aimed', () => {
    const props = sceneProps(
      snapshot(replay([3, 3]), 'human-turn'),
      { ...UI, touch: true, armed: 4 },
      all,
    );
    expect(props.caption).toBe('Move 3. Tap column 5 again to drop.');
    expect(props.touch).toBe(true);
  });

  it('explains tapping on a first game with touch', () => {
    const props = sceneProps(
      snapshot(createGame(), 'human-turn'),
      { ...UI, touch: true, partLabels: true },
      all,
    );
    expect(props.caption).toBe('Move 1. Tap a column to aim, then tap it again to drop.');
  });

  it('keeps the usual caption for touch when it isn’t the person’s turn', () => {
    const props = sceneProps(
      snapshot(replay([3]), 'computer-turn'),
      { ...UI, touch: true, armed: 4 },
      all,
    );
    expect(props.caption).toBe('Move 2. The computer is choosing…');
  });

  it('names the difficulty under the title', () => {
    expect(sceneProps(snapshot(createGame(), 'human-turn'), UI, () => true).subtitle).toBe(
      'Medium difficulty',
    );
    const perfect = snapshot(createGame(), 'human-turn', { level: 'perfect' });
    expect(sceneProps(perfect, UI, () => true).subtitle).toBe('Perfect difficulty');
    const people = snapshot(createGame(), 'human-turn', { mode: 'two-players' });
    expect(sceneProps(people, UI, () => true).subtitle).toBe('Two players');
  });

  it('labels every column and marks the ones that can’t take a disc', () => {
    const props = sceneProps(snapshot(createGame(), 'human-turn'), UI, (col) => col !== 6);
    expect(props.columns?.labels).toHaveLength(7);
    expect(props.columns?.labels[0]).toBe('Column 1, empty.');
    expect(props.columns?.disabled).toEqual([false, false, false, false, false, false, true]);
  });
});

describe('game over', () => {
  it('offers Play again, Share replay and Change settings, and says when the link is copied', () => {
    const over = snapshot(replay([0, 1, 0, 1, 0, 1, 0]), 'over', { mode: 'two-players' });
    const labels = (ui: UiState = UI) =>
      sceneProps(over, ui, () => false).actions?.map((a) => a.label);
    expect(labels()).toEqual(['Play again', 'Share replay', 'Change settings']);
    expect(labels({ ...UI, shared: true })).toEqual([
      'Play again',
      'Link copied',
      'Change settings',
    ]);
  });
});

describe('replayProps', () => {
  const moves = [0, 1, 0, 1, 0, 1, 0];
  const watching = (step: number, playing = false) =>
    replayProps(snapshot(createGame(), 'human-turn'), { moves, firstPlayer: 1, step, playing }, UI);

  it('shows the board as it was after each move, named by disc', () => {
    const props = watching(3);
    expect(props.game.moves).toEqual([0, 1, 0]);
    expect(props.caption).toBe('Replay: move 3 of 7. Light played column 1.');
    expect(props.subtitle).toBe('Replay');
    expect(props.columns?.disabled.every(Boolean)).toBe(true);
    expect(watching(0).caption).toBe('Replay: 7 moves.');
  });

  it('marks the win at the end', () => {
    const props = watching(7);
    expect(props.caption).toBe(
      'Replay: move 7 of 7. Light played column 1. Light wins with a column.',
    );
    expect(props.showWin).toBe(true);
  });

  it('labels Play as Pause while playing, and Watch again at the end', () => {
    const play = (step: number, playing: boolean) =>
      watching(step, playing).actions?.find((a) => a.id === 'replay-play')?.label;
    expect(play(2, false)).toBe('Play');
    expect(play(2, true)).toBe('Pause');
    expect(play(7, false)).toBe('Watch again');
  });
});

describe('readSettings', () => {
  function form(values: Record<string, string>): HTMLFormElement {
    const sheet = setupSheet(
      Object.entries(values).map(([name, value]) => ({
        name,
        legend: name,
        selected: value,
        choices: [{ value, label: value }],
      })),
    );
    document.body.append(sheet);
    return sheet;
  }

  it('reads a game against the computer', () => {
    expect(
      readSettings(
        form({ opponent: 'computer', difficulty: 'hard', colour: '2', first: 'computer' }),
      ),
    ).toEqual({
      mode: 'vs-computer',
      level: 'hard',
      humanPlays: 2,
      alternate: false,
      firstPlayer: 1,
    });
  });

  it('starts with the human when taking turns against the computer', () => {
    expect(readSettings(form({ opponent: 'computer', colour: '1', first: 'alternate' }))).toEqual({
      mode: 'vs-computer',
      humanPlays: 1,
      alternate: true,
      firstPlayer: 1,
    });
  });

  it('reads a two-player game', () => {
    expect(readSettings(form({ opponent: 'person', first: '2' }))).toEqual({
      mode: 'two-players',
      alternate: false,
      firstPlayer: 2,
    });
  });
});
