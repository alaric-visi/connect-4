import { statsSheet } from '../design/statsSheet';
import { h } from '../ui/dom';
import { clearStats, loadGames, summarize } from './stats';

/** How long "Press again to reset" waits for the second press. */
const CONFIRM_MS = 4000;

/**
 * The statistics sheet in a modal dialog, with Close and a two-press Reset so
 * the record isn't wiped by accident.
 */
export class StatsDialog {
  readonly element: HTMLDialogElement;
  readonly #say: (text: string) => void;
  #confirmTimer = 0;

  constructor(say: (text: string) => void) {
    this.#say = say;
    this.element = h('dialog', { class: 'settings-dialog stats-dialog' });
    this.element.addEventListener('click', (event) => {
      if (event.target === this.element) this.element.close();
    });
    this.element.addEventListener('close', () => {
      window.clearTimeout(this.#confirmTimer);
    });
  }

  get isOpen(): boolean {
    return this.element.open;
  }

  open(): void {
    this.#build();
    this.element.showModal();
    this.element.querySelector<HTMLButtonElement>('[data-action="close"]')?.focus();
  }

  #build(): void {
    const sheet = statsSheet(summarize(loadGames()));
    const close = h(
      'button',
      { type: 'button', class: 'button button--primary', 'data-action': 'close' },
      'Close',
    );
    const reset = h('button', { type: 'button', class: 'button button--text' }, 'Reset statistics');
    close.addEventListener('click', () => {
      this.element.close();
    });
    reset.addEventListener('click', () => {
      if (reset.dataset.confirm !== 'true') {
        reset.dataset.confirm = 'true';
        reset.textContent = 'Press again to reset';
        this.#say('Press again to reset statistics.');
        this.#confirmTimer = window.setTimeout(() => {
          delete reset.dataset.confirm;
          reset.textContent = 'Reset statistics';
        }, CONFIRM_MS);
        return;
      }
      window.clearTimeout(this.#confirmTimer);
      clearStats();
      this.#build();
      this.#say('Statistics reset.');
      this.element.querySelector<HTMLButtonElement>('[data-action="close"]')?.focus();
    });
    sheet.querySelector('.stats__actions')?.append(close, reset);
    this.element.replaceChildren(sheet);
    // Named by the sheet's own heading.
    this.element.setAttribute('aria-labelledby', sheet.dataset.title ?? '');
  }
}
