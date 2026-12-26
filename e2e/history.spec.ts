import { type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { type ListoApi, member, mockListoApi } from './fixtures/listo-api';
import { type PastItem, type PastList, type Recap, notebookOf } from './fixtures/listo-history';
import { type Article, SAM, catalogue, shopping } from './fixtures/listo-list';
import { checkScreen } from './fixtures/screen';

test.use({ serviceWorkers: 'block', timezoneId: 'Europe/Paris', contextOptions: { reducedMotion: 'reduce' } });

const NOW = '2026-12-23T10:00:00+01:00';
const STORE_ID = '00000000-0000-0000-0000-0000000000b1';

const taken = (article: Article, quantity = article.usualQuantity): PastItem => ({
  articleId: article.id,
  name: article.name,
  aisle: article.aisle,
  unit: article.unit,
  packWord: article.packWord,
  quantity,
});

const pastList = (id: string, finishedAt: string, minutes?: number): PastList => ({
  id,
  storeId: STORE_ID,
  finishedAt,
  minutes,
  items: catalogue()
    .slice(0, 8)
    .map((article) => taken(article)),
});

const recapOf = (list: PastList, overrides: Partial<Recap> = {}): Recap => ({
  ...list,
  recordMinutes: 21,
  carried: 0,
  completeRecipes: 2,
  ...overrides,
});

const household = (): ListoApi => {
  const api = member();
  api.list = shopping();
  api.past = [pastList('p1', '2026-12-19T11:00:00Z', 26), pastList('p2', '2026-12-12T11:00:00Z')];
  api.recaps = { p1: recapOf(api.past[0]!), p2: recapOf(api.past[1]!, { carried: 3 }) };
  return api;
};

const open = async (page: Page, path: string, api = household()): Promise<ListoApi> => {
  await page.clock.setFixedTime(new Date(NOW));
  await mockListoApi(page, api);
  await page.goto(path);
  return api;
};

test('finishes the shopping and reads the recap', async ({ page }) => {
  const api = household();
  const at = new Date(NOW).toISOString();
  Object.assign(api.list.items[0]!, { takenAt: at, takenBy: SAM });
  api.list.startedAt = at;
  api.recaps[api.list.id] = recapOf({ ...pastList(api.list.id, at, 24) }, { carried: 2 });
  api.notebook = notebookOf({ 'nothing-forgotten': at, 'first-list': '2026-11-15T10:00:00Z' }, 5);
  await open(page, '/', api);

  await page.getByRole('button', { name: 'Terminer les courses' }).tap();
  await page.getByRole('dialog').getByRole('button', { name: 'Terminer les courses' }).tap();

  await expect(page.getByRole('heading', { level: 1, name: 'Courses terminées !' })).toBeFocused();
  await expect(page).toHaveTitle('Récap | Listo');
  await expect(page.getByText('24 min')).toBeVisible();
  await expect(page.getByText('Record du foyer : 21 min')).toBeVisible();
  await expect(page.getByText('Nouveau trophée')).toBeVisible();
  await expect(page.getByText('Zéro oubli').first()).toBeVisible();
  await expect(page.getByText('Première liste')).toHaveCount(0);
  await expect(page.getByText('Série : 5 semaines')).toBeVisible();
  await checkScreen(page);
  await page.getByRole('link', { name: 'Voir la nouvelle liste' }).tap();

  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Courses terminées !' })).toHaveCount(0);
});

test('reaches the past lists from the list, reads one again and comes back', async ({ page }) => {
  await open(page, '/');
  await page.getByRole('link', { name: 'Listes passées' }).tap();

  await expect(page.getByRole('heading', { level: 1, name: 'Listes passées' })).toBeFocused();
  await expect(page.getByText('8 articles · 26 min')).toBeVisible();
  await checkScreen(page);
  await page.getByRole('link', { name: 'Samedi 19 décembre' }).tap();

  await expect(page.getByRole('heading', { level: 1, name: 'Courses terminées !' })).toBeVisible();
  await expect(page.getByText('Nouveau trophée')).toHaveCount(0);
  await checkScreen(page);
  await page.getByRole('button', { name: 'Fermer' }).tap();
  await expect(page).toHaveURL(/\/past-lists$/);
});

test('does a past list again through the cupboard sheet', async ({ page }) => {
  const api = await open(page, '/past-lists');

  await page.getByRole('button', { name: 'Refaire cette liste : Samedi 12 décembre' }).tap();
  const sheet = page.getByRole('dialog', { name: 'Liste du 12 décembre' });
  await expect(sheet.getByRole('button', { name: /^Ajouter \d+ articles à la liste$/ })).toBeVisible();
  await checkScreen(page);
  await sheet.getByRole('button', { name: /^Ajouter \d+ articles à la liste$/ }).tap();

  await expect(page.getByRole('dialog', { name: 'Sur la liste' })).toBeVisible();
  expect(api.requests).toContain('POST /list/additions');
});

test('offers the usual articles before the aisles, one touch each', async ({ page }) => {
  const api = household();
  api.list.items = [];
  api.usual = api.articles.slice(0, 4);
  await open(page, '/articles', api);
  const usual = page.getByRole('region', { name: 'Vos habituels' });

  await expect(page.getByRole('heading', { name: 'Vos habituels' })).toBeVisible();
  await checkScreen(page);
  await usual.getByRole('button', { name: `Mettre ${api.usual[0]!.name} sur la liste` }).tap();

  await expect(usual.locator('[aria-pressed="true"]')).toHaveCount(1);
  await expect(usual.locator('[data-row]')).toHaveCount(4);
  await expect.poll(() => api.requests.filter((key) => key === 'POST /list/items')).toHaveLength(1);
  await checkScreen(page);
});

test('says there is nothing to look back on yet', async ({ page }) => {
  const api = household();
  api.past = [];
  api.list.items = [];
  await open(page, '/past-lists', api);

  await expect(page.getByText('Aucune liste passée pour l’instant.')).toBeVisible();
  await checkScreen(page);
});

test('leads from an unknown recap to the past lists', async ({ page }) => {
  await open(page, '/past-lists/00000000-0000-0000-0000-00000000dead');

  await expect(page.getByRole('heading', { level: 1, name: 'Ce récap n’existe pas.' })).toBeFocused();
  await checkScreen(page);
  await page.getByRole('link', { name: 'Voir les listes passées' }).tap();
  await expect(page.getByRole('heading', { level: 1, name: 'Listes passées' })).toBeVisible();
});

test('treats a malformed recap link as one that does not exist', async ({ page }) => {
  await open(page, '/past-lists/abc');

  await expect(page.getByRole('heading', { level: 1, name: 'Ce récap n’existe pas.' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Réessayer' })).toHaveCount(0);
});

test('reads the past lists and the usual articles without network', async ({ page }) => {
  const api = household();
  api.list.items = [];
  api.usual = api.articles.slice(0, 3);
  await open(page, '/past-lists', api);
  await expect(page.getByRole('heading', { name: 'Samedi 19 décembre' })).toBeVisible();
  await page.goto('/articles');
  await expect(page.getByRole('heading', { name: 'Vos habituels' })).toBeVisible();

  api.offline = true;
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Vos habituels' })).toBeVisible();
  await page.goto('/past-lists');

  await expect(page.getByRole('heading', { name: 'Samedi 19 décembre' })).toBeVisible();
  await checkScreen(page);
});

test('offers once to order the aisles to the device that put them off', async ({ page }) => {
  const api = household();
  const at = new Date(NOW).toISOString();
  Object.assign(api.list.items[0]!, { takenAt: at, takenBy: SAM });
  api.list.startedAt = at;
  api.recaps[api.list.id] = recapOf({ ...pastList(api.list.id, at, 24), storeId: api.store.id });
  await page.addInitScript((storeId) => localStorage.setItem('listo.aisles-later', storeId), api.store.id);
  await open(page, '/', api);

  await page.getByRole('button', { name: 'Terminer les courses' }).tap();
  await page.getByRole('dialog').getByRole('button', { name: 'Terminer les courses' }).tap();

  await expect(page.getByRole('heading', { name: 'Les rayons étaient dans le bon ordre ?' })).toBeVisible();
  await checkScreen(page);
  await page.getByRole('link', { name: 'Ranger les rayons de Lidl' }).tap();
  await expect(page.getByRole('heading', { level: 1, name: 'Lidl' })).toBeVisible();
});
