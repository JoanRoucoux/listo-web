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
  await expect(page.getByRole('heading', { level: 1, name: 'Ajouter un article' })).toBeAttached();
  await checkScreen(page);
  await field.fill('crè');
  await expect(page.getByRole('button', { name: 'Ajouter Crème entière' })).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Ajouter Crème entière' }).tap();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Ajouter 40 cl' }).tap();
  await expect(page.locator('ui-tag', { hasText: 'Ajouté 40 cl' })).toBeVisible();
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

  await expect(page.getByRole('button', { name: /^Crème entière 40 cl/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Crémant d’Alsace ×1/ })).toBeVisible();
});

test('edits from the suggestions and retries a lost addition once', async ({ page }) => {
  const api = member();
  api.list = shopping();
  await mockListoApi(page, api);
  await page.goto('/add');
  await page.getByRole('textbox', { name: 'Ajouter un article' }).fill('lai');
  await page.getByRole('button', { name: 'Ajouter Lait' }).tap();
  await page.getByRole('button', { name: 'Modifier ou retirer de la liste' }).tap();
  await expect(page.getByRole('dialog', { name: 'Lait' })).toBeVisible();
  await checkScreen(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Fermer' }).tap();

  api.failing.add('POST /list/items');
  await page.getByRole('button', { name: 'Ajouter, total 2,5 L' }).tap();

  await expect(page.locator('ui-tag', { hasText: 'Ajouté 1 L' })).toBeVisible();
  await checkScreen(page);
  await expect.poll(() => api.requests.filter((request) => request === 'POST /list/items')).toHaveLength(2);
  await expect.poll(() => api.list.items.find(({ name }) => name === 'Lait')?.quantity).toBe(250);
});
