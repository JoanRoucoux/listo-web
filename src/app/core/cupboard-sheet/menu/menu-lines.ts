import type { ListRecipeDraft, Meal, Recipe } from '@core/api-client/listoAPI.schemas';
import { type CupboardLine, cupboardLines } from '@core/shopping-list/cupboard';

export type MenuPortion = { recipe: Recipe; meals: number };

const MOST_SERVINGS = 200;

export const menuPortions = (meals: readonly Meal[], recipes: readonly Recipe[]): MenuPortion[] => {
  const counts = new Map<string, number>();
  for (const meal of meals) {
    counts.set(meal.recipeId, (counts.get(meal.recipeId) ?? 0) + meal.meals);
  }
  return [...counts].flatMap(([recipeId, count]) => {
    const recipe = recipes.find(({ id }) => id === recipeId);
    return recipe ? [{ recipe, meals: count }] : [];
  });
};

const servingsOf = ({ recipe: { servings }, meals }: MenuPortion): number => Math.min(MOST_SERVINGS, servings * meals);

export const menuRecipes = (portions: readonly MenuPortion[]): ListRecipeDraft[] =>
  portions.map((portion) => ({ recipeId: portion.recipe.id, servings: servingsOf(portion) }));

export const menuLines = (
  portions: readonly MenuPortion[],
  usualOf: (articleId: string) => number | undefined,
): CupboardLine[] =>
  cupboardLines(
    portions.map((portion) => ({
      recipeId: portion.recipe.id,
      from: portion.recipe.servings,
      to: servingsOf(portion),
      ingredients: portion.recipe.ingredients,
    })),
    usualOf,
  );
