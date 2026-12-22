import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { emptyList, shopping } from './fixtures/listo-list';
import { checkScreen } from './fixtures/screen';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

test('starts the first list from the usual articles', async ({ page }) => {
  await mockListoApi(page, member());
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1, name: 'Courses' })).toBeVisible();
  await expect(page.getByText('Première liste')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lait', exact: true })).toBeVisible();
  await checkScreen(page);
  const chip = page.getByRole('button', { name: 'Pain', exact: true });
  const before = await chip.boundingBox();

  await page.getByRole('button', { name: 'Lait', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Voir la liste' })).toBeVisible();
  expect(await chip.boundingBox()).toEqual(before);
  await checkScreen(page);
  await page.getByRole('button', { name: 'Voir la liste' }).click();

  await expect(page.getByRole('button', { name: /^Lait 1 L/ })).toBeVisible();
  await checkScreen(page);
});

test('takes, puts back, changes, removes and undoes', async ({ page }) => {
  const api = member();
  api.list = shopping();
  await mockListoApi(page, api);
  await page.goto('/');

  await expect(page.getByText('4 articles au total')).toBeVisible();
  await expect(page.getByText(/touchez un article pour le prendre/)).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Fruits et légumes',
    'Frais',
    'Épicerie',
    'Boulangerie',
  ]);
  await checkScreen(page);

  await page.getByRole('button', { name: /^Bananes/ }).tap();
  await expect(page.getByText('En course depuis 1 min')).toBeVisible();
  await expect(page.getByRole('button', { name: /Remettre Bananes/ })).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: /Remettre Bananes/ }).tap();
  await expect(page.getByRole('button', { name: /^Bananes/ })).toBeVisible();

  await page.getByRole('button', { name: 'Modifier Lait' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Lait' })).toBeVisible();
  await checkScreen(page);
  await page.getByRole('radio', { name: '50 cl' }).tap();
  await page.getByRole('button', { name: 'Enregistrer 50 cl' }).tap();
  await expect(page.getByRole('button', { name: /^Lait 50 cl/ })).toBeVisible();

  await page.getByRole('button', { name: 'Retirer Pain' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Vous avez retiré Pain')).toBeVisible();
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
  await expect(page.getByRole('heading', { name: 'Rien à prendre pour l’instant.' })).toBeVisible();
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
  await page.getByRole('button', { name: /^Lait/ }).tap();

  await expect(page.getByText('Cet article n’est plus sur la liste.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Lait/ })).toHaveCount(0);
});
