import { TestBed } from '@angular/core/testing';

import { fireEvent, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ingredient, recipe } from '@core/recipes/recipe-fixtures';
import { RecipesStore } from '@core/recipes/recipes-store';

import { RECIPES, click, renderScreen, sheet, type } from '../recipes-page-harness';
import { RecipeEditPage } from './recipe-edit-page';

type Leaving = { canLeave: () => boolean | Promise<boolean> };

const curry = (overrides: Parameters<typeof recipe>[2] = {}): ReturnType<typeof recipe> =>
  recipe('curry', 'Curry', {
    ingredients: [
      ingredient('Riz', { aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 300 }),
      ingredient('Miso', { aisle: 'grocery' }),
      ingredient('Nori', { aisle: 'grocery' }),
    ],
    steps: ['Trancher.', 'Cuire.', 'Servir.'],
    ...overrides,
  });

const render = async (given = curry()): ReturnType<typeof renderScreen> => {
  const view = await renderScreen(RecipeEditPage, { recipes: [given], recipeId: 'curry' });
  await screen.findByRole('textbox', { name: 'Nom de la recette' });
  return view;
};

const ingredients = (): string[] =>
  screen.getAllByRole('button', { name: /^(Riz|Miso|Nori|Sel)/ }).map((row) => row.textContent!.trim());
const steps = (): string[] =>
  screen.queryAllByRole('listitem').map((row) => row.querySelector('.type-body')!.textContent!);
const toast = (): HTMLElement | null => screen.queryByRole('button', { name: 'Annuler' });
const step = (number: number): RegExp => new RegExp(`^Modifier l’étape ?${number} ?[A-Z]`);

