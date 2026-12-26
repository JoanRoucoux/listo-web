import type { WeekStripDay } from '@joanroucoux/listo-ui/week-strip';

import type { Aisle, Meal, MealShopping, Recipe } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';
import {
  MOST_MEALS,
  type Slot,
  type StretchRefusal,
  addDays,
  dayLabel,
  slotIndex,
  stretchRefusal,
  weekSlots,
  weekdayName,
} from '@core/menu/week';
import { groupByAisle } from '@core/recipes/ingredient-groups';
import { servingCount } from '@core/recipes/measure-format';

import type { Evening } from './evening/menu-evening-dialog';

export type Strip = { aisle: Aisle; tone: ReturnType<typeof aisleTone>; size: number }[];

export type SlotView = {
  key: string;
  day: string;
  slot: Meal['slot'];
  when: string;
  meal: Meal | undefined;
  offset: number;
  name: string;
  portions: string;
  servings: number;
  removed: boolean;
  cooked: boolean;
  stage: MealShopping | undefined;
  next: boolean;
  missed: boolean;
  count: number;
  most: number;
  refusal: StretchRefusal | undefined;
  strip: Strip;
};

export type DayView = {
  day: string;
  title: string;
  today: boolean;
  slots: SlotView[];
};

export type MenuContext = {
  week: string;
  today: string;
  afternoon: boolean;
  meals: readonly Meal[];
  recipes: readonly Recipe[];
  recipesLoaded: boolean;
  aisles: readonly Aisle[];
  listed: ReadonlySet<string>;
  cooked: (meal: Meal) => boolean;
  wanted: (meal: Meal) => number;
};

export const MOST_SERVINGS_OF_A_MEAL = 60;

export const stripOf = (ingredients: Recipe['ingredients'], aisles: readonly Aisle[]): Strip =>
  groupByAisle(ingredients, aisles).map(({ aisle, tone, items }) => ({ aisle, tone, size: items.length }));

const longestOf = (
  slots: readonly Slot[],
  week: string,
  meal: Meal | undefined,
): Pick<SlotView, 'most' | 'refusal'> => {
  let most = 1;
  let refusal: StretchRefusal | undefined;
  while (meal && !refusal && most < MOST_MEALS) {
    refusal = stretchRefusal(slots, week, meal, most + 1);
    most += refusal ? 0 : 1;
  }
  return { most, refusal };
};

const slotView = (context: MenuContext, slots: readonly Slot[], day: string, slot: Meal['slot']): SlotView => {
  const { week, today, recipes, recipesLoaded, aisles, listed, cooked, wanted } = context;
  const index = slotIndex(week, { day, slot });
  const found = slots[index];
  const meal = found?.meal;
  const recipe = recipes.find(({ id }) => id === meal?.recipeId);
  const empty = {
    key: `${day} ${slot}`,
    day,
    slot,
    when: `${weekdayName(day)} ${slot === 'noon' ? 'midi' : 'soir'}`,
  };
  return meal
    ? {
        ...empty,
        ...mealView(meal, recipe, recipesLoaded && !recipe, cooked(meal), aisles),
        stage: cooked(meal) ? undefined : listed.has(meal.recipeId) ? 'listed' : meal.shopping,
        ...longestOf(slots, week, meal),
        offset: found.offset,
        missed: !found.offset && day <= today && !cooked(meal) && !(recipesLoaded && !recipe),
        count: wanted(meal),
      }
    : { ...empty, ...NO_MEAL };
};

const mealView = (
  meal: Meal,
  recipe: Recipe | undefined,
  removed: boolean,
  cooked: boolean,
  aisles: readonly Aisle[],
): Pick<SlotView, 'meal' | 'name' | 'portions' | 'servings' | 'removed' | 'cooked' | 'next' | 'strip'> => {
  const servings = recipe?.servings ?? meal.servings;
  return {
    meal,
    name: recipe?.name ?? meal.name,
    portions: servingCount(servings),
    servings: Math.min(MOST_SERVINGS_OF_A_MEAL, servings * meal.meals),
    removed,
    cooked,
    next: false,
    strip: stripOf(recipe?.ingredients ?? [], aisles),
  };
};

const NO_MEAL = {
  meal: undefined,
  offset: 0,
  name: '',
  portions: '',
  servings: 0,
  removed: false,
  cooked: false,
  stage: undefined,
  next: false,
  missed: false,
  count: 0,
  most: 1,
  refusal: undefined,
  strip: [],
};

export const menuDays = (context: MenuContext): DayView[] => {
  const { week, today, afternoon, meals } = context;
  const slots = weekSlots(week, meals);

  return Array.from({ length: 7 }, (_, index) => {
    const day = addDays(week, index);
    const views = [slotView(context, slots, day, 'noon'), slotView(context, slots, day, 'evening')];
    if (day === today) {
      const waiting = views.filter((view) => view.meal && !view.offset && !view.cooked && !view.removed);
      const next = (afternoon && waiting.find((view) => view.slot === 'evening')) || waiting[0];
      if (next) {
        next.next = true;
      }
    }
    const name = weekdayName(day);
    return {
      day,
      title: `${name.charAt(0).toUpperCase()}${name.slice(1)} ${Number(day.slice(8))}`,
      today: day === today,
      slots: views,
    };
  });
};

export const stripDays = (
  days: readonly DayView[],
  today: string,
  label: (day: string, meals: number) => string,
): WeekStripDay[] =>
  days.map(({ day, today: now, slots }) => {
    const meals = slots.filter(({ meal }) => meal).length;
    const name = weekdayName(day);
    return {
      id: day,
      letter: name.charAt(0).toUpperCase(),
      date: Number(day.slice(8)),
      label: label(`${name} ${dayLabel(day)}`, meals),
      meals,
      today: now,
      past: day < today,
    };
  });

export const takenSlots = (week: string, meals: readonly Meal[], busy: (key: string) => boolean): boolean[] =>
  weekSlots(week, meals).map(
    (taken, index) => !!taken || busy(`${addDays(week, Math.floor(index / 2))} ${index % 2 ? 'evening' : 'noon'}`),
  );

export const freeEvenings = (days: readonly DayView[], taken: readonly boolean[], today: string): Evening[] =>
  days
    .map(({ day, title }, index) => ({ day, title, free: !taken[index * 2 + 1] }))
    .filter(({ day, free }) => free && day >= today)
    .map(({ day, title }) => ({ day, title }));
