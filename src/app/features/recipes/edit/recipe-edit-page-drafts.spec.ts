import { SpyLocation } from '@angular/common/testing';

import { screen, waitFor } from '@testing-library/angular';
import { vi } from 'vitest';

import { recipe } from '@core/recipes/recipe-fixtures';

import { type Screen, click, draftOn, renderScreen } from '../recipes-page-harness';
import { RecipeEditPage } from './recipe-edit-page';

const FORM = { name: 'Vieux', servings: 4, minutes: 0, labels: [], ingredients: [], steps: [] };
const CURRY = recipe('curry', 'Curry');
const GRATIN = recipe('gratin', 'Gratin');

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 60));

const render = (draft: object): Promise<Screen> =>
  renderScreen(RecipeEditPage, { recipes: [CURRY, GRATIN], recipeId: 'curry', draft });

const name = (): Promise<HTMLElement> => screen.findByRole('textbox', { name: 'Nom de la recette' });

describe('RecipeEditPage, one draft per member', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('should ask before another draft could be replaced, and start over knowingly', async () => {
    const view = await render({ recipeId: 'gratin', form: FORM });
    await pause();
    expect(draftOn(view.disk)).toMatchObject({ recipeId: 'gratin' });

    await click('Repartir de zéro');

    expect(await name()).toHaveValue('Curry');
    await waitFor(() => expect(draftOn(view.disk)).toBeNull());
    expect(view.navigate).not.toHaveBeenCalled();
  });

  it('should take the draft of another recipe to its editor, through the list', async () => {
    const view = await render({ recipeId: 'gratin', form: FORM });
    await pause();

    await click('Reprendre le brouillon');

    await waitFor(() =>
      expect(view.navigate.mock.calls).toEqual([
        ['/recipes', { replaceUrl: true }],
        ['/recipes/gratin/edit', { state: { resume: true } }],
      ]),
    );
    expect(draftOn(view.disk)).toMatchObject({ recipeId: 'gratin' });
  });

  it.each([
    ['of a new recipe', undefined],
    ['of a recipe removed since', 'gone'],
  ])('should take the draft %s to « Nouvelle »', async (_, recipeId) => {
    const view = await render({ recipeId, form: FORM });
    await pause();

    await click('Reprendre le brouillon');

    expect(view.navigate).toHaveBeenCalledWith('/recipes/new', { replaceUrl: true, state: { resume: true } });
  });

  it('should open at once the draft it was sent here to resume', async () => {
    vi.spyOn(SpyLocation.prototype, 'getState').mockReturnValue({ resume: true });

    await render({ recipeId: 'curry', form: FORM });

    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Nom de la recette' })).toHaveValue('Vieux'));
    expect(screen.queryByRole('button', { name: 'Reprendre le brouillon' })).not.toBeInTheDocument();
  });
});
