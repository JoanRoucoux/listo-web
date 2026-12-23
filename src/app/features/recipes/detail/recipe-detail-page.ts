import { Location } from '@angular/common';
import { Component, computed, inject, linkedSignal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { UiAisleBand } from '@joanroucoux/listo-ui/aisle-band';
import { UiAvatar } from '@joanroucoux/listo-ui/avatar';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiItemRow } from '@joanroucoux/listo-ui/item-row';
import { UiStepper } from '@joanroucoux/listo-ui/stepper';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { agoLabel, ingredientCount, minutesLabel, portionLabel } from '@core/recipes/measure-format';
import { RecipesStore } from '@core/recipes/recipes-store';
import { followSession } from '@core/session/follow-session';
import { SessionStore } from '@core/session/session-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

import { RECIPES_PATHS } from '../contract/recipes-paths';
import { groupByAisle, ofStore } from '../ingredient-groups';
import { webAddress } from '../recipe-draft';
import { RecipesUnreachable } from '../unreachable/recipes-unreachable';
import { RecipeMethod } from './method/recipe-method';

const DAY_MS = 86_400_000;

const dayOf = (date: Date): number => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());

const daysSince = (date: string): number => (dayOf(new Date()) - dayOf(new Date(date))) / DAY_MS;

@Component({
  selector: 'app-recipe-detail-page',
  imports: [
    HeadingFocus,
    RecipeMethod,
    RecipesUnreachable,
    RouterLink,
    TranslocoPipe,
    UiAisleBand,
    UiAvatar,
    UiButton,
    UiCard,
    UiIconButton,
    UiItemRow,
    UiStepper,
    UiTag,
  ],
  templateUrl: './recipe-detail-page.html',
  host: { class: 'mx-auto block max-w-(--column) pb-9' },
})
export class RecipeDetailPage {
  #recipes = inject(RecipesStore);
  #shoppingList = inject(ShoppingListStore);
  #translocoService = inject(TranslocoService);
  #recipeId = inject(ActivatedRoute).snapshot.paramMap.get('recipeId')!;

  protected readonly listPath = RECIPES_PATHS.home;
  protected readonly editPath = RECIPES_PATHS.edit(this.#recipeId);
  protected readonly editState = {
    fromDetail: true,
    fromList: !!(inject(Location).getState() as { fromList?: boolean } | null)?.fromList,
  };
  protected readonly member = inject(SessionStore).member;
  protected readonly loaded = this.#recipes.loaded;
  protected readonly failed = this.#recipes.failed;
  protected readonly recipe = computed(() => this.#recipes.find(this.#recipeId));
  readonly #servings = computed(() => this.recipe()!.servings);
  protected readonly servings = linkedSignal(() => this.#servings());

  protected readonly minutes = computed(() => {
    const minutes = this.recipe()?.minutes;
    return minutes ? minutesLabel(minutes) : undefined;
  });
  protected readonly ingredients = computed(() => ingredientCount(this.recipe()!.ingredients.length));
  protected readonly source = computed(() => webAddress(this.recipe()?.sourceUrl));
  protected readonly own = computed(() => this.recipe()?.author.id === this.member()?.id);
  protected readonly store = computed(() => {
    const name = this.#shoppingList.store()?.name;
    return name ? ofStore(name) : undefined;
  });
  protected readonly groups = computed(() => {
    const { ingredients, servings } = this.recipe()!;
    const asked = this.servings();
    return groupByAisle(ingredients, this.#shoppingList.store()?.aisles ?? []).map((group) => ({
      ...group,
      items: group.items.map((ingredient) => ({
        name: ingredient.name,
        quantity: portionLabel(ingredient, servings, asked),
      })),
    }));
  });
  protected readonly cooked = computed(() => {
    const { cookedCount, lastCookedAt } = this.recipe()!;
    if (!cookedCount || !lastCookedAt) {
      return undefined;
    }
    return this.#translocoService.translate(cookedCount > 1 ? 'recipes.detail.cooked' : 'recipes.detail.cookedOnce', {
      count: cookedCount,
      when: agoLabel(daysSince(lastCookedAt)),
    });
  });

  constructor() {
    followSession();
  }

  protected reload(): void {
    void this.#recipes.load();
  }
}
