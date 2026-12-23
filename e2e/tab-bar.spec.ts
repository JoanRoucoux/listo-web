import { type Locator, type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { itemOf, shopping } from './fixtures/listo-list';
import { cookbook } from './fixtures/listo-recipes';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const open = async (page: Page, path: string): Promise<void> => {
  const api = member();
  const list = shopping();
  for (let index = 0; index < 20; index += 1) {
    const article = api.articles[index % api.articles.length]!;
    list.items.push({ ...itemOf(article, index + 1), id: `more-${index}`, name: `Article ${index + 1}` });
  }
  const [curry] = cookbook();
  const recipes = Array.from({ length: 20 }, (_, index) => ({
    ...curry!,
    id: `recipe-${index}`,
    name: `Recette ${index + 1}`,
  }));
  Object.assign(api, { list, recipes });
  await mockListoApi(page, api);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  const last = path === '/' ? /^Article 20/ : /Recette 20/;
  await expect(page.getByRole(path === '/' ? 'button' : 'link', { name: last }).first()).toBeAttached();
};

const bar = (page: Page): Locator => page.getByRole('navigation', { name: 'Sections' });
const round = (page: Page): Locator => bar(page).locator('[data-tab-bar-round]');

const scrollTo = (page: Page, top: number): Promise<void> =>
  page.locator('main').evaluate(async (main, position) => {
    main.scrollTo(0, position);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, top);

const expectExpanded = async (page: Page): Promise<void> => {
  await expect(round(page)).toHaveCSS('opacity', '0');
};

const shrink = async (page: Page): Promise<void> => {
  await scrollTo(page, 100);
  await scrollTo(page, 400);
  await expect(round(page)).toHaveCSS('opacity', '1');
};

test('shrinks the tab bar on the way down, and expands it on the way up or on a tap', async ({ page }) => {
  await open(page, '/');
  await expectExpanded(page);

  await shrink(page);
  await scrollTo(page, 300);
  await expectExpanded(page);

  await shrink(page);
  await round(page).click();
  await expectExpanded(page);
});

test('reaches the other tab by keyboard while shrunk, and arrives with the bar expanded', async ({ page }) => {
  await open(page, '/');
  await shrink(page);

  await bar(page).getByRole('link', { name: 'Recettes' }).focus();
  await expectExpanded(page);
  await page.keyboard.press('Enter');

  await expect(page.getByRole('heading', { level: 1, name: 'Recettes' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Recette 20/ })).toBeAttached();
  await expectExpanded(page);
  await shrink(page);
  await round(page).click();
  await bar(page).getByRole('link', { name: 'Liste' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Courses' })).toBeVisible();
  await expectExpanded(page);
});

test('leaves every row in reach beside the round button', async ({ page }) => {
  await open(page, '/recipes');
  await shrink(page);
  await page.locator('main').evaluate((main) => main.scrollTo(0, main.scrollHeight));
  const last = page.getByRole('link', { name: /Recette 20/ });
  await expect(last).toBeInViewport();

  const lastBox = (await last.boundingBox())!;
  const roundBox = (await round(page).boundingBox())!;

  expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(roundBox.y);
});

test('never shrinks the tab bar on a wide screen', async ({ page }) => {
  await open(page, '/');
  await page.setViewportSize({ width: 1280, height: 600 });

  await scrollTo(page, 100);
  await scrollTo(page, 400);

  await expectExpanded(page);
});
