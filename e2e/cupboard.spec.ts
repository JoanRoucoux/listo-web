import { type Locator, type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { type ListoApi, addShop, member, mockListoApi } from './fixtures/listo-api';
import { ME, itemOf, shopping } from './fixtures/listo-list';
import { cookbook } from './fixtures/listo-recipes';
import { checkScreen } from './fixtures/screen';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const open = async (page: Page, path = '/recipes/curry'): Promise<ListoApi> => {
  const api = member();
  Object.assign(api, { list: shopping(), recipes: cookbook() });
  await mockListoApi(page, api);
  await page.goto(path);
  return api;
};

const sheet = (page: Page, name: string): Locator => page.getByRole('dialog', { name });

test('adds a recipe to the list, finds it there, then takes it back and again', async ({ page }) => {
  const api = await open(page);
  const add = page.getByRole('button', { name: /Ajouter à la liste/ });
  await add.click();

  const cupboard = sheet(page, 'Curry de pois chiches');
  await expect(cupboard.getByRole('button', { name: 'Ajouter Café' })).toHaveAttribute('aria-pressed', 'false');
  await cupboard.getByRole('button', { name: /^Pâtes/ }).click();
  await expect(cupboard.getByRole('group', { name: 'Quantité de Pâtes' })).toBeVisible();
  await checkScreen(page);
  await page.keyboard.press('Escape');
  await expect(cupboard).toHaveCount(0);
  await expect(add).toBeFocused();

  await add.click();
  await cupboard.getByRole('button', { name: 'Ajouter 3 articles à la liste' }).click();
  await expect(sheet(page, 'Sur la liste')).toBeVisible();
  await checkScreen(page);
  expect(api.list.recipes).toEqual([{ recipeId: 'curry', name: 'Curry de pois chiches', servings: 4 }]);
  await sheet(page, 'Sur la liste').getByRole('button', { name: 'Fermer' }).last().click();
  await expect(page.getByText('pour 4 portions')).toBeVisible();
  await checkScreen(page);

  await page.getByRole('button', { name: 'Retirer de la liste' }).click();
  await expect(page.getByText('Recette retirée de la liste')).toBeVisible();
  await page.getByRole('button', { name: 'Annuler' }).click();
  await expect(page.getByText('pour 4 portions')).toBeVisible();
});

test('brings back to take what was in the trolley, for the new quantity only', async ({ page }) => {
  const api = await open(page);
  const pasta = api.articles.find(({ id }) => id === 'pasta')!;
  api.list.items.push({ ...itemOf(pasta, 500), takenBy: ME, takenAt: '2026-12-23T09:00:00Z' });
  await page.reload();
  await page.getByRole('button', { name: /Ajouter à la liste/ }).click();

  const cupboard = sheet(page, 'Curry de pois chiches');
  await expect(cupboard.getByRole('button', { name: /^Pâtes/ })).toContainText('Dans le caddie');
  await checkScreen(page);
  await cupboard.getByRole('button', { name: 'Ajouter 3 articles à la liste' }).click();
  await expect(sheet(page, 'Sur la liste')).toContainText('1 article à reprendre');

  const lines = api.list.items.filter(({ articleId }) => articleId === 'pasta');
  expect(lines.map(({ quantity, takenAt }) => [quantity, takenAt])).toEqual([[300, undefined]]);
});

test('adds from a card, then shows the recipe on the list', async ({ page }) => {
  await open(page, '/recipes');
  await page.getByRole('button', { name: 'Ajouter Curry de pois chiches à la liste' }).click();
  await sheet(page, 'Curry de pois chiches').getByRole('button', { name: 'Ajouter 3 articles à la liste' }).click();
  await sheet(page, 'Sur la liste').getByRole('link', { name: 'Voir la liste' }).click();

  const recipes = page.getByRole('navigation', { name: 'Recettes sur la liste' });
  await expect(recipes.getByRole('link', { name: /Curry de pois chiches/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Coriandre/ })).toContainText('Curry de pois chiches');
  await checkScreen(page);
  await recipes.getByRole('link', { name: /Curry de pois chiches/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Curry de pois chiches' })).toBeFocused();
});

test('asks which list, then which evening, and follows the choice', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-23T10:00:00'));
  const api = member();
  Object.assign(api, { list: shopping(), recipes: cookbook() });
  const market = addShop(api, 'Marché');
  await mockListoApi(page, api);
  await page.goto('/recipes/curry');

  await page.getByRole('button', { name: /Ajouter à la liste/ }).click();
  const cupboard = sheet(page, 'Curry de pois chiches');
  await expect(cupboard.getByRole('radio', { name: 'Lidl' })).toBeChecked();
  await cupboard.getByRole('radio', { name: 'Marché' }).click();
  await checkScreen(page);
  await cupboard.getByRole('button', { name: 'Ajouter 3 articles à la liste' }).click();

  const added = sheet(page, 'Sur la liste Marché');
  await expect(added.getByRole('button', { name: 'Pas de jour' })).toHaveAttribute('aria-pressed', 'true');
  await added.getByRole('button', { name: 'Vendredi' }).click();
  await expect(added.getByText('C’est au menu, vendredi soir.')).toBeVisible();
  await expect.poll(() => api.meals.map(({ day, slot }) => `${day} ${slot}`)).toEqual(['2026-12-25 evening']);
  await checkScreen(page);
  await added.getByRole('button', { name: 'Samedi' }).click();
  await expect.poll(() => api.meals.map(({ day }) => day)).toEqual(['2026-12-26']);
  await added.getByRole('button', { name: 'Pas de jour' }).click();
  await expect.poll(() => api.meals).toEqual([]);
  expect(market.list.recipes).toHaveLength(1);
  expect(api.list.recipes ?? []).toEqual([]);

  await added.getByRole('link', { name: 'Voir la liste' }).click();
  await expect(page.getByRole('button', { name: 'Marché' })).toBeVisible();
});
