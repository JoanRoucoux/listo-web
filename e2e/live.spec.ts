import { type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { type ListoApi, member, mockListoApi } from './fixtures/listo-api';
import { type Item, SAM, emptyList, itemOf, shopping } from './fixtures/listo-list';
import { emit } from './fixtures/listo-stream';
import { checkScreen } from './fixtures/screen';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const NOW = new Date('2026-12-22T10:00:00Z');

const open = async (page: Page, prepare?: (api: ListoApi) => void): Promise<ListoApi> => {
  const api = member();
  api.list = shopping();
  prepare?.(api);
  await mockListoApi(page, api);
  await page.clock.install({ time: NOW });
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^Lait/ })).toBeVisible();
  return api;
};

const started = (api: ListoApi): void => {
  const bread = api.list.items.find(({ name }) => name === 'Pain')!;
  Object.assign(bread, { takenBy: SAM, takenAt: NOW.toISOString() });
  api.list.startedAt = NOW.toISOString();
};

const hear = async (page: Page, api: ListoApi, type: string, extra: object = {}): Promise<void> => {
  api.list.revision += 1;
  const { id: listId, revision, startedAt } = api.list;
  await emit(page, { type, storeId: api.store.id, listId, revision, startedAt, author: SAM, ...extra });
};

const named = (api: ListoApi, name: string): Item => api.list.items.find((item) => item.name === name)!;

const take = (page: Page, api: ListoApi, name: string): Promise<void> => {
  const item = named(api, name);
  Object.assign(item, { takenBy: SAM, takenAt: NOW.toISOString() });
  api.list.startedAt ??= NOW.toISOString();
  return hear(page, api, 'item-taken', { item });
};

const add = (page: Page, api: ListoApi): Promise<void> => {
  const item = itemOf(
    api.articles.find(({ id }) => id === 'butter')!,
    250,
    SAM,
  );
  api.list.items.push(item);
  return hear(page, api, 'item-added', { item });
};

test('shows what someone else takes, adds, removes, reorders and finishes', async ({ page }) => {
  const api = await open(page);

  await take(page, api, 'Lait');
  await expect(page.getByText('Sam a pris Lait')).toBeVisible();
  await expect(page.getByRole('button', { name: /Remettre Lait/ })).toBeVisible();
  await expect(page.getByText('Sam fait les courses').first()).toBeVisible();
  await checkScreen(page);

  await add(page, api);
  await expect(page.getByText('Sam a ajouté Beurre')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Beurre/ })).toBeVisible();

  const bread = named(api, 'Pain');
  api.list.items = api.list.items.filter((item) => item !== bread);
  await hear(page, api, 'item-removed', { itemId: bread.id });
  await expect(page.getByRole('button', { name: /^Pain/ })).toHaveCount(0);

  api.store = { ...api.store, aisles: ['grocery', 'fresh', 'fruits-vegetables'] };
  await hear(page, api, 'store-changed');
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText('Épicerie');

  const archived = api.list.id;
  api.list = emptyList({ id: 'list-9', first: false });
  await emit(page, { type: 'list-finished', storeId: api.store.id, listId: archived, revision: 99, author: SAM });
  await expect(page.getByText('Les courses ont été terminées sur un autre appareil.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Rien à prendre pour l’instant' })).toBeVisible();
  await checkScreen(page);
});

test('reads the list again when several items changed at once, and the recipes when they changed', async ({ page }) => {
  const api = await open(page);
  api.requests.length = 0;

  await emit(page, { type: 'recipes-changed', author: SAM });
  api.list.items.push(
    itemOf(
      api.articles.find(({ id }) => id === 'butter')!,
      250,
      SAM,
    ),
  );
  await hear(page, api, 'list-changed');

  await expect(page.getByRole('button', { name: /^Beurre/ })).toBeVisible();
  expect([...api.requests].sort()).toEqual(['GET /list', 'GET /recipes', 'GET /stores']);
});

