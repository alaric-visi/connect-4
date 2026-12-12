import type { Player } from '../engine';
import { h } from '../ui/dom';
import { discIcon } from './discs';

/**
 * The setup sheet: a page laid over the scene, like a spec sheet. Choices are
 * radio buttons drawn as boxes; the chosen one gets a heavier ink box, since
 * yellow can't be seen on paper.
 *
 * Phase 2 draws it; Phase 4 wires it to the controller.
 */

export interface SetupChoice {
  readonly value: string;
  readonly label: string;
  readonly hint?: string;
  readonly disc?: Player;
}

export interface SetupGroup {
  readonly name: string;
  readonly legend: string;
  readonly choices: readonly SetupChoice[];
  readonly selected: string;
}

let sheetCount = 0;

function group(spec: SetupGroup, idPrefix: string): HTMLFieldSetElement {
  return h(
    'fieldset',
    { class: 'choice' },
    h('legend', { class: 'choice__legend' }, spec.legend),
    h(
      'div',
      { class: 'choice__options' },
      ...spec.choices.map((choice) => {
        const id = `${idPrefix}-${spec.name}-${choice.value}`;
        // Named by the label alone; the hint is read as a description after it.
        return h(
          'label',
          { class: 'choice__option', for: id },
          h('input', {
            type: 'radio',
            class: 'choice__input',
            id,
            name: spec.name,
            value: choice.value,
            checked: choice.value === spec.selected,
            'aria-labelledby': `${id}-label`,
            ...(choice.hint ? { 'aria-describedby': `${id}-hint` } : {}),
          }),
          ...(choice.disc ? [discIcon(choice.disc, 22)] : []),
          h(
            'span',
            { class: 'choice__text' },
            h('span', { class: 'choice__label', id: `${id}-label` }, choice.label),
            ...(choice.hint
              ? [h('span', { class: 'choice__hint', id: `${id}-hint` }, choice.hint)]
              : []),
          ),
        );
      }),
    ),
  );
}

export function setupSheet(groups: readonly SetupGroup[]): HTMLFormElement {
  sheetCount += 1;
  const prefix = `setup-${sheetCount}`;
  return h(
    'form',
    { class: 'sheet', 'aria-labelledby': `${prefix}-title` },
    h('p', { class: 'sheet__figure' }, 'Figure 2'),
    h('h2', { class: 'sheet__title', id: `${prefix}-title` }, 'Set up a game'),
    ...groups.map((g) => group(g, prefix)),
    h(
      'div',
      { class: 'sheet__actions' },
      h('button', { type: 'submit', class: 'button button--primary' }, 'Start game'),
      h(
        'button',
        { type: 'button', class: 'button button--text', 'data-action': 'cancel' },
        'Cancel',
      ),
    ),
  );
}

/** The difficulty levels, easiest first; values are the `Level` names. */
export const DIFFICULTY_CHOICES: readonly SetupChoice[] = [
  { value: 'easy', label: 'Easy', hint: 'Makes mistakes' },
  { value: 'medium', label: 'Medium', hint: 'Looks a few moves ahead' },
  { value: 'hard', label: 'Hard', hint: 'Rarely misses a threat' },
  { value: 'perfect', label: 'Perfect', hint: 'Never makes a mistake' },
];

/** The sheet as it opens against the computer: the defaults. */
export const DEFAULT_SETUP: readonly SetupGroup[] = [
  {
    name: 'opponent',
    legend: 'Opponent',
    selected: 'computer',
    choices: [
      { value: 'computer', label: 'The computer' },
      { value: 'person', label: 'Another person', hint: 'Take turns on this device' },
    ],
  },
  {
    name: 'difficulty',
    legend: 'Difficulty',
    selected: 'medium',
    choices: DIFFICULTY_CHOICES,
  },
  {
    name: 'colour',
    legend: 'You play',
    selected: 'light',
    choices: [
      { value: 'light', label: 'Light', disc: 1 },
      { value: 'dark', label: 'Dark', disc: 2 },
    ],
  },
  {
    name: 'first',
    legend: 'First move',
    selected: 'alternate',
    choices: [
      { value: 'you', label: 'You' },
      { value: 'computer', label: 'The computer' },
      { value: 'alternate', label: 'Take turns', hint: 'Loser starts the next game' },
    ],
  },
];
