import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { emptyList, shopping } from './fixtures/listo-list';
import { checkScreen } from './fixtures/screen';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

test('offers on an empty list what the household takes most', async ({ page }) => {
  const api = member();
  api.list = emptyList({ first: false });
  api.usual = api.articles.slice(0, 5);
  await mockListoApi(page, api);
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Vos habituels' })).toBeVisible();
  await expect(page.locator('app-pick-pill')).toHaveText(api.usual.map(({ name }) => name));
  await checkScreen(page);
});

test('starts the first list from a few articles', async ({ page }) => {
  await mockListoApi(page, member());
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1, name: 'Courses' })).toBeVisible();
  await expect(page.getByText('Rien à prendre pour l’instant')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pour commencer' })).toBeVisible();
  await checkScreen(page);

  await page.getByRole('button', { name: 'Lait', exact: true }).click();

  await expect(page.getByText('1 article au total')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lait', exact: true, pressed: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Lait 1 L/ })).toBeVisible();
  await checkScreen(page);
});

test('takes, puts back, changes, removes and undoes', async ({ page }) => {
  const api = member();
  api.list = { ...shopping(), first: true };
  await mockListoApi(page, api);
  await page.goto('/');

  await expect(page.getByText('4 articles au total')).toBeVisible();
  await expect(page.getByText('Glissez un article vers la gauche pour le modifier ou le retirer.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Fruits et légumes',
    'Frais',
    'Épicerie',
    'Boulangerie',
  ]);
  await checkScreen(page);

  await page.getByRole('button', { name: 'Prendre Bananes' }).tap();
  await expect(page.getByText('En course depuis 1 min')).toBeVisible();
  await expect(page.getByRole('button', { name: /Remettre Bananes/ })).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: /Remettre Bananes/ }).tap();
  await expect(page.getByRole('button', { name: /^Bananes/ })).toBeVisible();

  await page.getByRole('button', { name: /^Lait/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Nom' })).toHaveValue('Lait');
  await checkScreen(page);
  await page.getByRole('radio', { name: '50 cl' }).tap();
  await page.getByRole('button', { name: 'Enregistrer' }).tap();
  await expect(page.getByRole('button', { name: /^Lait\s*50 cl/ })).toBeVisible();

  await page.getByRole('button', { name: /^Pain/ }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Retirer de la liste' }).press('Enter');
  await expect(page.locator('ui-toast')).toContainText('Retiré de la liste');
  await checkScreen(page);
  await page.getByRole('button', { name: 'Annuler' }).tap();
  await expect(page.getByRole('button', { name: /^Pain/ })).toBeVisible();
});

test('shows what the other phone did when the app comes back', async ({ page }) => {
  const api = member();
  api.list = shopping();
  await mockListoApi(page, api);
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^Lait/ })).toBeVisible();

  api.list = emptyList({ id: 'list-9', first: false });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  await expect(page.getByText('Les courses ont été terminées sur un autre appareil.')).toBeVisible();
  await expect(page.getByText('Rien à prendre pour l’instant')).toBeVisible();
  await checkScreen(page);
});

test('says so when an item was removed on the other phone', async ({ page }) => {
  const api = member();
  api.list = shopping();
  await mockListoApi(page, api);
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^Lait/ })).toBeVisible();

  api.list.items = api.list.items.filter(({ name }) => name !== 'Lait');
  api.list.revision += 1;
  await page.getByRole('button', { name: 'Prendre Lait' }).tap();

  await expect(page.getByText('Cet article n’est plus sur la liste.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Lait/ })).toHaveCount(0);
});
