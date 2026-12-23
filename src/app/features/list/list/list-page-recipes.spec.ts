import { screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { takenBy } from '@shared/testing/list-fixtures';
import { SAM, listItem } from '@shared/testing/list-fixtures';

import { MILK, listPageHarness } from './list-page-harness';

const harness = listPageHarness();

const RICE = listItem('rice', { name: 'Riz', aisle: 'grocery', recipeIds: ['curry', 'gratin'] });
const CREAM = listItem('cream', { name: 'Crème', recipeIds: ['gratin'] });
const LIME = listItem('lime', { name: 'Citron', recipeIds: ['curry'], addedBy: SAM });
const RECIPES = {
  recipes: [
    { recipeId: 'curry', name: 'Curry {{name}} <b>', servings: 4 },
    { recipeId: 'gratin', name: 'Gratin', servings: 2 },
  ],
};

describe('ListPage and recipes', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('leads to each recipe on the list, with what is left to take, then to the recipes', async () => {
    await harness.renderPage([RICE, CREAM, listItem('lime', { recipeIds: ['curry'], ...takenBy(SAM) })], RECIPES);

    const recipes = screen.getByRole('navigation', { name: 'Recettes sur la liste' });
    const curry = within(recipes).getByRole('link', { name: /Curry/ });
    expect(curry).toHaveAttribute('href', '/recipes/curry');
    expect(curry).toHaveTextContent('Curry {{name}} <b>, 1 ingrédient sur 2 à prendre');
    expect(within(recipes).getByRole('link', { name: /Gratin/ })).toHaveTextContent('2 ingrédients sur 2');
    expect(within(recipes).getByRole('link', { name: 'Recette' })).toHaveAttribute('href', '/recipes');
  });

  it('offers the recipes on a list without any', async () => {
    await harness.renderPage([MILK]);

    const recipes = screen.getByRole('navigation', { name: 'Recettes sur la liste' });
    expect(within(recipes).getAllByRole('link')).toHaveLength(1);
  });

  it('names the recipes of an item, and keeps them when its quantity changes', async () => {
    await harness.renderPage([RICE, LIME], RECIPES);
    harness
      .api()
      .on(
        'PATCH /api/list/items/rice',
        harness.change(2, listItem('rice', { name: 'Riz', quantity: 2, recipeIds: ['curry', 'gratin'] })),
      );

    const row = screen.getByRole('button', { name: /^Riz/ });
    expect(row).toHaveTextContent('Pour : Curry {{name}} <b>, Gratin');
    expect(screen.getByRole('button', { name: /^Citron/ })).toHaveTextContent('Pour : Curry');

    await harness.click('Modifier Riz');
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: 'Riz' })).getByRole('button', { name: 'Plus' }),
    );
    await harness.click(/^Enregistrer/);

    expect(screen.getByRole('button', { name: /^Riz/ })).toHaveTextContent('Pour : Curry {{name}} <b>, Gratin');
  });

  it('tells which recipes are complete when finishing, and what the others miss', async () => {
    const taken = (name: string, recipeIds: string[]): ReturnType<typeof listItem> =>
      listItem(name, { name, recipeIds, ...takenBy(SAM) });
    await harness.renderPage([taken('Riz', ['curry']), taken('Lait', ['gratin']), CREAM], {
      ...RECIPES,
      startedAt: '2026-12-22T09:00:00Z',
    });

    await harness.click('Terminer les courses');
    const dialog = within(await screen.findByRole('dialog', { name: /Terminer les courses/ }));

    expect(dialog.getByText('Tous les ingrédients sont pris', { exact: false })).toBeInTheDocument();
    expect(
      dialog.getByText('Gratin : il manque Crème'.replace(' :', '\u202f:'), { normalizer: (text) => text }),
    ).toBeInTheDocument();
  });

  it('counts what is missing beyond two ingredients', async () => {
    const items = ['Un', 'Deux', 'Trois'].map((name) => listItem(name, { name, recipeIds: ['gratin'] }));
    await harness.renderPage([...items, listItem('lait', { ...takenBy(SAM) })], {
      ...RECIPES,
      startedAt: '2026-12-22T09:00:00Z',
    });

    await harness.click('Terminer les courses');

    expect(await screen.findByText(/il manque 3 ingrédients/)).toBeInTheDocument();
  });

  it('leads to the menu of the week while the list is prepared', async () => {
    await harness.renderPage([MILK]);

    expect(screen.getByRole('link', { name: 'Menu de la semaine' })).toHaveAttribute('href', '/menu');
  });

  it('hides the way to the menu during the shopping', async () => {
    await harness.renderPage([MILK], { startedAt: '2026-12-22T09:00:00Z' });

    expect(screen.getByRole('link', { name: 'Menu de la semaine' }).closest('app-list-links')).toHaveClass('hidden');
  });
});
