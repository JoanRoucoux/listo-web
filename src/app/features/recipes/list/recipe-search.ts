import type { Recipe } from '@core/api-client/listoAPI.schemas';
import { foldName } from '@core/catalogue/article-search';

export type RecipeFilter = 'all' | 'quick' | 'vegetarian' | 'oven';

export type RecipeQuery = { query: string; filter: RecipeFilter; author?: string };

export const RECIPE_FILTERS: readonly RecipeFilter[] = ['all', 'quick', 'vegetarian', 'oven'];

const QUICK_MINUTES = 20;

const PASSES: Record<RecipeFilter, (recipe: Recipe) => boolean> = {
  all: () => true,
  quick: ({ minutes }) => minutes !== undefined && minutes <= QUICK_MINUTES,
  vegetarian: ({ labels }) => labels.includes('vegetarian'),
  oven: ({ labels }) => labels.includes('oven'),
};

export const matchesRecipe = (recipe: Recipe, { query, filter, author }: RecipeQuery): boolean => {
  const folded = foldName(query);
  return (
    PASSES[filter](recipe) &&
    (!author || recipe.author.id === author) &&
    [recipe, ...recipe.ingredients].some(({ name }) => foldName(name).includes(folded))
  );
};
