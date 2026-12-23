import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { shopping } from './fixtures/listo-list';
import { checkScreen } from './fixtures/screen';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

test('orders the aisles from the list, and the list follows', async ({ page }) => {
  const api = member();
  api.list = shopping();
  await mockListoApi(page, api);
  await page.goto('/');
  await page.getByRole('button', { name: 'Lidl' }).tap();
  await page.getByRole('link', { name: 'Réglages du magasin' }).tap();

  await expect(page.getByRole('heading', { level: 1, name: 'Lidl' })).toBeFocused();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Monter Frais' }).tap();
  await expect(page.getByRole('button', { name: 'Descendre Frais' })).toBeFocused();
  await page.getByRole('button', { name: 'Boulangerie' }).tap();
  await expect
    .poll(() => api.store.aisles)
    .toEqual(['fresh', 'fruits-vegetables', 'grocery', 'frozen', 'hygiene', 'bakery']);
  api.failing.add('PUT /store/aisles');
  await page.getByRole('button', { name: 'Monter Boulangerie' }).tap();
  await expect(page.getByRole('alert')).toHaveText('L’ordre n’a pas été enregistré. Réessayez dans un instant.');
  await checkScreen(page);
  await page.getByRole('link', { name: 'Retour à la liste' }).tap();

  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Frais',
    'Fruits et légumes',
    'Épicerie',
    'Boulangerie',
  ]);
});

test('leads back to the account when opened from it', async ({ page }) => {
  await mockListoApi(page, member());
  await page.goto('/account');
  await page.getByRole('link', { name: /Lidl/ }).tap();

  await page.getByRole('link', { name: 'Retour au compte' }).tap();

  await expect(page).toHaveURL('/account');
});

test('keeps the old address of the aisles', async ({ page }) => {
  const api = member();
  await mockListoApi(page, api);

  await page.goto('/aisles');

  await expect(page).toHaveURL(`/stores/${api.store.id}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Lidl' })).toBeVisible();
});
