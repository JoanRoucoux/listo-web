import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { shopping } from './fixtures/listo-list';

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
