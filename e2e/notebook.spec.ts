import { type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { kept } from './fixtures/kept';
import { type ListoApi, member, mockListoApi } from './fixtures/listo-api';
import { notebookOf } from './fixtures/listo-history';
import { shopping } from './fixtures/listo-list';
import { cookbook } from './fixtures/listo-recipes';
import { checkScreen } from './fixtures/screen';

test.use({ serviceWorkers: 'block', timezoneId: 'Europe/Paris', contextOptions: { reducedMotion: 'reduce' } });

const NOW = '2026-12-23T10:00:00+01:00';
const EARNED = {
  'first-list': '2026-11-15T10:00:00Z',
  together: '2026-11-16T10:00:00Z',
  'menu-kept': '2026-12-06T18:00:00Z',
};

const household = (streak = 5): ListoApi => {
  const api = member();
  Object.assign(api, { list: shopping(), recipes: cookbook() });
  api.notebook = notebookOf(EARNED, streak);
  return api;
};

const open = async (page: Page, path: string, api = household()): Promise<ListoApi> => {
  await page.clock.setFixedTime(new Date(NOW));
  await mockListoApi(page, api);
  await page.goto(path);
  return api;
};

test('reaches the notebook from the list and explains a sticker', async ({ page }) => {
  await open(page, '/');
  await page.getByRole('link', { name: 'Trophées' }).tap();

  await expect(page.getByRole('heading', { level: 1, name: 'Trophées du foyer' })).toBeFocused();
  await expect(page).toHaveTitle('Trophées | Listo');
  await expect(page.getByText('3 trophées sur 24')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Trophées' }).getByRole('button')).toHaveCount(24);
  await checkScreen(page);
  const sticker = page.getByRole('button', { name: /^Express/ });
  await sticker.tap();

  const sheet = page.getByRole('dialog', { name: 'Express (à débloquer)' });
  await expect(sheet).toContainText('entre 5 et 20 minutes');
  await checkScreen(page);
  await sheet.getByRole('button', { name: 'Fermer' }).last().tap();
  await expect(sticker).toBeFocused();
  await page.getByRole('link', { name: 'Retour à la liste' }).tap();
  await expect(page).toHaveURL('/');
});

test('leads back to the account or the menu it was opened from', async ({ page }) => {
  await open(page, '/account');
  await expect(page.getByRole('link', { name: /^3 trophées sur 24/ })).toBeVisible();
  await checkScreen(page);
  await page.getByRole('link', { name: /^3 trophées sur 24/ }).tap();
  await page.getByRole('link', { name: 'Retour au compte' }).tap();
  await expect(page).toHaveURL('/account');

  await page.goto('/menu');
  await page.getByRole('link', { name: 'Trophées' }).tap();
  await page.getByRole('link', { name: 'Retour au menu' }).tap();
  await expect(page).toHaveURL('/menu');
});

test('shows the streak on the menu, and encourages without one', async ({ page }) => {
  const api = await open(page, '/menu');
  await expect(page.getByRole('img', { name: '5 semaines bouclées d’affilée' })).toBeVisible();
  await checkScreen(page);

  api.notebook = notebookOf({}, 0);
  await page.reload();
  await expect(page.getByText(/pour boucler cette semaine et lancer votre série/)).toBeVisible();
  await checkScreen(page);
});

test('shows the sticker a cooking has just earned', async ({ page }) => {
  const api = household();
  await open(page, '/recipes/curry/cook', api);
  api.cookedAt = new Date(NOW).toISOString();
  api.notebook = notebookOf({ ...EARNED, 'ten-cooked': api.cookedAt }, 5);

  await page.getByRole('button', { name: 'Suivant' }).tap();
  await page.getByRole('button', { name: 'J’ai cuisiné' }).press('Enter');

  await expect(page.getByText('Nouveau trophée')).toBeVisible();
  await expect(page.getByText('10 recettes cuisinées').first()).toBeVisible();
  await checkScreen(page);
  await page.getByRole('link', { name: 'Voir les trophées' }).tap();
  await expect(page.getByRole('heading', { level: 1, name: 'Trophées du foyer' })).toBeVisible();
  await page.getByRole('link', { name: 'Retour', exact: true }).tap();
  await expect(page).toHaveURL(/\/recipes\/curry/);
});

test('reads the notebook without network', async ({ page }) => {
  const api = await open(page, '/notebook');
  await expect(page.getByText('3 trophées sur 24')).toBeVisible();
  await expect
    .poll(async () => Object.keys(await kept(page)).filter((key) => key.endsWith('/notebook')))
    .toHaveLength(1);

  api.offline = true;
  await page.reload();

  await expect(page.getByText('3 trophées sur 24')).toBeVisible();
  await checkScreen(page);
});
