import { type Locator, type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';

test.use({ serviceWorkers: 'block' });

const openAisles = async (page: Page): Promise<Locator> => {
  await mockListoApi(page, member());
  await page.goto('/aisles');
  const row = page.getByRole('listitem').filter({ hasText: 'Frais' });
  await expect(row).toBeVisible();
  return row;
};

const elapsed = (row: Locator): Promise<number[]> =>
  row.evaluate((element) => element.getAnimations().map((animation) => Number(animation.currentTime)));

const skip = (row: Locator, to: number): Promise<void> =>
  row.evaluate((element, time) => element.getAnimations().forEach((animation) => (animation.currentTime = time)), to);

test.describe('with motion', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('plays the arrival again on a second quick move of the same aisle', async ({ page }) => {
    const row = await openAisles(page);
    await page.addStyleTag({ content: ':root { --dur-short: 60s !important; }' });

    for (const name of ['Monter Frais', 'Descendre Frais', 'Monter Frais']) {
      await page.getByRole('button', { name }).dispatchEvent('click');
      await expect.poll(async () => (await elapsed(row)).filter((time) => time < 20_000)).toHaveLength(1);
      await skip(row, 30_000);
    }
  });
});

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('moves an aisle without playing anything', async ({ page }) => {
    const row = await openAisles(page);

    await page.getByRole('button', { name: 'Monter Frais' }).tap();

    await expect(row).toHaveClass(/\brise\b/);
    expect(await elapsed(row)).toEqual([]);
  });
});
