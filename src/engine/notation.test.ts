import { describe, expect, it } from 'vitest';
import { IllegalMoveError, replay } from './game';
import { NotationError, gameFromNotation, parseNotation, toNotation } from './notation';

describe('notation', () => {
  it('writes columns as 1-based digits', () => {
    expect(toNotation([3, 3, 4, 2])).toBe('4453');
    expect(toNotation([])).toBe('');
  });

  it('round-trips', () => {
    const moves = [0, 6, 3, 3, 2, 5, 1];
    expect(parseNotation(toNotation(moves))).toEqual(moves);
  });

  it('ignores surrounding whitespace', () => {
    expect(parseNotation('  44 \n')).toEqual([3, 3]);
  });

  it.each([
    ['0', 0],
    ['8', 0],
    ['44a', 2],
    ['4 4', 1],
  ])('rejects %j at position %i', (text, position) => {
    expect(() => parseNotation(text)).toThrow(NotationError);
    try {
      parseNotation(text);
    } catch (error) {
      expect((error as NotationError).position).toBe(position);
    }
  });

  it('replays a game', () => {
    expect(gameFromNotation('4453', 2)).toEqual(replay([3, 3, 4, 2], 2));
  });

  it('rejects an impossible game', () => {
    expect(() => gameFromNotation('1111111')).toThrow(IllegalMoveError);
  });
});
