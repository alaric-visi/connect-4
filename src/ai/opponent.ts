import type { GameState } from '../engine';
import type { Level } from './level';

/**
 * Anything that can choose a move for the player whose turn it is in `state`.
 *
 * Implementations must stop work and reject when `signal` aborts. The controller
 * aborts whenever the position the request was made for stops being current
 * (new game, undo, settings change), and ignores any answer that arrives late.
 */
export interface Opponent {
  readonly name: string;
  chooseMove(state: GameState, signal: AbortSignal, level: Level): Promise<number>;
}

/** The error an aborted signal carries, or a standard AbortError. */
export function abortReason(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError');
}

/** Waits `ms` milliseconds, or rejects as soon as `signal` aborts. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortReason(signal));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      if (signal) reject(abortReason(signal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
