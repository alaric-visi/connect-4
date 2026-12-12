import { bookMove } from './book';
import { Brain } from './brain';
import type { MoveRequest } from './brain';

/**
 * Runs the computer's search off the main thread, so the page stays smooth while
 * it thinks. One request at a time; the page terminates the worker to cancel.
 */

export interface WorkerRequest extends MoveRequest {
  readonly id: number;
}

export type WorkerResponse =
  | { readonly id: number; readonly column: number; readonly exact: boolean; readonly ms: number }
  | { readonly id: number; readonly error: string };

const brain = new Brain({ book: bookMove });

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const { id } = event.data;
  const started = performance.now();
  let response: WorkerResponse;
  try {
    const { column, exact } = brain.choose(event.data);
    response = { id, column, exact, ms: Math.round(performance.now() - started) };
  } catch (error) {
    response = { id, error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(response);
});
