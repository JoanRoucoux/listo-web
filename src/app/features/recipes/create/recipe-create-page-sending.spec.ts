import { SpyLocation } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';

import { screen, waitFor } from '@testing-library/angular';
import { vi } from 'vitest';

import { ingredient, recipe } from '@core/recipes/recipe-fixtures';
import { RecipesStore } from '@core/recipes/recipes-store';

import { DraftKeeper } from '../editor/draft-keeper';
import { CREATE, IMPORT, RECIPES, type Screen, click, draftOn, renderScreen, type } from '../recipes-page-harness';
import { RecipeCreatePage } from './recipe-create-page';

const ADDRESS = 'https://recettes.example/risotto';
const IMPORTED = {
  name: 'Risotto',
  site: 'recettes.example',
  sourceUrl: ADDRESS,
  servings: 4,
  steps: ['Remuer.'],
  ingredients: [{ name: 'Riz', articleId: 'a3', aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 320 }],
};
const SAVED = recipe('r1', 'Risotto', {
  sourceUrl: ADDRESS,
  steps: ['Remuer.'],
  ingredients: [ingredient('Riz', { unit: 'weight', measure: 'weight', amount: 320 })],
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

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 60));

const render = async (draft?: object): Promise<Screen> => {
  const view = await renderScreen(RecipeCreatePage, { draft });
  view.api.on(IMPORT, { body: IMPORTED });
  return view;
};

const fetch = async (): Promise<void> => {
  await type('Lien de la recette', ADDRESS);
  await click('Récupérer la recette');
};

const button = (name: string): HTMLElement => screen.getByRole('button', { name });

describe('RecipeCreatePage, while and after a send', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('should forget the draft of an addition that succeeds once the screen is left', async () => {
    const view = await render();
    await fetch();
    const release = view.api.hold(CREATE);
    await click('Ajouter aux recettes');
    await pause();

    view.leave();
    release({ status: 201, body: SAVED });

    await waitFor(() => expect(draftOn(view.disk)).toBeNull());
  });

  it('should keep the draft of an addition that fails once the screen is left', async () => {
    const view = await render();
    await fetch();
    const release = view.api.hold(CREATE);
    await click('Ajouter aux recettes');
    await pause();

    view.leave();
    release('offline');
    await pause();

    expect(draftOn(view.disk)).toMatchObject({ form: { sent: true } });
  });

  it('should give the focus back to the button after a failed import or addition', async () => {
    const view = await render();
    view.api.on(IMPORT, 'offline', { body: IMPORTED });
    await fetch();
    await waitFor(() => expect(button('Récupérer la recette')).toHaveFocus());

    await click('Récupérer la recette');
    await screen.findByRole('button', { name: 'Ajouter aux recettes' });
    view.api.on(CREATE, { status: 404, body: { code: 'recipe-not-found' } });
    await click('Ajouter aux recettes');

    await waitFor(() => expect(button('Enregistrer comme nouvelle recette')).toHaveFocus());
  });

  it('should open at once the draft of a removed recipe it was sent here to resume', async () => {
    vi.spyOn(SpyLocation.prototype, 'getState').mockReturnValue({ resume: true });

    const find = DraftKeeper.prototype.find;
    vi.spyOn(DraftKeeper.prototype, 'find').mockImplementation(async function (this: DraftKeeper) {
      await pause();
      return find.call(this);
    });

    await render({ recipeId: 'gone', form: FORM, base: FORM });

    expect(await screen.findByRole('textbox', { name: 'Nom de la recette' })).toHaveValue('Curry du soir');
    expect(screen.queryByRole('button', { name: 'Reprendre le brouillon' })).not.toBeInTheDocument();
  });

  it('should warn when the recipe created changes elsewhere after a failed PUT', async () => {
    const view = await render();
    await fetch();
    const created = { ...SAVED, name: 'Ancien' };
    view.api.on(CREATE, 'offline', { status: 201, body: created });
    view.api.on('PUT /api/recipes/r1', 'offline', { body: created });
    await click('Ajouter aux recettes');
    await screen.findByRole('alert');
    await click('Ajouter aux recettes');
    await screen.findByRole('textbox', { name: 'Nom de la recette' });

    view.api.on(RECIPES, { body: [{ ...created, name: 'Par Sam' }] });
    await TestBed.inject(RecipesStore).load();

    expect(await screen.findByText(CHANGED)).toBeInTheDocument();
  });
});
