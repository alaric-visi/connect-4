import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const scene = (page: Page) => page.locator('.scene');
const caption = (page: Page) => page.locator('.scene__caption');
const column = (page: Page, n: number) =>
  page.getByRole('button', { name: new RegExp(`^Column ${n},`) });

async function expectMoves(page: Page, moves: string) {
  await expect(scene(page)).toHaveAttribute('data-moves', moves);
}

/** Presses a toolbar button, through the Menu on narrow screens. */
async function toolbar(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name, exact: true }).click();
}

async function twoPlayers(page: Page) {
  await toolbar(page, 'Settings');
  await page.getByRole('radio', { name: /Another person/ }).check();
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(caption(page)).toHaveText('Fig. 1 — Move 1. Light’s turn.');
}

/** Plays keys one at a time, waiting for each disc to land. */
async function play(page: Page, keys: string) {
  let moves = (await scene(page).getAttribute('data-moves')) ?? '';
  for (const key of keys) {
    await page.keyboard.press(key);
    moves += key;
    await expectMoves(page, moves);
    await expect(scene(page)).not.toHaveAttribute('data-phase', 'animating');
  }
}

/** Skips the first-visit labels and tap instructions, as for someone who has played before. */
async function returningVisitor(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('connect-four:labels-seen', '1');
  });
}

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test.beforeEach(async ({ page }) => {
    await returningVisitor(page);
    await page.goto('/');
    await expect(caption(page)).toHaveText('Fig. 1 — Move 1. Your turn.');
  });

  test('two players can play to a win with the number keys', async ({ page }) => {
    await twoPlayers(page);
    await play(page, '1212121');
    await expect(caption(page)).toHaveText('Fig. 1 — Move 7. Light wins with a column.');
    await expect(scene(page)).toHaveAttribute('data-phase', 'over');

    await page.getByRole('button', { name: 'Play again' }).click();
    await expectMoves(page, '');
    await expect(caption(page)).toHaveText('Fig. 1 — Move 1. Dark’s turn.');
  });

  test('the computer answers a move, and undo takes both back', async ({ page }) => {
    await column(page, 4).click();
    await expect(scene(page)).toHaveAttribute('data-moves', /^4\d$/);
    await expect(caption(page)).toHaveText('Fig. 1 — Move 3. Your turn.');

    await toolbar(page, 'Undo');
    await expectMoves(page, '');
  });

  test('a new game cancels the computer’s pending move', async ({ page }) => {
    await column(page, 4).click();
    await expect(caption(page)).toHaveText('Fig. 1 — Move 2. The computer is choosing…');
    await toolbar(page, 'New game');
    // The computer takes at least 450 ms to answer; wait past that.
    await page.waitForTimeout(900);
    await expectMoves(page, '');
    await expect(caption(page)).toHaveText('Fig. 1 — Move 1. Your turn.');
  });

  test('arrow keys move between columns and Enter drops', async ({ page }) => {
    await twoPlayers(page);
    await column(page, 4).focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(column(page, 2)).toBeFocused();
    await page.keyboard.press('Enter');
    await expectMoves(page, '2');
  });

  test('columns describe their contents to screen readers', async ({ page }) => {
    await twoPlayers(page);
    await play(page, '33');
    await expect(column(page, 3)).toHaveAccessibleName(
      'Column 3, 4 spaces left. Bottom to top: Light, Dark.',
    );
    await expect(page.locator('[aria-live="polite"]')).toHaveText(
      'Dark played column 3. Light’s turn.',
    );
  });

  test('a full column refuses another disc', async ({ page }) => {
    await twoPlayers(page);
    await play(page, '777777');
    await expect(column(page, 7)).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('7');
    await page.waitForTimeout(200);
    await expectMoves(page, '777777');
  });

  test('the control panel aims and drops', async ({ page }) => {
    const panel = page.getByRole('group', { name: 'Control panel' });
    await panel.getByRole('button', { name: 'Move right' }).click();
    await panel.getByRole('button', { name: 'Move right' }).click();
    await expect(panel.getByRole('img', { name: 'Column 6' })).toBeVisible();
    await panel.getByRole('button', { name: 'Drop disc' }).click();
    await expect(scene(page)).toHaveAttribute('data-moves', /^6/);
  });

  test('settings: the difficulty is named under the title and kept for next time', async ({
    page,
  }) => {
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveAccessibleName(/Connect Four ?, Medium difficulty/);
    await toolbar(page, 'Settings');
    await expect(page.getByRole('radio', { name: /Medium/ })).toBeChecked();
    await page.getByRole('radio', { name: /Hard/ }).check();
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(heading).toHaveAccessibleName(/Connect Four ?, Hard difficulty/);

    await column(page, 4).click();
    await expect(scene(page)).toHaveAttribute('data-moves', /^4\d$/);

    await page.reload();
    await expect(heading).toHaveAccessibleName(/Connect Four ?, Hard difficulty/);
  });

  test('on Perfect, the computer opens in the centre when it moves first', async ({ page }) => {
    await toolbar(page, 'Settings');
    await page.getByRole('radio', { name: /Perfect/ }).check();
    await page
      .getByRole('group', { name: 'First move' })
      .getByRole('radio', { name: 'The computer' })
      .check();
    await page.getByRole('button', { name: 'Start game' }).click();
    await expectMoves(page, '4');
    await expect(caption(page)).toHaveText('Fig. 1 — Move 2. Your turn.');
  });

  test('the game in progress and the score are still there after a reload', async ({ page }) => {
    await twoPlayers(page);
    await play(page, '1212121');
    await page.getByRole('button', { name: 'Play again' }).click();
    await play(page, '44');

    await page.reload();
    await expectMoves(page, '44');
    await expect(caption(page)).toHaveText('Fig. 1 — Move 3. Dark’s turn.');
    const table = page.getByRole('table');
    if (await table.isVisible()) {
      await expect(table.getByRole('row', { name: 'Light 1' })).toBeVisible();
    } else {
      await expect(page.locator('.scene__score-line')).toHaveText(/Light 1.*Dark 0/);
    }
  });

  test('screen readers hear what happens, including why a drop didn’t work', async ({ page }) => {
    const live = page.locator('[aria-live="polite"]');
    await column(page, 4).click();
    await expect(live).toHaveText('You played column 4. The computer is choosing…');
    await expect(live).toHaveText(/^Computer played column \d\. Your turn\.$/);
    await toolbar(page, 'Undo');
    await expect(live).toHaveText('Move taken back. Your turn.');

    // Why a drop didn't happen. ("Wait for the computer's move" is unit-tested:
    // here it would race the computer's reply.)
    await twoPlayers(page);
    await play(page, '111111');
    await page.keyboard.press('1');
    await expect(live).toHaveText('Column 1 is full.');
  });

  test('a finished game can be shared, and the link replays it', async ({
    page,
    context,
  }, testInfo) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.evaluate(() => {
      // Catch the share sheet on touch screens instead of opening it.
      Object.assign(navigator, {
        share: (data: ShareData) => {
          Object.assign(window, { sharedLink: data.url });
          return Promise.resolve();
        },
      });
    });
    await twoPlayers(page);
    await play(page, '4455667');
    await page.getByRole('button', { name: 'Share replay' }).click();
    let link: string;
    if (testInfo.project.name === 'phone') {
      await expect
        .poll(() => page.evaluate(() => (window as { sharedLink?: string }).sharedLink))
        .toBeTruthy();
      link = await page.evaluate(() => (window as { sharedLink?: string }).sharedLink ?? '');
    } else {
      await expect(page.getByRole('button', { name: 'Link copied' })).toBeVisible();
      link = await page.evaluate(() => navigator.clipboard.readText());
    }
    expect(link).toMatch(/\?replay=4455667$/);

    await page.goto(link);
    await expect(scene(page)).toHaveAttribute('data-phase', 'replay');
    await expect(scene(page)).toHaveAttribute('data-moves', '4455667', { timeout: 15_000 });
    await expect(caption(page)).toHaveText(
      'Fig. 1 — Replay: move 7 of 7. Light played column 7. Light wins with a row.',
    );
    await page.getByRole('button', { name: 'Close replay' }).click();
    await expect(scene(page)).toHaveAttribute('data-phase', 'over');
    expect(page.url()).not.toContain('replay=');
  });

  test('the keyboard steps through a replay', async ({ page }) => {
    await page.goto('/?replay=4453&first=dark');
    await expect(scene(page)).toHaveAttribute('data-phase', 'replay');
    await page.keyboard.press('Home');
    await expectMoves(page, '');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expectMoves(page, '44');
    await page.keyboard.press('ArrowLeft');
    await expectMoves(page, '4');
    await page.keyboard.press('End');
    await expectMoves(page, '4453');
    await expect(caption(page)).toHaveText('Fig. 1 — Replay: move 4 of 4. Light played column 3.');
    // A column can't be played during a replay. (Forced: the columns are
    // aria-disabled, which Playwright would otherwise wait out.)
    await column(page, 1).click({ force: true });
    await expectMoves(page, '4453');
    await page.keyboard.press('Escape');
    await expect(scene(page)).not.toHaveAttribute('data-phase', 'replay');
    await expectMoves(page, '');
  });

  test('statistics count finished games, and can be reset', async ({ page }) => {
    await twoPlayers(page);
    await play(page, '1212121');
    await toolbar(page, 'Stats');
    const stats = page.getByRole('dialog', { name: 'Statistics' });
    const twoPlayerRow = stats
      .getByRole('table', { name: /Two players/ })
      .getByRole('row')
      .nth(1);
    await expect(twoPlayerRow).toHaveText(/^1\s*1\s*0\s*0$/);

    await stats.getByRole('button', { name: 'Reset statistics' }).click();
    await stats.getByRole('button', { name: 'Press again to reset' }).click();
    await expect(twoPlayerRow).toHaveText(/^0\s*0\s*0\s*0$/);
    await stats.getByRole('button', { name: 'Close' }).click();
    await expect(stats).toBeHidden();
  });

  test('sound can be turned off, and stays off', async ({ page }) => {
    await toolbar(page, 'Sound: on');
    await page.reload();
    const menu = page.getByRole('button', { name: 'Menu' });
    if (await menu.isVisible()) await menu.click();
    await expect(page.getByRole('button', { name: 'Sound: off' })).toBeVisible();
  });

  test('settings: Escape closes the sheet without changing the game', async ({ page }) => {
    await column(page, 4).click();
    await expect(caption(page)).toHaveText('Fig. 1 — Move 3. Your turn.');
    await toolbar(page, 'Settings');
    await expect(page.getByRole('dialog', { name: 'Set up a game' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(caption(page)).toHaveText('Fig. 1 — Move 3. Your turn.');
  });

  test('works with the flat drawing when WebGL is off', async ({ page }) => {
    await page.goto('/?renderer=svg');
    await expect(scene(page)).toHaveAttribute('data-renderer', 'svg');
    await twoPlayers(page);
    await play(page, '44');
    await expect(page.locator('.apparatus__disc')).toHaveCount(2);
  });
});

test('draws the machine in 3D when WebGL is available', async ({ page }) => {
  await returningVisitor(page);
  await page.goto('/');
  await expect(scene(page)).toHaveAttribute('data-renderer', 'webgl');
  await expect(page.locator('canvas.scene__canvas')).toBeVisible();
});

test('a disc takes time to fall', async ({ page }) => {
  await returningVisitor(page);
  await page.goto('/');
  await twoPlayers(page);
  await page.keyboard.press('4');
  await expect(scene(page)).toHaveAttribute('data-phase', 'animating');
  await expect(scene(page)).toHaveAttribute('data-phase', 'human-turn', { timeout: 10_000 });
  await expectMoves(page, '4');
});

test('first-game labels show until the first move', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'Part labels are for wide screens.');
  await page.goto('/');
  await expect(page.locator('.annotations__parts .callout__title')).toHaveText([
    'Linear Actuator',
    'Chip Dispenser',
    'Connect Four Board',
    'Control Panel',
  ]);
  await page.keyboard.press('4');
  await expect(page.locator('.annotations__parts')).toHaveClass(/is-hidden/);

  // Remembered: they don't come back on the next visit unless asked for.
  await page.reload();
  await expect(caption(page)).toContainText('Move');
  await expect(page.locator('.annotations__parts .callout__title')).toHaveCount(0);
});

