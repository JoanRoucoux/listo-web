import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiIcon } from '@joanroucoux/listo-ui/icon';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Article } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';
import { byUses } from '@core/catalogue/article-search';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import { ListFeedbackStore } from '../../feedback/list-feedback-store';
import { ListUnreachable } from '../../unreachable/list-unreachable';

const SHOWN = 10;

@Component({
  selector: 'app-list-starters',
  imports: [ListUnreachable, TranslocoPipe, UiButton, UiCard, UiIcon],
  templateUrl: './list-starters.html',
  host: { class: 'block' },
})
export class ListStarters {
  #catalogue = inject(CatalogueStore);
  #shoppingList = inject(ShoppingListStore);
  #feedback = inject(ListFeedbackStore);

  protected readonly failed = this.#catalogue.failed;

  readonly started = input(false);
  readonly done = output<void>();

  readonly #pending = signal<ReadonlySet<string>>(new Set());

  readonly #articles = linkedSignal<Article[], Article[]>({
    source: this.#catalogue.articles,
    computation: (articles, previous) =>
      previous?.value.length ? previous.value : [...articles].sort(byUses).slice(0, SHOWN),
  });

  protected readonly chips = computed(() => {
    const { items } = this.#shoppingList.list()!;
    return this.#articles().map((article) => ({
      article,
      fill: `var(--${aisleTone(article.aisle)})`,
      itemId: items.find((item) => item.articleId === article.id)?.id,
      pending: this.#pending().has(article.id),
    }));
  });

  protected reload(): void {
    this.#catalogue.reload();
  }

  protected async toggle(article: Article, itemId: string | undefined): Promise<void> {
    this.#mark(article.id, true);
    if (itemId) {
      if ((await this.#shoppingList.remove(itemId)) === 'failed') {
        this.#feedback.failed();
      }
    } else {
      this.#feedback.report(await this.#shoppingList.add({ articleId: article.id, quantity: article.usualQuantity }));
    }
    this.#mark(article.id, false);
  }

  #mark(articleId: string, pending: boolean): void {
    this.#pending.update((current) => {
      const next = new Set(current);
      if (pending) {
        next.add(articleId);
      } else {
        next.delete(articleId);
      }
      return next;
    });
  }
}
