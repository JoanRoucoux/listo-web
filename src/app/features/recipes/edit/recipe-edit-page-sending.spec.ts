import { TestBed } from '@angular/core/testing';

import { fireEvent, screen, waitFor } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ingredient, recipe } from '@core/recipes/recipe-fixtures';
import { RecipesStore } from '@core/recipes/recipes-store';

import { RECIPES, type Screen, click, draftOn, renderScreen, sheet, type } from '../recipes-page-harness';
import { RecipeEditPage } from './recipe-edit-page';

const REPLACE = 'PUT /api/recipes/curry';
const CURRY = recipe('curry', 'Curry', {
  ingredients: [ingredient('Riz', { measure: 'weight', unit: 'weight', amount: 300 })],
  steps: ['Cuire.'],
});
const FORM = {
  name: 'Curry du soir',
  servings: 4,
  minutes: 0,
  labels: [],
  ingredients: [{ key: 'k', articleId: 'a3', name: 'Riz', aisle: 'grocery', unit: 'weight', measure: 'weight' }],
  steps: [],
};
const CHANGED = 'Cette recette a changé sur un autre appareil.';

type Leaving = { canLeave: () => boolean | Promise<boolean> };

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 60));

const render = (draft?: object, recipes: object[] = [CURRY]): Promise<Screen> =>
  renderScreen(RecipeEditPage, { recipes, recipeId: 'curry', draft });

const readAgain = async (view: Screen, recipes: object[]): Promise<void> => {
  view.api.on(RECIPES, { body: recipes });
  await TestBed.inject(RecipesStore).load();
  await pause();
};

const save = (): HTMLElement => screen.getByRole('button', { name: /^Enregistrer/ });

const form = (): Element => screen.getByRole('textbox', { name: 'Nom de la recette' }).closest('[appUpdateHold], div')!;

describe('RecipeEditPage, while and after a save', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('should take nothing typed while the save is under way, then give the focus back', async () => {
    const view = await render();
    const release = view.api.hold(REPLACE);
    await type('Nom de la recette', 'Curry doux');
    await click('Enregistrer');
    await pause();
    expect(form().closest('[inert]')).not.toBeNull();

    release('offline');
    await screen.findByRole('alert');

    expect(form().closest('[inert]')).toBeNull();
    await waitFor(() => expect(save()).toHaveFocus());
  });

  it('should forget the draft of a save that succeeds once the screen is left', async () => {
    const view = await render();
    const release = view.api.hold(REPLACE);
    await type('Nom de la recette', 'Curry doux');
    await click('Enregistrer');
    await pause();
    expect(draftOn(view.disk)).toBeTruthy();

    view.leave();
    release({ body: { ...CURRY, name: 'Curry doux' } });

    await waitFor(() => expect(draftOn(view.disk)).toBeNull());
  });

  it('should keep the draft of a save that fails once the screen is left', async () => {
    const view = await render();
    const release = view.api.hold(REPLACE);
    await type('Nom de la recette', 'Curry doux');
    await click('Enregistrer');
    await pause();

    view.leave();
    release('offline');
    await pause();

    expect(draftOn(view.disk)).toMatchObject({ recipeId: 'curry', form: { name: 'Curry doux' } });
  });

  it('should write no draft for a recipe saved unchanged', async () => {
    const view = await render();
    view.api.hold(REPLACE);

    await click('Enregistrer');
    await pause();

    expect(draftOn(view.disk) ?? null).toBeNull();
  });

  it('should keep a draft written since by another editor', async () => {
    const view = await render();
    const release = view.api.hold(REPLACE);
    await type('Nom de la recette', 'Curry doux');
    await click('Enregistrer');
    await pause();
    view.leave();
    const other = { form: { ...FORM, mutationId: 'other' } };
    await view.disk.open().storage.write('m1', 'draft', other);

    release({ body: { ...CURRY, name: 'Curry doux' } });
    await pause();

    expect(draftOn(view.disk)).toEqual(other);
  });

  it('should let the member go back when the save succeeds under the question', async () => {
    const view = await render();
    const release = view.api.hold(REPLACE);
    await type('Nom de la recette', 'Curry doux');
    await click('Enregistrer');
    const left = (view.instance as Leaving).canLeave();

    release({ body: { ...CURRY, name: 'Curry doux' } });

    await expect(left).resolves.toBe(true);
    expect(view.navigate).not.toHaveBeenCalled();
  });

  it('should open the draft of this recipe, removed since, on « Nouvelle »', async () => {
    const view = await render({ recipeId: 'curry', form: FORM, base: FORM }, []);
    await pause();

    await click('Reprendre le brouillon');

    expect(view.navigate).toHaveBeenCalledWith('/recipes/new', { replaceUrl: true, state: { resume: true } });
  });

  it('should not break when the new version is read of a recipe removed meanwhile', async () => {
    const view = await render();
    await type('Nom de la recette', 'Le mien');
    await readAgain(view, [{ ...CURRY, name: 'Curry vert' }]);
    await click('Voir la nouvelle version');
    await readAgain(view, []);

    await userEvent.click((await sheet(/Abandonner la saisie/)).getByRole('button', { name: 'Abandonner' }));
    await pause();

    expect(screen.getByRole('textbox', { name: 'Nom de la recette' })).toHaveValue('Le mien');
  });

  it('should not call a lost answer a change of another device', async () => {
    const view = await render();
    await click('Au four');
    await click('Végétarien');
    view.api.on(REPLACE, 'offline');
    view.api.on(RECIPES, { body: [{ ...CURRY, labels: ['vegetarian', 'oven'] }] });

    await click('Enregistrer');
    await screen.findByRole('alert');
    await pause();

    expect(screen.queryByText(CHANGED)).not.toBeInTheDocument();
  });

  it('should not send a step left empty', async () => {
    const view = await render();
    view.api.on(REPLACE, { body: CURRY });
    await click(/^Modifier l’étape ?1(?!\d)./);
    fireEvent.input(await screen.findByRole('textbox', { name: 'Ce qu’il faut faire' }), { target: { value: '' } });
    await waitFor(() => expect(draftOn(view.disk)).toBeTruthy());
    const kept = draftOn(view.disk) as object;
    TestBed.resetTestingModule();
    document.body.innerHTML = '';

    const next = await render(kept);
    next.api.on(REPLACE, { body: CURRY });
    await click('Reprendre le brouillon');
    await click('Enregistrer');
    await pause();

    expect(next.api.calls.find(({ route }) => route === REPLACE)!.body).toMatchObject({ steps: [] });
  });

  it.each([[{}], [{ form: null }], [{ form: { name: 'x' } }], ['text'], [12]])(
    'should drop an unreadable draft without a word: %j',
    async (broken) => {
      const view = await render(broken as object);
      await pause();

      expect(screen.queryByRole('button', { name: 'Reprendre le brouillon' })).not.toBeInTheDocument();
      expect(draftOn(view.disk)).toBeNull();
    },
  );
});
