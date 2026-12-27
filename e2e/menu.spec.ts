import { type Locator, type Page } from '@playwright/test';

import { expectNoAccessibilityViolations } from './fixtures/accessibility';
import { expect, test } from './fixtures/base-test';
import { type ListoApi, member, mockListoApi } from './fixtures/listo-api';
import { SAM, shopping } from './fixtures/listo-list';
import { planned } from './fixtures/listo-menu';
import { type Recipe, cookbook } from './fixtures/listo-recipes';
import { emit } from './fixtures/listo-stream';
import { checkScreen } from './fixtures/screen';
import { slide, slideAnd, slidingRow } from './fixtures/slide';

test.use({ serviceWorkers: 'block', timezoneId: 'Europe/Paris', contextOptions: { reducedMotion: 'reduce' } });

const recipes = (): Recipe[] => {
  const [curry, gratin] = cookbook();
  const another = (id: string, name: string, lastCookedAt?: string): Recipe => ({
    ...gratin!,
    id,
    name,
    minutes: 40,
    cookedCount: lastCookedAt ? 2 : 0,
    lastCookedAt,
  });
  return [
    { ...curry!, lastCookedAt: '2026-12-09T19:00:00Z' },
    gratin!,
    another('quiche', 'Quiche aux poireaux', '2026-11-18T19:00:00Z'),
    another('soupe', 'Soupe de potiron'),
  ];
};

const household = (): ListoApi => {
  const api = member();
  Object.assign(api, { list: shopping(), recipes: recipes() });
  api.meals = [
    planned(api, 'p1', 'gratin', '2026-12-15', 'evening'),
    planned(api, 'p2', 'quiche', '2026-12-17', 'noon'),
    planned(api, 'w1', 'curry', '2026-12-21', 'evening', { meals: 2, cookedAt: '2026-12-21T19:00:00Z' }),
    planned(api, 'w2', 'gratin', '2026-12-22', 'evening'),
    planned(api, 'w3', 'soupe', '2026-12-23', 'evening'),
    planned(api, 'w4', 'curry', '2026-12-25', 'noon', { meals: 2 }),
  ];
  return api;
};

const open = async (page: Page, api = household(), path = '/menu'): Promise<ListoApi> => {
  await page.clock.setFixedTime(new Date('2026-12-23T10:00:00+01:00'));
  await mockListoApi(page, api);
  await page.goto(path);
  if (path === '/menu') {
    await expect(page.getByRole('heading', { level: 1, name: 'Cette semaine' })).toBeAttached();
  }
  return api;
};

const slot = (page: Page, name: string): Locator => page.getByRole('group', { name, exact: true });
const front = (page: Page, name: string): Locator => slidingRow(page, name).locator('[data-swipe-front]').first();

test('reaches the menu by its tab, starts at today and reads it all', async ({ page }) => {
  await open(page, household(), '/');
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Menu' }).click();

  await expect(page.getByRole('region', { name: 'Mercredi 23' })).toBeInViewport();
  await expect(slot(page, 'mercredi soir').getByRole('link', { name: /^Cuisiner/ })).toBeVisible();
  const round = page.getByRole('navigation', { name: 'Sections' }).locator('[data-tab-bar-round]');
  await expect(round).toHaveCSS('opacity', '0');
  await page.locator('main').evaluate((main) => main.scrollBy(0, 300));
  await expect(round).toHaveCSS('opacity', '1');
  await expect(page.getByRole('region', { name: 'Lundi 21' })).toContainText('Cuisiné');
  await checkScreen(page);
});

test('plans a recipe, stretches it, removes it, and takes a past week again', async ({ page }) => {
  const api = await open(page);

  await page.getByRole('button', { name: 'Choisir une recette pour jeudi soir' }).click();
  const sheet = page.getByRole('dialog', { name: 'Choisir une recette' });
  await expectNoAccessibilityViolations(page);
  await sheet.getByRole('button', { name: /^Quiche/ }).click();
  await expect(slot(page, 'jeudi soir').getByRole('link', { name: 'Quiche aux poireaux' })).toBeVisible();

  await page.getByRole('button', { name: 'Un repas de plus, jeudi soir' }).click();
  await expect(slot(page, 'vendredi midi')).toContainText('Curry');
  await page.getByRole('button', { name: 'Un repas de plus, vendredi midi' }).click();
  await expect.poll(() => api.meals.find(({ id }) => id === 'w4')!.meals).toBe(3);

  await slideAnd(page, 'Quiche aux poireaux', 'Retirer');
  await expect(page.getByRole('button', { name: 'Choisir une recette pour jeudi soir' })).toBeFocused();

  await page.getByRole('button', { name: 'Reprendre une semaine' }).click();
  await expectNoAccessibilityViolations(page);
  await page.getByRole('button', { name: /^Semaine du 14 décembre.+Gratin/ }).click();
  await expect(slot(page, 'jeudi soir').getByRole('link', { name: 'Quiche aux poireaux' })).toBeVisible();
});

