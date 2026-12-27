import { screen, waitFor } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { recipe } from '@core/recipes/recipe-fixtures';

import { click, draftOn, renderScreen, sheet } from '../recipes-page-harness';
import { RecipeListPage } from './recipe-list-page';

const REMOVE = 'DELETE /api/recipes/curry';
const ALL = [recipe('curry', 'Curry'), recipe('gratin', 'Gratin'), recipe('omelette', 'Omelette')];
const QUESTION = 'Supprimer Curry\u202f?';

const card = (name: string): HTMLElement | null => screen.queryByRole('link', { name: new RegExp(name) });

describe('RecipeListPage, sliding a card', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('should lead to the editor', async () => {
    const { navigate } = await renderScreen(RecipeListPage, { recipes: ALL });

    await click('Modifier Curry');

    expect(navigate).toHaveBeenCalledExactlyOnceWith('/recipes/curry/edit', { state: { fromList: true } });
  });

  it('should ask before deleting, and keep the recipe on demand', async () => {
    const { api } = await renderScreen(RecipeListPage, { recipes: ALL });

    await click('Supprimer Curry');
    const dialog = await sheet(QUESTION);
    expect(
      dialog.getByText('Elle disparaît pour tout le foyer. Les articles déjà sur la liste y restent.'),
    ).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Annuler' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(card('Curry')).toBeInTheDocument();
    expect(api.routes()).not.toContain(REMOVE);
  });

  it('should give the focus back to the card when nothing else holds it', async () => {
    await renderScreen(RecipeListPage, { recipes: ALL });
    await click('Supprimer Curry');
    const dialog = await sheet(QUESTION);
    (document.activeElement as HTMLElement).blur();

    await userEvent.click(dialog.getByRole('button', { name: 'Fermer' }));

    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
  });

  it('should delete the recipe and its draft, then focus the next card', async () => {
    const { api, disk } = await renderScreen(RecipeListPage, {
      recipes: ALL,
      draft: { recipeId: 'curry', form: { name: 'Curry', labels: [], ingredients: [], steps: [] } },
    });
    api.on(REMOVE, 'offline', { status: 204 });

    await click('Supprimer Curry');
    await click('Supprimer');
    expect(await screen.findByText('Listo ne répond pas. Réessayez dans un instant.')).toBeInTheDocument();
    await click('Supprimer');

    await waitFor(() => expect(card('Curry')).not.toBeInTheDocument());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(card('Gratin')).toHaveFocus());
    await waitFor(() => expect(draftOn(disk)).toBeFalsy());
  });

  it('should focus the card before the last one, then the way to a new recipe', async () => {
    const { api } = await renderScreen(RecipeListPage, { recipes: ALL.slice(0, 2) });
    api.on('DELETE /api/recipes/gratin', { status: 204 });
    api.on(REMOVE, { status: 204 });

    await click('Supprimer Gratin');
    await click('Supprimer');
    await waitFor(() => expect(card('Curry')).toHaveFocus());

    await click('Supprimer Curry');
    await click('Supprimer');
    await waitFor(() => expect(screen.getByRole('link', { name: 'Nouvelle recette' })).toHaveFocus());
  });

  it('should focus the search when the filter leaves nothing', async () => {
    const { api } = await renderScreen(RecipeListPage, { recipes: ALL });
    api.on(REMOVE, { status: 204 });
    const search = await screen.findByRole('textbox', { name: 'Chercher une recette' });
    await userEvent.type(search, 'curry');

    await click('Supprimer Curry');
    await click('Supprimer');

    await waitFor(() => expect(search).toHaveFocus());
  });
});
