import { ingredient, recipe } from '@core/recipes/recipe-fixtures';

import { ALEX, SAM } from '@shared/testing/list-fixtures';

import { type RecipeFilter, matchesRecipe } from './recipe-search';

const CURRY = recipe('r1', 'Curry de pois chiches', {
  minutes: 35,
  labels: ['vegetarian'],
  ingredients: [ingredient('Crème fraîche')],
});
const PASTA = recipe('r2', 'Pâtes', { minutes: 20, labels: ['oven'], author: SAM });

describe('matchesRecipe', () => {
  it.each<[string, RecipeFilter, boolean, boolean, boolean]>([
    ['', 'all', false, true, true],
    ['POIS', 'all', false, true, false],
    ['creme', 'all', false, true, false],
    ['pate', 'all', false, false, true],
    ['', 'quick', false, false, true],
    ['', 'vegetarian', false, true, false],
    ['', 'oven', false, false, true],
    ['', 'all', true, true, false],
  ])('should keep, for %j, %s and mine %s', (query, filter, mine, curry, pasta) => {
    const asked = { query, filter, author: mine ? ALEX.id : undefined };

    expect([matchesRecipe(CURRY, asked), matchesRecipe(PASTA, asked)]).toEqual([curry, pasta]);
  });

  it('should not count a recipe without duration as quick', () => {
    expect(matchesRecipe(recipe('r3', 'Soupe'), { query: '', filter: 'quick' })).toBe(false);
  });
});