test('changes a planned recipe by a slide, for the same evening and as many meals', async ({ page }) => {
  const api = await open(page);
  await slide(page, 'Curry');
  await expect(front(page, 'Curry')).not.toHaveCSS('translate', /^0px( 0px)?$/);
  await slide(page, 'Soupe de potiron');
  await expect(front(page, 'Curry')).toHaveCSS('translate', /^0px( 0px)?$/);
  await checkScreen(page);

  const lunch = slot(page, 'vendredi midi');
  await slideAnd(page, 'vendredi midi', 'Changer');
  await page
    .getByRole('dialog', { name: 'Choisir une recette' })
    .getByRole('button', { name: /^Quiche/ })
    .click();

  await expect(lunch.getByRole('link', { name: 'Quiche aux poireaux' })).toBeFocused();
  await expect(slot(page, 'vendredi soir')).toContainText('Restes');
  expect(api.meals.filter(({ day }) => day === '2026-12-25')).toMatchObject([
    { recipeId: 'quiche', slot: 'noon', meals: 2 },
  ]);
});

test('never follows the recipe nor changes the meals by a slide, and takes leftovers off', async ({ page }) => {
  const api = await open(page);
  const dinner = slot(page, 'mercredi soir');

  for (const held of [
    dinner.getByRole('link', { name: 'Soupe de potiron', exact: true }),
    dinner.getByRole('button', { name: 'Un repas de plus, mercredi soir' }),
  ]) {
    await held.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const { x, y, width, height } = (await held.boundingBox())!;
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width / 2 - 140, y + height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(front(page, 'Soupe de potiron')).not.toHaveCSS('translate', /^0px( 0px)?$/);
    await expect(page).toHaveURL(/\/menu$/);
    await page.getByRole('heading', { name: 'Mercredi 23' }).click();
    await expect(front(page, 'Soupe de potiron')).toHaveCSS('translate', /^0px( 0px)?$/);
  }
  expect(api.requests.filter((request) => request.startsWith('PATCH'))).toEqual([]);

  await slide(page, 'vendredi soir');
  await checkScreen(page);
  await expect(slot(page, 'vendredi soir').getByRole('button', { name: /^Changer/ })).toHaveCount(0);
  await slideAnd(page, 'vendredi soir', 'Retirer');
  await expect(page.getByRole('button', { name: 'Choisir une recette pour vendredi soir' })).toBeFocused();
});

test('cooks a meal from the menu and finds it marked', async ({ page }) => {
  const api = await open(page);
  await page.getByRole('link', { name: /^Cuisiner pas à pas\s: Soupe de potiron, mercredi soir$/ }).click();
  await expect(page).toHaveURL(/\/recipes\/soupe\/cook\?servings=6&meal=w3$/);
  await page.getByRole('button', { name: 'J’ai cuisiné' }).click();
  await page.getByRole('button', { name: 'Retour au menu' }).click();

  await expect(page).toHaveURL(/\/menu$/);
  await expect(slot(page, 'mercredi soir').getByText('Cuisiné')).toBeVisible();
  await expect.poll(() => api.meals.find(({ id }) => id === 'w3')!.cookedAt).toBeTruthy();
});

test('puts on the list what is missing, then says all is there', async ({ page }) => {
  const api = await open(page);

  await page.getByRole('button', { name: /^Mettre 2 recettes sur la liste/ }).click();
  await expect(page.getByRole('dialog', { name: 'Recettes du menu' })).toBeVisible();
  await checkScreen(page);
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Ajouter .* à la liste$/ })
    .click();

  await expect(page.getByRole('dialog', { name: 'Sur la liste' })).toBeVisible();
  await expect.poll(() => api.requests).toContain('POST /list/additions');
  await page.getByRole('dialog').getByRole('button', { name: 'Fermer' }).last().click();
  await expect(page.getByText('Tout est sur la liste')).toBeVisible();
  await expect(slot(page, 'mercredi soir').getByText('Sur la liste')).toBeVisible();
  await checkScreen(page);
});

