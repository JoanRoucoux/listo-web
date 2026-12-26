import { type Locator, type Page } from '@playwright/test';

import { unfoldAisles } from './fixtures/aisles';
import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { shopping } from './fixtures/listo-list';
import { cookbook } from './fixtures/listo-recipes';
import { checkScreen } from './fixtures/screen';
import { slide, slideAnd, slidingRow } from './fixtures/slide';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

test.beforeEach(({ page }) => unfoldAisles(page));

const LONG = 'Anticonstitutionnellement'.repeat(4).slice(0, 80);

const rowOf = (page: Page, name: string): Locator =>
  page.locator('[data-row]', { has: page.getByText(name, { exact: true }).first() });
const nameOf = (page: Page, name: string): Locator => page.getByRole('button', { name: new RegExp(`^${name}`) });
const roundOf = (page: Page, name: string): Locator =>
  page.getByRole('button', { name: `Mettre ${name} sur la liste`, exact: true });
const openSheet = async (page: Page, name: string): Promise<void> => {
  await nameOf(page, name).first().press('Enter');
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Modifier');
};
const fieldIn = (sheet: Locator): Locator => sheet.getByRole('textbox', { name: 'Nom' });
const save = (sheet: Locator): Locator => sheet.getByRole('button', { name: 'Enregistrer', exact: true });

test('reaches the articles from the tab bar, adds one and corrects it', async ({ page }) => {
  const api = member();
  api.list = shopping();
  await mockListoApi(page, api);
  await page.goto('/');

  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Articles' }).tap();
  await expect(page).toHaveURL('/articles');
  await expect(page).toHaveTitle('Articles | Listo');
  await expect(page.getByRole('heading', { level: 1, name: 'Articles' })).toBeFocused();
  await expect(page.getByRole('link', { name: 'Fermer' })).toHaveCount(0);
  await checkScreen(page);

  const round = roundOf(page, 'Crème entière');
  await round.tap();
  await expect(round).toHaveAttribute('aria-pressed', 'true');
  await expect(round).toBeFocused();
  await expect.poll(() => api.list.items.find(({ name }) => name === 'Crème entière')?.quantity).toBe(40);
  await checkScreen(page);
  await page.waitForTimeout(500);
  await round.tap();
  await expect(round).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => api.list.items.some(({ name }) => name === 'Crème entière')).toBe(false);

  const link = nameOf(page, 'Crème entière');
  await link.press('Enter');
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeFocused();
  await expect(sheet).toHaveAccessibleName('Modifier');
  await checkScreen(page);
  await page.keyboard.press('Escape');
  await expect(link).toBeFocused();

  await openSheet(page, 'Crème entière');
  await fieldIn(sheet).fill('crème liquide');
  await sheet.getByRole('combobox', { name: 'Rayon' }).selectOption('drinks');
  await save(sheet).tap();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Boissons' }).locator('[data-row]')).toHaveText([/Crème liquide/]);
  await expect(nameOf(page, 'Crème liquide')).toBeFocused();
  expect(api.articles.find(({ id }) => id === 'cream')).toMatchObject({ name: 'Crème liquide', aisle: 'drinks' });

  await page.locator('main').evaluate((main) => main.scrollTo(0, 0));
  await page.getByRole('link', { name: 'Liste', exact: true }).tap();
  await expect(page).toHaveURL('/');
});

test('keeps the old address of the addition', async ({ page }) => {
  await mockListoApi(page, member());

  await page.goto('/add');

  await expect(page).toHaveURL('/articles');
  await expect(page.getByRole('heading', { level: 1, name: 'Articles' })).toBeVisible();
});

test('stays ready to type after a reload when the list opened it', async ({ page }) => {
  await mockListoApi(page, member());
  await page.goto('/');
  await page.getByRole('link', { name: 'Ajouter un article' }).tap();
  await expect(page.getByRole('textbox', { name: 'Ajouter un article' })).toBeFocused();

  await page.reload();

  await expect(page.getByRole('textbox', { name: 'Ajouter un article' })).toBeFocused();
  await page.getByRole('link', { name: 'Fermer' }).tap();
  await expect(page).toHaveURL('/');
});

