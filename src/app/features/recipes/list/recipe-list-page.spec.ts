import { screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ingredient, recipe } from '@core/recipes/recipe-fixtures';

import { SAM, listItem, takenBy } from '@shared/testing/list-fixtures';

import { RECIPES, click, renderScreen } from '../recipes-page-harness';
import { RecipeListPage } from './recipe-list-page';

const CURRY = recipe('curry', 'Curry', {
  minutes: 35,
  labels: ['vegetarian'],
  ingredients: [ingredient('Pois chiches', { aisle: 'grocery' }), ingredient('Ail')],
});
const GRATIN = recipe('gratin', 'Gratin', { minutes: 90, labels: ['oven'], author: SAM });
const OMELETTE = recipe('omelette', 'Omelette', { minutes: 10 });
const ALL = [CURRY, GRATIN, OMELETTE];

const titles = (): string[] =>
  screen.getAllByRole('link', { name: /Curry|Gratin|Omelette/ }).map((link) => link.getAttribute('href')!);

describe('RecipeListPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('should list the recipes with their duration, size and author', async () => {
    await renderScreen(RecipeListPage, { recipes: ALL });

    const curry = await screen.findByRole('link', { name: /Curry/ });
    expect(curry).toHaveAttribute('href', '/recipes/curry');
    expect(curry).toHaveTextContent('35 min · 2 ingrédients');
    expect(within(curry).getByRole('img', { name: 'Ajoutée par vous' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Ajoutée par Sam' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Recettes' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nouvelle recette' })).toHaveAttribute('href', '/recipes/new');
    expect(screen.getByRole('navigation', { name: 'tabs.label' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sur la liste' })).not.toBeInTheDocument();
  });

  it('should put first what is on the list, with what is left to take', async () => {
    await renderScreen(RecipeListPage, {
      recipes: ALL,
      list: [
        listItem('a', { recipeIds: ['omelette'] }),
        listItem('b', { recipeIds: ['omelette', 'gratin'], ...takenBy(SAM) }),
      ],
      listOverrides: {
        recipes: [
          { recipeId: 'omelette', name: 'Omelette', servings: 4 },
          { recipeId: 'gratin', name: 'Gratin', servings: 4 },
        ],
      },
    });

    expect(await screen.findByRole('heading', { name: 'Sur la liste' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Toutes les recettes' })).toBeInTheDocument();
    expect(titles()).toEqual(['/recipes/gratin', '/recipes/omelette', '/recipes/curry']);
    expect(screen.getByRole('link', { name: /Omelette/ })).toHaveTextContent(/1 ingrédient à prendre$/);
    expect(screen.getByRole('link', { name: /Gratin/ })).toHaveTextContent('Tout est pris');
  });

  it('should count one or several ingredients to take, without the button that adds', async () => {
    await renderScreen(RecipeListPage, {
      recipes: ALL,
      list: [listItem('a', { recipeIds: ['omelette'] }), listItem('b', { recipeIds: ['omelette'] })],
      listOverrides: { recipes: [{ recipeId: 'omelette', name: 'Omelette', servings: 4 }] },
    });

    await screen.findByRole('heading', { name: 'Sur la liste' });

    expect(screen.getByRole('link', { name: /Omelette/ })).toHaveTextContent(/2 ingrédients à prendre$/);
    expect(screen.queryByRole('button', { name: 'Ajouter Omelette à la liste' })).not.toBeInTheDocument();
  });

  it('should search on names and ingredients, and filter', async () => {
    await renderScreen(RecipeListPage, { recipes: ALL });
    const search = await screen.findByRole('textbox', { name: 'Chercher une recette' });

    await userEvent.type(search, 'chiches');
    expect(titles()).toEqual(['/recipes/curry']);

    await userEvent.type(search, 'x');
    expect(screen.getByText('Aucune recette ne correspond.')).toBeInTheDocument();

    await userEvent.clear(search);
    await click('Rapides', 'radio');
    expect(titles()).toEqual(['/recipes/omelette']);

    await click('Toutes', 'radio');
    await click('Ajoutées par moi');
    expect(titles()).toEqual(['/recipes/curry', '/recipes/omelette']);
  });

  it('should not offer to filter on one’s own recipes when they are all one’s own', async () => {
    await renderScreen(RecipeListPage, { recipes: [CURRY] });

    await screen.findByRole('link', { name: /Curry/ });

    expect(screen.queryByRole('button', { name: 'Ajoutées par moi' })).not.toBeInTheDocument();
  });

  it('should show a recipe without duration while no store is known', async () => {
    await renderScreen(RecipeListPage, {
      recipes: [recipe('curry', 'Curry')],
      before: (api) => api.on('GET /api/stores', 'offline'),
    });

    expect(await screen.findByRole('link', { name: /Curry/ })).toHaveTextContent(/1 ingrédient$/);
  });

  it('should invite a household without recipe to write one', async () => {
    await renderScreen(RecipeListPage);

    expect(await screen.findByText('Aucune recette pour l’instant.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nouvelle recette' })).toHaveAttribute('href', '/recipes/new');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('should say that Listo does not answer, and read again on demand', async () => {
    const { api } = await renderScreen(RecipeListPage, { before: (next) => next.on(RECIPES, 'offline') });

    await screen.findByText('Listo ne répond pas. Réessayez dans un instant.');
    api.on(RECIPES, { body: ALL });
    await click('Réessayer');

    expect(await screen.findByRole('link', { name: /Curry/ })).toBeInTheDocument();
  });
});