test('Help brings the labels back until the next move', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'Checks the four wide-screen labels.');
  await returningVisitor(page);
  await page.goto('/');
  const help = page.getByRole('button', { name: 'Help', exact: true });
  await expect(help).toHaveAttribute('aria-pressed', 'false');
  await help.click();
  await expect(help).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.annotations__parts .callout__title')).toHaveCount(4);
  await page.keyboard.press('h');
  await expect(page.locator('.annotations__parts')).toHaveClass(/is-hidden/);
});

test('on a phone, two labels fit and the caption explains tapping', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'Phone layout.');
  await page.goto('/');
  await expect(page.locator('.annotations__parts .callout__title')).toHaveText([
    'Chip Dispenser',
    'Linear Actuator',
  ]);
  await expect(caption(page)).toHaveText(
    'Fig. 1 — Move 1. Tap a column to aim, then tap it again to drop.',
  );
  const viewport = page.viewportSize();
  for (const box of await page
    .locator('.annotations__parts text')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect))) {
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(viewport?.width ?? 0);
  }
});

test('on touch, the first tap aims and the second drops', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'Needs a touch screen.');
  await returningVisitor(page);
  await page.goto('/');
  await column(page, 5).tap();
  await expect(caption(page)).toHaveText('Fig. 1 — Move 1. Tap column 5 again to drop.');
  await expect(page.getByRole('img', { name: 'Column 5' })).toBeVisible();
  await expectMoves(page, '');

  // Tapping another column moves the aim instead.
  await column(page, 2).tap();
  await expect(caption(page)).toHaveText('Fig. 1 — Move 1. Tap column 2 again to drop.');
  await column(page, 2).tap();
  await expect(scene(page)).toHaveAttribute('data-moves', /^2/);
});