test('refuses a name already taken, before sending and from the server', async ({ page }) => {
  const api = member();
  await mockListoApi(page, api);
  await page.goto('/articles');
  await openSheet(page, 'Crème entière');
  const sheet = page.getByRole('dialog');
  const field = fieldIn(sheet);
  const button = save(sheet);

  await field.fill('lait');
  await expect(sheet.getByText('Un autre article porte déjà ce nom.').first()).toBeVisible();
  await expect(button).toBeDisabled();
  await checkScreen(page);

  api.articles.push({ id: 'soy', name: 'Soja', aisle: 'fresh', unit: 'volume', usualQuantity: 100, uses: 0 });
  await field.fill('soja');
  await button.tap();
  await expect(sheet.getByText('Un autre article porte déjà ce nom.').first()).toBeVisible();
  await expect(field).toHaveValue('soja');
  await expect(button).toBeDisabled();
});

test('removes an article from the suggestions', async ({ page }) => {
  const api = member();
  await mockListoApi(page, api);
  await page.goto('/articles');
  await openSheet(page, 'Crème entière');
  await page.getByRole('button', { name: 'Supprimer l’article' }).tap();
  const confirm = page.getByRole('dialog', { name: /Supprimer Crème entière\s\?/ });
  await expect(confirm).toBeFocused();
  await checkScreen(page);

  await confirm.getByRole('button', { name: 'Supprimer', exact: true }).tap();

  await expect(page.getByText('Crème entière ne sera plus proposé')).toBeVisible();
  await expect(rowOf(page, 'Crème entière')).toHaveCount(0);
  await expect(page.locator('[data-row] button:focus')).toHaveCount(1);
  expect(api.articles.map(({ id }) => id)).not.toContain('cream');
  await checkScreen(page);
});

test('keeps the quantity alone without network', async ({ page, context }) => {
  const api = member();
  api.list = shopping();
  await mockListoApi(page, api);
  await page.goto('/articles');
  await expect(rowOf(page, 'Lait')).toBeVisible();

  await openSheet(page, 'Lait');
  const sheet = page.getByRole('dialog');
  api.offline = true;
  await context.setOffline(true);

  await expect(sheet.getByText(/^Hors connexion\s: l’unité, le nom et le rayon/)).toBeVisible();
  await expect(fieldIn(sheet)).toBeDisabled();
  await expect(sheet.getByRole('combobox', { name: 'Rayon' })).toBeDisabled();
  await expect(sheet.getByRole('combobox', { name: 'Se compte' })).toBeDisabled();
  await expect(sheet.getByRole('button', { name: 'Supprimer l’article' })).toBeDisabled();
  await checkScreen(page);
  await sheet.getByRole('button', { name: 'Plus' }).tap();
  await save(sheet).tap();

  await expect(sheet).toHaveCount(0);
  await expect(rowOf(page, 'Lait').first()).toContainText('2 L');
  api.offline = false;
  await context.setOffline(false);
  await expect.poll(() => api.list.items.find(({ name }) => name === 'Lait')?.quantity).toBe(200);
});

