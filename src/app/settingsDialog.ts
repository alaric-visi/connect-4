import type { Player } from '../engine';
import { isLevel } from '../ai/level';
import { DIFFICULTY_CHOICES, setupSheet } from '../design/setupSheet';
import type { SetupGroup } from '../design/setupSheet';
import { h } from '../ui/dom';
import type { Settings } from './controller';

/**
 * The setup sheet in a modal dialog. The browser's <dialog> traps focus,
 * closes on Escape and puts focus back where it was.
 */

type Opponent = 'computer' | 'person';

function groups(settings: Settings, opponent: Opponent): SetupGroup[] {
  const human = settings.humanPlays;
  const firstMove = settings.alternate ? 'alternate' : String(settings.firstPlayer);
  const list: SetupGroup[] = [
    {
      name: 'opponent',
      legend: 'Opponent',
      selected: opponent,
      choices: [
        { value: 'computer', label: 'The computer' },
        { value: 'person', label: 'Another person', hint: 'Take turns on this device' },
      ],
    },
  ];
  if (opponent === 'computer') {
    list.push(
      {
        name: 'difficulty',
        legend: 'Difficulty',
        selected: settings.level,
        choices: DIFFICULTY_CHOICES,
      },
      {
        name: 'colour',
        legend: 'You play',
        selected: String(human),
        choices: [
          { value: '1', label: 'Light', disc: 1 },
          { value: '2', label: 'Dark', disc: 2 },
        ],
      },
      {
        name: 'first',
        legend: 'First move',
        selected:
          firstMove === 'alternate'
            ? 'alternate'
            : firstMove === String(human)
              ? 'you'
              : 'computer',
        choices: [
          { value: 'you', label: 'You' },
          { value: 'computer', label: 'The computer' },
          { value: 'alternate', label: 'Take turns', hint: 'Loser starts the next game' },
        ],
      },
    );
  } else {
    list.push({
      name: 'first',
      legend: 'First move',
      selected: firstMove,
      choices: [
        { value: '1', label: 'Light', disc: 1 },
        { value: '2', label: 'Dark', disc: 2 },
        { value: 'alternate', label: 'Take turns', hint: 'Loser starts the next game' },
      ],
    });
  }
  return list;
}

function value(form: HTMLFormElement, name: string): string {
  const field = new FormData(form).get(name);
  return typeof field === 'string' ? field : '';
}

/** Reads the form into the settings for a new game. */
export function readSettings(form: HTMLFormElement): Partial<Settings> {
  const opponent = value(form, 'opponent') as Opponent;
  const first = value(form, 'first');
  if (opponent === 'person') {
    // Taking turns starts with Light.
    const firstPlayer: Player = first === '2' ? 2 : 1;
    return { mode: 'two-players', alternate: first === 'alternate', firstPlayer };
  }
  const humanPlays: Player = value(form, 'colour') === '2' ? 2 : 1;
  const computer: Player = humanPlays === 1 ? 2 : 1;
  const level = value(form, 'difficulty');
  return {
    mode: 'vs-computer',
    ...(isLevel(level) ? { level } : {}),
    humanPlays,
    alternate: first === 'alternate',
    firstPlayer: first === 'computer' ? computer : humanPlays,
  };
}

export class SettingsDialog {
  readonly element: HTMLDialogElement;
  readonly #onStart: (settings: Partial<Settings>) => void;
  #current: Settings | null = null;

  constructor(onStart: (settings: Partial<Settings>) => void) {
    this.#onStart = onStart;
    this.element = h('dialog', { class: 'settings-dialog', 'aria-label': 'Set up a game' });
    this.element.addEventListener('click', (event) => {
      // A click on the backdrop lands on the dialog itself.
      if (event.target === this.element) this.element.close();
    });
  }

  open(settings: Settings): void {
    this.#current = settings;
    this.#build(settings.mode === 'two-players' ? 'person' : 'computer');
    this.element.showModal();
  }

  get isOpen(): boolean {
    return this.element.open;
  }

  #build(opponent: Opponent): void {
    const settings = this.#current;
    if (!settings) return;
    const form = setupSheet(groups(settings, opponent));
    form.method = 'dialog';
    form.addEventListener('change', (event) => {
      const target = event.target;
      if (target instanceof HTMLInputElement && target.name === 'opponent') {
        this.#build(target.value as Opponent);
        this.element
          .querySelector<HTMLInputElement>(`input[name="opponent"][value="${target.value}"]`)
          ?.focus();
      }
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.element.close();
      this.#onStart(readSettings(form));
    });
    form.querySelector('[data-action="cancel"]')?.addEventListener('click', () => {
      this.element.close();
    });
    this.element.replaceChildren(form);
  }
}