test('gives an evening to a recipe without a day', async ({ page }) => {
  const api = household();
  api.bought.add('quiche');
  await open(page, api);

  await expect(page.getByText('Courses faites. Donnez-leur un soir, ou laissez-les là.')).toBeVisible();
  await page.getByRole('button', { name: 'Quiche aux poireaux' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Quiche aux poireaux' });
  await checkScreen(page);
  await sheet.getByRole('button', { name: 'Jeudi 24' }).click();

  await expect(slot(page, 'jeudi soir').getByRole('link', { name: 'Quiche aux poireaux' })).toBeVisible();
  await expect(slot(page, 'jeudi soir').getByText('Courses faites')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sans jour' })).toHaveCount(0);
});

test('jumps to a day from the week strip, which stays in reach', async ({ page }) => {
  await open(page);
  const strip = page.getByRole('list', { name: 'Jours de la semaine' });
  await expect(strip.getByRole('button')).toHaveCount(7);

  await strip.getByRole('button', { name: /^vendredi 25 décembre/ }).click();

  await expect(page.getByRole('heading', { name: 'Vendredi 25' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Vendredi 25' })).toBeInViewport();
  await expect(strip).toBeInViewport();
  const under = (await page.getByRole('heading', { name: 'Vendredi 25' }).boundingBox())!;
  const above = (await strip.boundingBox())!;
  expect(under.y).toBeGreaterThan(above.y + above.height);
  await checkScreen(page);
});

test('keeps long names and the strip within 320 pixels', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const api = household();
  const long = 'Gratin de courge butternut aux noisettes et à la sauge fraîche';
  api.recipes = api.recipes.map((recipe) => (recipe.id === 'gratin' ? { ...recipe, name: long } : recipe));
  api.meals = [
    planned(api, 'w0', 'gratin', '2026-12-21', 'evening'),
    planned(api, 'w3', 'gratin', '2026-12-24', 'evening'),
  ];
  api.bought.add('quiche');
  await open(page, api);

  await expect(slot(page, 'lundi soir').getByRole('link', { name: long })).toBeVisible();
  expect(await page.locator('main').evaluate((main) => main.scrollWidth <= main.clientWidth)).toBe(true);
  const day = await page.getByRole('list', { name: 'Jours de la semaine' }).getByRole('button').first().boundingBox();
  expect(day!.width).toBeGreaterThanOrEqual(44);
  await checkScreen(page);
});

test('follows a change made by the other member', async ({ page }) => {
  const api = await open(page);
  await expect(slot(page, 'mercredi soir')).toContainText('Soupe');

  api.meals.push(planned(api, 'w9', 'quiche', '2026-12-24', 'evening'));
  await emit(page, { type: 'menu-changed', author: SAM });

  await expect(slot(page, 'jeudi soir').getByRole('link', { name: 'Quiche aux poireaux' })).toBeVisible();
});

test('reads the menu offline, without offering to change it', async ({ page, context }) => {
  const api = await open(page);
  await expect(slot(page, 'mercredi soir')).toContainText('Soupe');

  api.offline = true;
  await context.setOffline(true);

  await expect(page.getByText('Hors connexion')).toBeVisible();
  await expect(slot(page, 'mercredi soir')).toContainText('Soupe');
  await expect(page.getByRole('button', { name: /^(Retirer|Changer)/ })).toHaveCount(0);
  await slide(page, 'Soupe de potiron');
  await expect(front(page, 'Soupe de potiron')).toHaveCSS('translate', /^0px( 0px)?$/);
  await expect(page.getByRole('button', { name: 'Choisir une recette pour jeudi soir' })).toBeDisabled();
  await checkScreen(page);
});

test('only reads a past week', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Semaine du 14 décembre', exact: true }).click();

  await expect(page).toHaveURL(/week=2026-12-14$/);
  await expect(slot(page, 'mardi soir').getByRole('link', { name: 'Gratin dauphinois' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Retirer|Changer|Choisir|Un repas)/ })).toHaveCount(0);
  await slide(page, 'Gratin dauphinois');
  await expect(front(page, 'Gratin dauphinois')).toHaveCSS('translate', /^0px( 0px)?$/);
  await expect(page).toHaveURL(/week=2026-12-14$/);
  await checkScreen(page);
});

test('leads a household without recipes to a first one', async ({ page }) => {
  const api = member();
  api.list = shopping();
  await open(page, api);

  await expect(page.getByRole('link', { name: 'Nouvelle recette' })).toBeVisible();
  await checkScreen(page);
});
