import type { Meal, MealShopping, Recipe, UnplannedRecipe } from '@core/api-client/listoAPI.schemas';

export type Loose = { recipeId: string; name: string; stage: MealShopping };

type Known = {
  recipes: readonly Recipe[];
  listed: ReadonlySet<string>;
  planned: ReadonlySet<string>;
};

export const plannedRecipes = (
  meals: readonly Meal[],
  today: string,
  cooked: (meal: Meal) => boolean,
): ReadonlySet<string> =>
  new Set(meals.filter((meal) => meal.day >= today && !cooked(meal)).map(({ recipeId }) => recipeId));

export const looseRecipes = (unplanned: readonly UnplannedRecipe[], { recipes, listed, planned }: Known): Loose[] => {
  const stages = new Map<string, MealShopping>([
    ...unplanned.map(({ recipeId, shopping }) => [recipeId, shopping] as const),
    ...[...listed].map((recipeId) => [recipeId, 'listed'] as const),
  ]);
  return [...stages]
    .flatMap(([recipeId, stage]) => {
      const recipe = recipes.find(({ id }) => id === recipeId);
      return recipe && !planned.has(recipeId) ? [{ recipeId, name: recipe.name, stage }] : [];
    })
    .sort((one, other) => one.name.localeCompare(other.name, 'fr'));
};
