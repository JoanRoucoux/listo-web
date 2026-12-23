import { screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ingredient, recipe } from '@core/recipes/recipe-fixtures';

import { meal } from '../../menu/menu-fixtures';
import { ADDITION, type Opened, openMenuCupboard } from './menu-cupboard-harness';

const CURRY = recipe('curry', 'Curry', {
  ingredients: [
    ingredient('Riz', { aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 100 }),
    ingredient('Citron', { aisle: 'fruits-vegetables' }),
  ],
});
const PILAF = recipe('pilaf', 'Pilaf', {
  servings: 2,
  ingredients: [ingredient('Riz', { aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 100 })],
});
const MEALS = [meal('m1', '2026-12-23', 'noon', { meals: 2 }), meal('m2', '2026-12-24', 'noon', { recipeId: 'pilaf' })];

describe('MenuCupboard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const open = (): Promise<Opened> => openMenuCupboard({ meals: MEALS, recipes: [CURRY, PILAF] });

  it('groups the lines by aisle in the order of the store, each naming its recipes', async () => {
    await open();

    const sheet = screen.getByRole('dialog', { name: 'Menu de la semaine' });
    const chips = within(within(sheet).getByRole('list', { name: 'Recettes du menu' })).getAllByRole('listitem');
    expect(chips.map((chip) => chip.textContent!.trim())).toEqual(['Curry ×2 repas', 'Pilaf']);
    expect(within(sheet).getAllByRole('region')).toHaveLength(2);
    expect(within(sheet).getByRole('region', { name: /Fruits et légumes/ })).toHaveTextContent('Citron');
    expect(within(sheet).getByRole('button', { name: /^Riz/ })).toHaveTextContent('Curry, Pilaf');
    expect(within(sheet).getByRole('button', { name: /^Citron/ })).not.toHaveTextContent('Pilaf');
    expect(within(sheet).queryByRole('group', { name: 'Portions' })).not.toBeInTheDocument();
  });

  it('sends the summed servings and the share of each recipe, then says it was added', async () => {
    const { api, added, closed } = await open();

    await userEvent.click(screen.getByRole('button', { name: /^Ajouter 2/ }));

    await screen.findByRole('dialog', { name: 'Sur la liste' });
    expect(api.calls.find(({ route }) => route === ADDITION)!.body).toEqual({
      mutationId: expect.any(String),
      recipes: [
        { recipeId: 'curry', servings: 8 },
        { recipeId: 'pilaf', servings: 2 },
      ],
      lines: [
        { articleId: 'a-Riz', quantity: 200, recipeId: 'curry' },
        { articleId: 'a-Riz', quantity: 100, recipeId: 'pilaf' },
        { articleId: 'a-Citron', quantity: 2, recipeId: 'curry' },
      ],
      skipped: 0,
    });
    expect(added).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getAllByRole('button', { name: 'Fermer' }).at(-1)!);
    expect(closed).toHaveBeenCalled();
  });

  it('says, as from one recipe, that what a recipe had brought will be replaced', async () => {
    await openMenuCupboard({
      meals: MEALS,
      recipes: [CURRY, PILAF],
      listed: [{ recipeId: 'curry', name: 'Curry', servings: 4 }],
      items: [{ id: 'i1', articleId: 'a-Riz', name: 'Riz', quantity: 100, recipeIds: ['curry'] }],
    });

    expect(screen.getByRole('dialog')).toHaveTextContent('Ce que la recette avait ajouté à la liste sera remplacé.');
  });

  it('lets a line be left out or changed before sending', async () => {
    const { api } = await openMenuCupboard({
      meals: MEALS,
      recipes: [CURRY, PILAF],
      catalogue: [{ id: 'a-Riz', usualQuantity: 500 }],
    });

    await userEvent.click(screen.getByRole('button', { name: /^Citron/, pressed: true }));
    await userEvent.click(screen.getByRole('button', { name: /^Quantité de Riz/ }));
    await userEvent.click(screen.getByRole('button', { name: /^Augmenter|^Plus/ }));
    await userEvent.click(screen.getByRole('button', { name: /^Ajouter 1/ }));

    await screen.findByRole('dialog', { name: 'Sur la liste' });
    expect(api.calls.find(({ route }) => route === ADDITION)!.body).toMatchObject({ skipped: 1 });
  });

  it('does not say it was added when the addition fails', async () => {
    const { api, added } = await open();
    api.on(ADDITION, 'offline');

    await userEvent.click(screen.getByRole('button', { name: /^Ajouter 2/ }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(added).not.toHaveBeenCalled();
  });
});
