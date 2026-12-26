import { type Locator, type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { type ListoApi, member, mockListoApi } from './fixtures/listo-api';
import { emptyList, shopping } from './fixtures/listo-list';
import { checkScreen } from './fixtures/screen';
import { slide, slideAnd, slidingRow } from './fixtures/slide';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const open = async (page: Page, prepare: (api: ListoApi) => void): Promise<ListoApi> => {
  const api = member();
  prepare(api);
  await mockListoApi(page, api);
  await page.goto('/');
  return api;
};

const full = (api: ListoApi): void => void (api.list = shopping());

const nameOf = (page: Page, name: string): Locator => page.getByRole('button', { name: new RegExp(`^${name}`) });

const boxOf = async (target: Locator): Promise<{ x: number; y: number; width: number; height: number }> => {
  await expect(target).toBeVisible();
  return (await target.boundingBox())!;
};

const drag = async (page: Page, from: { x: number; y: number }, by: { x: number; y: number }): Promise<void> => {
  const finger = await page.context().newCDPSession(page);
  const point = (share: number): { x: number; y: number } => ({
    x: from.x + by.x * share,
    y: from.y + by.y * share,
  });
  await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(0)] });
  for (let step = 1; step <= 8; step++) {
    await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(step / 8)] });
  }
  await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};

test('removes a row that slid, and brings it back', async ({ page }) => {
  const api = await open(page, full);
  await expect(nameOf(page, 'Lait')).toBeVisible();

  await slide(page, 'Lait');
  await expect(slidingRow(page, 'Lait').getByRole('button', { name: /^Modifier/ })).toBeInViewport();
  await checkScreen(page);
  expect(api.requests.filter((request) => !request.startsWith('GET'))).toEqual([]);
  await slidingRow(page, 'Lait')
    .getByRole('button', { name: /^Retirer/ })
    .tap();

  await expect(page.locator('ui-toast')).toContainText('Retiré de la liste');
  await expect(nameOf(page, 'Lait')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
  await page.getByRole('button', { name: 'Annuler' }).tap();
  await expect(nameOf(page, 'Lait')).toBeVisible();
  await expect.poll(() => api.list.items.some(({ name }) => name === 'Lait')).toBe(true);
});

test('opens the sheet of a row that slid', async ({ page }) => {
  await open(page, full);
  await expect(nameOf(page, 'Lait')).toBeVisible();

  await slideAnd(page, 'Lait', 'Modifier');

  await expect(page.getByRole('dialog', { name: 'Modifier' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(nameOf(page, 'Lait')).toBeFocused();
});

test('neither takes nor opens a row under a finger that scrolls or slides', async ({ page }) => {
  const api = await open(page, full);
  await expect(nameOf(page, 'Lait')).toBeVisible();
  const row = slidingRow(page, 'Lait');
  const spot = await boxOf(row);
  const round = await boxOf(page.getByRole('button', { name: 'Prendre Lait' }));
  const start = { x: round.x + round.width / 2, y: round.y + round.height / 2 };

  await drag(page, { x: spot.x + spot.width / 2, y: start.y }, { x: -20, y: -160 });
  expect((await boxOf(row.locator('[data-swipe-front]'))).x).toBe(spot.x);
  await page.locator('main').evaluate((main) => (main.scrollTop = 0));

  await drag(page, start, { x: -180, y: 0 });
  await expect.poll(async () => (await row.locator('[data-swipe-front]').boundingBox())!.x).toBeLessThan(spot.x);

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Remettre Lait/ })).toHaveCount(0);
  expect(api.requests.filter((request) => !request.startsWith('GET'))).toEqual([]);
});

test('moves nothing above the proposals when the first article comes', async ({ page }) => {
  await open(page, (api) => (api.list = emptyList()));
  const proposals = page.locator('app-list-starters');
  await expect(proposals.getByRole('button', { name: 'Lait', exact: true })).toBeVisible();
  const above = [
    page.locator('app-list-header'),
    page.locator('app-list-title'),
    page.getByRole('button', { name: 'Recette', exact: true }),
    page.getByRole('link', { name: 'Prévoir la semaine' }),
    page.locator('app-list-add-bar'),
    proposals.locator('app-pick-pill').filter({ hasText: /^\s*Lait\s*$/ }),
    proposals,
  ];
  const boxes = (): Promise<unknown[]> => Promise.all(above.map(boxOf));
  const before = await boxes();

  await proposals.getByRole('button', { name: 'Lait', exact: true }).tap();

  const row = page.getByRole('button', { name: /^Lait 1 L/ });
  await expect(page.getByText('1 article au total')).toBeVisible();
  expect(await boxes()).toEqual(before);
  expect((await boxOf(row)).y).toBeGreaterThan((await boxOf(proposals)).y + (await boxOf(proposals)).height);
  await checkScreen(page);
  await page.waitForTimeout(600);
  await proposals.getByRole('button', { name: 'Lait', exact: true }).tap();
  await expect(row).toHaveCount(0);
  await expect(page.getByText('Rien à prendre pour l’instant')).toBeVisible();
});

test('drops the proposals on the way back to a list that has articles', async ({ page }) => {
  await open(page, (api) => (api.list = emptyList()));
  await page.locator('app-list-starters').getByRole('button', { name: 'Lait', exact: true }).tap();
  await expect(page.getByRole('button', { name: /^Lait 1 L/ })).toBeVisible();

  await page.getByRole('link', { name: 'Ajouter un article' }).tap();
  await page.getByRole('link', { name: 'Fermer' }).tap();

  await expect(page.getByRole('button', { name: /^Lait 1 L/ })).toBeVisible();
  await expect(page.locator('app-list-starters')).toHaveCount(0);
  await expect(page.getByText(/^Glissez un article vers la gauche/)).toBeVisible();
});

test('says it at the top of an iPhone, under its status bar and clear of the tabs', async ({ page }) => {
  const insets = { top: 59, bottom: 34 };
  const device = await page.context().newCDPSession(page);
  await device.send('Emulation.setSafeAreaInsetsOverride', { insets });
  await open(page, full);
  await expect(nameOf(page, 'Lait')).toBeVisible();

  await slideAnd(page, 'Lait', 'Retirer');

  const toast = await boxOf(page.locator('ui-toast'));
  const bar = await boxOf(page.getByRole('navigation', { name: 'Sections' }));
  expect(toast.y).toBeGreaterThanOrEqual(insets.top);
  expect(toast.y + toast.height).toBeLessThan(page.viewportSize()!.height / 2);
  expect(toast.y + toast.height).toBeLessThanOrEqual(bar.y);
  expect(bar.y + bar.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  await page.locator('main').evaluate((main) => (main.scrollTop = main.scrollHeight));
  await expect
    .poll(async () => {
      const last = await boxOf(page.locator('app-list-links'));
      const tabs = await boxOf(page.getByRole('navigation', { name: 'Sections' }));
      return last.y + last.height <= tabs.y;
    })
    .toBe(true);
});
