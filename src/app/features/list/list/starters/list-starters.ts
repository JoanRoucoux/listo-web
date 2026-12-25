import { Component, computed, inject, linkedSignal, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Article } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';
import { byUses } from '@core/catalogue/article-search';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { UsualArticles } from '@core/catalogue/usual-articles';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import { MENU_PATHS } from '@features/menu/contract/menu-paths';
import { RECIPES_PATHS } from '@features/recipes/contract/recipes-paths';

import { PickPill } from '@shared/pick-pill/pick-pill';

import { ListUnreachable } from '../../unreachable/list-unreachable';

const SHOWN = 10;
const ENOUGH_USUAL = 5;

type Proposal = { article: Article; often: boolean; tone: string };

@Component({
  selector: 'app-list-starters',
  imports: [ListUnreachable, PickPill, RouterLink, TranslocoPipe, UiCard, UiListRow],
  providers: [UsualArticles],
  templateUrl: './list-starters.html',
  host: { class: 'block' },
})
export class ListStarters {
  #catalogue = inject(CatalogueStore);
  #shoppingList = inject(ShoppingListStore);
  #usual = inject(UsualArticles);

  readonly added = output<void>();

  protected readonly recipesPath = RECIPES_PATHS.home;
  protected readonly menuPath = MENU_PATHS.home;
  protected readonly failed = this.#catalogue.failed;

  readonly #proposed = computed(() => {
    if (!this.#usual.settled()) {
      return [];
    }
    const usual = this.#usual.articles();
    const others = this.#catalogue
      .articles()
      .filter(({ id }) => !usual.some((article) => article.id === id))
      .sort(byUses);
    const often = usual.length >= ENOUGH_USUAL;
    return (often ? usual : [...usual, ...others])
      .slice(0, SHOWN)
      .map((article) => ({ article, often, tone: aisleTone(article.aisle) }));
  });
  protected readonly pills = linkedSignal<{ storeId?: string; proposed: Proposal[] }, Proposal[]>({
    source: () => ({ storeId: this.#shoppingList.storeId(), proposed: this.#proposed() }),
    computation: ({ storeId, proposed }, shown) =>
      shown?.source.storeId === storeId && shown?.value.length ? shown.value : proposed,
  });
  protected readonly usual = computed(() => !!this.pills()[0]?.often);

  protected reload(): void {
    this.#catalogue.reload();
  }

  protected add(article: Article): void {
    this.#shoppingList.add({ articleId: article.id, quantity: article.usualQuantity });
    this.added.emit();
  }
}
