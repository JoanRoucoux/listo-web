import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { ME, SAM, shopping } from './fixtures/listo-list';
import { cookbook } from './fixtures/listo-recipes';
import { checkScreen } from './fixtures/screen';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

test('finishes the shopping and carries over what is left', async ({ page }) => {
  const api = member();
  api.list = shopping();
  const taken = new Date().toISOString();
  Object.assign(api.list.items[0]!, { takenAt: taken, takenBy: SAM });
  api.list.startedAt = taken;
  api.recaps[api.list.id] = {
    id: api.list.id,
    storeId: api.store.id,
    finishedAt: taken,
    items: [],
    carried: 1,
    completeRecipes: 0,
  };
  await mockListoApi(page, api);
  await page.goto('/');
  await page.getByRole('button', { name: 'Prendre Lait' }).tap();
  await expect(page.getByRole('button', { name: /Remettre Lait/ })).toBeVisible();

  await page.getByRole('button', { name: 'Terminer les courses' }).tap();
  const sheet = page.getByRole('dialog', { name: 'Terminer les courses ?' });
  await expect(sheet).toContainText('2 articles dans le caddie.');
  await expect(sheet).toContainText('Pris par Sam et vous.');
  await expect(sheet).toContainText('2 articles pour la prochaine fois');
  await checkScreen(page);
  await sheet.getByRole('button', { name: 'Garder Pain pour la prochaine fois' }).tap();
  await expect(sheet).toContainText('1 article pour la prochaine fois');
  await checkScreen(page);
  await sheet.getByRole('button', { name: 'Terminer les courses' }).tap();

  await expect(page.getByRole('heading', { level: 1, name: 'Courses terminées !' })).toBeVisible();
  await page.getByRole('button', { name: 'Fermer' }).tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Café\s*250 g/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Pain/ })).toHaveCount(0);
});

test('gives room to a missing recipe told on several lines', async ({ page }) => {
  const api = member();
  Object.assign(api, { list: shopping(), recipes: cookbook() });
  const [taken, missing, other] = api.list.items;
  Object.assign(taken!, { takenBy: ME, takenAt: '2026-12-23T09:00:00Z' });
  api.list.startedAt = taken!.takenAt;
  Object.assign(missing!, { name: 'Concentré de tomates italiennes', recipeIds: ['curry'] });
  Object.assign(other!, { name: 'Haricots rouges en conserve', recipeIds: ['curry'] });
  api.list.recipes = [{ recipeId: 'curry', name: 'Curry de pois chiches', servings: 4 }];
  await mockListoApi(page, api);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Terminer les courses' }).click();

  const pill = page.getByRole('dialog').getByText(/il manque/);
  const box = await pill.evaluate((element) => {
    const style = getComputedStyle(element.closest('ui-tag')!);
    const height = element.closest('ui-tag')!.getBoundingClientRect().height;
    return {
      height,
      side: parseFloat(style.paddingLeft),
      top: parseFloat(style.paddingTop),
      radius: parseFloat(style.borderTopLeftRadius),
    };
  });

  expect(box.height).toBeGreaterThan(50);
  expect(box.side).toBeGreaterThanOrEqual(16);
  expect(box.top).toBeGreaterThanOrEqual(8);
  expect(box.radius).toBeLessThanOrEqual(24);
});

test('offers to finish right under the message once everything is in the trolley', async ({ page }) => {
  const api = member();
  api.list = shopping();
  const at = new Date().toISOString();
  api.list.items.forEach((item) => Object.assign(item, { takenAt: at, takenBy: ME }));
  api.list.startedAt = at;
  await mockListoApi(page, api);
  await page.goto('/');

  await expect(page.getByText('Tout est dans le caddie.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Terminer les courses' })).toHaveCount(1);
  await checkScreen(page);
  await page.getByRole('button', { name: 'Terminer les courses' }).tap();
  await expect(page.getByRole('dialog', { name: 'Terminer les courses ?' })).toBeVisible();
});