test('searches among several hundred articles, long names included', async ({ page }) => {
  test.slow();
  const api = member();
  for (let index = 0; index < 500; index += 1) {
    api.articles.push({
      id: `many-${index}`,
      name: `Article ${index}`,
      aisle: index % 2 ? 'grocery' : 'fresh',
      unit: 'piece',
      usualQuantity: 1,
      uses: 0,
    });
  }
  api.articles.push({ id: 'long', name: LONG, aisle: 'fresh', unit: 'piece', usualQuantity: 1, uses: 0 });
  await mockListoApi(page, api);
  await page.goto('/articles');
  await expect(page.locator('[data-row]')).toHaveCount(api.articles.length);
  await checkScreen(page);

  const search = page.getByRole('textbox', { name: 'Ajouter ou chercher un article' });
  await search.fill('ARTICLE 499');
  await expect(page.locator('[data-row]')).toHaveCount(1);

  await search.fill('anticonsti');
  await checkScreen(page);
  await nameOf(page, 'Anti').press('Enter');
  await checkScreen(page);
  await page.getByRole('button', { name: 'Supprimer l’article' }).tap();
  await checkScreen(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer', exact: true }).tap();
  await expect(page.getByText(`${LONG} ne sera plus proposé`)).toBeVisible();
  await checkScreen(page);

  await search.fill('kiwi');
  await expect(page.getByRole('button', { name: /Nouvel article/ })).toBeVisible();
  await checkScreen(page);
});

test('lets nothing change while the save is under way', async ({ page }) => {
  await mockListoApi(page, member());
  const held: (() => void)[] = [];
  await page.route('**/api/articles/cream', async (route) => {
    await new Promise<void>((resolve) => held.push(resolve));
    await route.fallback();
  });
  await page.goto('/articles');
  await openSheet(page, 'Crème entière');
  const sheet = page.getByRole('dialog');
  await fieldIn(sheet).fill('Crème');
  const aisle = sheet.getByRole('combobox', { name: 'Rayon' });
  await save(sheet).tap();
  await expect.poll(() => held.length).toBe(1);
  await expect(aisle.locator('xpath=ancestor::*[@inert]')).toHaveCount(1);
  held[0]!();
  await expect(sheet).toHaveCount(0);
  await expect(nameOf(page, 'Crème 40')).toBeVisible();
});

test('opens the article from the name, and only the round takes it', async ({ page }) => {
  const api = member();
  api.list = shopping();
  api.recipes = cookbook();
  await mockListoApi(page, api);
  await page.goto('/');

  await nameOf(page, 'Lait').tap();
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Nom' })).toHaveValue('Lait');
  await checkScreen(page);
  expect(api.list.items.find(({ name }) => name === 'Lait')?.takenAt).toBeUndefined();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Prendre Lait' }).tap();
  await expect.poll(() => api.list.items.find(({ name }) => name === 'Lait')?.takenAt).toBeTruthy();

  await page.goto('/recipes/curry/edit');
  await nameOf(page, 'Coriandre').tap();
  await page.getByRole('dialog').getByRole('button', { name: 'Retirer de la recette' }).tap();
  await expect(nameOf(page, 'Coriandre')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('corrects the unit of an article on the list, and the line follows', async ({ page }) => {
  const api = member();
  api.list = shopping();
  await mockListoApi(page, api);
  await page.goto('/');
  await nameOf(page, 'Lait').tap();
  const sheet = page.getByRole('dialog');

  const counted = sheet.getByRole('combobox', { name: 'Se compte' });
  await counted.selectOption('bouteille');
  await expect(sheet.getByRole('group', { name: 'Quantité' })).toContainText('1 bouteille');
  await sheet.getByRole('button', { name: 'Plus' }).tap();
  await checkScreen(page);
  await save(sheet).tap();

  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Lait\s*2 bouteilles/ })).toBeVisible();
  expect(api.articles.find(({ id }) => id === 'milk')).toMatchObject({ unit: 'pack', packWord: 'bouteille' });
  await expect.poll(() => api.list.items.find(({ name }) => name === 'Lait')?.quantity).toBe(2);
});

test('keeps the round and the sheet on a small phone with the longest name', async ({ page }) => {
  const long = `Anti${'constitutionnellement'.repeat(3)}`.slice(0, 60);
  const api = member();
  api.list = shopping();
  Object.assign(api.list.items[0]!, { name: long });
  await mockListoApi(page, api);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');

  const round = (await page.getByRole('button', { name: `Prendre ${long}` }).boundingBox())!;
  expect(round.x + round.width).toBeLessThanOrEqual(320);
  expect(Math.min(round.width, round.height)).toBeGreaterThanOrEqual(44);

  await nameOf(page, 'Anti').tap();
  const sheet = (await page.getByRole('dialog').boundingBox())!;
  expect(sheet.x + sheet.width).toBeLessThanOrEqual(320);
  await checkScreen(page);
});

test('slides a row to edit or delete it, without taking or opening it', async ({ page }) => {
  const api = member();
  await mockListoApi(page, api);
  await page.goto('/articles');
  await expect(rowOf(page, 'Lait')).toBeVisible();

  await slide(page, 'Lait');

  await expect(slidingRow(page, 'Lait').getByRole('button', { name: 'Modifier Lait' })).toBeInViewport();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(roundOf(page, 'Lait')).toHaveAttribute('aria-pressed', 'false');
  await checkScreen(page);
  await slidingRow(page, 'Lait').getByRole('button', { name: 'Modifier Lait' }).tap();
  const sheet = page.getByRole('dialog');
  await expect(fieldIn(sheet)).toHaveValue('Lait');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  await slideAnd(page, 'Lait', 'Supprimer');
  await expect(sheet).toHaveAccessibleName(/^Supprimer Lait\s\?$/);
  await checkScreen(page);
  await sheet.getByRole('button', { name: 'Annuler' }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(nameOf(page, 'Lait')).toBeFocused();

  await slideAnd(page, 'Lait', 'Supprimer');
  await sheet.getByRole('button', { name: 'Supprimer', exact: true }).tap();
  await expect(page.getByText('Lait ne sera plus proposé')).toBeVisible();
  expect(api.articles.map(({ id }) => id)).not.toContain('milk');
});
