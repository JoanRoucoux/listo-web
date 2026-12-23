import { type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { type ListoApi, member, mockListoApi } from './fixtures/listo-api';
import { shopping } from './fixtures/listo-list';
import { cookbook } from './fixtures/listo-recipes';
import { checkScreen } from './fixtures/screen';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const open = async (page: Page): Promise<ListoApi> => {
  const api = member();
  Object.assign(api, { list: shopping(), recipes: cookbook() });
  await mockListoApi(page, api);
  await page.goto('/recipes/curry');
  return api;
};

test('cooks step by step with a timer, then says it was cooked', async ({ page }) => {
  await page.clock.install();
  const api = await open(page);
  await page.getByRole('link', { name: 'Cuisiner' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Étape 1 sur 2' })).toBeFocused();
  await checkScreen(page);
  await page.keyboard.press('Tab');
  await page.getByRole('button', { name: 'Suivant' }).press('Enter');
  await page.getByRole('button', { name: 'Minuteur 20 min' }).click();
  await expect(page.getByRole('timer')).toHaveText(/^(20:00|19:5\d)$/);
  await expect(page.getByRole('button', { name: 'Arrêter le minuteur de l’étape 2' })).toHaveText('Arrêter');
  await checkScreen(page);
  await page.clock.fastForward('20:01');
  await expect(page.getByRole('timer')).toHaveText('Terminé');
  await expect(page).toHaveTitle('Terminé · Cuisine');

  await page.getByRole('button', { name: 'J’ai cuisiné' }).click();
  await expect(page.getByText('C’est la quatrième fois que le foyer cuisine cette recette.')).toBeVisible();
  await checkScreen(page);
  await expect.poll(() => api.requests.filter((key) => key === 'POST /recipes/curry/cookings')).toHaveLength(1);

  await page.getByRole('button', { name: 'Retour à la recette' }).click();
  await expect(page).toHaveURL(/\/recipes\/curry$/);
});

test('leaves with the close button or the back button', async ({ page }) => {
  await open(page);
  await page.getByRole('link', { name: 'Cuisiner' }).click();
  await page.getByRole('button', { name: 'Quitter le mode cuisine' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Curry de pois chiches' })).toBeFocused();

  await page.getByRole('link', { name: 'Cuisiner' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Étape 1 sur 2' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/recipes\/curry$/);
});

test('keeps a timer running away from the cooking screen, and leads back to it', async ({ page }) => {
  await page.clock.install();
  await open(page);
  await page.getByRole('link', { name: 'Cuisiner' }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: 'Minuteur 20 min' }).click();

  await page.getByRole('button', { name: 'Arrêter le minuteur de l’étape 2' }).click();
  await page.getByRole('button', { name: 'Annuler' }).click();
  await expect(page.getByRole('timer')).toHaveText(/^(20:00|19:5\d)$/);

  await page.getByRole('button', { name: 'Quitter le mode cuisine' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Curry de pois chiches' })).toBeFocused();
  await page.clock.fastForward('20:01');
  const toast = page.getByRole('status').filter({ hasText: 'Minuteur terminé' });
  await expect(toast).toContainText('Curry de pois chiches, étape 2');
  await checkScreen(page);

  await toast.getByRole('button', { name: 'Voir' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Étape 2 sur 2' })).toBeVisible();
  await expect(page.getByRole('timer')).toHaveText('Terminé');
});

test('leads from the cooking of one recipe to the timer of another', async ({ page }) => {
  await page.clock.install();
  const api = await open(page);
  api.recipes[1]!.steps = ['Éplucher les pommes de terre.', 'Enfourner 60 minutes.'];
  await page.reload();
  await page.getByRole('link', { name: 'Cuisiner' }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: 'Minuteur 20 min' }).click();
  await page.getByRole('button', { name: 'Quitter le mode cuisine' }).click();
  await page.getByRole('link', { name: 'Retour' }).click();
  await page.getByRole('link', { name: /Gratin dauphinois/ }).click();
  await page.getByRole('link', { name: 'Cuisiner' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Étape 1 sur 2' })).toBeVisible();
  await page.clock.fastForward('20:01');

  await page.getByRole('button', { name: 'Voir' }).click();

  await expect(page).toHaveURL(/\/recipes\/curry\/cook/);
  await expect(page.getByText('Curry de pois chiches', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Étape 2 sur 2' })).toBeVisible();
  await expect(page.getByRole('timer')).toHaveText('Terminé');
});

test('starts each step at its beginning, however long the last one was', async ({ page }) => {
  const api = await open(page);
  const long = 'Remuer doucement sans laisser attacher au fond de la cocotte. '.repeat(16);
  api.recipes[0]!.steps = [long, long];
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.getByRole('link', { name: 'Cuisiner' }).click();
  const main = page.locator('main');
  await main.evaluate((element) => element.scrollTo(0, element.scrollHeight));
  expect(await main.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Suivant' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Étape 2 sur 2' })).toBeInViewport();
  expect(await main.evaluate((element) => element.scrollTop)).toBe(0);
});

test('lets an undo be taken before it announces the timer that rang', async ({ page }) => {
  await page.clock.install();
  const api = await open(page);
  api.list.recipes = [{ recipeId: 'curry', name: 'Curry de pois chiches', servings: 4 }];
  Object.assign(api.list.items[0]!, { recipeIds: ['curry'] });
  await page.reload();
  await page.getByRole('link', { name: 'Cuisiner' }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: 'Minuteur 20 min' }).click();
  await page.getByRole('button', { name: 'Quitter le mode cuisine' }).click();
  await page.clock.fastForward('20:01');
  await expect(page.getByText(/Minuteur terminé/)).toBeVisible();

  await page.getByRole('button', { name: 'Retirer de la liste' }).click();
  await expect(page.getByText(/Minuteur terminé/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Annuler' }).click();

  await expect(page.getByText(/Minuteur terminé/)).toBeVisible();
});
