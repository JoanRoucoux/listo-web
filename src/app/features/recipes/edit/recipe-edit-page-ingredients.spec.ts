import { screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ingredient, recipe } from '@core/recipes/recipe-fixtures';

import { bodyOf, click, renderScreen, sheet, type } from '../recipes-page-harness';
import { RecipeEditPage } from './recipe-edit-page';

const REPLACE = 'PUT /api/recipes/curry';
const CURRY = recipe('curry', 'Curry', {
  ingredients: [
    ingredient('Riz', { articleId: 'a3', aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 300 }),
  ],
});

const render = async (): ReturnType<typeof renderScreen> => {
  const view = await renderScreen(RecipeEditPage, { recipes: [CURRY], recipeId: 'curry' });
  await screen.findByRole('textbox', { name: 'Nom de la recette' });
  return view;
};

const save = (): HTMLElement => screen.getByRole('button', { name: 'Enregistrer' });
const keep = async (): Promise<void> =>
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Enregistrer' }));

describe('RecipeEditPage, its ingredients', () => {
  it('should remove an ingredient from its row, without opening it', async () => {
    await render();

    await click('Retirer Riz');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Riz/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter un ingrédient' })).toHaveFocus();
  });

  it('should keep the page still when a row is removed, and follow the focus from the sheet', async () => {
    await render();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');

    await click('Retirer Riz');
    await vi.waitFor(() => expect(focus).toHaveBeenLastCalledWith({ preventScroll: true }));

    focus.mockRestore();
  });

  it('should open an ingredient from the action of its row', async () => {
    await render();

    await click('Modifier Riz');

    expect((await sheet('Riz')).getByRole('textbox', { name: 'Quantité en grammes' })).toBeInTheDocument();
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
    expect(screen.getByRole('textbox', { name: 'Quantité en centilitres' })).toHaveValue('');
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
    const amount = dialog.getByRole('textbox', { name: 'Quantité en centilitres' });
    expect(amount).toHaveValue('');
    expect(amount).not.toHaveAccessibleDescription();
    expect(dialog.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    await userEvent.type(amount, '15');
    await userEvent.click(dialog.getByRole('button', { name: 'Enregistrer' }));
    await userEvent.click(save());

    await vi.waitFor(() => expect(bodyOf(api, REPLACE)).toBeDefined());
    expect((bodyOf(api, REPLACE) as { ingredients: object[] }).ingredients[1]).toEqual({
      article: { name: 'Vin blanc', aisle: 'drinks', unit: 'volume' },
      measure: 'volume',
      amount: 15,
    });
  });

  it('should wait for the weight of a new ingredient, the cursor in its field', async () => {
    await render();

    await click('Ajouter un ingrédient');
    await type('Chercher un article', 'riz');
    await click(/^Riz.*picerie/);
    const dialog = await sheet('Riz');
    const amount = dialog.getByRole('textbox', { name: 'Quantité en grammes' });

    expect(amount).toHaveValue('');
    expect(amount).toHaveFocus();
    expect(amount).not.toHaveAccessibleDescription();
    expect(dialog.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  });
});
