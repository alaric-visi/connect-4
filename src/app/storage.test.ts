// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { replay } from '../engine';
import { DEFAULT_SETTINGS } from './controller';
import type { Snapshot } from './controller';
import { loadSaved, save } from './storage';

function snapshot(extra: Partial<Snapshot> = {}): Snapshot {
  return {
    game: replay([3, 3, 2], 2),
    settings: { ...DEFAULT_SETTINGS, level: 'hard', humanPlays: 2 },
    phase: 'human-turn',
    score: { wins: { 1: 2, 2: 1 }, draws: 3 },
    lastMove: null,
    ...extra,
  };
}

describe('storage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('remembers the setup, the score and the game in progress', () => {
    save(snapshot());
    const saved = loadSaved();
    expect(saved.settings).toEqual({ ...DEFAULT_SETTINGS, level: 'hard', humanPlays: 2 });
    expect(saved.score).toEqual({ wins: { 1: 2, 2: 1 }, draws: 3 });
    expect(saved.game?.moves).toEqual([3, 3, 2]);
    expect(saved.game?.firstPlayer).toBe(2);
    expect(saved.game?.turn).toBe(1);
  });

  it('starts afresh when nothing is stored', () => {
    expect(loadSaved()).toEqual({ settings: {} });
  });

  it('ignores anything that doesn’t look right', () => {
    localStorage.setItem(
      'connect-four:settings',
      JSON.stringify({ mode: 'online', level: 'impossible', humanPlays: 3, alternate: false }),
    );
    // Seven discs in column 1 is impossible; a negative score too.
    localStorage.setItem(
      'connect-four:game',
      JSON.stringify({ moves: '1111111', firstPlayer: 1, score: { light: -1, dark: 0, draws: 0 } }),
    );
    expect(loadSaved()).toEqual({ settings: { alternate: false } });

    localStorage.setItem('connect-four:settings', '{not json');
    localStorage.setItem('connect-four:game', JSON.stringify({ moves: '48x', firstPlayer: 1 }));
    expect(loadSaved()).toEqual({ settings: {} });
  });

  it('keeps going when storage throws', () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    try {
      expect(() => {
        save(snapshot({ score: { wins: { 1: 9, 2: 9 }, draws: 9 } }));
      }).not.toThrow();
    } finally {
      full.mockRestore();
    }
  });
});
