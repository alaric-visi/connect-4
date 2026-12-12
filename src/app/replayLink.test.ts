import { describe, expect, it } from 'vitest';
import { readReplayLink, replayLink, withoutReplay } from './replayLink';

describe('replay links', () => {
  it('round-trips a game, with Dark first when it was', () => {
    const link = replayLink(
      { moves: [3, 3, 4, 2], firstPlayer: 2 },
      'https://example.com/c4/?x=1#y',
    );
    expect(link).toBe('https://example.com/c4/?replay=4453&first=dark');
    expect(readReplayLink(new URL(link).search)).toEqual({ moves: [3, 3, 4, 2], firstPlayer: 2 });
    expect(readReplayLink('?replay=44')).toEqual({ moves: [3, 3], firstPlayer: 1 });
  });

  it('ignores links that aren’t a legal game', () => {
    expect(readReplayLink('')).toBeNull();
    expect(readReplayLink('?replay=')).toBeNull();
    expect(readReplayLink('?replay=48')).toBeNull(); // no column 8
    expect(readReplayLink('?replay=1111111')).toBeNull(); // seven in one column
    expect(readReplayLink('?replay=12121212')).toBeNull(); // a move after the win
  });

  it('removes the replay from an address, keeping the rest', () => {
    expect(withoutReplay('https://example.com/?replay=44&first=dark&renderer=svg')).toBe(
      'https://example.com/?renderer=svg',
    );
  });
});
