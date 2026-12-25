import { type Locator, type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { shopping } from './fixtures/listo-list';
import { checkScreen } from './fixtures/screen';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const LONG = 'Anticonstitutionnellement'.repeat(4).slice(0, 80);

const rowOf = (page: Page, name: string): Locator =>
  page.locator('[data-article]', { has: page.getByText(name, { exact: true }) });
const correct = async (page: Page, name: string): Promise<void> => {
  await rowOf(page, name).tap();
  await page.getByRole('button', { name: 'Corriger le nom ou le rayon' }).tap();
};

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

  await page.getByRole('button', { name: 'Ajouter Crème entière' }).tap();
  const row = rowOf(page, 'Crème entière');
  await expect(row).toBeFocused();
  await expect(page.getByRole('button', { name: 'Ajouter Crème entière' })).toHaveCount(0);
  await expect.poll(() => api.list.items.find(({ name }) => name === 'Crème entière')?.quantity).toBe(40);
  await checkScreen(page);

  await row.tap();
  await checkScreen(page);
  const link = page.getByRole('button', { name: 'Corriger le nom ou le rayon' });
  await link.tap();
  const sheet = page.getByRole('dialog', { name: 'Modifier l’article' });
  await expect(sheet).toBeFocused();
  await expect(sheet.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  await checkScreen(page);
  await page.keyboard.press('Escape');
  await expect(link).toBeFocused();

  await link.tap();
  await sheet.getByRole('textbox', { name: 'Nom de l’article' }).fill('crème liquide');
  await sheet.getByRole('button', { name: 'Enregistrer' }).tap();
  await expect(rowOf(page, 'Crème liquide')).toBeVisible();
  await expect(link).toBeFocused();
  await link.tap();
  await sheet.getByRole('button', { name: 'Boissons' }).tap();
  await sheet.getByRole('button', { name: 'Enregistrer' }).tap();
  await expect(page.getByRole('region', { name: 'Boissons' }).locator('[data-article]')).toHaveText([/^Crème liquide/]);
  await expect(rowOf(page, 'Crème liquide')).toBeFocused();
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
  await correct(page, 'Crème entière');
  const sheet = page.getByRole('dialog', { name: 'Modifier l’article' });
  const field = sheet.getByRole('textbox', { name: 'Nom de l’article' });
  const save = sheet.getByRole('button', { name: 'Enregistrer' });

  await field.fill('lait');
  await expect(sheet.getByText('Un autre article porte déjà ce nom.').first()).toBeVisible();
  await expect(save).toBeDisabled();
  await checkScreen(page);

  api.articles.push({ id: 'soy', name: 'Soja', aisle: 'fresh', unit: 'volume', usualQuantity: 100, uses: 0 });
  await field.fill('soja');
  await save.tap();
  await expect(sheet.getByText('Un autre article porte déjà ce nom.').first()).toBeVisible();
  await expect(field).toHaveValue('soja');
  await expect(save).toBeDisabled();
});

test('removes an article from the suggestions', async ({ page }) => {
  const api = member();
  await mockListoApi(page, api);
  await page.goto('/articles');
  await correct(page, 'Crème entière');
  await page.getByRole('button', { name: 'Supprimer l’article' }).tap();
  const confirm = page.getByRole('dialog', { name: /Supprimer «\sCrème entière\s»/ });
  await expect(confirm).toBeFocused();
  await checkScreen(page);

  await confirm.getByRole('button', { name: 'Supprimer' }).tap();

  await expect(page.getByText('Crème entière ne sera plus proposé')).toBeVisible();
  await expect(rowOf(page, 'Crème entière')).toHaveCount(0);
  await expect(page.locator('[data-article]:focus')).toHaveCount(1);
  expect(api.articles.map(({ id }) => id)).not.toContain('cream');
  await checkScreen(page);
});

test('reads without network and changes nothing', async ({ page, context }) => {
  const api = member();
  await mockListoApi(page, api);
  await page.goto('/articles');
  await expect(rowOf(page, 'Lait')).toBeVisible();

  api.offline = true;
  await context.setOffline(true);
  await correct(page, 'Lait');
  const sheet = page.getByRole('dialog', { name: 'Modifier l’article' });
  await sheet.getByRole('textbox', { name: 'Nom de l’article' }).fill('Lait entier');

  await expect(sheet.getByText('Hors connexion')).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  await expect(sheet.getByRole('button', { name: 'Supprimer l’article' })).toBeDisabled();
  await checkScreen(page);

  api.offline = false;
  await context.setOffline(false);
  await expect(sheet.getByRole('button', { name: 'Enregistrer' })).toBeEnabled();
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
  await expect(page.locator('[data-article]')).toHaveCount(api.articles.length);
  await checkScreen(page);

  const search = page.getByRole('textbox', { name: 'Ajouter ou chercher un article' });
  await search.fill('ARTICLE 499');
  await expect(page.locator('[data-article]')).toHaveCount(1);

  await search.fill('anticonsti');
  await page.locator('[data-article]').tap();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Corriger le nom ou le rayon' }).tap();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Supprimer l’article' }).tap();
  await checkScreen(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).tap();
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
  await correct(page, 'Crème entière');
  const sheet = page.getByRole('dialog', { name: 'Modifier l’article' });
  await sheet.getByRole('textbox', { name: 'Nom de l’article' }).fill('Crème');
  const drinks = sheet.locator('app-aisle-choice button', { hasText: 'Boissons' });
  await sheet.getByRole('button', { name: 'Enregistrer' }).tap();
  await expect.poll(() => held.length).toBe(1);
  await expect(sheet.locator('app-aisle-choice')).toHaveAttribute('inert');

  await drinks.click({ force: true });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(drinks).toHaveAttribute('aria-pressed', 'false');
  held[0]!();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
