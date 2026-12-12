import { describe, expect, it } from 'vitest';
import { chooseLayout, uiScale } from './scene';

describe('chooseLayout', () => {
  it.each([
    [1440, 900, 'wide'],
    [1280, 650, 'wide'],
    [1024, 600, 'wide'],
    [390, 844, 'narrow'],
    [375, 667, 'narrow'],
    [768, 1024, 'narrow'],
    [844, 390, 'short'],
    [667, 375, 'short'],
    [1280, 520, 'short'],
  ] as const)('%i × %i is %s', (width, height, layout) => {
    expect(chooseLayout(width, height)).toBe(layout);
  });
});

describe('uiScale', () => {
  it('keeps full size at the heights the layouts were designed for', () => {
    expect(uiScale('wide', 900)).toBe(1);
    expect(uiScale('wide', 1200)).toBe(1);
    expect(uiScale('narrow', 844)).toBe(1);
  });

  it('shrinks the panel on shorter screens, but not below 72%', () => {
    expect(uiScale('wide', 650)).toBeCloseTo(650 / 900);
    expect(uiScale('wide', 400)).toBe(0.72);
    expect(uiScale('narrow', 667)).toBeCloseTo(667 / 844);
  });
});
