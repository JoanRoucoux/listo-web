import type { MealShopping, Recipe, UnplannedRecipe } from '@core/api-client/listoAPI.schemas';

export type Loose = { recipeId: string; name: string; stage: MealShopping };

export const looseRecipes = (unplanned: readonly UnplannedRecipe[], recipes: readonly Recipe[]): Loose[] =>
  unplanned
    .flatMap(({ recipeId, shopping }) => {
      const recipe = recipes.find(({ id }) => id === recipeId);
      return recipe ? [{ recipeId, name: recipe.name, stage: shopping }] : [];
    })
    .sort((one, other) => one.name.localeCompare(other.name, 'fr'));
