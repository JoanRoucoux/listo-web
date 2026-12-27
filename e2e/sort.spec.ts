import { type Locator, type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { cookbook } from './fixtures/listo-recipes';
import { slidingRow } from './fixtures/slide';

test.use({ serviceWorkers: 'block' });

const drag = async (page: Page, grip: Locator, by: number): Promise<void> => {
  await grip.evaluate((button) => button.scrollIntoView({ block: 'center' }));
  const box = (await grip.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + by / 2, { steps: 4 });
  await page.mouse.move(x, y + by, { steps: 4 });
};

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test.describe(`with ${reducedMotion} on motion`, () => {
    test.use({ contextOptions: { reducedMotion } });

    test('drags an aisle to its place', async ({ page }) => {
      const api = member();
      await mockListoApi(page, api);
      await page.goto('/aisles');
      const rows = page.locator('[data-sort-row]');
      const names = rows.locator('.type-item');
      await expect(names).toHaveText(['Fruits et légumes', 'Frais', 'Épicerie', 'Surgelés', 'Hygiène']);

      await drag(page, page.getByRole('button', { name: 'Déplacer Fruits et légumes, position 1 sur 5' }), 170);
      await expect(rows.nth(1)).toHaveCSS('translate', '0px -76px');
      await page.mouse.up();

      await expect(names).toHaveText(['Frais', 'Épicerie', 'Fruits et légumes', 'Surgelés', 'Hygiène']);
      await expect.poll(() => api.store.aisles).toEqual(['fresh', 'grocery', 'fruits-vegetables', 'frozen', 'hygiene']);
      await expect(rows.nth(1)).toHaveCSS('translate', 'none');
      await expect(page.getByText('Fruits et légumes, position 3 sur 5')).toBeAttached();
      await expect(page.getByRole('button', { name: /^Monter/ })).toHaveCount(0);
    });
  });
}

test('scrolls the page while an aisle is held near its bottom', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 480 });
  await mockListoApi(page, member());
  await page.goto('/aisles');
  const grip = page.getByRole('button', { name: 'Déplacer Fruits et légumes, position 1 sur 5' });
  const { y } = (await grip.boundingBox())!;

  await drag(page, grip, 450 - y);

  await expect(page.locator('[data-sort-row]').nth(4)).toHaveCSS('translate', '0px -76px');
  await page.mouse.up();
  await expect(page.locator('[data-sort-row] .type-item').nth(4)).toHaveText('Fruits et légumes');
});

test('never opens an aisle dragged by its handle, even sideways', async ({ page }) => {
  await mockListoApi(page, member());
  await page.goto('/aisles');
  const grip = page.getByRole('button', { name: 'Déplacer Frais, position 2 sur 5' });
  await grip.evaluate((button) => button.scrollIntoView({ block: 'center' }));
  const box = (await grip.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 160, y + 8, { steps: 8 });

  const front = slidingRow(page, 'Frais').locator('[data-swipe-front]');
  await expect(front).toHaveCSS('translate', /^0px( 0px)?$/);
  await page.mouse.up();
  await expect(front).toHaveCSS('translate', /^0px( 0px)?$/);
});

test('drags a step of a recipe', async ({ page }) => {
  const api = member();
  api.recipes = cookbook();
  await mockListoApi(page, api);
  await page.goto('/recipes/curry/edit');
  const steps = page.locator('[data-sort-row] .type-body');
  await expect(steps.first()).toBeVisible();
  const before = await steps.allTextContents();

  await drag(page, page.getByRole('button', { name: /^Déplacer l’étape 1 sur/ }), 160);
  await page.mouse.up();

  await expect(steps).toHaveText([...before.slice(1), before[0]!]);
});
