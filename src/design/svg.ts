const SVG_NS = 'http://www.w3.org/2000/svg';

type Attributes = Record<string, string | number | undefined>;

/** Creates an SVG element. `undefined` skips an attribute. */
export function s<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Attributes = {},
  ...children: (Node | string)[]
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== undefined) element.setAttribute(name, String(value));
  }
  element.append(...children);
  return element;
}

/** Rounds to 2 decimals so generated markup stays short and stable. */
export function n(value: number): number {
  return Math.round(value * 100) / 100;
}

export function points(list: readonly { x: number; y: number }[]): string {
  return list.map((p) => `${n(p.x)},${n(p.y)}`).join(' ');
}

let counter = 0;

/** A prefix for ids inside one SVG, so several drawings can share a page. */
export function uniqueId(name: string): string {
  counter += 1;
  return `${name}-${counter}`;
}
