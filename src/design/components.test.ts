// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isOver } from '../engine';
import { arrowGeometry, drawCallout } from './callout';
import { ControlPanel } from './controlPanel';
import { resultsTable } from './resultsTable';
import { SCREENS, aimIsPlayable } from './review/screens';
import { Scene } from './scene';
import { canDisplay, segmentsFor, sevenSegment } from './sevenSegment';

describe('seven-segment display', () => {
  it.each([
    ['1', 'bc'],
    ['4', 'bcfg'],
    ['7', 'abc'],
    ['8', 'abcdefg'],
    ['-', 'g'],
  ])('lights %s as %s', (char, segments) => {
    expect([...segmentsFor(char)].sort().join('')).toBe(segments);
  });

  it('can show every column number', () => {
    for (let col = 1; col <= 7; col++) expect(canDisplay(String(col))).toBe(true);
  });

  it('refuses characters it has no shape for', () => {
    expect(() => segmentsFor('X')).toThrow(RangeError);
  });

  it('draws seven segments and marks the lit ones', () => {
    const svg = sevenSegment('7');
    expect(svg.querySelectorAll('.seg')).toHaveLength(7);
    expect(svg.querySelectorAll('.seg.is-on')).toHaveLength(3);
  });

  it('lights nothing steadily while chasing', () => {
    const svg = sevenSegment('-', { chasing: true, label: 'Thinking' });
    expect(svg.querySelectorAll('.seg.is-on')).toHaveLength(0);
    expect(svg.classList.contains('is-chasing')).toBe(true);
    expect(svg.getAttribute('aria-label')).toBe('Thinking');
  });
});

describe('callouts', () => {
  it('puts the arrow’s tip exactly on the target', () => {
    const { head } = arrowGeometry({ x: 0, y: 0 }, { x: 100, y: 0 });
    expect(head[0]).toEqual({ x: 100, y: 0 });
    // The head's base is 13 back from the tip.
    expect(head[1]?.x).toBeCloseTo(87);
  });

  it('draws a box, an arrow and the label', () => {
    const group = drawCallout({
      title: 'Chip Dispenser',
      detail: 'Shows whose disc is next',
      label: { x: 200, y: 40 },
      align: 'start',
      from: { x: 190, y: 34 },
      box: { cx: 100, cy: 50, length: 60, thickness: 40, angle: 0 },
      tone: 'signal',
    });
    expect(group.querySelector('.callout__box')).not.toBeNull();
    expect(group.querySelector('.callout__line')).not.toBeNull();
    expect(group.querySelector('.callout__head')).not.toBeNull();
    expect(group.querySelector('.callout__title')?.textContent).toBe('Chip Dispenser');
  });

  it('draws only a box when there is no label', () => {
    const group = drawCallout({
      box: { cx: 0, cy: 0, length: 10, thickness: 10, angle: 0 },
      tone: 'signal',
    });
    expect(group.children).toHaveLength(1);
  });

  it('uses ink on the table', () => {
    const group = drawCallout({
      title: 'Control Panel',
      label: { x: 0, y: 0 },
      from: { x: 10, y: 0 },
      to: { x: 50, y: 0 },
      tone: 'ink',
    });
    expect(group.querySelector('.callout__line')?.getAttribute('stroke')).toBe('#151515');
  });
});

describe('control panel', () => {
  it('shows the column, 1-based, and labels its buttons', () => {
    const panel = new ControlPanel();
    panel.render({ column: 3, thinking: false, enabled: true });
    expect(panel.element.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(
      'Column 4',
    );
    const names = [...panel.element.querySelectorAll('button')].map((b) =>
      b.getAttribute('aria-label'),
    );
    expect(names).toEqual(['Move left', 'Move right', 'Drop disc']);
  });

  it('turns its buttons off while the computer chooses', () => {
    const panel = new ControlPanel();
    panel.render({ column: null, thinking: true, enabled: false });
    for (const button of panel.element.querySelectorAll('button')) {
      expect(button.getAttribute('aria-disabled')).toBe('true');
    }
  });

  it('calls its handlers', () => {
    const pressed: string[] = [];
    const panel = new ControlPanel({
      onLeft: () => pressed.push('left'),
      onRight: () => pressed.push('right'),
      onDrop: () => pressed.push('drop'),
    });
    for (const button of panel.element.querySelectorAll('button')) button.click();
    expect(pressed).toEqual(['left', 'right', 'drop']);
  });
});

describe('results table', () => {
  it('has a caption, a header and a row per player plus draws', () => {
    const table = resultsTable(
      [
        { name: 'You', player: 1, wins: 2 },
        { name: 'Computer', player: 2, wins: 1 },
      ],
      3,
    );
    expect(table.caption?.textContent).toBe('Table 1. Results');
    expect(table.tBodies[0]?.rows).toHaveLength(3);
    expect(table.tBodies[0]?.rows[2]?.textContent).toBe('Draws3');
  });
});

describe('mockup screens', () => {
  it('only aims at columns with room', () => {
    expect(SCREENS.every(aimIsPlayable)).toBe(true);
  });

  it('shows finished games only on the win screens', () => {
    for (const screen of SCREENS) {
      const finished = isOver(screen.props.game);
      expect(finished, screen.id).toBe(screen.id.includes('win'));
    }
  });

  it('has unique ids', () => {
    expect(new Set(SCREENS.map((s) => s.id)).size).toBe(SCREENS.length);
  });
});

describe('scene heading', () => {
  it('uses Connect Four as the h1 when heading is enabled', () => {
    const scene = new Scene({ heading: true });
    const h1 = scene.element.querySelector('h1');
    expect(h1?.querySelector('.figure-title')?.textContent).toBe('Connect Four');
    expect(h1?.textContent).toBe('Connect Four');
    scene.dispose();
  });

  it('uses a non-heading Figure 1 label for design mockups', () => {
    const scene = new Scene();
    expect(scene.element.querySelector('h1')).toBeNull();
    expect(scene.element.querySelector('.figure-title')?.textContent).toBe('Figure 1');
    scene.dispose();
  });
});
