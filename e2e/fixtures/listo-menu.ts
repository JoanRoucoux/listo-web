import { type Route } from '@playwright/test';

import { type ShoppingList } from './listo-list';
import { type Recipe } from './listo-recipes';

export type Meal = {
  id: string;
  recipeId: string;
  name: string;
  servings: number;
  day: string;
  slot: 'noon' | 'evening';
  meals: number;
  cookedAt?: string;
  shopping?: Shopping;
};

type Shopping = 'listed' | 'bought';

export type MenuState = {
  meals: Meal[];
  recipes: Recipe[];
  sequence: number;
  list: ShoppingList;
  extra?: { list: ShoppingList }[];
  bought: Set<string>;
};

const TODAY = '2026-12-23';

type Body = ReturnType<ReturnType<Route['request']>['postDataJSON']>;

const shifted = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const mondayOf = (day: string): string => shifted(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

const mealsOf = (state: MenuState, week: string): Meal[] =>
  state.meals
    .filter(({ day }) => mondayOf(day) === week)
    .sort((one, other) => `${one.day}${other.slot}`.localeCompare(`${other.day}${one.slot}`));

const shoppingOf = (state: MenuState, recipeId: string): Shopping | undefined => {
  const lists = [state.list, ...(state.extra ?? []).map(({ list }) => list)];
  if (lists.some(({ items }) => items.some(({ recipeIds }) => recipeIds?.includes(recipeId)))) {
    return 'listed';
  }
  return state.bought.has(recipeId) ? 'bought' : undefined;
};

const unplannedOf = (state: MenuState, week: string): object[] => {
  if (week !== mondayOf(TODAY)) {
    return [];
  }
  return state.recipes
    .filter(({ id }) => !state.meals.some((meal) => meal.recipeId === id && !meal.cookedAt && meal.day >= TODAY))
    .flatMap(({ id, name, servings }) => {
      const shopping = shoppingOf(state, id);
      return shopping ? [{ recipeId: id, name, servings, shopping }] : [];
    })
    .sort((one, other) => one.name.localeCompare(other.name, 'fr'));
};

const menuOf = (state: MenuState, route: Route, week: string): Promise<void> => {
  const meals = mealsOf(state, week).map((meal) => ({
    ...meal,
    shopping: meal.cookedAt ? undefined : shoppingOf(state, meal.recipeId),
  }));
  return route.fulfill({ json: { week, meals, unplanned: unplannedOf(state, week) } });
};

export const planned = (
  state: MenuState,
  id: string,
  recipeId: string,
  day: string,
  slot: Meal['slot'],
  overrides: Partial<Meal> = {},
): Meal => {
  const { name, servings } = state.recipes.find((recipe) => recipe.id === recipeId)!;
  return { id, recipeId, name, servings, day, slot, meals: 1, ...overrides };
};

const pastWeeks = (state: MenuState, route: Route): Promise<void> => {
  const current = mondayOf(TODAY);
  const weeks = [...new Set(state.meals.map(({ day }) => mondayOf(day)))]
    .filter((week) => week < current)
    .sort()
    .reverse();
  return route.fulfill({
    json: weeks.map((week) => ({ week, recipes: [...new Set(mealsOf(state, week).map(({ name }) => name))] })),
  });
};

const copyWeek = (state: MenuState, route: Route, { from, to }: { from: string; to: string }): Promise<void> => {
  let evening = 0;
  for (const { recipeId } of mealsOf(state, from)) {
    if (mealsOf(state, to).some((meal) => meal.recipeId === recipeId)) {
      continue;
    }
    const unfree = (day: string): boolean =>
      day < TODAY || mealsOf(state, to).some((meal) => meal.day === day && meal.slot === 'evening');
    while (evening < 7 && unfree(shifted(to, evening))) {
      evening += 1;
    }
    if (evening < 7) {
      state.meals.push(planned(state, `m${(state.sequence += 1)}`, recipeId, shifted(to, evening), 'evening'));
    }
  }
  return menuOf(state, route, to);
};

export const answerMenu = (state: MenuState, route: Route, key: string, body: Body): Promise<void> | undefined => {
  if (key === 'GET /menu') {
    return menuOf(state, route, new URL(route.request().url()).searchParams.get('week')!);
  }
  if (key === 'GET /menu/weeks') {
    return pastWeeks(state, route);
  }
  if (key === 'POST /menu/copies') {
    return copyWeek(state, route, body);
  }
  if (key === 'POST /menu/meals') {
    const { recipeId, day, slot, meals } = body;
    state.meals.push(planned(state, `m${(state.sequence += 1)}`, recipeId, day, slot, { meals }));
    return menuOf(state, route, mondayOf(day));
  }
  const [, method, id] = /^(PATCH|DELETE) \/menu\/meals\/([^/]+)$/.exec(key) ?? [];
  const meal = state.meals.find((other) => other.id === id);
  if (!meal) {
    return undefined;
  }
  if (method === 'DELETE') {
    state.meals = state.meals.filter((other) => other !== meal);
    return route.fulfill({ status: 204 });
  }
  meal.meals = body.meals;
  return menuOf(state, route, mondayOf(meal.day));
};
