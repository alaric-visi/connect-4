import { expect, test } from '@playwright/test';

test.describe('design review page', () => {
  test('shows every mockup screen without errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto('/design.html');
    await expect(page.locator('html[data-ready]')).toHaveCount(1);
    await expect(page.locator('.artboard')).toHaveCount(7);
    await expect(page.getByRole('heading', { name: /Figure 1/ })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('labels the parts on the first-game screen', async ({ page }) => {
    await page.goto('/design.html?screen=first-game');
    await expect(page.locator('html[data-ready]')).toHaveCount(1);
    const titles = page.locator('.callout__title');
    await expect(titles).toHaveText([
      'Linear Actuator',
      'Chip Dispenser',
      'Connect Four Board',
      'Control Panel',
    ]);
  });

  test('boxes the winning line', async ({ page }) => {
    await page.goto('/design.html?screen=win');
    await expect(page.locator('html[data-ready]')).toHaveCount(1);
    await expect(page.locator('.callout__box')).toHaveCount(1);
    await expect(page.locator('.callout__title')).toHaveText('Four in a Row');
  });

  test('keeps labels inside the screen', async ({ page }) => {
    await page.goto('/design.html?screen=first-game');
    await expect(page.locator('html[data-ready]')).toHaveCount(1);
    const holder = await page.locator('.single-screen__holder').boundingBox();
    if (!holder) throw new Error('No screen');
    for (const box of await page
      .locator('.callout__title, .callout__detail')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect))) {
      expect(box.left).toBeGreaterThanOrEqual(holder.x);
      expect(box.right).toBeLessThanOrEqual(holder.x + holder.width);
      expect(box.top).toBeGreaterThanOrEqual(holder.y);
    }
  });
});
