import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { shopping } from './fixtures/listo-list';
import { checkScreen } from './fixtures/screen';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const LONG = 'Anticonstitutionnellement'.repeat(4).slice(0, 80);

test('corrects a name and an aisle from the list', async ({ page }) => {
  const api = member();
  api.list = shopping();
  await mockListoApi(page, api);
  await page.goto('/');

  await page.getByRole('link', { name: /Vos articles/ }).tap();
  await expect(page).toHaveURL('/articles');
  await expect(page).toHaveTitle(/Vos articles/);
  await expect(page.getByRole('heading', { level: 1, name: 'Vos articles' })).toBeFocused();
  await expect(page.locator('app-tab-bar')).toHaveCount(0);
  await checkScreen(page);

  const row = page.getByRole('button', { name: 'Crème entière' });
  await row.tap();
  const sheet = page.getByRole('dialog', { name: 'Modifier l’article' });
  await expect(sheet).toBeFocused();
  await expect(sheet.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  await checkScreen(page);
  await page.keyboard.press('Escape');
  await expect(row).toBeFocused();

  await row.tap();
  await sheet.getByRole('textbox', { name: 'Nom de l’article' }).fill('crème liquide');
  await sheet.getByRole('button', { name: 'Enregistrer' }).tap();

  const corrected = page.getByRole('button', { name: 'Crème liquide' });
  await expect(corrected).toBeFocused();
  await corrected.tap();
  await sheet.getByRole('button', { name: 'Boissons' }).tap();
  await sheet.getByRole('button', { name: 'Enregistrer' }).tap();
  await expect(page.getByRole('region', { name: 'Boissons' }).getByRole('button')).toHaveText(['Crème liquide']);
  await expect(corrected).toBeFocused();
  expect(api.articles.find(({ id }) => id === 'cream')).toMatchObject({ name: 'Crème liquide', aisle: 'drinks' });

  await page.getByRole('link', { name: 'Retour à la liste' }).tap();
  await expect(page).toHaveURL('/');
});

test('opens the articles from the add page and leads back to it', async ({ page }) => {
  await mockListoApi(page, member());
  await page.goto('/add');
  await expect(page.getByRole('link', { name: 'Vos articles' })).toBeInViewport();
  await checkScreen(page);

  await page.getByRole('link', { name: 'Vos articles' }).tap();
  await expect(page).toHaveURL('/articles');
  await page.reload();
  await page.getByRole('link', { name: 'Retour à l’ajout' }).tap();

  await expect(page).toHaveURL('/add');
});

test('refuses a name already taken, before sending and from the server', async ({ page }) => {
  const api = member();
  await mockListoApi(page, api);
  await page.goto('/articles');
  await page.getByRole('button', { name: 'Crème entière' }).tap();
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
  await page.getByRole('button', { name: 'Crème entière' }).tap();
  await page.getByRole('button', { name: 'Supprimer l’article' }).tap();
  const confirm = page.getByRole('dialog', { name: /Supprimer «\sCrème entière\s»/ });
  await expect(confirm).toBeFocused();
  await checkScreen(page);

  await confirm.getByRole('button', { name: 'Supprimer' }).tap();

  await expect(page.getByText('Crème entière ne sera plus proposé')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Crème entière' })).toHaveCount(0);
  await expect(page.locator('[data-article]:focus')).toHaveCount(1);
  expect(api.articles.map(({ id }) => id)).not.toContain('cream');
  await checkScreen(page);
});

test('reads without network and changes nothing', async ({ page, context }) => {
  const api = member();
  await mockListoApi(page, api);
  await page.goto('/articles');
  await expect(page.getByRole('button', { name: 'Lait' })).toBeVisible();

  api.offline = true;
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Lait' }).tap();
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

  const search = page.getByRole('textbox', { name: 'Chercher un article' });
  await search.fill('ARTICLE 499');
  await expect(page.locator('[data-article]')).toHaveCount(1);

  await search.fill('anticonsti');
  await page.getByRole('button', { name: LONG }).tap();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Supprimer l’article' }).tap();
  await checkScreen(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).tap();
  await expect(page.getByText(`${LONG} ne sera plus proposé`)).toBeVisible();
  await checkScreen(page);

  await search.fill('kiwi');
  await expect(page.getByText('Aucun article à ce nom.')).toBeVisible();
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
  await page.getByRole('button', { name: 'Crème entière' }).tap();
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
