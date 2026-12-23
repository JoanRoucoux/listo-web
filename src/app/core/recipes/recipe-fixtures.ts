import type { Ingredient, Recipe } from '@core/api-client/listoAPI.schemas';

import { ALEX } from '@shared/testing/list-fixtures';

export const ingredient = (name: string, overrides: Partial<Ingredient> = {}): Ingredient => ({
  articleId: `a-${name}`,
  name,
  aisle: 'fresh',
  unit: 'piece',
  measure: 'piece',
  amount: 1,
  ...overrides,
});

export const recipe = (id: string, name: string, overrides: Partial<Recipe> = {}): Recipe => ({
  id,
  name,
  servings: 4,
  labels: [],
  author: ALEX,
  createdAt: '2026-12-01T10:00:00Z',
  ingredients: [ingredient('Beurre')],
  steps: [],
  cookedCount: 0,
  ...overrides,
});
