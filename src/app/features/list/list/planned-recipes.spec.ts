import type { Meal } from '@core/api-client/listoAPI.schemas';

import { plannedRecipes } from './planned-recipes';

const meal = (recipeId: string, day: string, slot: Meal['slot'] = 'evening'): Meal => ({
  id: `${recipeId}-${day}-${slot}`,
  recipeId,
  name: recipeId,
  servings: 4,
  day,
  slot,
  meals: 1,
});

describe('plannedRecipes', () => {
  it('should keep the first meal of each recipe, in the order they are eaten', () => {
    const meals = [
      meal('dahl', '2026-12-25'),
      meal('pesto', '2026-12-23'),
      meal('dahl', '2026-12-24'),
      meal('soup', '2026-12-23', 'noon'),
    ];

    expect(plannedRecipes(meals).map(({ recipeId, day }) => `${recipeId} ${day}`)).toEqual([
      'soup 2026-12-23',
      'pesto 2026-12-23',
      'dahl 2026-12-24',
    ]);
  });
});
