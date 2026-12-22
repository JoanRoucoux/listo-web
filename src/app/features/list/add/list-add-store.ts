import { Injectable, inject, signal } from '@angular/core';

import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { type AddOutcome, type AddRequest, ShoppingListStore } from '@core/shopping-list/shopping-list-store';

export type LostAddition = { request: AddRequest; retryable: boolean };

@Injectable()
export class ListAddStore {
  #shoppingList = inject(ShoppingListStore);
  #catalogue = inject(CatalogueStore);

  readonly articles = this.#catalogue.articles;
  readonly loaded = this.#catalogue.loaded;
  readonly catalogueFailed = this.#catalogue.failed;
  readonly list = this.#shoppingList.list;
  readonly aisles = this.#shoppingList.store;
  readonly pending = signal(false);
  readonly lost = signal<LostAddition | undefined>(undefined);

  #retry: { key: string; run: () => Promise<AddOutcome> } | undefined;

  search(query: string): ReturnType<CatalogueStore['search']> {
    return this.#catalogue.search(query);
  }

  reload(): void {
    this.#catalogue.reload();
  }

  async add(request: AddRequest): Promise<AddOutcome> {
    this.pending.set(true);
    const key = JSON.stringify(request);
    const outcome = await (this.#retry?.key === key ? this.#retry.run() : this.#shoppingList.add(request));
    this.#retry = outcome.retry && { key, run: outcome.retry };
    this.lost.set(outcome.outcome === 'failed' ? { request, retryable: !!outcome.retry } : undefined);
    const catalogueChanged = outcome.outcome === 'done' ? !!request.article : outcome.outcome !== 'failed';
    if (catalogueChanged) {
      this.#catalogue.reload();
    }
    this.pending.set(false);
    return outcome;
  }
}
