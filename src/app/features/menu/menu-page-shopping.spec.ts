import { screen, waitFor, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { meal, menu } from '@core/menu/menu-fixtures';
import { recipe } from '@core/recipes/recipe-fixtures';

import { listItem, shoppingList } from '@shared/testing/list-fixtures';

import { CURRY, PLAN, SOUP, WEEK, bodyOf, click, openMenu, read, slot } from './menu-page-harness';

const LUNCH = meal('m1', '2026-12-23', 'noon');
const DINNER = meal('m2', '2026-12-23', 'evening', { recipeId: 'soup', name: 'Soupe' });

describe('MenuPage and the shopping', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 23, 10, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('tells the stage of each meal, and counts a recipe of the list on screen at once', async () => {
    await openMenu({
      meals: [
        { ...LUNCH, shopping: 'bought' },
        meal('m3', '2026-12-24', 'evening', { recipeId: 'soup', name: 'Soupe', shopping: 'listed' }),
      ],
    });

    await waitFor(() =>
      expect(screen.getByRole('group', { name: 'mercredi midi' })).toHaveTextContent('Courses faites'),
    );
    expect((await slot('jeudi soir')).getByText('Sur la liste')).toBeInTheDocument();
    expect(await screen.findByText('Tout est sur la liste')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir la liste' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('button', { name: /^Mettre/ })).not.toBeInTheDocument();
  });

  it('says nothing about the list once every meal is bought', async () => {
    await openMenu({ meals: [{ ...LUNCH, shopping: 'bought' }] });

    expect(await screen.findByRole('button', { name: 'Reprendre une semaine' })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('group', { name: 'mercredi midi' })).toHaveTextContent('Courses faites'),
    );
    expect(screen.queryByText('Tout est sur la liste')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Mettre/ })).not.toBeInTheDocument();
  });

  it('lists the recipes without a day, and gives one an evening', async () => {
    const old = recipe('quiche', 'Quiche');
    const { api } = await openMenu({
      recipes: [CURRY, SOUP, old],
      meals: [DINNER],
      weeks: {},
      before: (fake) =>
        fake.on(read(WEEK), {
          body: {
            week: WEEK,
            meals: [DINNER],
            unplanned: [
              { recipeId: 'quiche', name: 'Quiche', servings: 4, shopping: 'bought' },
              { recipeId: 'gone', name: 'Partie', servings: 4, shopping: 'bought' },
              { recipeId: 'soup', name: 'Soupe', servings: 4, shopping: 'listed' },
            ],
          },
        }),
    });
    api.on(PLAN, { body: menu(WEEK, DINNER, meal('m9', '2026-12-24', 'evening', { recipeId: 'quiche' })) });

    expect(await screen.findByRole('heading', { name: 'Sans jour' })).toBeInTheDocument();
    expect(screen.getByText('Courses faites. Donnez-leur un soir, ou laissez-les là.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Soupe$/ })).not.toBeInTheDocument();
    await click('Quiche');
    const sheet = within(await screen.findByRole('dialog', { name: 'Quiche' }));
    expect(sheet.getByRole('heading', { name: /^Vous la cuisinez quel soir/ })).toBeInTheDocument();
    expect(sheet.queryByRole('button', { name: 'Mercredi 23' })).not.toBeInTheDocument();
    await userEvent.click(sheet.getByRole('button', { name: 'Jeudi 24' }));

    await waitFor(() =>
      expect(bodyOf(api, PLAN)).toMatchObject({ recipeId: 'quiche', day: '2026-12-24', slot: 'evening' }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Sans jour' })).not.toBeInTheDocument());
  });

  it('gives the focus back when an evening is not chosen', async () => {
    await openMenu({
      before: (fake) =>
        fake.on(read(WEEK), {
          body: {
            week: WEEK,
            meals: [],
            unplanned: [
              { recipeId: 'curry', name: 'Curry', servings: 4, shopping: 'listed' },
              { recipeId: 'soup', name: 'Soupe', servings: 4, shopping: 'bought' },
            ],
          },
        }),
    });

    expect(await screen.findByText('Donnez-leur un soir, ou laissez-les là.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Curry.*Sur la liste$/ })).toBeInTheDocument();
    await click(/^Soupe.*Courses faites$/);
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fermer' }));

    await waitFor(() => expect(screen.getByRole('button', { name: /^Soupe.*Courses faites$/ })).toHaveFocus());
  });

  it('counts a recipe of the list on screen as listed, planned or without a day', async () => {
    const held = listItem('Riz', { recipeIds: ['curry', 'soup'] });
    const recipes = ['curry', 'soup'].map((recipeId) => ({ recipeId, name: recipeId, servings: 4 }));
    await openMenu({
      meals: [
        { ...LUNCH, meals: 1 },
        meal('m0', '2026-12-21', 'evening', { recipeId: 'gone', name: 'Ancienne tarte' }),
      ],
      before: (fake) => fake.on('GET /api/list?storeId=s1', { body: shoppingList([held], { recipes }) }),
    });

    await waitFor(() => expect(screen.getByRole('group', { name: 'mercredi midi' })).toHaveTextContent('Sur la liste'));
    expect(screen.getByRole('group', { name: 'mercredi midi' })).not.toHaveTextContent('Courses faites');
    const gone = within(screen.getByRole('group', { name: 'lundi soir' }));
    expect(gone.getByText('Ancienne tarte')).toBeInTheDocument();
    expect(gone.queryByRole('link')).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /^Soupe$/ })).toBeInTheDocument();
    expect(screen.getByText('Déjà sur la liste. Donnez-leur un soir, ou laissez-les là.')).toBeInTheDocument();
  });

  it('tells a day with two meals on the strip', async () => {
    await openMenu({ meals: [LUNCH, DINNER] });

    expect(await screen.findByRole('button', { name: 'mercredi 23 décembre, 2 repas prévus' })).toBeInTheDocument();
  });
});
