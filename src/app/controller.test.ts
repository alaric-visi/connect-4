import { describe, expect, it, vi } from 'vitest';
import { replay } from '../engine';
import type { GameState } from '../engine';
import type { Level } from '../ai/level';
import type { Opponent } from '../ai/opponent';
import { GameController } from './controller';
import type { Animator, Settings } from './controller';

interface Request {
  readonly state: GameState;
  readonly signal: AbortSignal;
  readonly level: Level;
  resolve(col: number): void;
  reject(error: unknown): void;
}

/** An opponent whose answers the test supplies by hand. */
function manualOpponent() {
  const requests: Request[] = [];
  const opponent: Opponent = {
    name: 'Manual',
    chooseMove: (state, signal, level) =>
      new Promise<number>((resolve, reject) => {
        requests.push({ state, signal, level, resolve, reject });
      }),
  };
  const latest = (): Request => {
    const request = requests.at(-1);
    if (!request) throw new Error('No computer request was made');
    return request;
  };
  return { opponent, requests, latest };
}

function deferredAnimator() {
  const pending: (() => void)[] = [];
  const animate: Animator = () =>
    new Promise<void>((resolve) => {
      pending.push(resolve);
    });
  const finish = () => {
    pending.shift()?.();
  };
  return { animate, finish, pending };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function setup(settings: Partial<Settings> = {}, animate?: Animator) {
  const manual = manualOpponent();
  const onError = vi.fn();
  const controller = new GameController({
    opponent: manual.opponent,
    settings,
    onError,
    ...(animate ? { animate } : {}),
  });
  return { controller, onError, ...manual };
}

describe('two players', () => {
  it('alternates turns', async () => {
    const { controller, requests } = setup({ mode: 'two-players' });
    expect(controller.snapshot.phase).toBe('human-turn');
    expect(controller.drop(3)).toBe(true);
    await settle();
    expect(controller.snapshot.game.turn).toBe(2);
    expect(controller.drop(3)).toBe(true);
    await settle();
    expect(controller.snapshot.game.moves).toEqual([3, 3]);
    expect(requests).toHaveLength(0);
  });

  it('refuses full columns and finished games', async () => {
    const { controller } = setup({ mode: 'two-players' });
    for (const col of [0, 1, 0, 1, 0, 1, 0]) {
      controller.drop(col);
      await settle();
    }
    expect(controller.snapshot.phase).toBe('over');
    expect(controller.drop(4)).toBe(false);
  });

  it('reports the move that was just made', async () => {
    const { controller } = setup({ mode: 'two-players' });
    controller.drop(5);
    expect(controller.snapshot.lastMove).toEqual({
      player: 1,
      at: { col: 5, row: 0 },
      by: 'human',
      moveNumber: 1,
    });
    await settle();
  });
});

describe('against the computer', () => {
  it('asks the computer to move after the human', async () => {
    const { controller, requests, latest } = setup();
    controller.drop(3);
    await settle();
    expect(controller.snapshot.phase).toBe('computer-turn');
    expect(requests).toHaveLength(1);
    expect(controller.drop(2)).toBe(false);

    latest().resolve(4);
    await settle();
    expect(controller.snapshot.game.moves).toEqual([3, 4]);
    expect(controller.snapshot.lastMove?.by).toBe('computer');
    expect(controller.snapshot.phase).toBe('human-turn');
  });

  it('lets the computer start', async () => {
    const { controller, requests } = setup({ firstPlayer: 2, humanPlays: 1 });
    await settle();
    expect(controller.snapshot.phase).toBe('computer-turn');
    expect(requests).toHaveLength(1);
  });

  it('ignores a computer move that arrives after a new game', async () => {
    const { controller, latest } = setup();
    controller.drop(3);
    await settle();
    const stale = latest();

    controller.newGame();
    expect(stale.signal.aborted).toBe(true);
    stale.resolve(4);
    await settle();

    expect(controller.snapshot.game.moves).toEqual([]);
    expect(controller.snapshot.phase).toBe('human-turn');
  });

  it('ignores a computer move that arrives after an undo', async () => {
    const { controller, latest } = setup();
    controller.drop(3);
    await settle();
    const stale = latest();

    expect(controller.undo()).toBe(true);
    stale.resolve(4);
    await settle();

    expect(controller.snapshot.game.moves).toEqual([]);
  });

  it('undoes back to the human’s previous turn', async () => {
    const { controller, latest } = setup();
    controller.drop(3);
    await settle();
    latest().resolve(4);
    await settle();
    controller.drop(2);
    await settle();
    latest().resolve(2);
    await settle();

    controller.undo();
    expect(controller.snapshot.game.moves).toEqual([3, 4]);
    expect(controller.snapshot.phase).toBe('human-turn');
  });

  it('has nothing to undo when only the computer has moved', async () => {
    const { controller, latest } = setup({ firstPlayer: 2 });
    await settle();
    latest().resolve(3);
    await settle();
    expect(controller.canUndo()).toBe(false);
    expect(controller.undo()).toBe(false);
  });

  it('plays a fallback move if the computer fails', async () => {
    const { controller, latest, onError } = setup();
    controller.drop(3);
    await settle();
    latest().reject(new Error('search crashed'));
    await settle();
    expect(onError).toHaveBeenCalledOnce();
    expect(controller.snapshot.game.moves).toEqual([3, 3]);
  });

  it('plays a fallback move if the computer picks an illegal column', async () => {
    const { controller, latest, onError } = setup();
    controller.drop(3);
    await settle();
    latest().resolve(9);
    await settle();
    expect(onError).toHaveBeenCalledOnce();
    expect(controller.snapshot.game.moves).toHaveLength(2);
  });
});

describe('animation', () => {
  it('waits for the disc to land before the next turn', async () => {
    const animator = deferredAnimator();
    const { controller } = setup({ mode: 'two-players' }, animator.animate);
    controller.drop(0);
    expect(controller.snapshot.phase).toBe('animating');
    animator.finish();
    await settle();
    expect(controller.snapshot.phase).toBe('human-turn');
  });

  it('queues a drop made while a disc is landing', async () => {
    const animator = deferredAnimator();
    const { controller } = setup({ mode: 'two-players' }, animator.animate);
    controller.drop(0);
    expect(controller.drop(1)).toBe(true);
    expect(controller.drop(2)).toBe(true);
    animator.finish();
    await settle();
    expect(controller.snapshot.game.moves).toEqual([0, 2]);
    expect(controller.snapshot.phase).toBe('animating');
  });

  it('doesn’t queue a human drop for the computer’s turn', () => {
    const animator = deferredAnimator();
    const { controller } = setup({}, animator.animate);
    controller.drop(0);
    expect(controller.drop(1)).toBe(false);
  });

  it('abandons the old game if a new one starts mid-animation', async () => {
    const animator = deferredAnimator();
    const { controller, requests } = setup({}, animator.animate);
    controller.drop(0);
    controller.newGame();
    animator.finish();
    await settle();
    expect(controller.snapshot.game.moves).toEqual([]);
    expect(requests).toHaveLength(0);
  });
});

describe('score', () => {
  async function playWin(controller: GameController) {
    for (const col of [0, 1, 0, 1, 0, 1, 0]) {
      controller.drop(col);
      await settle();
    }
  }

  it('counts a win once', async () => {
    const { controller } = setup({ mode: 'two-players' });
    await playWin(controller);
    expect(controller.snapshot.score.wins).toEqual({ 1: 1, 2: 0 });
  });

  it('takes the win back when the winning move is undone', async () => {
    const { controller } = setup({ mode: 'two-players' });
    await playWin(controller);
    controller.undo();
    expect(controller.snapshot.score.wins).toEqual({ 1: 0, 2: 0 });
    expect(controller.snapshot.phase).toBe('human-turn');
  });

  it('lets the loser start the rematch', async () => {
    const { controller } = setup({ mode: 'two-players' });
    await playWin(controller);
    controller.rematch();
    expect(controller.snapshot.game.turn).toBe(2);
    expect(controller.snapshot.settings.firstPlayer).toBe(2);
    expect(controller.snapshot.score.wins[1]).toBe(1);
  });

  it('keeps the same first player when not taking turns', async () => {
    const { controller } = setup({ mode: 'two-players', alternate: false });
    await playWin(controller);
    controller.rematch();
    expect(controller.snapshot.game.turn).toBe(1);
  });

  it('lets the other player start after a draw', async () => {
    const { controller } = setup({ mode: 'two-players' });
    for (const char of '544444433333355555222222666666111117777771') {
      controller.drop(Number(char) - 1);
      await settle();
    }
    expect(controller.snapshot.game.outcome.kind).toBe('draw');
    controller.rematch();
    expect(controller.snapshot.game.turn).toBe(2);
  });

  it('resets when the difficulty changes, but not for a new game at the same level', async () => {
    const { controller, latest } = setup({ level: 'easy' });
    for (const col of [0, 0, 0, 0]) {
      controller.drop(col);
      await settle();
      if (controller.snapshot.phase === 'computer-turn') {
        latest().resolve(1);
        await settle();
      }
    }
    expect(controller.snapshot.score.wins).toEqual({ 1: 1, 2: 0 });
    controller.newGame();
    expect(controller.snapshot.score.wins).toEqual({ 1: 1, 2: 0 });
    controller.newGame({ level: 'hard' });
    expect(controller.snapshot.score.wins).toEqual({ 1: 0, 2: 0 });
  });

  it('resets when the mode changes', async () => {
    const { controller } = setup({ mode: 'two-players' });
    await playWin(controller);
    controller.newGame({ mode: 'vs-computer' });
    expect(controller.snapshot.score.wins).toEqual({ 1: 0, 2: 0 });
  });
});

describe('carrying on from a saved game', () => {
  it('restores the board and score, and the computer moves if it’s its turn', () => {
    const manual = manualOpponent();
    const controller = new GameController({
      opponent: manual.opponent,
      settings: { humanPlays: 1 },
      game: replay([3]),
      score: { wins: { 1: 1, 2: 0 }, draws: 2 },
    });
    expect(controller.snapshot.game.moves).toEqual([3]);
    expect(controller.snapshot.score.draws).toBe(2);
    expect(controller.snapshot.phase).toBe('computer-turn');
    expect(manual.latest().state.moves).toEqual([3]);
  });

  it('restores a finished game as over', () => {
    const { opponent } = manualOpponent();
    const controller = new GameController({
      opponent,
      settings: { mode: 'two-players' },
      game: replay([0, 1, 0, 1, 0, 1, 0]),
    });
    expect(controller.snapshot.phase).toBe('over');
  });
});

describe('waiting to start', () => {
  it('makes no computer move until started (a replay is showing first)', () => {
    const manual = manualOpponent();
    const controller = new GameController({
      opponent: manual.opponent,
      settings: { humanPlays: 1 },
      game: replay([3]),
      waitToStart: true,
    });
    expect(manual.requests).toHaveLength(0);
    controller.start();
    expect(manual.requests).toHaveLength(1);
    controller.start();
    expect(manual.requests).toHaveLength(1);
  });
});

describe('difficulty', () => {
  it('asks the computer to play at the chosen level', () => {
    const { latest } = setup({ level: 'perfect', firstPlayer: 2, humanPlays: 1 });
    expect(latest().level).toBe('perfect');
  });

  it('defaults to Medium', () => {
    const { controller } = setup();
    expect(controller.snapshot.settings.level).toBe('medium');
  });
});

describe('subscribe', () => {
  it('sends the current snapshot straight away and every change after', async () => {
    const { controller } = setup({ mode: 'two-players' });
    const listener = vi.fn();
    const unsubscribe = controller.subscribe(listener);
    expect(listener).toHaveBeenCalledTimes(1);
    controller.drop(3);
    await settle();
    expect(listener.mock.calls.length).toBeGreaterThan(1);
    unsubscribe();
    const calls = listener.mock.calls.length;
    controller.drop(3);
    await settle();
    expect(listener).toHaveBeenCalledTimes(calls);
  });
});
