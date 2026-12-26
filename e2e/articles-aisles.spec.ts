import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { shopping } from './fixtures/listo-list';
import { checkScreen } from './fixtures/screen';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

test('opens one aisle at first, and remembers the ones opened', async ({ page }) => {
  const api = member();
  api.list = shopping();
  await mockListoApi(page, api);
  await page.goto('/articles');
  const bands = page.locator('ui-aisle-band');
  const folders = bands.getByRole('button', { expanded: false });
  const opened = bands.getByRole('button', { expanded: true });
  await expect(opened).toHaveCount(1);
  const shown = await bands.locator('[data-row]').count();
  const closed = await folders.count();
  await checkScreen(page);

  await folders.first().tap();

  await expect(opened).toHaveCount(2);
  await expect.poll(() => bands.locator('[data-row]').count()).toBeGreaterThan(shown);
  await expect(folders).toHaveCount(closed - 1);
  await page.reload();
  await expect(opened).toHaveCount(2);
});

test('keeps the title of an open aisle right under the top strip', async ({ page }) => {
  const api = member();
  for (let index = 0; index < 40; index += 1) {
    api.articles.push({
      id: `many-${index}`,
      name: `Article ${index}`,
      aisle: 'fruits-vegetables',
      unit: 'piece',
      usualQuantity: 1,
      uses: 0,
    });
  }
  await mockListoApi(page, api);
  await page.goto('/articles');
  const band = page.locator('ui-aisle-band').first();
  const heading = band.getByRole('heading');
  await expect(heading).toBeVisible();

  await band
    .locator('[data-row]')
    .nth(20)
    .evaluate((row) => row.scrollIntoView({ block: 'center' }));

  const strip = (await page.getByTestId('top-edge').boundingBox())!;
  await expect.poll(async () => Math.round((await heading.boundingBox())!.y)).toBe(Math.round(strip.height));
  await checkScreen(page);
});
