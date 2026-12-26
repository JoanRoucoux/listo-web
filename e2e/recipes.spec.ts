import { type Locator, type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { type ListoApi, member, mockListoApi } from './fixtures/listo-api';
import { shopping } from './fixtures/listo-list';
import { cookbook } from './fixtures/listo-recipes';
import { emit } from './fixtures/listo-stream';
import { checkScreen } from './fixtures/screen';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const open = async (page: Page, path = '/recipes', overrides: Partial<ListoApi> = {}): Promise<ListoApi> => {
  const api = member();
  Object.assign(api, { list: shopping(), recipes: cookbook() }, overrides);
  await mockListoApi(page, api);
  await page.goto(path);
  return api;
};

const bar = (page: Page): Locator => page.getByRole('navigation', { name: 'Sections' });

const bottomGap = async (page: Page, target: Locator): Promise<number> => {
  const box = (await target.boundingBox())!;
  return page.viewportSize()!.height - box.y - box.height;
};

const expectClearOfTheBar = async (page: Page, last: Locator): Promise<void> => {
  await last.scrollIntoViewIfNeeded();
  await page.locator('main').evaluate((main) => main.scrollTo(0, main.scrollHeight));
  const box = (await last.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual((await bar(page).boundingBox())!.y);
};

const sheet = (page: Page, name: string): Locator => page.getByRole('dialog', { name });

test('moves between the list and the recipes with the tab bar, which covers nothing', async ({ page }) => {
  await open(page, '/');
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 34 } });
  await page.setViewportSize({ width: 320, height: 568 });

  await expect(bar(page).getByRole('link', { name: 'Liste' })).toHaveAttribute('aria-current', 'page');
  expect(await bottomGap(page, bar(page))).toBeGreaterThanOrEqual(34);
  await expectClearOfTheBar(page, page.getByRole('button', { name: /^Bananes/ }));

  await bar(page).locator('[data-tab-bar-round]').click();
  await bar(page).getByRole('link', { name: 'Recettes' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Recettes' })).toBeVisible();
  await expect(bar(page).getByRole('link', { name: 'Recettes' })).toHaveAttribute('aria-current', 'page');
  await expectClearOfTheBar(page, page.getByRole('link', { name: /Gratin dauphinois/ }));

  await page.getByRole('link', { name: /Gratin dauphinois/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Gratin dauphinois' })).toBeFocused();
  await expect(bar(page)).toHaveCount(0);
});

test('looks for a recipe and reads it', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('link', { name: /Curry de pois chiches/ })).toBeVisible();
  await checkScreen(page);

  await page.getByRole('textbox', { name: 'Chercher une recette' }).fill('pate');
  await expect(page.getByRole('link', { name: /Gratin/ })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Chercher une recette' }).fill('');
  await page.getByRole('radio', { name: 'Au four' }).click();
  await expect(page.getByRole('link', { name: /Curry/ })).toHaveCount(0);
  await page.getByRole('radio', { name: 'Toutes' }).click();

  await page.getByRole('link', { name: /Curry de pois chiches/ }).click();
  await expect(page.getByText('Ajoutée par Sam · cuisinée 3 fois, la dernière il y a 2 semaines')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Portions' })).toContainText('portions');
  await expect(page.getByText('300 g')).toBeVisible();
  await page.getByRole('button', { name: 'Une portion de plus' }).click();
  await expect(page.getByText('380 g')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Voir la page d’origine' })).toHaveAttribute(
    'rel',
    'noopener noreferrer',
  );
  await checkScreen(page);
});

test('writes a recipe by hand, with a known article and a new one', async ({ page }) => {
  const api = await open(page, '/recipes', { recipes: [] });
  await expect(page.getByText('Aucune recette pour l’instant.')).toBeVisible();
  await checkScreen(page);

  await page.getByRole('link', { name: 'Nouvelle' }).click();
  await page.getByRole('radio', { name: 'Écrire à la main' }).click();
  await page.getByRole('textbox', { name: 'Nom de la recette' }).fill('Soupe');
  await checkScreen(page);
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Nouvelle recette' })).toBeVisible();

  await page.getByRole('button', { name: 'Ajouter un ingrédient' }).click();
  await page.getByRole('textbox', { name: 'Chercher un article' }).fill('cre');
  await checkScreen(page);
  await page.getByRole('button', { name: /Crème entière/ }).click();
  await page.getByRole('textbox', { name: 'Quantité en centilitres' }).fill('12,5');
  await expect(page.getByRole('textbox', { name: 'Quantité en centilitres' })).toHaveAttribute('inputmode', 'decimal');
  await checkScreen(page);
  await sheet(page, 'Crème entière').getByRole('button', { name: 'Enregistrer' }).click();

  await page.getByRole('button', { name: 'Ajouter un ingrédient' }).click();
  await page.getByRole('textbox', { name: 'Chercher un article' }).fill('potiron');
  await page.getByRole('button', { name: /Nouvel article « Potiron »/ }).click();
  await sheet(page, 'Potiron').getByRole('button', { name: 'Fruits et légumes' }).click();
  await checkScreen(page);
  await sheet(page, 'Potiron').getByRole('button', { name: 'Enregistrer' }).click();

  await page.getByRole('button', { name: 'Ajouter une étape' }).click();
  const area = page.getByRole('textbox', { name: 'Ce qu’il faut faire' });
  await expect(area).toHaveCSS('font-size', '16px');
  const short = (await area.boundingBox())!.height;
  await area.fill('Cuire.\n'.repeat(12));
  expect((await area.boundingBox())!.height).toBeGreaterThan(short);
  await checkScreen(page);
  await sheet(page, 'Nouvelle étape').getByRole('button', { name: 'Enregistrer' }).click();
  await checkScreen(page);

  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Soupe' })).toBeVisible();
  await expect(page.getByText('12,5 cl')).toBeVisible();
  expect(api.recipes[0]!.ingredients.map(({ name }) => name)).toEqual(['Crème entière', 'Potiron']);
});

test('asks before leaving a change behind, the back button of the browser included', async ({ page }) => {
  await open(page);
  await page.getByRole('link', { name: /Curry/ }).click();
  await page.getByRole('link', { name: 'Modifier' }).click();
  const name = page.getByRole('textbox', { name: 'Nom de la recette' });
  await name.fill('Curry du dimanche');

  await page.goBack();
  const question = sheet(page, 'Quitter sans enregistrer ?');
  await expect(question).toBeVisible();
  await checkScreen(page);
  await question.getByRole('button', { name: 'Continuer à modifier' }).click();
  await expect(page).toHaveURL(/\/recipes\/curry\/edit$/);
  await expect(name).toHaveValue('Curry du dimanche');

  await page.goBack();
  await question.getByRole('button', { name: 'Quitter' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Curry de pois chiches' })).toBeVisible();
  await expect(page).toHaveURL(/\/recipes\/curry$/);
});

test('removes a recipe from the end of the editor', async ({ page }) => {
  await open(page, '/recipes/curry/edit');

  await page.getByRole('button', { name: 'Supprimer la recette' }).click();
  await checkScreen(page);
  await sheet(page, 'Supprimer la recette ?').getByRole('button', { name: 'Supprimer' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Recettes' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Curry/ })).toHaveCount(0);
});

test('imports a page, and offers to write by hand when it cannot', async ({ page }) => {
  const recipe = {
    name: 'Risotto',
    site: 'cuisine.example',
    sourceUrl: 'https://cuisine.example/risotto',
    servings: 4,
    minutes: 40,
    ingredients: [
      { name: 'Crème entière', articleId: 'cream', aisle: 'fresh', unit: 'volume', measure: 'volume', amount: 10 },
      { name: 'Vin blanc', unit: 'volume', measure: 'volume', amount: 15 },
    ],
    steps: ['Nacrer le riz.'],
  };
  await open(page, '/recipes/new', {
    imports: [
      { status: 422, code: 'page-unreachable' },
      { status: 422, code: 'page-without-recipe' },
      { status: 429 },
      { recipe },
    ],
  });
  const fetch = page.getByRole('button', { name: 'Récupérer la recette' });
  await page.getByRole('textbox', { name: 'Lien de la recette' }).fill('cuisine.example/risotto');

  for (const message of [
    'Cette page n’a pas pu être lue. Vérifiez le lien.',
    'Aucune recette n’a été trouvée sur cette page.',
    'Trop d’imports en peu de temps. Réessayez dans une heure.',
  ]) {
    await fetch.click();
    await expect(page.getByText(message)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Écrire à la main' })).toBeVisible();
    await checkScreen(page);
  }

  await fetch.click();
  const add = page.getByRole('button', { name: 'Ajouter aux recettes' });
  await expect(add).toBeDisabled();
  await checkScreen(page);
  await page.getByRole('group', { name: 'Rayon de Vin blanc' }).getByRole('button', { name: 'Épicerie' }).click();
  await add.click();
  await expect(page.getByText('Recette ajoutée')).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Ajouter ses ingrédients à la liste' }).click();
  await expect(sheet(page, 'Risotto').getByText('Vérifier le placard')).toBeVisible();
  await checkScreen(page);
  await sheet(page, 'Risotto').getByRole('button', { name: 'Fermer' }).click();
  await page.getByRole('button', { name: 'Voir la recette' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Risotto' })).toBeVisible();
});

test('reads again what someone else changed', async ({ page }) => {
  const api = await open(page);
  await expect(page.getByRole('link', { name: /Curry/ })).toBeVisible();
  api.recipes[0]!.name = 'Curry vert';

  await emit(page, { type: 'recipes-changed', author: api.recipes[0]!.author });

  await expect(page.getByRole('link', { name: /Curry vert/ })).toBeVisible();
});

test('keeps the draft when the network drops', async ({ page }) => {
  const api = await open(page, '/recipes/curry/edit');
  const name = page.getByRole('textbox', { name: 'Nom de la recette' });
  await name.fill('Curry du soir');
  api.offline = true;
  await page.context().setOffline(true);

  await page.getByRole('button', { name: 'Enregistrer' }).click();

  await expect(page.getByText('Hors connexion : réessayez quand le réseau reviendra.')).toBeVisible();
  await expect(name).toHaveValue('Curry du soir');
  await checkScreen(page);
});

test('edits from the name, and only deletes inside the sheet', async ({ page }) => {
  const api = await open(page, '/recipes/curry/edit');

  await expect(page.getByRole('button', { name: /Retirer|Supprimer l’étape/ })).toHaveCount(0);
  await page.getByRole('button', { name: /^Crème entière/ }).click();
  await checkScreen(page);
  await sheet(page, 'Crème entière').getByRole('button', { name: 'Retirer de la recette' }).click();
  await page.getByRole('button', { name: /^Modifier l’étape 1 / }).click();
  await checkScreen(page);
  await sheet(page, 'Étape 1').getByRole('button', { name: 'Supprimer l’étape' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Enregistrer' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Curry de pois chiches' })).toBeVisible();
  expect(api.recipes[0]!.ingredients.map(({ name }) => name)).not.toContain('Crème entière');
  expect(api.recipes[0]!.steps).toHaveLength(1);
});

test('keeps long names inside a narrow screen', async ({ page }) => {
  const long = 'Gratin de courgettes et pommes de terre au comté affiné vieux';
  const recipes = cookbook();
  recipes[0]!.name = long;
  recipes[0]!.ingredients[0]!.name = long;
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, '/recipes', { recipes });

  await checkScreen(page);
  await page.getByRole('link', { name: new RegExp(long) }).click();
  await expect(page.getByRole('heading', { level: 1, name: long })).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: /Ajouter à la liste/ }).click();
  await checkScreen(page);
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: /^Cuisiner/ }).click();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Quitter le mode cuisine' }).click();
  await page.getByRole('link', { name: 'Modifier la recette' }).click();
  await expect(page.getByRole('textbox', { name: 'Nom de la recette' })).toBeVisible();
  await checkScreen(page);
});
