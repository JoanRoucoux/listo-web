import type { Meal } from '@core/api-client/listoAPI.schemas';

const turn = ({ day, slot }: Meal): string => `${day} ${slot === 'noon' ? 0 : 1}`;

export const plannedRecipes = (meals: readonly Meal[]): Meal[] => {
  const inOrder = [...meals].sort((one, other) => turn(one).localeCompare(turn(other)));
  return inOrder.filter((meal, index) => inOrder.findIndex(({ recipeId }) => recipeId === meal.recipeId) === index);
};