test.describe('on a landscape phone', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('the machine and the controls sit side by side', async ({ page }) => {
    await returningVisitor(page);
    await page.goto('/');
    await expect(scene(page)).toHaveAttribute('data-layout', 'short');
    const board = await column(page, 7).boundingBox();
    const panel = await page.getByRole('group', { name: 'Control panel' }).boundingBox();
    const text = await caption(page).boundingBox();
    if (!board || !panel || !text) throw new Error('Missing parts');
    expect(panel.x).toBeGreaterThan(board.x + board.width);
    expect(panel.y + panel.height).toBeLessThanOrEqual(text.y);
    expect(text.y + text.height).toBeLessThanOrEqual(390);
    await expect(page.locator('.scene__score-line')).toHaveText(/You 0.*Computer 0.*Draws 0/);
  });
});

test.describe('in a short laptop window', () => {
  test.use({ viewport: { width: 1024, height: 600 } });

  test('the control panel and results still fit on the table', async ({ page }) => {
    await page.goto('/');
    await expect(scene(page)).toHaveAttribute('data-layout', 'wide');
    for (const locator of [
      page.getByRole('group', { name: 'Control panel' }),
      page.getByRole('table'),
    ]) {
      const box = await locator.boundingBox();
      expect(box && box.y + box.height).toBeLessThanOrEqual(600);
    }
  });
});

test('fits on screen without sideways scrolling', async ({ page }) => {
  await page.goto('/');
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('No viewport');
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(viewport.width);
  const panel = await page.getByRole('group', { name: 'Control panel' }).boundingBox();
  expect(panel && panel.y + panel.height).toBeLessThanOrEqual(viewport.height);
});
