import type { Meal, Menu } from '@core/api-client/listoAPI.schemas';

export const meal = (id: string, day: string, slot: Meal['slot'], overrides: Partial<Meal> = {}): Meal => ({
  id,
  recipeId: 'curry',
  name: 'Curry',
  servings: 4,
  day,
  slot,
  meals: 1,
  ...overrides,
});

export const menu = (week: string, ...meals: Meal[]): Menu => ({ week, meals, unplanned: [] });
