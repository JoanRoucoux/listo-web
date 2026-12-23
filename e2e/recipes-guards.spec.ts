import { type Locator, type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { type ListoApi, member, mockListoApi } from './fixtures/listo-api';
import { shopping } from './fixtures/listo-list';
import { cookbook } from './fixtures/listo-recipes';
import { emit } from './fixtures/listo-stream';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const open = async (page: Page, path = '/recipes', overrides: Partial<ListoApi> = {}): Promise<ListoApi> => {
  const api = member();
  Object.assign(api, { list: shopping(), recipes: cookbook() }, overrides);
  await mockListoApi(page, api);
  await page.goto(path);
  return api;
};

const sheet = (page: Page, name: string): Locator => page.getByRole('dialog', { name });

const risotto = (names: string[]): object => ({
  name: 'Risotto',
  site: 'cuisine.example',
  sourceUrl: 'https://cuisine.example/r',
  servings: 4,
  ingredients: names.map((name) => ({ name, unit: 'piece', measure: 'piece', amount: 1 })),
  steps: ['Remuer.'],
});

const fetchRisotto = async (page: Page): Promise<void> => {
  await page.getByRole('textbox', { name: 'Lien de la recette' }).fill('cuisine.example/r');
  await page.getByRole('textbox', { name: 'Lien de la recette' }).press('Enter');
};

const openFromTheList = async (page: Page): Promise<void> => {
  await open(page);
  await page.getByRole('link', { name: /Curry/ }).click();
  await page.getByRole('link', { name: 'Modifier' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Modifier' })).toBeVisible();
};

test('shows an ingredient named with braces as it is', async ({ page }) => {
  await open(page, '/recipes/new', { imports: [{ recipe: risotto(['{{name}}']) }] });

  await fetchRisotto(page);

  await expect(page.getByRole('group', { name: 'Rayon de {{name}}' })).toBeVisible({ timeout: 5000 });
});

test('goes back to the list from a recipe just saved', async ({ page }) => {
  await openFromTheList(page);
  await page.getByRole('textbox', { name: 'Nom de la recette' }).fill('Curry doux');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Curry doux' })).toBeVisible();

  await page.goBack();

  await expect(page).toHaveURL(/\/recipes$/);
});

test('leaves nothing behind a recipe removed', async ({ page }) => {
  await openFromTheList(page);
  await page.getByRole('button', { name: 'Supprimer la recette' }).click();
  await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(page).toHaveURL(/\/recipes$/);

  await page.goBack();

  await expect(page.getByText(/n’existe plus/)).toHaveCount(0);
  await expect(page).not.toHaveURL(/curry/);
});

test('reads the recipes once on each return to the app', async ({ page }) => {
  const api = await open(page);
  await expect(page.getByRole('link', { name: /Curry/ })).toBeVisible();
  const visibility = (value: string): Promise<void> =>
    page.evaluate((state) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      document.dispatchEvent(new Event('visibilitychange'));
    }, value);
  await page.waitForTimeout(500);
  api.requests.length = 0;

  await visibility('hidden');
  await visibility('visible');
  await page.waitForTimeout(1000);

  expect(api.requests.filter((request) => request === 'GET /recipes')).toHaveLength(1);
});

test('never hides the focus under the save bar', async ({ page }) => {
  const recipes = cookbook();
  recipes[0]!.steps = Array.from(
    { length: 12 },
    (_, index) => `Une étape assez longue numéro ${index}, avec du texte pour deux lignes.`,
  );
  await open(page, '/recipes/curry/edit', { recipes });
  await expect(page.getByRole('heading', { level: 1, name: 'Modifier' })).toBeFocused();

  const covered: string[] = [];
  for (let press = 0; press < 60; press += 1) {
    await page.keyboard.press('Tab');
    const hidden = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement;
      const footer = document.querySelector('ui-action-bar')!;
      if (footer.contains(active) || active === document.body) {
        return '';
      }
      return active.getBoundingClientRect().bottom > footer.getBoundingClientRect().top + 1 ? active.textContent! : '';
    });
    if (hidden) {
      covered.push(hidden);
    }
  }

  expect(covered).toEqual([]);
});

test('keeps the focus in the import preview while filing', async ({ page }) => {
  await open(page, '/recipes/new', { imports: [{ recipe: risotto(['Vin blanc', 'Nori']) }] });
  await fetchRisotto(page);
  const dialog = sheet(page, 'Risotto');
  await expect(dialog).toBeFocused();

  await page
    .getByRole('group', { name: 'Rayon de Vin blanc' })
    .getByRole('button', { name: 'Épicerie' })
    .press('Enter');
  await expect(page.getByRole('group', { name: 'Rayon de Nori' }).getByRole('button').first()).toBeFocused();
  await page.getByRole('group', { name: 'Rayon de Nori' }).getByRole('button', { name: 'Épicerie' }).press('Enter');

  await expect(dialog.getByRole('button', { name: 'Ajouter aux recettes' })).toBeFocused();
});

