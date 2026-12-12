import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * Automated accessibility checks. They don't replace trying the game with a
 * screen reader (see ACCESSIBILITY.md), but they keep the basics from slipping.
 */

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);
}

async function openSettings(page: Page) {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
}

/** Plays two-player moves by number key, waiting for each disc to land. */
async function play(page: Page, keys: string) {
  let moves = '';
  for (const key of keys) {
    await expect(page.locator('.scene')).not.toHaveAttribute('data-phase', 'animating');
    await page.keyboard.press(key);
    moves += key;
    await expect(page.locator('.scene')).toHaveAttribute('data-moves', moves);
  }
}

test.use({ reducedMotion: 'reduce' });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.scene')).toHaveAttribute('data-phase', 'human-turn');
});

test('no axe violations: the game, the menu, the setup sheet and a finished game', async ({
  page,
}) => {
  await expectNoViolations(page);

  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) {
    await menu.click();
    await expectNoViolations(page);
    await page.keyboard.press('Escape');
  }

  await openSettings(page);
  await expectNoViolations(page);
  await page.getByRole('radio', { name: 'Another person' }).check();
  await page.getByRole('button', { name: 'Start game' }).click();

  await play(page, '1212121');
  await expect(page.locator('.scene')).toHaveAttribute('data-phase', 'over');
  await expectNoViolations(page);
});

test('no axe violations: the statistics sheet and a replay', async ({ page }) => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name: 'Stats', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Statistics' })).toBeVisible();
  await expectNoViolations(page);
  await page.keyboard.press('Escape');

  await page.goto('/?replay=4455667');
  await expect(page.locator('.scene')).toHaveAttribute('data-moves', '4455667', {
    timeout: 15_000,
  });
  await expectNoViolations(page);
});

test('the page has one main landmark and a heading that names the game', async ({ page }) => {
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(
    /^Connect Four ?: Medium difficulty$/,
  );
  await expect(page.getByRole('group', { name: 'Board' })).toHaveAccessibleDescription(
    /four in a row/,
  );
});

test('every Tab stop shows where focus is', async ({ page }) => {
  const visited: string[] = [];
  const check = async () => {
    const focus = await page.evaluate(() => {
      const element = document.activeElement;
      if (!element || element === document.body) return null;
      // A radio's focus shows on its box, the label around it.
      const shown = element.matches('input[type="radio"]') ? element.closest('label') : element;
      const style = shown ? getComputedStyle(shown) : null;
      return {
        name: element.getAttribute('aria-label') ?? element.textContent.trim(),
        outline: style ? `${style.outlineStyle} ${style.outlineWidth}` : 'none',
      };
    });
    return focus;
  };
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    const focus = await check();
    if (!focus) continue;
    visited.push(focus.name);
    expect(focus.outline, `focus on "${focus.name}"`).toMatch(/^(solid|dashed) ([2-9]|\d\d)/);
  }
  expect(visited.some((name) => name.startsWith('Column'))).toBe(true);

  await openSettings(page);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const focus = await check();
    if (focus) expect(focus.outline, `focus on "${focus.name}"`).toMatch(/^(solid|dashed) /);
  }
});

test.describe('in Windows high-contrast mode', () => {
  test.use({ forcedColors: 'active' });

  test('the chosen setup options still stand out', async ({ page }) => {
    await openSettings(page);
    const chosen = page.locator('.choice__option:has(:checked)').first();
    const other = page.locator('.choice__option:not(:has(:checked))').first();
    const width = (locator: typeof chosen) =>
      locator.evaluate((el) => parseFloat(getComputedStyle(el).borderTopWidth));
    expect(await width(chosen)).toBeGreaterThanOrEqual(3);
    expect(await width(other)).toBeLessThan(2);
  });
});
