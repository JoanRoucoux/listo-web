import { Component, computed, inject, linkedSignal, output } from '@angular/core';

import { UiCard } from '@joanroucoux/listo-ui/card';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Article } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';
import { byUses } from '@core/catalogue/article-search';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { UsualArticles } from '@core/catalogue/usual-articles';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import { PickPill } from '@shared/pick-pill/pick-pill';

import type { TakenOff } from '../../feedback/list-feedback-store';
import { SameRowClick } from '../../same-row/same-row-click';
import { ListUnreachable } from '../../unreachable/list-unreachable';

const SHOWN = 10;
const ENOUGH_USUAL = 5;

type Proposal = { id: string; often: boolean };

@Component({
  selector: 'app-list-starters',
  imports: [ListUnreachable, PickPill, TranslocoPipe, UiCard],
  providers: [UsualArticles],
  templateUrl: './list-starters.html',
  host: { class: 'block' },
  hostDirectives: [SameRowClick],
})
export class ListStarters {
  #catalogue = inject(CatalogueStore);
  #shoppingList = inject(ShoppingListStore);
  #usual = inject(UsualArticles);

  readonly takingOff = output<TakenOff>();

  protected readonly listed = computed(() => new Set(this.#shoppingList.list()?.items.map((item) => item.articleId)));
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
    return (often ? usual : [...usual, ...others]).slice(0, SHOWN).map(({ id }) => ({ id, often }));
  });
  readonly #shown = linkedSignal<{ storeId?: string; proposed: Proposal[] }, Proposal[]>({
    source: () => ({ storeId: this.#shoppingList.storeId(), proposed: this.#proposed() }),
    computation: ({ storeId, proposed }, shown) =>
      shown?.source.storeId === storeId && shown?.value.length ? shown.value : proposed,
  });
  protected readonly pills = computed(() =>
    this.#shown().flatMap(({ id }) => {
      const article = this.#catalogue.find(id);
      return article ? [{ article, tone: aisleTone(article.aisle) }] : [];
    }),
  );
  protected readonly usual = computed(() => !!this.#shown()[0]?.often);

  protected reload(): void {
    this.#catalogue.reload();
  }

  protected toggle(article: Article): void {
    const line = this.#shoppingList.list()?.items.find(({ articleId }) => articleId === article.id);
    if (!line) {
      this.#shoppingList.add({ articleId: article.id, quantity: article.usualQuantity });
      return;
    }
    this.takingOff.emit({ item: line, usualQuantity: article.usualQuantity });
    this.#shoppingList.remove(line.id);
  }
}
