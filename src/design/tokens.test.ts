import { describe, expect, it } from 'vitest';
import css from './tokens.css?raw';
import { colour, cssVar, line, type } from './tokens';
import type { ColourName } from './tokens';

function declared(property: string): string | undefined {
  const match = new RegExp(`${property}:\\s*([^;]+);`).exec(css);
  return match?.[1]?.trim();
}

/** WCAG relative luminance and contrast ratio. */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r = 0, g = 0, b = 0] = channels.map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: ColourName, b: ColourName): number {
  const [hi, lo] = [luminance(colour[a]), luminance(colour[b])].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

describe('tokens.css matches tokens.ts', () => {
  it.each(Object.keys(colour) as ColourName[])('%s', (name) => {
    expect(declared(cssVar(name))).toBe(colour[name]);
  });

  it('declares no colours that tokens.ts lacks', () => {
    const names = [...css.matchAll(/(--c-[a-z-]+):/g)].map((m) => m[1]);
    const known = new Set((Object.keys(colour) as ColourName[]).map(cssVar));
    expect(names.filter((n) => !known.has(n ?? ''))).toEqual([]);
  });

  it('matches sizes and line weights', () => {
    expect(declared('--size-label')).toBe(`${type.label}px`);
    expect(declared('--size-caption')).toBe(`${type.caption}px`);
    expect(declared('--line-stroke')).toBe(`${line.stroke}px`);
  });
});

describe('contrast', () => {
  it.each<[ColourName, ColourName]>([
    ['onWall', 'wallLight'],
    ['onWallMuted', 'wallLight'],
    ['ink', 'table'],
    ['inkMuted', 'table'],
    ['inkMuted', 'tableShadow'],
    ['ink', 'paper'],
    ['inkMuted', 'paper'],
    ['engraving', 'panel'],
    ['lcdOn', 'lcdFace'],
  ])('text %s on %s passes AA (4.5:1)', (text, background) => {
    expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
  });

  it.each<[ColourName, ColourName]>([
    ['signal', 'wallLight'],
    ['signal', 'board'],
    ['discLight', 'board'],
    ['discDarkRim', 'board'],
    ['discDark', 'discLight'],
  ])('mark %s on %s passes 3:1', (mark, background) => {
    expect(contrast(mark, background)).toBeGreaterThanOrEqual(3);
  });

  it('yellow is unreadable on the table, so marks there use ink', () => {
    expect(contrast('signal', 'table')).toBeLessThan(1.5);
  });
});
