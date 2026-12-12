import type { GameState } from '../engine';
import type { MoveRequest } from './brain';
import type { Level } from './level';
import { abortReason, sleep } from './opponent';
import type { Opponent } from './opponent';
import type { WorkerRequest, WorkerResponse } from './worker';

export interface ComputerOptions {
  /** The shortest time a move takes, so replies don't feel instant. */
  readonly minimumThinkMs?: number;
  /** Makes the worker; return null to search on the main thread instead. */
  readonly createWorker?: () => Worker | null;
}

function defaultWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
}

/**
 * The computer opponent. It searches in a Web Worker, and if workers aren't
 * available, or the worker fails, on the main thread with shorter time limits.
 *
 * Cancelling a move (new game, undo, settings) terminates the worker, so a long
 * Perfect search never holds up the next game; a fresh worker starts on demand.
 */
export function createComputerOpponent(options: ComputerOptions = {}): Opponent {
  const { minimumThinkMs = 450, createWorker = defaultWorker } = options;
  let worker: Worker | null = null;
  let workersBroken = false;
  let nextId = 1;

  function inWorker(request: WorkerRequest, signal: AbortSignal): Promise<number> {
    if (workersBroken) return Promise.reject(new Error('Workers are unavailable.'));
    try {
      worker ??= createWorker();
    } catch {
      worker = null;
    }
    const current = worker;
    if (!current) {
      workersBroken = true;
      return Promise.reject(new Error('Workers are unavailable.'));
    }
    return new Promise<number>((resolve, reject) => {
      const cleanUp = () => {
        current.removeEventListener('message', onMessage);
        current.removeEventListener('error', onError);
        signal.removeEventListener('abort', onAbort);
      };
      const onMessage = (event: MessageEvent<WorkerResponse>) => {
        if (event.data.id !== request.id) return;
        cleanUp();
        if ('error' in event.data) reject(new Error(event.data.error));
        else resolve(event.data.column);
      };
      const onError = (event: ErrorEvent) => {
        cleanUp();
        current.terminate();
        if (worker === current) worker = null;
        workersBroken = true;
        reject(new Error(`The search worker failed: ${event.message}`));
      };
      const onAbort = () => {
        cleanUp();
        current.terminate();
        if (worker === current) worker = null;
        reject(abortReason(signal));
      };
      current.addEventListener('message', onMessage);
      current.addEventListener('error', onError);
      signal.addEventListener('abort', onAbort, { once: true });
      current.postMessage(request);
    });
  }

  async function onMainThread(request: MoveRequest, signal: AbortSignal): Promise<number> {
    const [{ Brain }, { bookMove }] = await Promise.all([import('./brain'), import('./book')]);
    // Let the page show that the computer is thinking before the search blocks it.
    await sleep(32, signal);
    const brain = new Brain({ book: bookMove, hardMs: 600, perfectMs: 3000 });
    return brain.choose(request).column;
  }

  return {
    name: 'Computer',
    async chooseMove(state: GameState, signal: AbortSignal, level: Level) {
      const started = performance.now();
      const request: WorkerRequest = {
        id: nextId++,
        moves: state.moves,
        level,
        seed: Math.floor(Math.random() * 2 ** 32),
      };
      let column: number;
      try {
        column = await inWorker(request, signal);
      } catch (error) {
        if (signal.aborted) throw error;
        column = await onMainThread(request, signal);
      }
      const remaining = minimumThinkMs - (performance.now() - started);
      if (remaining > 0) await sleep(remaining, signal);
      signal.throwIfAborted();
      return column;
    },
  };
}
