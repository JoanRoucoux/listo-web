import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiChip } from '@joanroucoux/listo-ui/chip';
import { UiEmpty } from '@joanroucoux/listo-ui/empty';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { type SegmentedValue, UiSegmented } from '@joanroucoux/listo-ui/segmented';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Recipe } from '@core/api-client/listoAPI.schemas';
import { RecipesStore } from '@core/recipes/recipes-store';
import { followSession } from '@core/session/follow-session';
import { SessionStore } from '@core/session/session-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';
import { TabBar } from '@core/tab-bar/tab-bar';

import { RECIPES_PATHS } from '../contract/recipes-paths';
import { RecipesUnreachable } from '../unreachable/recipes-unreachable';
import { RecipeCard } from './card/recipe-card';
import { RECIPE_FILTERS, type RecipeFilter, matchesRecipe } from './recipe-search';

type Entry = { recipe: Recipe; left?: number };

@Component({
  selector: 'app-recipe-list-page',
  imports: [
    RecipeCard,
    RecipesUnreachable,
    RouterLink,
    TabBar,
    TranslocoPipe,
    UiButton,
    UiChip,
    UiEmpty,
    UiField,
    UiInput,
    UiSegmented,
  ],
  templateUrl: './recipe-list-page.html',
  host: { class: 'mx-auto block max-w-(--column) pb-(--tabbar-clearance)' },
})
export class RecipeListPage {
  #recipes = inject(RecipesStore);
  #shoppingList = inject(ShoppingListStore);
  #translocoService = inject(TranslocoService);

  protected readonly createPath = RECIPES_PATHS.create;
  protected readonly member = inject(SessionStore).member;
  protected readonly loaded = this.#recipes.loaded;
  protected readonly failed = this.#recipes.failed;
  protected readonly recipes = this.#recipes.recipes;
  protected readonly aisles = computed(() => this.#shoppingList.store()?.aisles ?? []);

  protected readonly query = signal('');
  protected readonly filter = signal<RecipeFilter>('all');
  protected readonly mine = signal(false);

  protected readonly filters = computed(() =>
    RECIPE_FILTERS.map((value) => ({ value, label: this.#translocoService.translate(`recipes.filters.${value}`) })),
  );
  protected readonly shared = computed(() => this.recipes().some(({ author }) => author.id !== this.member()?.id));

  readonly #entries = computed<Entry[]>(() => {
    const list = this.#shoppingList.list();
    const onList = new Set((list?.recipes ?? []).map(({ recipeId }) => recipeId));
    const asked = {
      query: this.query(),
      filter: this.filter(),
      author: this.mine() && this.shared() ? this.member()?.id : undefined,
    };
    return this.recipes()
      .filter((recipe) => matchesRecipe(recipe, asked))
      .map((recipe) => ({
        recipe,
        left: onList.has(recipe.id)
          ? list!.items.filter(({ recipeIds, takenAt }) => !takenAt && recipeIds?.includes(recipe.id)).length
          : undefined,
      }));
  });

  protected readonly sections = computed(() => {
    const onList = this.#entries().filter(({ left }) => left !== undefined);
    const others = this.#entries().filter(({ left }) => left === undefined);
    return [
      { title: 'recipes.onList', entries: onList },
      { title: onList.length ? 'recipes.everything' : undefined, entries: others },
    ].filter(({ entries }) => entries.length);
  });

  constructor() {
    followSession();
  }

  protected search(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected pick(value: SegmentedValue | undefined): void {
    this.filter.set(value as RecipeFilter);
  }

  protected reload(): void {
    void this.#recipes.load();
  }
}
