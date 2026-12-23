import { TestBed } from '@angular/core/testing';

import { screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ingredient, recipe } from '@core/recipes/recipe-fixtures';
import { RecipesStore } from '@core/recipes/recipes-store';
import { SessionStore } from '@core/session/session-store';

import { RECIPES, bodyOf, click, renderScreen, sheet, type } from '../recipes-page-harness';
import { RecipeEditPage } from './recipe-edit-page';

const REPLACE = 'PUT /api/recipes/curry';
const REMOVE = 'DELETE /api/recipes/curry';
const CURRY = recipe('curry', 'Curry', {
  minutes: 35,
  labels: ['vegetarian'],
  steps: ['Couper.', 'Cuire.', 'Servir.'],
  ingredients: [
    ingredient('Riz', { articleId: 'a3', aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 300 }),
  ],
});

type Leaving = { canLeave: () => boolean | Promise<boolean> };

const render = async (recipes: object[] = [CURRY]): ReturnType<typeof renderScreen> => {
  const view = await renderScreen(RecipeEditPage, { recipes, recipeId: 'curry' });
  if (recipes.length) {
    await screen.findByRole('textbox', { name: 'Nom de la recette' });
  }
  return view;
};

const save = (): HTMLElement => screen.getByRole('button', { name: 'Enregistrer' });
const keep = async (): Promise<void> =>
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Enregistrer' }));
const stepTexts = (): string[] =>
  screen.getAllByRole('listitem').map((item) => item.querySelector('p')!.textContent.trim());
const canLeave = (instance: unknown): boolean | Promise<boolean> => (instance as Leaving).canLeave();

