import { Location } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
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

import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { RecipeCupboard } from '@core/cupboard-sheet/recipe/recipe-cupboard';
import { recipeLines } from '@core/cupboard-sheet/recipe/recipe-lines';
import { groupByAisle, ofStore } from '@core/recipes/ingredient-groups';
import { agoLabel, ingredientCount, minutesLabel, portionLabel } from '@core/recipes/measure-format';
import { RecipesStore } from '@core/recipes/recipes-store';
import { followSession } from '@core/session/follow-session';
import { SessionStore } from '@core/session/session-store';
import { listedRecipes } from '@core/shopping-list/listed-recipes';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

import { RECIPES_PATHS } from '../contract/recipes-paths';
import { webAddress } from '../recipe-draft';
import { RecipesUnreachable } from '../unreachable/recipes-unreachable';
import { RecipeDetailBar } from './bar/recipe-detail-bar';
import { RecipeMethod } from './method/recipe-method';
import { RecipeDetailStore } from './recipe-detail-store';

const DAY_MS = 86_400_000;

const dayOf = (date: Date): number => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());

const daysSince = (date: string): number => (dayOf(new Date()) - dayOf(new Date(date))) / DAY_MS;

@Component({
  selector: 'app-recipe-detail-page',
  imports: [
    HeadingFocus,
    RecipeCupboard,
    RecipeDetailBar,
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
  providers: [RecipeDetailStore],
  templateUrl: './recipe-detail-page.html',
  host: { class: 'mx-auto block max-w-(--column) pb-[calc(var(--recipe-bar,9rem)+1rem)]' },
})
export class RecipeDetailPage {
  #recipes = inject(RecipesStore);
  #store = inject(RecipeDetailStore);
  #catalogue = inject(CatalogueStore);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);
  #destroyRef = inject(DestroyRef);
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
  protected readonly listed = computed(() =>
    listedRecipes(this.#store.list()).find(({ recipeId }) => recipeId === this.#recipeId),
  );
  protected readonly adding = signal(false);
  readonly #asked = computed(() => Math.min(20, this.listed()?.servings ?? this.recipe()!.servings));
  readonly #base = linkedSignal<{ adding: boolean; asked: number }, number>({
    source: () => ({ adding: this.adding(), asked: this.#asked() }),
    computation: ({ adding, asked }, previous) => (adding && previous ? previous.value : asked),
  });
  protected readonly servings = linkedSignal(() => this.#base());
  protected readonly count = computed(
    () =>
      recipeLines(this.recipe()!, this.servings(), this.#catalogue.articles()).filter(({ ticked }) => ticked).length,
  );
  protected readonly cookPath = RECIPES_PATHS.cook(this.#recipeId);
  protected readonly pending = this.#store.pending;
  protected readonly failure = this.#store.failure;
  protected readonly offline = this.#store.offline;
  protected readonly undo = this.#store.undo;

  protected readonly minutes = computed(() => {
    const minutes = this.recipe()?.minutes;
    return minutes ? minutesLabel(minutes) : undefined;
  });
  protected readonly ingredients = computed(() => ingredientCount(this.recipe()!.ingredients.length));
  protected readonly source = computed(() => webAddress(this.recipe()?.sourceUrl));
  protected readonly own = computed(() => this.recipe()?.author.id === this.member()?.id);
  protected readonly store = computed(() => {
    const name = this.#store.store()?.name;
    return name ? ofStore(name) : undefined;
  });
  protected readonly groups = computed(() => {
    const { ingredients, servings } = this.recipe()!;
    const asked = this.servings();
    return groupByAisle(ingredients, this.#store.store()?.aisles ?? []).map((group) => ({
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

  protected closeSheet(): void {
    this.adding.set(false);
    this.#focusAction();
  }

  protected async withdraw(): Promise<void> {
    await this.#store.withdraw(this.#recipeId);
    this.#focusAction();
  }

  protected async restore(): Promise<void> {
    await this.#store.restore();
    this.#focusAction();
  }

  protected dismiss(): void {
    this.#store.dismiss();
    this.#focusAction();
  }

  #focusAction(): void {
    if (this.#destroyRef.destroyed) {
      return;
    }
    afterNextRender(
      () => {
        const host = this.#element.nativeElement;
        const { activeElement, body } = host.ownerDocument;
        if (activeElement === body) {
          const bar = host.querySelector('app-recipe-detail-bar')!;
          const withdraw = this.failure() ? bar.querySelector<HTMLElement>('[data-withdraw]:enabled') : null;
          (
            withdraw ??
            bar.querySelector<HTMLElement>('[data-add]') ??
            bar.querySelector<HTMLElement>('[data-cook]')!
          ).focus();
        }
      },
      { injector: this.#injector },
    );
  }
}
