import { type Locator, type Page } from '@playwright/test';

import { expectNoAccessibilityViolations } from './fixtures/accessibility';
import { expect, test } from './fixtures/base-test';
import { type ListoApi, addShop, member, mockListoApi } from './fixtures/listo-api';
import { SAM, shopping } from './fixtures/listo-list';
import { cookbook } from './fixtures/listo-recipes';
import { emit } from './fixtures/listo-stream';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const openList = async (page: Page, recipes = member().recipes): Promise<ListoApi> => {
  const api = member();
  Object.assign(api, { list: { ...shopping(), first: true }, recipes });
  await mockListoApi(page, api);
  await page.goto('/');
  await expect(page.getByText(/Cliquez sur son nom/)).toBeVisible();
  await expect(page.getByText(/Touchez son nom/)).toBeHidden();
  return api;
};

const removeFrom = async (page: Page, name: string): Promise<void> => {
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await page.getByRole('button', { name: 'Retirer de la liste' }).click();
};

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

  await page.getByRole('button', { name: 'Prendre Bananes' }).click();
  await expect(page.getByRole('button', { name: /Remettre Bananes/ })).toBeVisible();
  await expect(page.getByText('Cliquez sur une étiquette pour la remettre sur la liste.')).toBeVisible();

  await page.getByRole('button', { name: /^Lait/ }).click();
  await page.getByRole('radio', { name: '50 cl' }).click();
  await page.getByRole('button', { name: 'Enregistrer 50 cl' }).click();
  await expect(page.getByRole('button', { name: /^Lait\s*50 cl/ })).toBeVisible();

  await removeFrom(page, 'Pain');
  await expect(page.locator('ui-toast')).toContainText('Retiré de la liste');

  await page.getByRole('button', { name: 'Terminer les courses' }).click();
  await page.getByRole('button', { name: 'Terminer et archiver' }).click();
  await page.getByRole('button', { name: 'Voir la nouvelle liste' }).click();
  await expect(page.getByText('2 articles au total')).toBeVisible();
});

