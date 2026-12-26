import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { shopping } from './fixtures/listo-list';
import { checkScreen } from './fixtures/screen';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

test('adds a known article and a new one', async ({ page }) => {
  const api = member();
  api.list = shopping();
  await mockListoApi(page, api);
  await page.goto('/');
  await page.getByRole('link', { name: 'Ajouter un article' }).tap();

  const field = page.getByRole('textbox', { name: 'Ajouter un article' });
  await expect(field).toBeFocused();
  await expect(page.getByRole('heading', { level: 1, name: 'Articles' })).toBeAttached();
  await checkScreen(page);
  await field.fill('crè');
  const round = page.getByRole('button', { name: 'Mettre Crème entière sur la liste' });
  await expect(round).toHaveAttribute('aria-pressed', 'false');
  await checkScreen(page);
  await round.tap();
  await expect(round).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-row]', { hasText: 'Crème entière' })).toContainText('40 cl');
  await expect(field).toBeFocused();

  await field.fill('crémant d’Alsace');
  await page.getByRole('button', { name: /Nouvel article/ }).tap();
  await expect(page.getByRole('heading', { level: 1, name: 'Crémant d’Alsace' })).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Boissons' }).tap();
  await page.getByRole('button', { name: 'Ajouter à la liste' }).tap();
  await expect(
    page.getByRole('heading', { name: 'Ajouté au rayon Boissons, et rangé là pour les prochaines fois.' }),
  ).toBeVisible();
  await checkScreen(page);
  await page.getByRole('link', { name: 'Fermer' }).tap();

  await expect(page.getByRole('button', { name: /^Crème entière\s*40 cl/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Crémant d’Alsace\s*×1/ })).toBeVisible();
});

test('retries a lost addition once', async ({ page }) => {
  const api = member();
  api.list = shopping();
  await mockListoApi(page, api);
  await page.goto('/articles');
  api.failing.add('POST /list/items');

  await page.getByRole('button', { name: 'Mettre Crème entière sur la liste' }).tap();

  await expect(page.locator('[data-row]', { hasText: 'Crème entière' }).first()).toContainText('40 cl');
  await expect.poll(() => api.requests.filter((request) => request === 'POST /list/items')).toHaveLength(2);
  await expect.poll(() => api.list.items.find(({ name }) => name === 'Crème entière')?.quantity).toBe(40);
});

test('corrects a suggested article without leaving the search', async ({ page }) => {
  const api = member();
  await mockListoApi(page, api);
  await page.goto('/articles');
  const field = page.getByRole('textbox', { name: 'Ajouter ou chercher un article' });
  await field.fill('crè');
  const link = page.getByRole('button', { name: /^Crème entière/ });
  await checkScreen(page);
  await link.press('Enter');
  const sheet = page.getByRole('dialog');
  await expect(sheet).toHaveAccessibleName('Crème entière');
  await checkScreen(page);
  await page.keyboard.press('Escape');
  await expect(link).toBeFocused();

  await link.press('Enter');
  await sheet.getByRole('button', { name: /^Nom et rayon/ }).tap();
  await sheet.getByRole('textbox', { name: 'Nom de l’article' }).fill('Crème liquide');
  await sheet.getByRole('button', { name: 'Enregistrer', exact: true }).tap();
  await expect(sheet).toHaveAccessibleName('Crème liquide');
  await page.keyboard.press('Escape');

  await expect(page.getByRole('button', { name: 'Mettre Crème liquide sur la liste' })).toBeVisible();
  const renamed = page.getByRole('button', { name: /^Crème liquide/ });
  await expect(renamed).toBeFocused();
  await expect(page).toHaveURL('/articles');

  await renamed.press('Enter');
  await sheet.getByRole('button', { name: /^Nom et rayon/ }).tap();
  await sheet.getByRole('button', { name: 'Supprimer l’article' }).tap();
  await sheet.getByRole('button', { name: 'Supprimer', exact: true }).tap();
  await expect(page.getByText('Crème liquide ne sera plus proposé')).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
  await checkScreen(page);
});

test('keeps the round on screen beside a long unbroken name on a small phone', async ({ page }) => {
  const long = `Anti${'constitutionnellement'.repeat(3)}`.slice(0, 60);
  const api = member();
  api.articles.push({ id: 'long', name: long, aisle: 'fresh', unit: 'piece', usualQuantity: 1, uses: 0 });
  await mockListoApi(page, api);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/articles');
  await page.getByRole('textbox', { name: 'Ajouter ou chercher un article' }).fill('anti');
  await expect(page.locator('[data-row]')).toHaveCount(1);

  const name = (await page.getByRole('button', { name: /^Anti/ }).boundingBox())!;
  const round = (await page.getByRole('button', { name: `Mettre ${long} sur la liste` }).boundingBox())!;

  expect(name.x + name.width).toBeLessThanOrEqual(round.x);
  expect(round.x + round.width).toBeLessThanOrEqual(320);
  expect(Math.min(round.width, round.height)).toBeGreaterThanOrEqual(44);
});
