import { type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { type ListoApi, member, mockListoApi } from './fixtures/listo-api';
import { emptyList, shopping } from './fixtures/listo-list';
import { planned } from './fixtures/listo-menu';
import { cookbook } from './fixtures/listo-recipes';
import { checkScreen } from './fixtures/screen';

test.use({ serviceWorkers: 'block', timezoneId: 'Europe/Paris', contextOptions: { reducedMotion: 'reduce' } });

const LONG_NAME = 'Curry de pois chiches aux épinards et au lait de coco grillé';

const household = (): ListoApi => {
  const api = member();
  const [curry, gratin] = cookbook();
  const soup = { ...gratin!, id: 'soup', name: 'Soupe de potiron' };
  Object.assign(api, { list: shopping(), recipes: [{ ...curry!, name: LONG_NAME }, gratin!, soup] });
  api.meals = [
    planned(api, 'w1', 'curry', '2026-12-23', 'evening'),
    planned(api, 'w2', 'gratin', '2026-12-24', 'evening'),
  ];
  return api;
};

const open = async (page: Page, api = household()): Promise<ListoApi> => {
  await page.clock.setFixedTime(new Date('2026-12-23T10:00:00+01:00'));
  await mockListoApi(page, api);
  await page.goto('/');
  return api;
};

test('puts the recipes of the menu on the list while it is prepared', async ({ page }) => {
  const api = await open(page);
  const row = page.getByRole('button', { name: /^2 recettes du menu à ajouter/ });

  await expect(row).toContainText(`${LONG_NAME}, Gratin dauphinois`);
  await checkScreen(page);
  await row.tap();
  const sheet = page.getByRole('dialog', { name: 'Recettes du menu' });
  await checkScreen(page);
  await sheet.getByRole('button', { name: /^Ajouter \d+ articles à la liste$/ }).tap();

  await expect(page.getByRole('dialog', { name: 'Sur la liste' })).toBeVisible();
  expect(api.requests).toContain('POST /list/additions');
});

test('chooses a recipe from the list, from the menu or among the others', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('button', { name: /du menu à ajouter/ })).toBeVisible();

  await page.getByRole('button', { name: 'Recette', exact: true }).tap();
  const sheet = page.getByRole('dialog', { name: 'Choisir une recette' });
  await expect(sheet).toContainText(`${LONG_NAME} ce soir, Gratin dauphinois jeudi.`);
  await expect(sheet.getByRole('button', { name: 'Mettre ces 2 recettes sur la liste' })).toBeVisible();
  await checkScreen(page);
  await sheet.getByRole('textbox', { name: 'Chercher une recette ou un ingrédient' }).fill('pois');
  await expect(sheet.getByRole('heading', { name: 'Vos recettes' })).toBeVisible();
  await checkScreen(page);
  await sheet.getByRole('textbox', { name: 'Chercher une recette ou un ingrédient' }).fill('');
  await sheet.getByRole('button', { name: /^Soupe de potiron/ }).tap();

  await expect(page.getByRole('dialog', { name: 'Soupe de potiron' })).toBeVisible();
  await expect(sheet).toHaveCount(0);
});

test('chooses a recipe from an empty list', async ({ page }) => {
  const api = household();
  api.list = emptyList({ first: false });
  api.meals = [];
  await open(page, api);
  await checkScreen(page);

  await page.getByRole('button', { name: /^Choisir une recette/ }).tap();

  await expect(page.getByRole('dialog', { name: 'Choisir une recette' })).toContainText(LONG_NAME);
  await checkScreen(page);
});