test('takes, changes, removes and finishes with the keyboard alone', async ({ page }) => {
  await openList(page);

  await tabTo(page, page.getByRole('button', { name: 'Prendre Bananes' }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /Remettre Bananes/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Prendre Lait' })).toBeFocused();

  await tabTo(page, page.getByRole('button', { name: /^Lait/ }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Lait' })).toBeVisible();
  await tabTo(page, page.getByRole('radio', { name: '1,5 L' }));
  await page.keyboard.press('ArrowLeft');
  await tabTo(page, page.getByRole('button', { name: 'Enregistrer 1 L' }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /^Lait\s*1 L/ })).toBeVisible();

  await tabTo(page, page.getByRole('button', { name: /^Pain/ }));
  await page.keyboard.press('Enter');
  await tabTo(page, page.getByRole('button', { name: 'Retirer de la liste' }));
  await page.keyboard.press('Enter');
  await expect(page.locator('ui-toast')).toContainText('Retiré de la liste');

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

  await emit(page, { type: 'item-taken', storeId: api.store.id, listId, revision, startedAt, author: SAM, item: milk });
  await expect(page.getByText('Sam a pris Lait')).toBeVisible();
  await expect(page.locator('ui-presence')).toContainText('Sam fait les courses');
  await expectNoAccessibilityViolations(page);

  api.offline = true;
  await page.getByRole('button', { name: 'Prendre Bananes' }).click();
  await expect(page.getByText('Hors connexion, 1 envoi en attente')).toBeVisible();
  await expectNoAccessibilityViolations(page);
});

test('keeps the sheet and the message inside the column', async ({ page }) => {
  await openList(page);
  const widthOf = async (target: Locator): Promise<number> => (await target.boundingBox())!.width;

  await removeFrom(page, 'Pain');
  await expect(page.locator('ui-toast')).toContainText('Retiré de la liste');
  expect(await widthOf(page.locator('ui-toast'))).toBeLessThanOrEqual(448);

  await page.getByRole('button', { name: 'Prendre Bananes' }).click();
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

test('switches, adds and renames a store with the keyboard alone', async ({ page }) => {
  const api = await openList(page);
  const chip = page.getByRole('button', { name: 'Lidl' });
  addShop(api, 'Marché');

  await tabTo(page, chip);
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Vos magasins' });
  await expect(sheet.getByRole('button', { name: /^Marché/ })).toBeVisible();
  await expectNoAccessibilityViolations(page);
  expect((await sheet.boundingBox())!.width).toBeLessThanOrEqual(488);
  await page.keyboard.press('Escape');
  await expect(chip).toBeFocused();
  await page.keyboard.press('Enter');
  await tabTo(page, sheet.getByRole('button', { name: 'Ajouter un magasin' }));
  await page.keyboard.press('Enter');
  await expect(sheet.getByRole('textbox', { name: 'Nom du magasin' })).toBeFocused();
  await page.keyboard.type('Monoprix');
  await expect(sheet.getByRole('button', { name: 'Créer le magasin' })).toBeEnabled();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Monoprix' })).toBeFocused();

  await page.keyboard.press('Enter');
  await tabTo(page, sheet.getByRole('link', { name: 'Réglages du magasin Monoprix' }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Monoprix' })).toBeFocused();
  await expectNoAccessibilityViolations(page);
  await tabTo(page, page.getByRole('button', { name: 'Changer le nom du magasin' }));
  await page.keyboard.press('Enter');
  await tabTo(page, page.getByRole('textbox', { name: 'Nom du magasin' }));
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Carrefour');
  await expect(page.getByRole('button', { name: 'Enregistrer' })).toBeEnabled();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Carrefour' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Changer le nom du magasin' })).toBeFocused();
});

test('keeps the recipes in the reading column and writes one with the keyboard alone', async ({ page }) => {
  await openList(page, cookbook());
  const tabs = page.getByRole('navigation', { name: 'Sections' });

  await tabTo(page, tabs.getByRole('link', { name: 'Recettes' }));
  expect((await tabs.boundingBox())!.width).toBeLessThanOrEqual(448);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Recettes' })).toBeVisible();
  expect((await page.getByRole('link', { name: /Curry/ }).boundingBox())!.width).toBeLessThanOrEqual(448);
  await expectNoAccessibilityViolations(page);

  await tabTo(page, page.getByRole('link', { name: 'Nouvelle' }));
  await page.keyboard.press('Enter');
  await tabTo(page, page.getByRole('radio', { name: 'Depuis un lien' }));
  await page.keyboard.press('ArrowRight');
  await tabTo(page, page.getByRole('textbox', { name: 'Nom de la recette' }));
  await page.keyboard.type('Soupe');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Nouvelle recette' })).toBeFocused();
  await expect(page.getByText(/Touchez|touchez/)).toBeHidden();

  await tabTo(page, page.getByRole('button', { name: 'Ajouter un ingrédient' }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Chercher un article' })).toBeFocused();
  await page.keyboard.type('lait');
  await tabTo(page, page.getByRole('dialog').getByRole('button', { name: /^Lait/ }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Quantité en centilitres' })).toBeFocused();
  await page.keyboard.type('20');
  await tabTo(page, page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /^Lait/ })).toBeVisible();

  await tabTo(page, page.getByRole('button', { name: 'Ajouter une étape' }));
  await page.keyboard.press('Enter');
  await tabTo(page, page.getByRole('textbox', { name: 'Ce qu’il faut faire' }));
  await page.keyboard.type('Chauffer.');
  await tabTo(page, page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }));
  await page.keyboard.press('Enter');
  await expectNoAccessibilityViolations(page);

  await tabTo(page, page.getByRole('button', { name: 'Enregistrer' }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Soupe' })).toBeFocused();
});

test('corrects an article with the mouse and the keyboard', async ({ page }) => {
  await mockListoApi(page, member());
  await page.goto('/articles');
  await expect(page.getByRole('heading', { level: 1, name: 'Articles' })).toBeFocused();
  await expectNoAccessibilityViolations(page);

  const link = page.getByRole('button', { name: /^Lait/ });
  await tabTo(page, link);
  await page.keyboard.press('Enter');
  await tabTo(page, page.getByRole('button', { name: /^Nom et rayon/ }));
  await page.keyboard.press('Enter');
  await tabTo(page, page.getByRole('textbox', { name: 'Nom de l’article' }));
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Lait entier');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Lait entier');
  await page.keyboard.press('Escape');

  await expect(page.getByRole('button', { name: /^Lait entier/ })).toBeFocused();
  await expectNoAccessibilityViolations(page);
});
