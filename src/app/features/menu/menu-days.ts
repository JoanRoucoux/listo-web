import type { Aisle, Meal, Recipe } from '@core/api-client/listoAPI.schemas';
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
  next: boolean;
  missed: boolean;
  count: number;
  most: number;
  refusal: StretchRefusal | undefined;
  strip: Strip;
};

export type DayView = {
  day: string;
  label: string;
  short: string;
  number: number;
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
  const { week, today, recipes, recipesLoaded, aisles, cooked, wanted } = context;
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
      label: `${name} ${dayLabel(day)}`,
      short: `${name.charAt(0).toUpperCase()}${name.slice(1, 3)}`,
      number: Number(day.slice(8)),
      today: day === today,
      slots: views,
    };
  });
};
