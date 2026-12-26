import { Injectable, inject, signal } from '@angular/core';

import type { Meal } from '@core/api-client/listoAPI.schemas';
import { type MealPlanning, MenuStore, slotKey } from '@core/menu/menu-store';
import { mondayOf } from '@core/menu/week';
import { RecipesStore } from '@core/recipes/recipes-store';

import type { SlotView } from './menu-days';

export type PlanningProblem = { reason: 'recipe' | 'kept' | 'lost'; name?: string };

export type Planned = { added?: string; gone?: boolean };

@Injectable()
export class MenuPlanningStore {
  #menus = inject(MenuStore);
  #recipes = inject(RecipesStore);

  readonly #problem = signal<(PlanningProblem & { key: string; mealId: string | undefined }) | undefined>(undefined);

  problem(key: string): PlanningProblem | undefined {
    const problem = this.#problem();
    return problem?.key === key && problem.mealId === this.#mealAt(key)?.id ? problem : undefined;
  }

  dismiss(): void {
    this.#problem.set(undefined);
  }

  plannedAs({ meal }: SlotView): Meal | undefined {
    return meal && this.#menus.meals(mondayOf(meal.day))?.find(({ id }) => id === meal.id);
  }

  async plan(view: SlotView, recipeId: string): Promise<Planned> {
    const former = this.plannedAs(view);
    const recipe = this.#recipes.find(recipeId);
    this.dismiss();
    if (former?.recipeId === recipeId) {
      return {};
    }
    if (!recipe) {
      this.#say(slotKey(view), { reason: 'recipe' });
      return { gone: true };
    }
    const place = former
      ? { day: former.day, slot: former.slot, meals: this.#menus.wanted(former) }
      : { day: view.day, slot: view.slot, meals: 1 };
    if (former && !(await this.#menus.remove(former))) {
      return {};
    }
    const added =
      (await this.#menus.plan({ ...place, recipeId })) ||
      (!!former && (await this.#putBack({ ...place, recipeId: former.recipeId }, recipeId, view.name)));
    return added ? { added: recipe.name } : {};
  }

  async #putBack(former: MealPlanning, chosen: string, name: string): Promise<boolean> {
    const reason = this.#menus.failure()?.reason;
    const restored = await this.#menus.plan(former);
    const key = slotKey(former);
    const there = this.#mealAt(key);
    if (there?.recipeId === chosen) {
      this.#menus.dismiss();
      return true;
    }
    if (restored) {
      this.#say(key, { reason: reason === 'recipe' ? 'recipe' : 'kept', name });
    } else if (!there) {
      this.#menus.dismiss();
      this.#say(key, { reason: 'lost', name });
    }
    return false;
  }

  #say(key: string, problem: PlanningProblem): void {
    this.#problem.set({ ...problem, key, mealId: this.#mealAt(key)?.id });
  }

  #mealAt(key: string): Meal | undefined {
    const week = mondayOf(key.split(' ')[0]!);
    return this.#menus.meals(week)?.find((meal) => slotKey(meal) === key);
  }
}