test('sends three taps made without network, in order and once each', async ({ page, context }) => {
  const api = await open(page, started);
  api.offline = true;
  await context.setOffline(true);
  await expect(page.getByText('Hors connexion', { exact: true })).toBeVisible();
  api.requests.length = 0;

  await page.getByRole('button', { name: 'Prendre Lait' }).tap();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Prendre Bananes' }).tap();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Prendre Café' }).tap();
  await page.waitForTimeout(500);

  await expect(page.getByText('Hors connexion, 3 envois en attente')).toBeVisible();
  await expect(page.getByRole('button', { name: /Remettre Café/ })).toBeVisible();
  await expect(page.getByText('Sam fait les courses')).toHaveCount(0);
  await checkScreen(page);

  await page.getByRole('button', { name: 'Terminer les courses' }).tap();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('Hors connexion : la liste se terminera quand le réseau reviendra.');
  await expect(sheet.getByRole('button', { name: 'Terminer et archiver' })).toBeDisabled();
  await checkScreen(page);
  await sheet.getByRole('button', { name: 'Continuer les courses' }).tap();

  api.requests.length = 0;
  api.offline = false;
  await context.setOffline(false);

  await expect(page.getByText(/Hors connexion/)).toHaveCount(0);
  await expect.poll(() => api.list.items.filter(({ takenAt }) => takenAt).length).toBe(4);
  expect(api.requests.filter((request) => request.startsWith('PUT'))).toEqual([
    'PUT /list/items/item-milk/taken',
    'PUT /list/items/item-bananas/taken',
    'PUT /list/items/item-coffee/taken',
  ]);
});

test('adds without network and takes the new line at once', async ({ page }) => {
  const api = await open(page, started);
  await page.getByRole('link', { name: 'Ajouter un article' }).tap();
  await page.getByRole('textbox', { name: 'Ajouter un article' }).fill('beu');
  const round = page.getByRole('button', { name: 'Mettre Beurre sur la liste' });
  await expect(round).toBeVisible();
  api.offline = true;
  await round.tap();
  await expect(round).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Fermer' }).tap();

  await page.getByRole('button', { name: 'Prendre Beurre' }).tap();
  await expect(page.getByText('Hors connexion, 2 envois en attente')).toBeVisible();
  api.offline = false;
  await page.clock.runFor(5_000);

  await expect(page.getByText(/Hors connexion/)).toHaveCount(0);
  await expect.poll(() => named(api, 'Beurre').takenAt).toBeTruthy();
  expect(api.list.items.filter(({ name }) => name === 'Beurre')).toHaveLength(1);
});

test('takes the toast away after 4 seconds, and keeps it quiet in preparation and over an undo', async ({ page }) => {
  const api = await open(page);
  const toast = page.getByText('Sam a ajouté Beurre');

  await add(page, api);
  await expect(page.getByRole('button', { name: /^Beurre/ })).toBeVisible();
  await expect(toast).toHaveCount(0);

  await take(page, api, 'Lait');
  await expect(page.getByText('Sam a pris Lait')).toBeVisible();
  await page.clock.runFor(4_000);
  await expect(page.getByText('Sam a pris Lait')).toHaveCount(0);

  await page.getByRole('button', { name: /^Pain/ }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Retirer de la liste' }).press('Enter');
  await take(page, api, 'Café');
  await expect(page.locator('ui-toast')).toContainText('Retiré de la liste');
  await expect(page.getByRole('button', { name: /Remettre Café/ })).toBeVisible();
  await expect(page.getByText('Sam a pris Café')).toHaveCount(0);
});

test('forgets who shops after 30 minutes', async ({ page }) => {
  await open(page, started);
  const presence = page.locator('ui-presence');
  await expect(presence).toContainText('il y a 1 min');

  await page.clock.fastForward('05:00');
  await expect(presence).toContainText('il y a 5 min');
  await page.clock.fastForward('25:00');

  await expect(presence).toHaveCount(0);
});

test('closes the sheet of an item removed by someone else', async ({ page }) => {
  const api = await open(page);
  await page.getByRole('button', { name: /^Lait/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Lait' })).toBeVisible();

  const milk = named(api, 'Lait');
  api.list.items = api.list.items.filter((item) => item !== milk);
  await hear(page, api, 'item-removed', { itemId: milk.id });

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Cet article n’est plus sur la liste.')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
});

test('moves the focus to the next row when someone else takes the focused one', async ({ page }) => {
  const api = await open(page, started);
  await page.getByRole('button', { name: /^Lait/ }).focus();

  await take(page, api, 'Lait');

  await expect(page.getByRole('button', { name: /^Café/ })).toBeFocused();
});