describe('RecipeEditPage', () => {
  let online = true;

  beforeEach(() => {
    online = true;
    vi.spyOn(window.navigator, 'onLine', 'get').mockImplementation(() => online);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should save what changed and lead back to the recipe', async () => {
    const { api, navigate, instance } = await render();
    api.on(REPLACE, { body: recipe('curry', 'Curry doux') });

    expect(canLeave(instance)).toBe(true);
    expect(screen.getByRole('link', { name: 'Retour à la recette' })).toHaveAttribute('href', '/recipes/curry');
    await type('Nom de la recette', 'Curry doux');
    await click('Une portion de plus');
    await click('Plus longtemps');
    await click('Végétarien');
    await click('Au four');
    await userEvent.click(save());

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/recipes/curry', { replaceUrl: true }));
    expect(bodyOf(api, REPLACE)).toEqual({
      name: 'Curry doux',
      servings: 5,
      minutes: 40,
      labels: ['oven'],
      ingredients: [{ articleId: 'a3', measure: 'weight', amount: 300 }],
      steps: ['Couper.', 'Cuire.', 'Servir.'],
    });
    expect(canLeave(instance)).toBe(true);
  });

  it('should drop a duration and ask for a name and an ingredient', async () => {
    await render();

    for (let press = 0; press < 7; press += 1) {
      await click('Moins longtemps');
    }
    expect(screen.getByText('Aucune')).toBeInTheDocument();

    await userEvent.clear(screen.getByRole('textbox', { name: 'Nom de la recette' }));
    expect(save()).toBeDisabled();
    expect(screen.getByText('Donnez un nom à la recette.')).toBeInTheDocument();

    await type('Nom de la recette', 'Curry');
    await click(/^Riz/);
    await click('Retirer de la recette');

    expect(save()).toBeDisabled();
    expect(screen.getByText('Ajoutez au moins un ingrédient.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter un ingrédient' })).toHaveFocus();
  });

  it('should type a weight with a comma, on a numeric keyboard', async () => {
    await render();

    await click(/^Riz/);
    const dialog = await sheet('Riz');
    const amount = dialog.getByRole('textbox', { name: 'Quantité en grammes' });
    expect(amount).toHaveAttribute('inputmode', 'decimal');

    await userEvent.clear(amount);
    expect(dialog.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    await userEvent.type(amount, 'beaucoup');
    expect(amount).toHaveAccessibleDescription('Écrivez un nombre, par exemple 1,5.');
    await userEvent.clear(amount);
    await userEvent.type(amount, '2,5');
    await userEvent.click(dialog.getByRole('button', { name: 'Enregistrer' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Riz/ })).toHaveTextContent('2,5 g');
  });

  it('should count the other measures with the stepper, or leave them to taste', async () => {
    await render();

    await click(/^Riz/);
    await click('Volume', 'radio');
    expect(screen.getByRole('textbox', { name: 'Quantité en centilitres' })).toHaveValue('10');
    await click('C. à soupe', 'radio');
    await click('Plus');
    await keep();
    expect(screen.getByRole('button', { name: /^Riz/ })).toHaveTextContent('2 c. à soupe');

    await click(/^Riz/);
    await click('À votre goût', 'radio');
    expect(screen.queryByRole('group', { name: 'Quantité' })).not.toBeInTheDocument();
    await keep();
    expect(screen.getByRole('button', { name: /^Riz/ })).toHaveTextContent('à votre goût');

    await click(/^Riz/);
    expect(screen.getByRole('radio', { name: 'À votre goût' })).toBeChecked();
    await click('Fermer');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should pick an article with the search of the list', async () => {
    const { api } = await render();
    api.on(REPLACE, { body: CURRY });

    await click('Ajouter un ingrédient');
    expect(screen.getByRole('textbox', { name: 'Chercher un article' })).toHaveFocus();
    expect(screen.getByText(/Écrivez le début d’un nom/)).toBeInTheDocument();
    await type('Chercher un article', 'cori');
    await click(/Coriandre/);
    await keep();
    await userEvent.click(save());

    await vi.waitFor(() => expect(bodyOf(api, REPLACE)).toBeDefined());
    expect((bodyOf(api, REPLACE) as { ingredients: object[] }).ingredients[1]).toEqual({
      articleId: 'a1',
      measure: 'pack',
      amount: 1,
    });
  });

  it('should create an article with its aisle, counted as its measure says', async () => {
    const { api } = await render();
    api.on(REPLACE, { body: CURRY });

    await click('Ajouter un ingrédient');
    await type('Chercher un article', 'vin blanc');
    await click(/Nouvel article/);
    const dialog = await sheet('Vin blanc');
    expect(dialog.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    await userEvent.click(dialog.getByRole('button', { name: 'Boissons' }));
    await userEvent.click(dialog.getByRole('radio', { name: 'Volume' }));
    await userEvent.click(dialog.getByRole('button', { name: 'Enregistrer' }));
    await userEvent.click(save());

    await vi.waitFor(() => expect(bodyOf(api, REPLACE)).toBeDefined());
    expect((bodyOf(api, REPLACE) as { ingredients: object[] }).ingredients[1]).toEqual({
      article: { name: 'Vin blanc', aisle: 'drinks', unit: 'volume' },
      measure: 'volume',
      amount: 10,
    });
  });

  it('should add, edit, move and remove steps', async () => {
    await render();

    await click('Ajouter une étape');
    let dialog = await sheet('Nouvelle étape');
    const field = dialog.getByRole('textbox', { name: 'Ce qu’il faut faire' });
    expect(field.tagName).toBe('TEXTAREA');
    expect(dialog.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    expect(dialog.queryByRole('button', { name: 'Supprimer l’étape' })).not.toBeInTheDocument();
    await userEvent.type(field, 'Saler.');
    await userEvent.click(dialog.getByRole('button', { name: 'Enregistrer' }));

    await click('Modifier l’étape 1');
    dialog = await sheet('Étape 1');
    await userEvent.clear(dialog.getByRole('textbox'));
    await userEvent.type(dialog.getByRole('textbox'), 'Trancher.');
    await userEvent.click(dialog.getByRole('button', { name: 'Enregistrer' }));
    expect(stepTexts()).toEqual(['Trancher.', 'Cuire.', 'Servir.', 'Saler.']);

    await click('Descendre l’étape 1');
    expect(stepTexts()).toEqual(['Cuire.', 'Trancher.', 'Servir.', 'Saler.']);
    expect(screen.getByRole('button', { name: 'Descendre l’étape 2' })).toHaveFocus();
    await click('Monter l’étape 2');
    expect(screen.getByRole('button', { name: 'Descendre l’étape 1' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Monter l’étape 1' })).toBeDisabled();
    await click('Monter l’étape 4');
    expect(screen.getByRole('button', { name: 'Monter l’étape 3' })).toHaveFocus();

    await click('Modifier l’étape 3');
    await click('Supprimer l’étape');
    expect(stepTexts()).toEqual(['Trancher.', 'Cuire.', 'Servir.']);
    await click('Modifier l’étape 1');
    await click('Fermer');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should warn the browser before it unloads a change', async () => {
    await render();
    const unload = (): boolean => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

    expect(unload()).toBe(false);
    await type('Nom de la recette', 'Autre');
    expect(unload()).toBe(true);
  });

  it('should not hold a member whose session is over', async () => {
    const { instance } = await render();
    await type('Nom de la recette', 'Autre');

    (TestBed.inject(SessionStore).status as unknown as { set: (value: string) => void }).set('signed-out');

    expect(canLeave(instance)).toBe(true);
  });

  it('should keep the draft when saving fails, and say why', async () => {
    const { api, navigate } = await render();
    api.on(REPLACE, 'offline');
    online = false;
    await type('Nom de la recette', 'Autre');

    await userEvent.click(save());

    expect(await screen.findByText('Hors connexion : réessayez quand le réseau reviendra.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Nom de la recette' })).toHaveValue('Autre');
    expect(save()).toBeEnabled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('should keep the draft when the recipe was removed elsewhere', async () => {
    const { api } = await render();
    api.on(REPLACE, { status: 404, body: { code: 'recipe-not-found' } });
    await type('Nom de la recette', 'Autre');

    await userEvent.click(save());

    expect(await screen.findByText('Cette recette a été supprimée sur un autre appareil.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Nom de la recette' })).toHaveValue('Autre');
  });

  it('should not restart the draft when the recipes are read again', async () => {
    const { api } = await render();
    await type('Nom de la recette', 'Autre');
    api.on(RECIPES, { body: [recipe('curry', 'Ailleurs')] });

    await TestBed.inject(RecipesStore).load();

    expect(screen.getByRole('textbox', { name: 'Nom de la recette' })).toHaveValue('Autre');
  });

  it('should not send twice, and forget an answer that comes after leaving', async () => {
    const { api, navigate, leave } = await render();
    const release = api.hold(REPLACE);
    await type('Nom de la recette', 'Autre');

    await userEvent.click(save());
    expect(save()).toBeDisabled();
    leave();
    release({ body: CURRY });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(navigate).not.toHaveBeenCalled();
    expect(api.routes().filter((route) => route === REPLACE)).toHaveLength(1);
  });

  it('should remove the recipe after a confirmation', async () => {
    const { api, navigate, instance } = await render();
    api.on(REMOVE, 'offline', { status: 204 });
    await type('Nom de la recette', 'Autre');

    await click('Supprimer la recette');
    const dialog = await sheet('Supprimer la recette ?'.replace(' ?', '\u202f?'));
    await userEvent.click(dialog.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await click('Supprimer la recette');
    await click('Supprimer');
    expect(await screen.findByText('Listo ne répond pas. Réessayez dans un instant.')).toBeInTheDocument();
    await click('Supprimer');

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/recipes', { replaceUrl: true }));
    expect(canLeave(instance)).toBe(true);
  });

  it('should offer no new article before the catalogue is known', async () => {
    await renderScreen(RecipeEditPage, {
      recipes: [CURRY],
      recipeId: 'curry',
      before: (api) => {
        api.on('GET /api/articles', 'offline');
        api.on('GET /api/stores', 'offline');
      },
    });

    await click('Ajouter un ingrédient');
    await type('Chercher un article', 'vin');

    expect(screen.queryByRole('button', { name: /Nouvel article/ })).not.toBeInTheDocument();
  });

  it('should not answer a removal once the screen is left', async () => {
    const { api, navigate, leave } = await render();
    const release = api.hold(REMOVE);

    await click('Supprimer la recette');
    await click('Supprimer');
    leave();
    release({ status: 204 });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(navigate).not.toHaveBeenCalled();
  });

  it('should open an ingredient to taste, and offer nothing new for a name already known', async () => {
    await renderScreen(RecipeEditPage, {
      recipes: [recipe('curry', 'Curry', { ingredients: [ingredient('Sel', { amount: undefined })] })],
      recipeId: 'curry',
    });

    await click(/^Sel/);
    expect(screen.getByRole('radio', { name: 'À votre goût' })).toBeChecked();
    await click('Fermer');
    await click('Ajouter un ingrédient');
    await type('Chercher un article', 'riz');

    expect(await screen.findByRole('button', { name: /Riz/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nouvel article/ })).not.toBeInTheDocument();
  });

  it('should keep the recipe when the question is closed', async () => {
    const { api } = await render();

    await click('Supprimer la recette');
    await click('Fermer');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.routes()).not.toContain(REMOVE);
  });

  it('should stop at sixty ingredients and forty steps', async () => {
    await render([
      recipe('curry', 'Curry', {
        steps: Array.from({ length: 40 }, () => 'Cuire.'),
        ingredients: Array.from({ length: 60 }, (_, index) => ingredient(`Article ${index}`)),
      }),
    ]);

    expect(screen.queryByRole('button', { name: 'Ajouter un ingrédient' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajouter une étape' })).not.toBeInTheDocument();
    expect(screen.getByText('Une recette s’arrête à 60 ingrédients.')).toBeInTheDocument();
    expect(screen.getByText('Une recette s’arrête à 40 étapes.')).toBeInTheDocument();
  });

  it('should tell that the recipe is gone, or that Listo does not answer', async () => {
    const view = await renderScreen(RecipeEditPage, {
      recipeId: 'curry',
      before: (next) => next.on(RECIPES, 'offline'),
    });

    await screen.findByText('Listo ne répond pas. Réessayez dans un instant.');
    expect(canLeave(view.instance)).toBe(true);
    view.api.on(RECIPES, { body: [] });
    await click('Réessayer');

    expect(await screen.findByRole('heading', { name: 'Cette recette n’existe plus.' })).toBeInTheDocument();
  });
});