describe('RecipeEditPage, removals', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('should take an ingredient out at once from its row, and put it back at its place', async () => {
    const { instance } = await render();
    const before = ingredients();

    await click('Retirer Miso');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Miso/ })).not.toBeInTheDocument();
    expect(screen.getByText('Retiré de la recette')).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /^Nori/ })).toHaveFocus());

    await click('Annuler');

    expect(ingredients()).toEqual(before);
    expect(toast()).not.toBeInTheDocument();
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /^Miso/ })).toHaveFocus());
    expect((instance as Leaving).canLeave()).toBe(true);
  });

  it('should open the sheet from the slide, and undo a removal made from it', async () => {
    await render();

    await click('Modifier Riz');
    await click('Retirer de la recette');
    expect(screen.queryByRole('button', { name: /^Riz/ })).not.toBeInTheDocument();

    await click('Annuler');

    expect(screen.getByRole('button', { name: /^Riz/ })).toHaveTextContent('300 g');
  });

  it('should slide an ingredient that has no aisle yet, then focus the one before', async () => {
    await renderScreen(RecipeEditPage, {
      recipes: [
        curry({
          ingredients: [ingredient('Sel', { aisle: undefined }), ingredient('Nori', { aisle: undefined })],
        }),
      ],
      recipeId: 'curry',
    });

    await click('Retirer Nori');

    await vi.waitFor(() => expect(screen.getByRole('button', { name: /^Sel/ })).toHaveFocus());
    await click('Retirer Sel');
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Ajouter un ingrédient' })).toHaveFocus());
    await click('Annuler');
    expect(ingredients()).toHaveLength(1);
  });

  it('should delete a step at once, and put it back after other changes', async () => {
    await render();

    await click('Supprimer l’étape 2');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(steps()).toEqual(['Trancher.', 'Servir.']);
    expect(screen.getByText('Étape 2')).toBeInTheDocument();
    expect(screen.getByText('Supprimée')).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.getByRole('button', { name: step(2) })).toHaveFocus());

    await click('Déplacer l’étape 1 sur 2');
    await click('Descendre l’étape 1');
    await click('Annuler');

    expect(steps()).toEqual(['Servir.', 'Cuire.', 'Trancher.']);
    await vi.waitFor(() => expect(screen.getByRole('button', { name: step(2) })).toHaveFocus());
  });

  it('should open a step from the slide, and undo a removal made from its sheet', async () => {
    const { instance } = await render();

    await click('Modifier l’étape 3');
    expect((await sheet('Étape 3')).getByRole('textbox')).toHaveValue('Servir.');
    await click('Supprimer l’étape');
    expect(steps()).toEqual(['Trancher.', 'Cuire.']);
    await click('Annuler');

    expect(steps()).toEqual(['Trancher.', 'Cuire.', 'Servir.']);
    expect((instance as Leaving).canLeave()).toBe(true);
  });

  it('should hold the message back while a sheet is open', async () => {
    await render();
    await click('Supprimer l’étape 1');

    await click(step(1));

    expect((await sheet('Étape 1')).queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument();
    expect(screen.queryByText('Supprimée')).not.toBeInTheDocument();
    await click('Fermer');
    expect(screen.getByText('Supprimée')).toBeInTheDocument();
  });

  it('should forget the message after twenty seconds', async () => {
    await render();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole('button', { name: 'Retirer Miso' }));

    await vi.advanceTimersByTimeAsync(21_000);

    expect(toast()).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Miso/ })).not.toBeInTheDocument();
  });

  it('should not put anything back into a recipe read again', async () => {
    const { api } = await render();
    await click('Supprimer l’étape 1');
    api.on(RECIPES, { body: [curry({ steps: ['Cuire.', 'Servir.'] })] });

    await TestBed.inject(RecipesStore).load();

    await vi.waitFor(() => expect(toast()).not.toBeInTheDocument());
    expect(steps()).toEqual(['Cuire.', 'Servir.']);
  });

  it('should not put anything back once the other version was chosen', async () => {
    const { api } = await render();
    await click('Retirer Miso');
    await type('Nom de la recette', 'Autre');
    api.on(RECIPES, { body: [curry({ steps: ['Cuire.'] })] });
    await TestBed.inject(RecipesStore).load();

    await click('Voir la nouvelle version');
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Abandonner' }));

    expect(toast()).not.toBeInTheDocument();
    expect(steps()).toEqual(['Cuire.']);
  });

  it('should not put back an ingredient that was added again since', async () => {
    await render();
    await click('Retirer Riz');
    expect(toast()).toBeInTheDocument();

    await click('Ajouter un ingrédient');
    await type('Chercher un article', 'riz');
    await click(/^Riz.*picerie/);
    const dialog = await sheet('Riz');
    await userEvent.type(dialog.getByRole('textbox', { name: 'Quantité en grammes' }), '10');
    await userEvent.click(dialog.getByRole('button', { name: 'Enregistrer' }));

    expect(screen.getAllByRole('button', { name: /^Riz/ })).toHaveLength(1);
    expect(toast()).not.toBeInTheDocument();
  });

  it('should not put an ingredient back into a list that filled up again', async () => {
    await render(
      curry({ ingredients: Array.from({ length: 60 }, (_, index) => ingredient(`Article ${index}`)), steps: [] }),
    );
    fireEvent.click(screen.getAllByText('Article 0', { selector: '.sr-only' }).at(-1)!.closest('button')!);
    expect(screen.getByText('Retiré de la recette')).toBeInTheDocument();

    fireEvent.click((await screen.findByText('Ajouter un ingrédient')).closest('button')!);
    await type('Chercher un article', 'riz');
    const dialog = within(document.querySelector<HTMLElement>('[role="dialog"]')!);
    fireEvent.click(await dialog.findByRole('button', { name: /^Riz/ }));
    fireEvent.input(dialog.getByRole('textbox', { name: 'Quantité en grammes' }), { target: { value: '10' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Enregistrer' }));

    expect(screen.queryByText('Retiré de la recette')).not.toBeInTheDocument();
  });
});
