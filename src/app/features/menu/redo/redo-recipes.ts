import type { Meal, Recipe } from '@core/api-client/listoAPI.schemas';
import { daysBetween, localDay } from '@core/menu/week';
import { agoLabel } from '@core/recipes/measure-format';

export type Redo = { recipeId: string; name: string; ago: string };

const WEEKS_AWAY_DAYS = 28;
const MOST_PROPOSED = 3;

export const redoRecipes = (recipes: readonly Recipe[], meals: readonly Meal[], today: string): Redo[] =>
  recipes
    .flatMap(({ id, name, cookedCount, lastCookedAt }) => {
      if (!cookedCount || !lastCookedAt || meals.some((meal) => meal.recipeId === id)) {
        return [];
      }
      const days = daysBetween(localDay(new Date(lastCookedAt)), today);
      return days >= WEEKS_AWAY_DAYS ? [{ recipeId: id, name, days }] : [];
    })
    .sort((one, other) => other.days - one.days)
    .slice(0, MOST_PROPOSED)
    .map(({ recipeId, name, days }) => ({ recipeId, name, ago: agoLabel(days) }));
