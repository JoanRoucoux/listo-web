import { TestBed } from '@angular/core/testing';

import { screen, waitFor, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ingredient, recipe } from '@core/recipes/recipe-fixtures';
import { RecipesStore } from '@core/recipes/recipes-store';

import { listItem, shoppingList } from '@shared/testing/list-fixtures';

import { RECIPES, click, renderScreen, sheet } from '../recipes-page-harness';
import { RecipeListPage } from './recipe-list-page';

const ADDITION = 'POST /api/list/additions?storeId=s1';

const CURRY = recipe('curry', 'Curry', { ingredients: [ingredient('Ail')] });
const GRATIN = recipe('gratin', 'Gratin');

describe('RecipeListPage, adding to the list', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('opens the cupboard sheet from a card, then leaves the focus on the recipe', async () => {
    const listed = { recipes: [{ recipeId: 'curry', name: 'Curry', servings: 5 }] };
    const { api } = await renderScreen(RecipeListPage, {
      recipes: [CURRY, GRATIN],
      before: (next) =>
        next.on(ADDITION, {
          body: shoppingList([listItem('garlic', { recipeIds: ['curry'] })], { revision: 2, ...listed }),
        }),
    });

    await click('Ajouter Curry à la liste');
    const dialog = await sheet('Curry');
    await userEvent.click(dialog.getByRole('button', { name: 'Une portion de plus' }));
    await userEvent.click(dialog.getByRole('button', { name: 'Ajouter 1 article à la liste' }));
    const added = await sheet('Sur la liste Lidl');
    await userEvent.click(added.getAllByRole('button', { name: 'Fermer' }).at(-1)!);

    expect(api.calls.find((call) => call.route === ADDITION)!.body).toMatchObject({
      recipes: [{ recipeId: 'curry', servings: 5 }],
    });
    expect(screen.queryByRole('button', { name: 'Ajouter Curry à la liste' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter Gratin à la liste' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('link', { name: /Curry/ })).toHaveFocus());
  });

  it('gives the focus back to the button when closed without adding, at the portions of the recipe', async () => {
    await renderScreen(RecipeListPage, { recipes: [{ ...CURRY, servings: 6 }] });

    await click('Ajouter Curry à la liste');
    expect((await sheet('Curry')).getByRole('group', { name: 'Portions' })).toHaveTextContent('6');
    await userEvent.click((await sheet('Curry')).getByRole('button', { name: 'Fermer' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter Curry à la liste' })).toHaveFocus();
  });

  it('leaves the sheet when its recipe is removed', async () => {
    const { api } = await renderScreen(RecipeListPage, { recipes: [CURRY, GRATIN] });
    await click('Ajouter Curry à la liste');

    api.on(RECIPES, { body: [GRATIN] });
    await TestBed.inject(RecipesStore).load();

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(1);
  });
});
