// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { Level } from '../ai/level';
import { replay } from '../engine';
import type { GameState } from '../engine';
import { DEFAULT_SETTINGS } from './controller';
import type { Settings, Snapshot } from './controller';
import { StatsRecorder, clearStats, loadGames, summarize } from './stats';
import type { FinishedGame } from './stats';

function snap(game: GameState, settings: Partial<Settings> = {}): Snapshot {
  return {
    game,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    phase: game.outcome.kind === 'in-progress' ? 'human-turn' : 'over',
    score: { wins: { 1: 0, 2: 0 }, draws: 0 },
    lastMove: null,
  };
}

const WIN = [0, 1, 0, 1, 0, 1, 0]; // Light wins in column 1

const vs = (level: Level, result: 'won' | 'lost' | 'drawn', moves = 20): FinishedGame => ({
  mode: 'vs-computer',
  level,
  result,
  moves,
  key: `${level}${result}${String(moves)}`,
});

describe('summarize', () => {
  it('counts results by difficulty, with a total', () => {
    const s = summarize([vs('easy', 'won'), vs('easy', 'lost'), vs('hard', 'drawn')]);
    expect(s.levels.find((r) => r.level === 'easy')).toEqual({
      level: 'easy',
      played: 2,
      won: 1,
      lost: 1,
      drawn: 0,
    });
    expect(s.all).toEqual({ played: 3, won: 1, lost: 1, drawn: 1 });
  });

  it('tracks winning streaks and the quickest win', () => {
    const s = summarize([
      vs('medium', 'won', 15),
      vs('medium', 'won', 11),
      vs('hard', 'won', 25),
      vs('hard', 'lost'),
      vs('easy', 'won', 9),
    ]);
    expect(s.streak).toBe(1);
    expect(s.bestStreak).toBe(3);
    expect(s.quickestWin).toEqual({ moves: 9, level: 'easy' });
  });

  it('counts two-player games separately', () => {
    const s = summarize([
      { mode: 'two-players', winner: 'light', moves: 7, key: 'a' },
      { mode: 'two-players', winner: null, moves: 42, key: 'b' },
    ]);
    expect(s.twoPlayers).toEqual({ played: 2, light: 1, dark: 0, drawn: 1 });
    expect(s.all.played).toBe(0);
  });
});

describe('StatsRecorder', () => {
  beforeEach(() => {
    clearStats();
  });

  it('records a finished game once, from the person’s side', () => {
    const recorder = new StatsRecorder();
    recorder.observe(snap(replay(WIN.slice(0, 6)), { level: 'hard', humanPlays: 1 }));
    recorder.observe(snap(replay(WIN), { level: 'hard', humanPlays: 1 }));
    expect(loadGames()).toEqual([
      { mode: 'vs-computer', level: 'hard', result: 'won', moves: 7, key: '1:1212121' },
    ]);
  });

  it('forgets the game when its last move is undone, but not when a new game starts', () => {
    const recorder = new StatsRecorder();
    const people = { mode: 'two-players' as const };
    recorder.observe(snap(replay(WIN.slice(0, 6)), people));
    recorder.observe(snap(replay(WIN), people));
    recorder.observe(snap(replay([]), people));
    expect(loadGames()).toHaveLength(1);

    recorder.observe(snap(replay(WIN.slice(0, 6)), people));
    recorder.observe(snap(replay(WIN), people));
    expect(loadGames()).toHaveLength(2);
    recorder.observe(snap(replay(WIN.slice(0, 6)), people));
    expect(loadGames()).toHaveLength(1);
  });

  it('doesn’t count a finished game again when it’s restored on a later visit', () => {
    const recorder = new StatsRecorder();
    recorder.observe(snap(replay(WIN)));
    expect(loadGames()).toHaveLength(0);
  });

  it('ignores stored data that doesn’t look right', () => {
    localStorage.setItem('connect-four:stats', JSON.stringify([{ mode: 'chess' }, 3, null]));
    expect(loadGames()).toEqual([]);
    localStorage.setItem('connect-four:stats', 'not json');
    expect(loadGames()).toEqual([]);
  });
});
