import type { Meal } from '@core/api-client/listoAPI.schemas';

type Known = {
  today: string;
  cooked: (meal: Meal) => boolean;
  listed: ReadonlySet<string>;
};

export const mealsToShop = (meals: readonly Meal[], { today, cooked, listed }: Known): Meal[] =>
  meals.filter((meal) => meal.day >= today && !meal.shopping && !cooked(meal) && !listed.has(meal.recipeId));
