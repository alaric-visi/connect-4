import { describe, expect, it } from 'vitest';
import { canPlay, createGame, replay } from '../engine';
import { createComputerOpponent } from './computer';
import type { WorkerRequest, WorkerResponse } from './worker';

/** Stands in for the search worker: answers with a fixed column after a delay. */
class FakeWorker extends EventTarget {
  requests: WorkerRequest[] = [];
  terminated = false;
  private readonly answer: (request: WorkerRequest) => WorkerResponse | 'fail' | 'never';

  constructor(answer: (request: WorkerRequest) => WorkerResponse | 'fail' | 'never') {
    super();
    this.answer = answer;
  }

  postMessage(request: WorkerRequest): void {
    this.requests.push(request);
    const answer = this.answer(request);
    if (answer === 'never') return;
    setTimeout(() => {
      if (this.terminated) return;
      if (answer === 'fail') {
        this.dispatchEvent(Object.assign(new Event('error'), { message: 'Boom' }));
      } else {
        this.dispatchEvent(new MessageEvent('message', { data: answer }));
      }
    }, 5);
  }

  terminate(): void {
    this.terminated = true;
  }
}

function setup(answer: ConstructorParameters<typeof FakeWorker>[0]) {
  const workers: FakeWorker[] = [];
  const opponent = createComputerOpponent({
    minimumThinkMs: 0,
    createWorker: () => {
      const worker = new FakeWorker(answer);
      workers.push(worker);
      return worker as unknown as Worker;
    },
  });
  return { opponent, workers };
}

describe('createComputerOpponent', () => {
  it('asks the worker and plays its answer', async () => {
    const { opponent, workers } = setup((r) => ({ id: r.id, column: 5, exact: false, ms: 1 }));
    const column = await opponent.chooseMove(replay([3, 3]), new AbortController().signal, 'hard');
    expect(column).toBe(5);
    expect(workers[0]?.requests[0]).toMatchObject({ moves: [3, 3], level: 'hard' });
  });

  it('takes at least the minimum thinking time', async () => {
    const opponent = createComputerOpponent({
      minimumThinkMs: 120,
      createWorker: () =>
        new FakeWorker((r) => ({ id: r.id, column: 3, exact: true, ms: 1 })) as unknown as Worker,
    });
    const started = performance.now();
    await opponent.chooseMove(createGame(), new AbortController().signal, 'perfect');
    expect(performance.now() - started).toBeGreaterThanOrEqual(115);
  });

  it('stops the worker when the move is cancelled, and starts a fresh one next time', async () => {
    let calls = 0;
    const { opponent, workers } = setup((r) =>
      calls++ === 0 ? 'never' : { id: r.id, column: 2, exact: false, ms: 1 },
    );
    const cancel = new AbortController();
    const pending = opponent.chooseMove(createGame(), cancel.signal, 'perfect');
    cancel.abort();
    await expect(pending).rejects.toThrow();
    expect(workers[0]?.terminated).toBe(true);

    const column = await opponent.chooseMove(createGame(), new AbortController().signal, 'easy');
    expect(column).toBe(2);
    expect(workers).toHaveLength(2);
  });

  it('searches on the page if the worker fails', async () => {
    const { opponent, workers } = setup(() => 'fail');
    const game = replay([0, 6, 1, 6, 2]);
    const column = await opponent.chooseMove(game, new AbortController().signal, 'medium');
    // Light threatens column 4; any sensible move blocks it.
    expect(column).toBe(3);
    // Later moves skip the broken worker.
    const next = await opponent.chooseMove(createGame(), new AbortController().signal, 'easy');
    expect(canPlay(createGame(), next)).toBe(true);
    expect(workers).toHaveLength(1);
  });

  it('searches on the page when there are no workers', async () => {
    const opponent = createComputerOpponent({ minimumThinkMs: 0, createWorker: () => null });
    const column = await opponent.chooseMove(createGame(), new AbortController().signal, 'hard');
    expect(canPlay(createGame(), column)).toBe(true);
  });
});
