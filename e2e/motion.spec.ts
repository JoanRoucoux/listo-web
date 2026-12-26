import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { shopping } from './fixtures/listo-list';
import { slide, slidingRow } from './fixtures/slide';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'no-preference' } });

const SLOW = ':root { --dur-short: 60s !important; --dur-medium: 60s !important; }';

const leaving = '[data-leaving]';

test('folds a taken row away while the next one can already be taken', async ({ page }) => {
  await mockListoApi(page, Object.assign(member(), { list: shopping() }));
  await page.goto('/');
  const rows = page.locator('ui-item-row:not([data-leaving]):not([data-leaving] *)');
  await expect(rows.first()).toBeVisible();
  const count = await rows.count();
  await page.addStyleTag({ content: SLOW });

  await rows
    .first()
    .getByRole('button', { name: /^Prendre/ })
    .tap();
  await expect(rows).toHaveCount(count - 1);
  await expect(page.locator(leaving)).toHaveCount(1);

  await page.evaluate(() => document.getAnimations().forEach((animation) => animation.finish()));
  await expect(page.locator(leaving)).toHaveCount(0);
  await expect(rows).toHaveCount(count - 1);
});

test('keeps the rows where they were while articles are taken in a row', async ({ page }) => {
  const api = Object.assign(member(), { list: { ...shopping(), startedAt: undefined, first: true } });
  await mockListoApi(page, api);
  await page.goto('/');
  const hint = page.getByText(/^Glissez un article vers la gauche/);
  await expect(hint).toBeVisible();
  const rounds = page.getByRole('button', { name: /^Prendre/ });
  await expect(rounds.nth(2)).toBeInViewport();
  await page.waitForTimeout(2000);
  const spots = await Promise.all([0, 1, 2].map((index) => rounds.nth(index).boundingBox()));
  const count = await rounds.count();

  const finger = await page.context().newCDPSession(page);

  for (const spot of spots) {
    const point = { x: spot!.x + spot!.width / 2, y: spot!.y + spot!.height / 2 };
    await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await page.waitForTimeout(300);
    await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await expect(rounds).toHaveCount(count - 3);
  await expect(hint).toBeVisible();
  await expect(page.locator('[data-leaving] button[aria-pressed="true"], button[data-leaving]')).toHaveCount(3);

  await expect(page.locator(leaving)).toHaveCount(0);
  await expect(hint).toHaveCount(0);
  await expect(rounds).toHaveCount(count - 3);
  expect(api.list.items.filter(({ takenAt }) => takenAt)).toHaveLength(3);
});

test('folds a removed row at once, without waiting for the screen to be left alone', async ({ page }) => {
  await mockListoApi(page, Object.assign(member(), { list: shopping() }));
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^Lait/ })).toBeVisible();
  await slide(page, 'Lait');
  await page.addStyleTag({ content: SLOW });

  await slidingRow(page, 'Lait')
    .getByRole('button', { name: /^Retirer/ })
    .tap();

  await expect(page.locator(leaving)).toHaveCount(1);
  expect(await page.locator(leaving).evaluate((row) => row.getAnimations().map(({ playState }) => playState))).toEqual([
    'running',
  ]);
});

test('gives the page back as soon as a sheet closes', async ({ page }) => {
  await mockListoApi(page, member());
  await page.goto('/');
  const chip = page.getByRole('button', { name: 'Lidl' });
  await chip.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Vos magasins' });
  await expect(sheet).toBeVisible();
  await page.addStyleTag({ content: SLOW });

  await sheet.getByRole('button', { name: 'Fermer' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator(leaving)).toHaveCount(1);
  await expect(chip).toBeFocused();

  await chip.click();
  await expect(sheet).toBeVisible();
  await page.evaluate(() => document.getAnimations().forEach((animation) => animation.finish()));
  await expect(page.locator(leaving)).toHaveCount(0);
  await expect(sheet).toBeVisible();
});
