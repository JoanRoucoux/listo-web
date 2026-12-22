import { type Locator, type Page } from '@playwright/test';

import { expectNoAccessibilityViolations } from './fixtures/accessibility';
import { expect, test } from './fixtures/base-test';
import { type ListoApi, member, mockListoApi } from './fixtures/listo-api';
import { SAM, shopping } from './fixtures/listo-list';
import { emit } from './fixtures/listo-stream';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const openList = async (page: Page): Promise<ListoApi> => {
  const api = member();
  api.list = shopping();
  await mockListoApi(page, api);
  await page.goto('/');
  await expect(page.getByText(/cliquez sur un article pour le prendre/)).toBeVisible();
  await expect(page.getByText(/touchez un article/)).toBeHidden();
  return api;
};

const rowOf = (page: Page, name: string): Locator =>
  page.locator('ui-swipe-row').filter({ has: page.getByRole('button', { name: new RegExp(`^${name}`) }) });

const tabTo = async (page: Page, target: Locator): Promise<void> => {
  for (let step = 0; step < 40; step += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) {
      return;
    }
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
};

test('takes, changes, removes and finishes with a mouse', async ({ page }) => {
  await openList(page);
  await expectNoAccessibilityViolations(page);

  await page.getByRole('button', { name: /^Bananes/ }).click();
  await expect(page.getByRole('button', { name: /Remettre Bananes/ })).toBeVisible();
  await expect(page.getByText('Cliquez sur une étiquette pour la remettre sur la liste.')).toBeVisible();

  await rowOf(page, 'Lait').locator('button[aria-hidden="true"]').click();
  await page.getByRole('button', { name: 'Modifier Lait' }).click();
  await page.getByRole('radio', { name: '50 cl' }).click();
  await page.getByRole('button', { name: 'Enregistrer 50 cl' }).click();
  await expect(page.getByRole('button', { name: /^Lait 50 cl/ })).toBeVisible();

  await rowOf(page, 'Pain').locator('button[aria-hidden="true"]').click();
  await page.getByRole('button', { name: 'Retirer Pain' }).click();
  await expect(page.getByText('Vous avez retiré Pain')).toBeVisible();

  await page.getByRole('button', { name: 'Terminer les courses' }).click();
  await page.getByRole('button', { name: 'Terminer et archiver' }).click();
  await page.getByRole('button', { name: 'Voir la nouvelle liste' }).click();
  await expect(page.getByText('2 articles au total')).toBeVisible();
});

test('takes, changes, removes and finishes with the keyboard alone', async ({ page }) => {
  await openList(page);

  await tabTo(page, page.getByRole('button', { name: /^Bananes/ }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /Remettre Bananes/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Lait/ })).toBeFocused();

  await tabTo(page, page.getByRole('button', { name: 'Modifier Lait' }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Lait' })).toBeVisible();
  await tabTo(page, page.getByRole('radio', { name: '1,5 L' }));
  await page.keyboard.press('ArrowLeft');
  await tabTo(page, page.getByRole('button', { name: 'Enregistrer 1 L' }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /^Lait 1 L/ })).toBeVisible();

  await tabTo(page, page.getByRole('button', { name: 'Retirer Pain' }));
  await page.keyboard.press('Enter');
  await expect(page.getByText('Vous avez retiré Pain')).toBeVisible();

  await tabTo(page, page.getByRole('button', { name: 'Terminer les courses' }));
  await page.keyboard.press('Enter');
  await tabTo(page, page.getByRole('button', { name: 'Terminer et archiver' }));
  await page.keyboard.press('Enter');
  await tabTo(page, page.getByRole('button', { name: 'Voir la nouvelle liste' }));
  await page.keyboard.press('Enter');
  await expect(page.getByText('2 articles au total')).toBeVisible();
});

test('shows what someone else does, and what waits for the network', async ({ page }) => {
  const api = await openList(page);
  const [milk] = api.list.items.filter(({ name }) => name === 'Lait');
  Object.assign(milk!, { takenBy: SAM, takenAt: new Date().toISOString() });
  api.list.startedAt = milk!.takenAt;
  api.list.revision += 1;
  const { id: listId, revision, startedAt } = api.list;

  await emit(page, { type: 'item-taken', listId, revision, startedAt, author: SAM, item: milk });
  await expect(page.getByText('Sam a pris Lait')).toBeVisible();
  await expect(page.locator('ui-presence')).toContainText('Sam fait les courses');
  await expectNoAccessibilityViolations(page);

  api.offline = true;
  await page.getByRole('button', { name: /^Bananes/ }).click();
  await expect(page.getByText('Hors connexion, 1 envoi en attente')).toBeVisible();
  await expectNoAccessibilityViolations(page);
});

test('keeps the sheet and the message inside the column', async ({ page }) => {
  await openList(page);
  const widthOf = async (target: Locator): Promise<number> => (await target.boundingBox())!.width;

  await rowOf(page, 'Pain').locator('button[aria-hidden="true"]').click();
  await page.getByRole('button', { name: 'Retirer Pain' }).click();
  await expect(page.getByText('Vous avez retiré Pain')).toBeVisible();
  expect(await widthOf(page.locator('ui-toast > *').first())).toBeLessThanOrEqual(448);

  await page.getByRole('button', { name: /^Bananes/ }).click();
  await page.getByRole('button', { name: 'Terminer les courses' }).click();
  const sheet = page.getByRole('dialog', { name: 'Terminer les courses ?' });
  await expect(sheet).toBeVisible();
  expect(await widthOf(sheet)).toBeLessThanOrEqual(488);
});

test('shows no band around the add bar', async ({ page }) => {
  await openList(page);
  const paper = await page.evaluate(
    () => getComputedStyle(document.querySelector('main')!.parentElement!).backgroundColor,
  );

  await expect(page.locator('app-list-add-bar')).toHaveCSS('background-color', paper);
});
