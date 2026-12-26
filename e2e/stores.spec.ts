import { type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { type ListoApi, addShop, member, mockListoApi, removeShop } from './fixtures/listo-api';
import { SAM, catalogue, emptyList, itemOf, shopping } from './fixtures/listo-list';
import { emit } from './fixtures/listo-stream';
import { checkScreen } from './fixtures/screen';
import { slide, slideAnd, slidingRow } from './fixtures/slide';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const marketList = (): ReturnType<typeof emptyList> => {
  const [, , eggs] = catalogue();
  return emptyList({ id: 'list-market', first: false, items: [itemOf(eggs!, 6, SAM)] });
};

const open = async (page: Page, setup: (api: ListoApi) => void = () => undefined): Promise<ListoApi> => {
  const api = member();
  api.list = shopping();
  setup(api);
  await mockListoApi(page, api);
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^Lait/ })).toBeVisible();
  return api;
};

const sheetOf = (page: Page, name: string): ReturnType<Page['getByRole']> => page.getByRole('dialog', { name });

test('adds a store, switches between the two and keeps their lists apart', async ({ page }) => {
  const api = await open(page);

  await page.getByRole('button', { name: 'Lidl' }).tap();
  const sheet = sheetOf(page, 'Vos magasins');
  await expect(sheet.getByRole('button', { name: /^Lidl\s*4 articles à prendre/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await checkScreen(page);
  await sheet.getByRole('button', { name: 'Ajouter un magasin' }).tap();
  await expect(sheet.getByRole('textbox', { name: 'Nom du magasin' })).toBeFocused();
  await checkScreen(page);
  await sheet.getByRole('textbox', { name: 'Nom du magasin' }).fill('lidl');
  await expect(sheet.getByRole('button', { name: 'Créer le magasin' })).toBeDisabled();
  await expect(sheet.getByText('Vous avez déjà un magasin de ce nom.').first()).toBeVisible();
  await checkScreen(page);
  await sheet.getByRole('button', { name: 'Marché', exact: true }).tap();
  await sheet.getByRole('button', { name: 'Créer le magasin' }).tap();

  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Marché' })).toBeVisible();
  await expect(page.getByText('Rien à prendre pour l’instant')).toBeVisible();
  await page.getByRole('link', { name: 'Ajouter un article' }).tap();
  await page.getByRole('textbox', { name: 'Ajouter un article' }).fill('beur');
  await page.getByRole('button', { name: 'Mettre Beurre sur la liste' }).tap();
  await expect.poll(() => api.extra[0]!.list.items.map(({ name }) => name)).toEqual(['Beurre']);
  await page.getByRole('link', { name: 'Fermer' }).tap();
  await expect(page.getByRole('button', { name: /^Beurre/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Lait/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Marché' }).tap();
  await sheetOf(page, 'Vos magasins').getByRole('button', { name: /^Lidl/ }).tap();

  await expect(page.getByRole('button', { name: /^Lait/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Beurre/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Lidl' })).toBeVisible();
});

test('sends a tick made without network to its own store after a switch', async ({ page, context }) => {
  const api = await open(page, (next) => void addShop(next, 'Marché', marketList()));
  await page.getByRole('button', { name: 'Lidl' }).tap();
  await sheetOf(page, 'Vos magasins')
    .getByRole('button', { name: /^Marché/ })
    .tap();
  await expect(page.getByRole('button', { name: /^Œufs/ })).toBeVisible();
  await page.getByRole('button', { name: 'Marché' }).tap();
  await sheetOf(page, 'Vos magasins').getByRole('button', { name: /^Lidl/ }).tap();
  api.offline = true;
  await context.setOffline(true);

  await page.getByRole('button', { name: 'Prendre Lait' }).tap();
  await page.getByRole('button', { name: 'Lidl' }).tap();
  await sheetOf(page, 'Vos magasins')
    .getByRole('button', { name: /^Marché/ })
    .tap();

  await expect(page.getByRole('button', { name: /^Œufs/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Remettre Lait/ })).toHaveCount(0);
  await expect(page.getByText('Hors connexion, 1 envoi en attente')).toBeVisible();
  api.offline = false;
  await context.setOffline(false);
  await expect.poll(() => !!api.list.items.find(({ name }) => name === 'Lait')?.takenAt).toBe(true);
  expect(api.extra[0]!.list.items.filter(({ takenAt }) => takenAt)).toEqual([]);
  await expect(page.getByRole('button', { name: /Remettre Lait/ })).toHaveCount(0);
});

test('renames a store, then removes it', async ({ page }) => {
  const api = await open(page, (next) => void addShop(next, 'Marché', marketList()));
  await page.getByRole('button', { name: 'Lidl' }).tap();
  await page.getByRole('link', { name: 'Réglages de Lidl' }).tap();
  await expect(page.getByRole('heading', { level: 1, name: 'Lidl' })).toBeFocused();
  await checkScreen(page);

  await page.getByRole('button', { name: 'Changer le nom du magasin' }).tap();
  await checkScreen(page);
  await page.getByRole('textbox', { name: 'Nom du magasin' }).fill('Auchan');
  await page.getByRole('button', { name: 'Enregistrer' }).tap();
  await expect(page.getByRole('heading', { level: 1, name: 'Auchan' })).toBeVisible();
  await page.getByRole('button', { name: 'Supprimer ce magasin' }).tap();
  const confirmation = sheetOf(page, 'Supprimer Auchan ?');
  await expect(confirmation.getByText('Sa liste disparaît avec ses 4 articles à prendre')).toBeVisible();
  await checkScreen(page);
  await confirmation.getByRole('button', { name: 'Supprimer' }).tap();

  await expect(page).toHaveURL('/');
  await expect(page.getByRole('button', { name: 'Marché' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Œufs/ })).toBeVisible();
  await expect(page.getByText('Ce magasin a été supprimé sur un autre appareil.')).toHaveCount(0);
  expect(api.store.name).toBe('Marché');
  await page.getByRole('button', { name: 'Marché' }).tap();
  await page.getByRole('link', { name: 'Réglages de Marché' }).tap();
  await expect(page.getByRole('heading', { level: 1, name: 'Marché' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Supprimer ce magasin' })).toHaveCount(0);
});

test('says so when the other phone removes the store on screen', async ({ page }) => {
  const api = await open(page, (next) => void addShop(next, 'Marché', marketList()));
  const { id: storeId } = api.store;
  const listId = api.list.id;

  removeShop(api, storeId);
  await emit(page, { type: 'store-changed', storeId, listId, revision: 5, author: SAM });

  await expect(page.getByText('Ce magasin a été supprimé sur un autre appareil.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Marché' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Œufs/ })).toBeVisible();
  await checkScreen(page);
});

test('reaches the settings of a store that is not on screen', async ({ page }) => {
  await open(page, (next) => void addShop(next, 'Marché'));
  await page.getByRole('button', { name: 'Lidl' }).tap();
  await page.getByRole('link', { name: 'Réglages de Marché' }).tap();

  await expect(page.getByRole('heading', { level: 1, name: 'Marché' })).toBeFocused();
  await page.getByRole('link', { name: 'Retour à la liste' }).tap();
  await expect(page.getByRole('button', { name: 'Lidl' })).toBeVisible();
});

test('forgets the store of this device on a sign out from the account opened directly', async ({ page }) => {
  const api = member();
  const market = addShop(api, 'Marché');
  await mockListoApi(page, api);
  await page.goto('/account');
  await expect(page.getByRole('heading', { name: 'Foyer', exact: true })).toBeVisible();
  await page.evaluate((id) => localStorage.setItem('listo.store', id), market.store.id);
  await page.reload();

  await page.getByRole('button', { name: 'Se déconnecter' }).tap();

  await expect(page).toHaveURL('/sign-in');
  expect(await page.evaluate(() => localStorage.getItem('listo.store'))).toBeNull();
});

test('slides a store to edit it, without choosing it', async ({ page }) => {
  await open(page, (next) => void addShop(next, 'Marché', marketList()));
  await page.getByRole('button', { name: 'Lidl' }).tap();
  const sheet = sheetOf(page, 'Vos magasins');

  await slide(page, 'Marché');

  await expect(slidingRow(page, 'Marché').getByRole('button', { name: 'Modifier Marché' })).toBeInViewport();
  await expect(sheet).toBeVisible();
  await checkScreen(page);
  await slidingRow(page, 'Marché').getByRole('button', { name: 'Modifier Marché' }).tap();
  await expect(page.getByRole('heading', { level: 1, name: 'Marché' })).toBeFocused();
});

test('removes a store from its row, one sheet at a time', async ({ page }) => {
  const api = await open(page, (next) => void addShop(next, 'Marché', marketList()));
  await page.getByRole('button', { name: 'Lidl' }).tap();
  const sheet = sheetOf(page, 'Vos magasins');

  await slideAnd(page, 'Marché', 'Supprimer');
  const confirmation = sheetOf(page, 'Supprimer Marché ?');
  await expect(confirmation.getByText('Sa liste disparaît avec son article à prendre')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await checkScreen(page);
  await confirmation.getByRole('button', { name: 'Annuler' }).tap();
  await expect(sheet).toBeVisible();

  await slideAnd(page, 'Marché', 'Supprimer');
  await confirmation.getByRole('button', { name: 'Supprimer', exact: true }).tap();

  await expect(sheet.getByRole('button', { name: /^Lidl/ })).toBeVisible();
  await expect(sheet.getByRole('button', { name: /^Marché/ })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(1);
  expect(api.extra).toEqual([]);
});
