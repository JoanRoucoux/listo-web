import { type Locator, type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { type ListoApi, member, mockListoApi } from './fixtures/listo-api';
import { shopping } from './fixtures/listo-list';
import { cookbook } from './fixtures/listo-recipes';
import { checkScreen } from './fixtures/screen';
import { slide, slideAnd, slidingRow } from './fixtures/slide';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const open = async (page: Page, path = '/recipes'): Promise<ListoApi> => {
  const api = member();
  Object.assign(api, { list: shopping(), recipes: cookbook() });
  await mockListoApi(page, api);
  await page.goto(path);
  return api;
};

const sheet = (page: Page, name: string): Locator => page.getByRole('dialog', { name });

const undo = (page: Page): Locator => page.getByRole('button', { name: 'Annuler' });

const front = (page: Page, name: string): Locator => slidingRow(page, name).locator('[data-swipe-front]').first();

const fingerAcross = async (page: Page, target: Locator, by: { x: number; y: number }): Promise<void> => {
  const session = await page.context().newCDPSession(page);
  const box = (await target.boundingBox())!;
  const from = { x: box.x + box.width * 0.6, y: box.y + 20 };
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  for (let step = 1; step <= 8; step++) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: from.x + (by.x * step) / 8, y: from.y + (by.y * step) / 8 }],
    });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};

const cornerIsClipped = async (row: Locator): Promise<boolean> =>
  row.evaluate((element) => {
    element.scrollIntoView({ block: 'center' });
    const { right, bottom } = element.getBoundingClientRect();
    return !element.contains(element.ownerDocument.elementFromPoint(right - 1, bottom - 1));
  });

test('takes an ingredient out from its row, and puts it back with its amount', async ({ page }) => {
  await open(page, '/recipes/curry/edit');
  const names = page.locator('ui-item-row');
  await expect(names.first()).toBeVisible();
  const before = await names.allTextContents();

  await slide(page, 'Crème entière');
  await checkScreen(page);
  await slidingRow(page, 'Crème entière')
    .getByRole('button', { name: /^Retirer/ })
    .click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(names).toHaveCount(before.length - 1);
  await expect(page.getByText('Retiré de la recette')).toBeInViewport();
  expect((await undo(page).boundingBox())!.y).toBeLessThan(150);
  await checkScreen(page);
  await undo(page).click();

  await expect(names).toHaveText(before);
  await page
    .getByRole('button', { name: 'Retour à la recette' })
    .or(page.getByRole('link', { name: 'Retour à la recette' }))
    .click();
  await expect(page).toHaveURL(/\/recipes\/curry$/);
});

test('opens the sheet of an ingredient from the slide', async ({ page }) => {
  await open(page, '/recipes/curry/edit');

  await slideAnd(page, 'Pâtes', 'Modifier');

  await expect(sheet(page, 'Pâtes')).toBeVisible();
});

test('deletes a step from its row, and puts it back at its place', async ({ page }) => {
  await open(page, '/recipes/curry/edit');
  const steps = page.locator('[data-sort-row] .type-body');
  await expect(steps.first()).toBeVisible();
  const before = await steps.allTextContents();

  await slide(page, 'l’étape 1');
  await checkScreen(page);
  await slidingRow(page, 'l’étape 1')
    .getByRole('button', { name: /^Supprimer/ })
    .click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(steps).toHaveText(before.slice(1));
  await expect(page.getByText('Supprimée')).toBeInViewport();
  await undo(page).click();

  await expect(steps).toHaveText(before);
});

test('keeps the corners of a step round, at rest, open and while dragged', async ({ page }) => {
  await open(page, '/recipes/curry/edit');
  const row = page.locator('[data-sort-row]').first();
  await expect(row).toBeVisible();
  expect(await cornerIsClipped(row)).toBe(true);

  await slide(page, 'l’étape 1');
  expect(await cornerIsClipped(row)).toBe(true);

  await page.reload();
  await expect(row).toBeVisible();
  await front(page, 'l’étape 1').evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const box = (await front(page, 'l’étape 1').boundingBox())!;
  await page.mouse.move(box.x + 200, box.y + 14);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 14, { steps: 5 });
  expect(await cornerIsClipped(row)).toBe(true);
  await page.mouse.up();
});

test('never follows a card while it slides under a finger, nor opens it while scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 480 });
  await open(page);
  const card = front(page, 'Gratin dauphinois');
  await card.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const actions = slidingRow(page, 'Gratin dauphinois').locator('[data-swipe-actions]');

  await fingerAcross(page, card, { x: 0, y: -90 });
  await expect(actions).toHaveCSS('opacity', '0');
  await card.evaluate((element) => element.scrollIntoView({ block: 'center' }));

  await fingerAcross(page, card, { x: -160, y: 0 });

  await expect(actions).toHaveCSS('opacity', '1');
  await expect(card).toHaveCSS('translate', '-168px');
  await expect(page).toHaveURL(/\/recipes$/);
  await checkScreen(page);
});

test('leads to the editor from the slide of a card, then back to the recipes', async ({ page }) => {
  await open(page);

  await slideAnd(page, 'Gratin dauphinois', 'Modifier');

  await expect(page).toHaveURL(/\/recipes\/gratin\/edit$/);
  await page.getByRole('button', { name: 'Supprimer la recette' }).click();
  await sheet(page, 'Supprimer la recette ?').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page).toHaveURL(/\/recipes$/);
  await expect(page.getByRole('link', { name: /Gratin/ })).toHaveCount(0);
});

test('deletes a recipe from the slide of its card, after asking', async ({ page }) => {
  const api = await open(page);
  const question = sheet(page, 'Supprimer Curry de pois chiches ?');

  await slideAnd(page, 'Curry de pois chiches', 'Supprimer');
  await expect(question.getByText('Les articles déjà sur la liste y restent.')).toBeVisible();
  await checkScreen(page);
  await question.getByRole('button', { name: 'Annuler' }).click();
  await expect(question).toHaveCount(0);
  await expect(page).toHaveURL(/\/recipes$/);

  await slideAnd(page, 'Curry de pois chiches', 'Supprimer');
  await question.getByRole('button', { name: 'Supprimer' }).click();

  await expect(page.getByRole('link', { name: /Curry/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Gratin/ })).toBeFocused();
  expect(api.recipes.map(({ id }) => id)).toEqual(['gratin']);
});

test('offers both actions of a card to the keyboard', async ({ page }) => {
  await open(page);

  await page.getByRole('button', { name: 'Supprimer Gratin dauphinois' }).focus();
  await page.keyboard.press('Enter');

  await expect(sheet(page, 'Supprimer Gratin dauphinois ?')).toBeVisible();
});