test('asks before the back button drops a step being written, then offers the draft', async ({ page }) => {
  await openFromTheList(page);
  await page.getByRole('button', { name: 'Ajouter une étape' }).click();
  await page.getByRole('textbox', { name: 'Ce qu’il faut faire' }).fill('Un texte long et précieux.');
  await page.goBack();
  await expect(sheet(page, 'Quitter sans enregistrer ?')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('textbox', { name: 'Ce qu’il faut faire' })).toHaveValue('Un texte long et précieux.');
  await page.waitForTimeout(600);

  await page.reload();

  await page.getByRole('button', { name: 'Reprendre le brouillon' }).click();
  await expect(page.getByText('Un texte long et précieux.')).toBeVisible();
});

test('sends a name changed after a lost answer, and creates one recipe only', async ({ page }) => {
  const api = await open(page, '/recipes/new', {
    imports: [{ recipe: risotto(['Riz']) }],
    losesCreation: true,
  });
  await fetchRisotto(page);
  await page.getByRole('group', { name: 'Rayon de Riz' }).getByRole('button', { name: 'Épicerie' }).click();
  await page.getByRole('button', { name: 'Ajouter aux recettes' }).click();
  await expect(page.getByRole('alert')).toBeVisible();

  await page.getByRole('button', { name: 'Modifier avant d’ajouter' }).click();
  await page.getByRole('textbox', { name: 'Nom de la recette' }).fill('Risotto vert');
  await page.getByRole('button', { name: 'Enregistrer' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Risotto vert' })).toBeVisible();
  expect(api.recipes.filter(({ name }) => name.startsWith('Risotto')).map(({ name }) => name)).toEqual([
    'Risotto vert',
  ]);
});

test('asks before another recipe takes the place of a draft, and leads back to it', async ({ page }) => {
  await openFromTheList(page);
  await page.getByRole('textbox', { name: 'Nom de la recette' }).fill('Curry du soir');
  await page.waitForTimeout(600);

  await page.goto('/recipes/gratin/edit');
  await page.getByRole('button', { name: 'Reprendre le brouillon' }).click();

  await expect(page).toHaveURL(/\/recipes\/curry\/edit$/);
  await expect(page.getByRole('textbox', { name: 'Nom de la recette' })).toHaveValue('Curry du soir');
  await page.goto('/recipes/new');
  await expect(page.getByRole('button', { name: 'Reprendre le brouillon' })).toBeVisible();
  await page.getByRole('button', { name: 'Reprendre le brouillon' }).click();
  await expect(page.getByRole('textbox', { name: 'Nom de la recette' })).toHaveValue('Curry du soir');
});

test('never hides the focus under the save bar once it has grown', async ({ page }) => {
  const recipes = cookbook();
  recipes[0]!.steps = Array.from({ length: 8 }, (_, index) => `Une étape assez longue numéro ${index}.`);
  const api = await open(page, '/recipes/curry/edit', { recipes });
  await page.getByRole('textbox', { name: 'Nom de la recette' }).fill('Curry du soir');
  api.recipes[0]!.name = 'Curry vert';
  await emit(page, { type: 'recipes-changed', author: api.recipes[1]!.author });
  await expect(page.getByText('Cette recette a changé sur un autre appareil.')).toBeVisible();
  api.failing.add('PUT /recipes/curry');
  await page.getByRole('button', { name: 'Enregistrer ma version' }).click();
  await expect(page.getByRole('alert')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Enregistrer ma version' })).toBeFocused();
  await page.getByRole('heading', { level: 1 }).focus();

  const covered: string[] = [];
  for (let press = 0; press < 50; press += 1) {
    await page.keyboard.press('Tab');
    const hidden = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement;
      const footer = document.querySelector('ui-action-bar')!;
      if (footer.contains(active) || active === document.body) {
        return '';
      }
      return active.getBoundingClientRect().bottom > footer.getBoundingClientRect().top + 1
        ? (active.getAttribute('aria-label') ?? active.textContent!)
        : '';
    });
    if (hidden) {
      covered.push(hidden);
    }
  }

  expect(covered).toEqual([]);
  await page.locator('main').evaluate((main) => main.scrollTo(0, main.scrollHeight));
  const last = (await page.getByRole('button', { name: 'Supprimer la recette' }).boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual((await page.locator('ui-action-bar').boundingBox())!.y);
});
