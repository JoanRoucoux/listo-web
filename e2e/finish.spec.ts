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
  await mockListoApi(page, api);
  await page.goto('/');
  await page.getByRole('button', { name: 'Prendre Lait' }).tap();
  await expect(page.getByRole('button', { name: /Remettre Lait/ })).toBeVisible();

  await page.getByRole('button', { name: 'Terminer les courses' }).tap();
  const sheet = page.getByRole('dialog', { name: 'Terminer les courses ?' });
  await expect(sheet).toContainText('2 articles dans le caddie.');
  await expect(sheet).toContainText('Pris par Sam et vous.');
  await expect(sheet).toContainText('2 restent à prendre');
  await checkScreen(page);
  await sheet.getByRole('button', { name: /^Pain/ }).tap();
  await checkScreen(page);
  await sheet.getByRole('button', { name: 'Terminer et archiver' }).tap();

  await expect(page.getByRole('dialog', { name: 'Liste archivée' })).toContainText(
    '1 article reporté sur la nouvelle liste.',
  );
  await checkScreen(page);
  await page.getByRole('button', { name: 'Voir la nouvelle liste' }).tap();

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
