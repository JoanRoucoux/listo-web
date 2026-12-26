import { Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiEmpty } from '@joanroucoux/listo-ui/empty';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiIcon } from '@joanroucoux/listo-ui/icon';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Aisle, Meal, Recipe } from '@core/api-client/listoAPI.schemas';
import { Today } from '@core/menu/today';
import { weekdayName } from '@core/menu/week';
import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';
import { groupByAisle } from '@core/recipes/ingredient-groups';
import { ingredientCount, minutesLabel } from '@core/recipes/measure-format';
import { matchesRecipe } from '@core/recipes/recipe-search';
import { RecipesStore } from '@core/recipes/recipes-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import { RECIPES_PATHS } from '@features/recipes/contract/recipes-paths';

import { ListUnreachable } from '../../unreachable/list-unreachable';
import { plannedRecipes } from '../planned-recipes';

@Component({
  selector: 'app-list-recipe-sheet',
  imports: [
    ListUnreachable,
    RouterLink,
    TranslocoPipe,
    UiButton,
    UiCard,
    UiEmpty,
    UiField,
    UiIcon,
    UiInput,
    UiSheet,
    UiSheetActions,
    UiTag,
    UpdateHoldDirective,
  ],
  templateUrl: './list-recipe-sheet.html',
  host: { class: 'contents' },
})
export class ListRecipeSheet {
  #recipes = inject(RecipesStore);
  #shoppingList = inject(ShoppingListStore);
  #translocoService = inject(TranslocoService);
  #today = inject(Today).day;

  readonly meals = input.required<readonly Meal[]>();
  readonly aisles = input.required<readonly Aisle[]>();
  readonly storeName = input.required<string>();

  readonly picked = output<string>();
  readonly shopped = output<void>();
  readonly closed = output<void>();

  protected readonly createPath = RECIPES_PATHS.create;
  protected readonly loaded = this.#recipes.loaded;
  protected readonly failed = this.#recipes.failed;
  protected readonly any = computed(() => this.#recipes.recipes().length > 0);
  protected readonly query = signal('');
  protected readonly planned = computed(() => plannedRecipes(this.meals()));
  protected readonly offered = computed(() => !this.query() && this.planned().length > 0);

  protected readonly sentence = computed(() => {
    const meals = this.planned().map(({ name, day, slot }) =>
      this.#translocoService.translate('list.chooser.meal', { name, when: this.#when(day, slot) }),
    );
    return `${meals.join(', ')}.`;
  });

  protected readonly choices = computed(() => {
    const onList = new Set(this.#shoppingList.list()?.recipes?.map(({ recipeId }) => recipeId));
    const offered = new Set(this.offered() ? this.planned().map(({ recipeId }) => recipeId) : []);
    return this.#recipes
      .recipes()
      .filter((recipe) => !offered.has(recipe.id) && matchesRecipe(recipe, { query: this.query(), filter: 'all' }))
      .map((recipe) => ({
        id: recipe.id,
        name: recipe.name,
        meta: this.#meta(recipe),
        strip: groupByAisle(recipe.ingredients, this.aisles()),
        listed: onList.has(recipe.id),
      }));
  });

  protected search(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected reload(): void {
    void this.#recipes.load();
  }

  #meta({ minutes, ingredients }: Recipe): string {
    const count = ingredientCount(ingredients.length);
    return minutes ? `${minutesLabel(minutes)} · ${count}` : count;
  }

  #when(day: string, slot: Meal['slot']): string {
    if (day !== this.#today()) {
      return weekdayName(day);
    }
    return this.#translocoService.translate(slot === 'noon' ? 'list.chooser.noon' : 'list.chooser.tonight');
  }
}
